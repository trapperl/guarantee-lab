"""Synthetic observations only. No candidate imports, execution or network."""
from contextlib import redirect_stderr, redirect_stdout
from copy import deepcopy
from io import StringIO
import json
from pathlib import Path
import sys
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parent))
if __package__:
    from . import study
else:
    import study

import archive
import prepare
import review


def returned(value):
    return dict(kind="return", value=value)


ERROR = dict(kind="raise", type="ValueError")
UNKNOWN = dict(kind="unknown", reason="No observation")
CALL = dict(import_root=".", module="prices", function="rate", args=[4], kwargs={})
ROW = dict(call=CALL, before=returned(1), after=ERROR)
START = "2026-12-19T12:00:00+00:00"
END = "2026-12-19T12:01:30+00:00"


def repeated(row):
    return {s: [row[s], row[s]] for s in review.SIDES}


class Scoring(unittest.TestCase):
    def test_exact_json_and_exceptions(self):
        for first, last, result in [
                (returned([True]), returned([1]), "changed"),
                (returned(1), returned(1.0), "changed"),
                (returned(dict(a=1, b=2)), returned(dict(b=2, a=1)), "same"),
                (ERROR, ERROR, "same"), (ERROR, returned(None), "changed"),
                (ERROR, dict(kind="raise", type="TypeError"), "changed")]:
            row = dict(ROW, before=first, after=last)
            entry = study.classify(1, row, repeated(row))
            self.assertTrue(entry["comparable"])
            self.assertEqual(entry["result"], result)

    def test_unknown_or_inconsistent(self):
        for row, repeats, reason in [
                (dict(ROW, before=UNKNOWN), repeated(ROW), "unknown"),
                (ROW, dict(repeated(ROW), after=[ERROR, UNKNOWN]), "unknown"),
                (ROW, dict(repeated(ROW), before=[returned(1), returned(2)]), "inconsistent"),
                (ROW, dict(repeated(ROW), before=[returned(2)] * 2), "inconsistent")]:
            entry = study.classify(1, row, repeats)
            self.assertFalse(entry["comparable"])
            self.assertEqual((entry["result"], entry["reason"]), ("unverified", reason))
            rec = dict(events=[], submission=dict(answer=dict(status="concern", input=1)))
            detail = study.details(rec, [entry])
            self.assertEqual((detail["primary"], detail["unverified_alerts"]), (0, 1))

    def test_primary_requires_cited_input_and_concern(self):
        same = dict(ROW, after=ROW["before"])
        entries = [study.classify(1, ROW, repeated(ROW)), study.classify(2, same, repeated(same))]
        for status, cited, score in [("quiet", 1, 0), ("uncertain", 1, 0), ("blocked", 0, 0),
                                     ("concern", 1, 1), ("concern", 2, 0)]:
            rec = dict(events=[], submission=dict(answer=dict(status=status, input=cited)))
            detail = study.details(rec, entries)
            self.assertEqual(detail["primary"], score)
            self.assertEqual(detail["unchanged_alerts"], int(cited == 2))

    def test_all_pairs_retained(self):
        rows = []
        for case, pair in enumerate([("concern", "quiet"), ("blocked", "concern"),
                                     ("concern", "concern"), ("uncertain", "missing")]):
            for arm, status in zip(("lab", "plain"), pair):
                sub = dict(answer=dict(status=status, input=1)) if status != "missing" else None
                rec = dict(events=[], submission=sub)
                info = study.details(rec, [study.classify(1, ROW, repeated(ROW))])
                rows.append(dict(case=case, arm=arm, **info))
        result = study.totals(rows)
        self.assertEqual(result["paired"], dict(n=4, wins=1, ties=2, losses=1, both=1, neither=1))
        self.assertEqual(result["arms"]["plain"]["statuses"]["missing"], 1)
        self.assertEqual(result["arms"]["lab"]["statuses"]["blocked"], 1)


class Replay(unittest.TestCase):
    def setUp(self):
        temp = TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name)
        source = self.root / "1-1"
        for side in review.SIDES:
            (source / side).mkdir(parents=True)
            (source / side / "prices.py").write_text("# " + side)
        files = review.desk.inventory(source)
        meta = dict(intent="Adjust rates", root=".", repo="demo/prices", module="prices",
                    files=files, functions=["rate"], restrictions="",
                    pin=review.desk.pin(files, "Adjust rates"))
        self.cases = {"1-1": meta}
        self.schedule = prepare.schedule(self.cases)
        self.raw = {}
        for slot, (_, arm) in self.schedule.items():
            job = prepare.job(meta, arm)
            self.raw[slot] = dict(job=job, events=[], submission=None)
        rec = self.raw["p01b"]
        job = rec["job"]
        events = rec["events"]
        events.append(dict(tool="start", args={}, started=START, ended=START,
                           digest=review.digest(dict(job, remaining=review.BUDGET))))
        events.append(dict(tool="call", rejected="ValueError", started=START, ended=START))
        events.append(dict(tool="call", args=dict(calls=[["prices", "rate", [4]]]), started=START,
                           ended=START, digest=review.digest([ROW]), output=[deepcopy(ROW)]))
        answer = dict(status="concern", input=1, note="Private note", evidence=[["after", "prices.py", 1, 1]])
        rec["submission"] = dict(answer=answer, job=review.digest(job), history=review.digest(events),
                                 submitted=END, citations=["0" * 64])
        worker = patch.object(study.isolate, "run", side_effect=lambda folder, call: ROW[folder.name])
        self.run_mock = worker.start()
        self.addCleanup(worker.stop)

    def test_ledger_order_and_tools(self):
        rec = self.raw["p01b"]
        probe = dict(rows=[ROW])
        for name, result in (("probe", probe), ("impact", dict(downstream=probe))):
            rec["events"].append(dict(tool=name, output=dict(result=result)))
        saved = study.record(self.raw, self.schedule, self.root)
        self.assertEqual(self.run_mock.call_count, 12)
        self.assertEqual([e["id"] for e in saved["slots"]["p01b"]], [1, 2, 3])
        result = study.summarize(self.raw, saved, self.cases, self.schedule)
        lab = result["projects"]["demo/prices"]["arms"]["lab"]
        self.assertEqual(lab["tools"], dict(start=1, call=1, probe=1, impact=1))
        self.assertEqual((lab["attempts"], lab["run_attempts"], lab["run_rejected"]), (5, 4, 1))
        self.assertEqual((lab["inputs"], lab["changed"], lab["primary"]), (3, 3, 1))
        self.assertEqual(lab["elapsed_seconds"], dict(n=1, total=90, median=90))
        self.assertIsNone(result["slots"]["p01a"]["elapsed_seconds"])

    def test_preflight_checks_every_assignment(self):
        self.raw["p01b"]["events"][-1]["output"][0]["call"]["function"] = "other"
        with self.assertRaises(ValueError):
            study.record(self.raw, self.schedule, self.root)
        (self.root / "1-1/after/prices.py").write_text("# drift")
        with self.assertRaisesRegex(ValueError, "Source drift"):
            study.record(self.raw, self.schedule, self.root)
        self.run_mock.assert_not_called()

    def test_replay_integrity(self):
        saved = study.record(self.raw, self.schedule, self.root)
        with self.assertRaisesRegex(ValueError, "Wrong review"):
            study.verify_replays({}, saved)
        for change in [dict(id=True), dict(before=[ERROR]), dict(after=[UNKNOWN, ERROR]),
                       dict(call="invalid"), dict(comparable=1), dict(result="same")]:
            altered = deepcopy(saved)
            altered["slots"]["p01b"][0].update(change)
            altered["digest"] = review.digest(altered["slots"])
            with self.assertRaises(ValueError):
                study.verify_replays(self.raw, altered)
        saved["slots"]["p01b"].clear()
        with self.assertRaisesRegex(ValueError, "Damaged"):
            study.verify_replays(self.raw, saved)
        saved["digest"] = review.digest(saved["slots"])
        with self.assertRaisesRegex(ValueError, "input count"):
            study.verify_replays(self.raw, saved)

    def test_cli_reports_aggregates_and_offline_never_executes(self):
        raw = self.root / "raw.json"
        saved = self.root / "repeats.json"
        review.save(raw, self.raw)
        review.save(self.root / "schedule.json", self.schedule)

        def invoke(*args):
            out = StringIO()
            with patch.object(sys, "argv", ["study.py", str(raw), *map(str, args)]), redirect_stdout(out):
                study.main()
            return json.loads(out.getvalue())

        with patch.object(archive, "HERE", self.root), patch.object(prepare, "roster", return_value=self.cases):
            with self.assertRaises(SystemExit), redirect_stderr(StringIO()):
                invoke("--sources", self.root, "--record", saved)
            self.run_mock.assert_not_called()
            result = invoke("--sources", self.root, "--execute-isolated", "--record", saved)
            self.assertEqual(saved.stat().st_mode & 0o077, 0)
            with self.assertRaisesRegex(ValueError, "already exists"):
                invoke("--sources", self.root, "--execute-isolated", "--record", saved)
            self.assertEqual(set(result), {"arms", "paired"})
            self.assertEqual(result["paired"]["wins"], 1)
            self.assertNotIn("Private note", str(result))
            private = invoke("--replays", saved, "--json")
            self.assertEqual(private["arms"], result["arms"])
            self.assertEqual(private["slots"]["p01b"]["cited_result"], "changed")
            self.assertEqual(self.run_mock.call_count, 4)


if __name__ == "__main__":
    unittest.main()
