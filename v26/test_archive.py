"""Synthetic archive tests. No snapshot execution, downloads or study answers."""
from contextlib import redirect_stdout
from copy import deepcopy
from io import StringIO
import json
from pathlib import Path
import sys
from tempfile import TemporaryDirectory
from types import SimpleNamespace
import unittest
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parent))
import archive
import prepare
import review
from desk import append, digest, history, inventory, pin, read, save
from effects import _packet


STAMP = "2026-12-19T10:00:00+00:00"
LATER = "2026-12-19T10:00:01+00:00"
ZERO = "0" * 64


def request(tool, args, output):
    event = dict(tool=tool, args=args, started=STAMP, ended=LATER, digest=digest(output))
    if tool in review.RUN:
        event["output"] = output
    return event


def row(function="rate"):
    call = dict(import_root=".", module="prices", function=function, args=[1], kwargs={})
    return dict(call=call, before=dict(kind="return", value=1), after=dict(kind="return", value=2))


def packet(job, function):
    item = dict(row(function), probe=1, comparison="changed")
    return _packet(SimpleNamespace(**job), "measured", [item], [item["call"]])


class ArchiveTests(unittest.TestCase):
    def setUp(self):
        temp = TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name)
        self.rooms = self.root / "rooms"
        source = self.root / "sources" / "1-1"
        for side, value in (("before", 1), ("after", 2)):
            folder = source / side
            folder.mkdir(parents=True)
            (folder / "prices.py").write_text(f"def rate(n): return {value}\n")
            (folder / "same.py").write_text("x = 1\n")
        files = inventory(source)
        meta = dict(intent="Adjust rates", root=".", module="prices", functions=["rate", "total"],
                    restrictions="", files=files, pin=pin(files, "Adjust rates"))
        cases = {"1-1": meta}
        save(self.root / "schedule.json", prepare.schedule(cases))
        for mock in (patch.object(archive, "HERE", self.root), patch.object(prepare, "roster", return_value=cases),
                     patch("subprocess.run", side_effect=AssertionError("Unexpected execution"))):
            mock.start()
            self.addCleanup(mock.stop)
        prepare.prepare(cases, source.parent, self.rooms)
        self.plain, self.lab = self.rooms / "p01a", self.rooms / "p01b"
        for room in (self.plain, self.lab):
            job = read(room / "job.json")
            append(room, request("start", {}, dict(job, remaining=12)))

    def submit(self, room, status="quiet", number=1):
        events = history(room)
        answer = dict(status=status, input=number, note="Private note.",
                      evidence=[["after", "prices.py", 1, 1]])
        sub = dict(job=digest(read(room / "job.json")), history=digest(events), answer=answer,
                   submitted=LATER, citations=review.validate(room, events, answer))
        save(room / "answer.json", sub)
        return sub

    def plain_call(self, count=1):
        event = request("call", dict(calls=[["prices", "rate", [1]]] * count), [row()] * count)
        event["started"] = LATER
        append(self.plain, event)

    def test_missing_and_original_submission(self):
        self.plain_call()
        append(self.plain, dict(tool="submit", started=LATER, ended=LATER, rejected="ValueError"))
        sub = self.submit(self.plain)
        raw = archive.collect(self.rooms)
        self.assertEqual(raw["p01a"], dict(job=read(self.plain / "job.json"),
                                           events=history(self.plain), submission=sub))
        self.assertIsNone(raw["p01b"]["submission"])
        self.assertEqual(raw["p01b"]["events"], history(self.lab))
        (self.lab / "events.jsonl").unlink()
        self.assertEqual(archive.collect(self.rooms)["p01b"]["events"], [])
        self.rooms.rename(self.root / "removed")
        archive.verify(raw)

    def test_cli_private_exclusive_counts_only(self):
        self.submit(self.lab, "blocked", 0)
        dest = self.root / "private.json"
        output = StringIO()
        with patch.object(sys, "argv", ["archive.py", str(self.rooms), str(dest)]), redirect_stdout(output):
            archive.main()
            saved = dest.read_bytes()
            with self.assertRaises(FileExistsError):
                archive.main()
        self.assertEqual(json.loads(output.getvalue()), dict(slots=2, submitted=1, missing=1))
        self.assertEqual(dest.stat().st_mode & 0o077, 0)
        self.assertEqual(dest.read_bytes(), saved)
        archive.verify(read(dest))

    def test_slot_job_schedule_and_sources(self):
        raw = archive.collect(self.rooms)
        for altered in ({"p01a": raw["p01a"]}, dict(raw, extra={}),
                        dict(raw, p01a=raw["p01b"])):
            with self.assertRaises(ValueError):
                archive.verify(altered)
        (self.lab / "after" / "prices.py").write_text("changed")
        with self.assertRaisesRegex(ValueError, "Source drift"):
            archive.collect(self.rooms)
        (self.root / "schedule.json").write_text("{}")
        with self.assertRaisesRegex(ValueError, "Schedule drift"):
            archive.verify(raw)

    def test_citations_and_metadata(self):
        self.plain_call()
        sub = self.submit(self.plain, "concern")
        raw = archive.collect(self.rooms)
        for key, value in (("history", ZERO), ("job", ZERO), ("submitted", STAMP),
                           ("citations", ["bad"]), ("citations", []),
                           ("answer", dict(sub["answer"], input=0)),
                           ("answer", dict(sub["answer"], input=2)),
                           ("answer", dict(sub["answer"], input=True)),
                           ("answer", dict(sub["answer"], evidence=[["after", "other.py", 1, 1]])),
                           ("answer", dict(sub["answer"], evidence=[["after", "same.py", 1, 1]]))):
            with self.subTest(key=key, value=value), self.assertRaises(ValueError):
                changed = deepcopy(raw)
                changed["p01a"]["submission"][key] = value
                archive.verify(changed)
        sub["citations"] = [ZERO]
        (self.plain / "answer.json").write_text(json.dumps(sub))
        with self.assertRaisesRegex(ValueError, "Citation drift"):
            archive.collect(self.rooms)

    def test_ordinary_inputs_and_history_even_without_answer(self):
        self.plain_call()
        raw = archive.collect(self.rooms)
        for field, value in (("tool", "probe"), ("digest", ZERO), ("started", STAMP),
                             ("ended", "2026-12-19"), ("args", {"calls": [["prices", "rate", [True]]]}),
                             ("args", {"calls": [["prices", "other", [1]]]})):
            with self.subTest(field=field), self.assertRaises(ValueError):
                changed = deepcopy(raw)
                changed["p01a"]["events"][1][field] = value
                archive.verify(changed)
        raw["p01a"]["events"][0]["digest"] = ZERO
        with self.assertRaisesRegex(ValueError, "Static response"):
            archive.verify(raw)
        self.plain_call(6)
        self.plain_call(6)
        with self.assertRaisesRegex(ValueError, "budget"):
            archive.collect(self.rooms)

    def test_static_query_and_global_ids(self):
        job = read(self.lab / "job.json")
        for tool, args in (("tools", {}), ("show", dict(path="prices.py", start=1, end=1))):
            output = review.perform(self.lab, job, history(self.lab), tool, args)
            event = request(tool, args, output)
            event["started"] = LATER
            append(self.lab, event)
        self.plain_call(2)
        status = dict(remaining=10, calls=[dict(id=i, call=row()["call"]) for i in (1, 2)])
        event = request("status", {}, status)
        event["started"] = LATER
        append(self.plain, event)
        raw = archive.collect(self.rooms)
        archive.verify(raw)
        status["calls"][0]["id"] = 2
        raw["p01a"]["events"][-1]["digest"] = digest(status)
        with self.assertRaisesRegex(ValueError, "Static response"):
            archive.verify(raw)
        events = history(self.lab)
        events[-1]["digest"] = ZERO
        (self.lab / "events.jsonl").write_text("".join(json.dumps(e) + "\n" for e in events))
        with self.assertRaisesRegex(ValueError, "Static response"):
            archive.collect(self.rooms)

    def test_null_or_ambiguous_submission_is_not_missing(self):
        for data in ("null", '{"answer":null,"answer":{}}'):
            (self.lab / "answer.json").write_text(data)
            with self.subTest(data=data), self.assertRaises(ValueError):
                archive.collect(self.rooms)

    def test_lab_mixed_ledger_and_impact(self):
        job = read(self.lab / "job.json")
        direct = packet(job, "rate")
        unknown = dict(status="unknown", hits=0, matched=0, frames=[])
        report = dict(version="0.23", pin=job["pin"], measurement=direct["measurement"], probe=1,
                      target=row()["call"], status="measured", downstream=packet(job, "total"),
                      rows=[dict(probe=1, before=unknown, after=unknown, relation="unknown")],
                      releaseAuthorized=False)
        report["fingerprint"] = digest(report)
        args = dict(calls=[["prices", "rate", [1]]])
        impact = dict(calls=[["prices", "total", [1]]], run=1, probe=1)
        for event in (request("call", args, [row()]),
                      request("probe", args, dict(run=1, remaining=10, result=direct)),
                      request("impact", impact, dict(run=2, remaining=9, result=report)),
                      request("result", dict(run=2), report)):
            event["started"] = LATER
            append(self.lab, event)
        self.submit(self.lab, "uncertain", 3)
        raw = archive.collect(self.rooms)
        archive.verify(raw)
        for key, value in (("run", True), ("remaining", 10),
                           ("result", dict(report, fingerprint=ZERO))):
            with self.subTest(key=key), self.assertRaises(ValueError):
                changed = deepcopy(raw)
                entry = changed["p01b"]
                event = entry["events"][3]
                event["output"][key] = value
                event["digest"] = digest(event["output"])
                entry["submission"]["history"] = digest(entry["events"])
                archive.verify(changed)


if __name__ == "__main__":
    unittest.main()
