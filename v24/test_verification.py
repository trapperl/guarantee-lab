"""Offline checks on independently assembled records, including rehashed edits."""
from copy import deepcopy
from pathlib import Path
import sys
from types import SimpleNamespace
import unittest
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "v18"))
from discover import digest, dump
from runner import MAX_BYTES
from verification import verify_impact, verify_run


def seal(record, key="fingerprint"):
    record[key] = digest({k:v for k,v in record.items() if k != key})
    return record


def call(function, arg=1):
    return dict(import_root="src", module="api", function=function, args=[arg], kwargs={})


def packet(review, rows):
    # Rows supply the expected comparisons explicitly, independent of classify().
    data = [dict(probe=i, call=c, before=b, after=a, comparison=label)
            for i,(c,b,a,label) in enumerate(rows, 1)]
    return seal(dict(version="0.20", pin=review.pin, intent=review.intent, status="measured",
                     request_hash=digest([row["call"] for row in data]), rows=data,
                     required=[row["probe"] for row in data if row["comparison"].startswith("changed")],
                     releaseAuthorized=False), "measurement")


def match(helper="via", line=4):
    return dict(status="matched", hits=3, matched=1, frames=[
        dict(path="src/view.py", function="show", line=7),
        dict(path="src/view.py", function=helper, line=line),
        dict(path="src/lib.py", function="leaf", line=2)])


def empty(status):
    return dict(status=status, hits=0, matched=0, frames=[])


class RecordVerification(unittest.TestCase):
    def setUp(self):
        self.review = SimpleNamespace(pin=digest("example"), intent="Change the cutoff")
        yes, no = (dict(kind="return", value=x) for x in (True, False))
        unknown = dict(kind="unknown", reason="Worker timed out")
        self.packet = packet(self.review, [
            (call("limit", 0), yes, yes, "same"),
            (call("limit"), dict(kind="raise", type="ValueError"), no, "changed_from_exception")])
        plain = packet(self.review, [
            (call("display"), yes, no, "changed"),
            (call("display", 2), no, no, "same"),
            (call("display", 3), yes, yes, "same"),
            (call("display", 4), no, yes, "changed"),
            (call("display", 5), yes, yes, "same"),
            (call("display", 6), unknown, yes, "unknown")])
        traces = [
            ("matched_changed", match(), match(line=12)),
            ("matched_same", match(), match()),
            ("other_input", dict(match(), matched=0, status="other_input"),
             dict(match(), matched=0, status="other_input")),
            ("not_reached", empty("not_reached"), empty("not_reached")),
            ("route_changed", match(), match("<genexpr>")),
            ("unknown", empty("unknown"), match())]
        self.report = seal(dict(
            version="0.23", pin=self.review.pin, measurement=self.packet["measurement"],
            probe=2, target=call("limit"), status="measured", downstream=plain,
            rows=[dict(probe=i, relation=r, before=b, after=a)
                  for i,(r,b,a) in enumerate(traces, 1)], releaseAuthorized=False))

    def reject(self, report):
        with self.assertRaises(ValueError):
            verify_impact(self.review, self.packet, seal(report))

    def test_all_relations_are_offline_and_leave_records_intact(self):
        original = deepcopy([self.packet, self.report])
        with patch("subprocess.run", side_effect=AssertionError("Ran a worker")), \
                patch("builtins.open", side_effect=AssertionError("Read a file")):
            verify_run(self.review, [], self.packet)
            verify_run(self.review, [self.packet], self.report)
            verify_impact(self.review, self.packet, self.report)
        self.assertEqual(original, [self.packet, self.report])

    def test_impact_needs_a_prior_direct_measurement(self):
        other = self.report["downstream"]
        verify_run(self.review, [other, self.packet, self.report], self.report)
        for history in ([], [self.report], [other], [other, self.report], None):
            with self.subTest(history=history), self.assertRaises(ValueError):
                verify_run(self.review, history, self.report)
        for invalid in (None, {}, dict(self.packet, status="not_executed"),
                        dict(self.packet, required=(2,)), dict(self.packet, extra=object()),
                        dict(self.packet, pin="wrong"), dict(self.packet, measurement="wrong")):
            with self.subTest(invalid=invalid), self.assertRaises(ValueError):
                verify_run(self.review, [], invalid)
        with self.assertRaises(ValueError):
            verify_run(self.review, [dict(self.packet, required=[])], self.report)

    def test_nested_packet_needs_its_own_direct_run(self):
        nested = self.report["downstream"]
        rows = [dict(probe=i, relation="not_reached", before=empty("not_reached"),
                     after=empty("not_reached")) for i in (1, 2)]
        follow = seal(dict(self.report, measurement=nested["measurement"], probe=1,
                           target=call("display"), downstream=self.packet, rows=rows))
        with self.assertRaises(ValueError):
            verify_run(self.review, [self.packet, self.report], follow)
        verify_run(self.review, [self.packet, self.report, nested], follow)

    def test_target_binding_and_report_schema(self):
        for edit in (dict(probe=2.0), dict(probe=True), dict(probe=-1), dict(probe=3),
                     dict(probe=1, target=call("limit", 0)), dict(target=call("limit", True)),
                     dict(target=call("limit", 1.0)), dict(pin="wrong"), dict(measurement="wrong"),
                     dict(extra=True), dict(releaseAuthorized=0), dict(version="0.20"),
                     dict(status="not_executed"), dict(rows=[]), dict(rows=None)):
            with self.subTest(edit=edit):
                self.reject(dict(self.report, **edit))
        with self.assertRaises(ValueError):
            verify_impact(self.review, self.packet, dict(self.report, fingerprint="wrong"))
        with self.assertRaises(ValueError):
            review = SimpleNamespace(pin=self.review.pin, intent="Different goal")
            verify_impact(review, self.packet, self.report)

    def test_downstream_must_be_a_valid_caller_measurement(self):
        for edit in (dict(releaseAuthorized=True), dict(status="not_executed"),
                     dict(required=[True, 4]), dict(request_hash="wrong"), dict(intent="other")):
            with self.subTest(edit=edit):
                plain = seal(dict(self.report["downstream"], **edit), "measurement")
                self.reject(dict(self.report, downstream=plain))
        for new_call in (call("limit", 7), dict(call("display"), import_root=".")):
            report = deepcopy(self.report)
            plain = report["downstream"]
            plain["rows"][0]["call"] = new_call
            plain["request_hash"] = digest([r["call"] for r in plain["rows"]])
            seal(plain, "measurement")
            verify_run(self.review, [], plain)
            self.reject(report)
        report = deepcopy(self.report)
        report["downstream"]["rows"][0]["comparison"] = "same"
        seal(report["downstream"], "measurement")
        self.reject(report)

    def test_trace_indices_relations_and_schema(self):
        for edit in (dict(probe=True), dict(probe=1.0), dict(probe=2), dict(extra=[]),
                     dict(before=None), dict(relation="matched_same"), dict(relation="route_changed"),
                     dict(after=match("different")), dict(after=empty("not_reached"))):
            with self.subTest(edit=edit):
                report = deepcopy(self.report)
                report["rows"][0].update(edit)
                self.reject(report)
        report = deepcopy(self.report)
        report["rows"][0].update(after=empty("not_reached"), relation="route_changed")
        verify_impact(self.review, self.packet, seal(report))

    def test_trace_counts_and_status(self):
        for edit in (dict(hits=False), dict(hits=3.0), dict(hits=-1), dict(matched=True),
                     dict(matched=-1), dict(matched=4), dict(matched=0), dict(status="unknown"),
                     dict(status="other_input"), dict(status="wrong"), dict(extra=True),
                     dict(frames={}), dict(frames=[]), dict(frames=match()["frames"][:1]),
                     dict(frames=match()["frames"] * 5)):
            with self.subTest(edit=edit):
                report = deepcopy(self.report)
                report["rows"][0]["before"].update(edit)
                self.reject(report)

    def test_unknown_observation_requires_empty_unknown_trace(self):
        for invalid in (match(), empty("not_reached"), dict(empty("unknown"), hits=1),
                        dict(empty("unknown"), matched=False), dict(empty("unknown"), extra=True),
                        dict(empty("unknown"), frames=match()["frames"])):
            with self.subTest(invalid=invalid):
                report = deepcopy(self.report)
                report["rows"][-1]["before"] = invalid
                self.reject(report)
        # Tracing may also fail independently on an observed caller.
        self.report["rows"][0].update(after=empty("unknown"), relation="unknown")
        verify_impact(self.review, self.packet, seal(self.report))

    def test_worker_limits_apply_only_to_observed_traces(self):
        large_call = call("display", "a" * (MAX_BYTES - len(dump(call("display", "")))))
        plain = packet(self.review, [(large_call, dict(kind="return", value=1),
                                     dict(kind="return", value=2), "changed")])
        # A legal plain call can still exceed the combined traced request cap.
        verify_run(self.review, [], plain)
        report = dict(self.report, downstream=plain, rows=self.report["rows"][:1])
        self.reject(report)
        report["rows"] = [dict(probe=1, relation="unknown",
                               before=empty("unknown"), after=empty("unknown"))]
        verify_impact(self.review, self.packet, seal(report))

    def test_rehashed_bad_frame_on_both_sides(self):
        for edit in (dict(extra=True), dict(line=True), dict(line=0), dict(line=1.0),
                     dict(function=""), dict(function=None), dict(function="<module>"),
                     dict(path=None), dict(path="/src/a.py"), dict(path="src/../other.py"),
                     dict(path="src//a.py"), dict(path="src\\a.py"), dict(path="src2/a.py")):
            with self.subTest(edit=edit):
                report = deepcopy(self.report)
                for side in ("before", "after"):
                    report["rows"][0][side]["frames"][0].update(edit)
                self.reject(report)


if __name__ == "__main__":
    unittest.main()
