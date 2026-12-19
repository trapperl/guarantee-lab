"""Exercise the reviewer interface against the small, trusted Clay fixture."""
from copy import deepcopy
import json
from pathlib import Path
from shutil import copytree
import sys
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import Mock, patch

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent / "v18"))
from discover import Review
from session import AgentSession


CLAY = HERE / "fixtures" / "clay"
TARGET = dict(import_root=".", module="championship", function="finish_points", args=[4], kwargs={})
DIRECT = [dict(TARGET, args=[1]), TARGET]
SCORE = dict(import_root=".", module="standings", function="team_score",
             args=["Pine", ["Elm", "Pine", "Oak", "Pine"]], kwargs={})
IMPACT = dict(run=1, probe=2, probes=[SCORE, dict(SCORE, function="scoring_cars")])


def review(root=CLAY):
    return Review(root / "before", root / "after", "Rebalance the midfield points scale")


class SessionTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.review = review()
        cls.approved = []

        def approve(tool, request):
            cls.approved.append((tool, deepcopy(request)))
            request["probes"].clear()  # The approval hook receives a copy.
            return True

        host = AgentSession(cls.review, trusted=True, budget=4, approve=approve)
        cls.direct = host.invoke("probe", dict(probes=DIRECT))
        cls.impact = host.invoke("impact", IMPACT)
        cls.history = json.loads(json.dumps(host.records()))

    def test_catalog_and_keyword_dispatch(self):
        session = AgentSession(self.review)
        info = session.tools()
        self.assertEqual(info, json.loads(json.dumps(info)))
        self.assertFalse(info["execution"])
        self.assertIs(info["releaseAuthorized"], False)
        self.assertEqual(info["pin"], self.review.pin)
        self.assertEqual({k for k, v in info["tools"].items() if v["executes"]}, {"probe", "impact"})
        self.assertEqual(info["tools"]["impact"]["arguments"], "(run, probe, probes)")
        for tool in info["tools"].values():
            for hidden in ("self", "review", "trusted", "approve", "budget", "records"):
                self.assertNotIn(hidden, tool["arguments"])
        for name in ("__dict__", "_execute", "records", "invoke", "tools", "", None, []):
            with self.subTest(name=name), self.assertRaises(ValueError):
                session.invoke(name)
        for tool, args in (("files", {"review": {}}), ("brief", {"self": None}),
                           ("grep", {}), ("status", []), ("show", {1: "path"}),
                           ("status", dict(budget=99)), ("result", dict(run=1, records=[]))):
            with self.subTest(tool=tool, args=args), self.assertRaises(ValueError):
                session.invoke(tool, args)

    def test_read_only_tools_link_definitions_call_sites_and_numbered_lines(self):
        session = AgentSession(self.review, budget=0)
        with patch("subprocess.run", side_effect=AssertionError("unexpected worker")):
            path, = session.invoke("brief")["changed"]
            file, = session.invoke("files", dict(query=path))["rows"]
            self.assertTrue(file["changed"])
            definition, = session.invoke("definitions", dict(path=path))["rows"]
            address = {key: definition[key] for key in ("module", "function", "import_root")}
            self.assertEqual(dict(address, args=[4], kwargs={}), TARGET)
            route = next(p for p in session.invoke("paths", address)["paths"]
                         if p["entry"]["function"] == "team_score" and p["side"] == "before")
            edge = route["edges"][-1]
            found = session.invoke("callers", dict(function=definition["name"]))["hits"]
            self.assertIn(edge["text"], [hit["text"] for hit in found])
            hit, = session.invoke("grep", dict(query="_award(", path=edge["path"],
                                              side=edge["side"]))["rows"]
            self.assertEqual(hit["line"], edge["start"])
            source = {key: edge[key] for key in ("side", "path", "start", "end")}
            excerpt = session.invoke("show", source)
            self.assertEqual(excerpt["lines"], [f"{hit['line']} {hit['text']}"])
            self.assertEqual(excerpt["side"], "before")
            self.assertEqual(session.invoke("suggest")["status"], "no_candidates")
            proposal = session.invoke("suggest", dict(probes=[TARGET], limit=1))
            self.assertEqual(proposal["status"], "proposed")
            self.assertEqual(proposal["candidates"][0]["call"], dict(TARGET, args=[], kwargs={"place": 4}))
            self.assertEqual(session.records(), [])

    def test_only_host_can_enable_execution_and_approve_each_request(self):
        for options in (dict(trusted=1), dict(trusted="yes"), dict(budget=True), dict(budget=-1),
                        dict(budget=101), dict(budget=1.0), dict(approve=True), dict(records={})):
            with self.subTest(options=options), self.assertRaises(ValueError):
                AgentSession(self.review, **options)
        prior = self.history[:1]
        for trusted, answer in ((False, True), (True, False), (True, 1), (True, "yes"), (True, None)):
            approve = Mock(return_value=answer)
            session = AgentSession(self.review, records=prior, trusted=trusted, approve=approve)
            before = session.invoke("status")
            with patch("subprocess.run", side_effect=AssertionError("unexpected worker")):
                for tool, args in (("probe", dict(probes=DIRECT)), ("impact", IMPACT)):
                    with self.subTest(tool=tool, trusted=trusted, answer=answer), self.assertRaises(ValueError):
                        session.invoke(tool, args)
            self.assertEqual(approve.call_count, 2 if trusted else 0)
            self.assertEqual(session.invoke("status"), before)
            self.assertEqual(session.records(), prior)

    def test_bad_requests_fail_before_host_approval(self):
        approve = Mock(return_value=True)
        session = AgentSession(self.review, trusted=True, records=self.history, approve=approve)
        before = session.invoke("status")
        # This can fit the JSON size limit but exceed the copy recursion limit.
        nested = 0
        for _ in range(520):
            nested = [nested]
        invalid = [
            ("probe", dict(probes=bad)) for bad in
            (None, [], [TARGET] * 2, [dict(TARGET, args=[i]) for i in range(7)],
             [dict(TARGET, trusted=True)], [dict(TARGET, function="_award")],
             [dict(TARGET, args=[object()])], [dict(TARGET, args=[float("nan")])],
             [dict(TARGET, args=nested)], [dict(TARGET, args=[{0: "no", "x": "mixed"}])],
             [dict(TARGET, args=["x" * 262144])])
        ]
        for key in ("trusted", "pin", "review", "approve", "budget", "releaseAuthorized"):
            invalid.append(("probe", dict(probes=DIRECT, **{key: True})))
            invalid.append(("impact", dict(IMPACT, **{key: True})))
        invalid.extend(("result", dict(run=i)) for i in (0, -1, True, 1.0, "1", 3))
        invalid.extend(("impact", dict(IMPACT, **edit)) for edit in
                       (dict(run=2), dict(probe=1), dict(probe=True), dict(probes=[TARGET]),
                        dict(probes=[dict(SCORE, import_root="src")]), dict(measurement="forged")))
        invalid.extend([("plan", dict(run=2)), ("plan", dict(run=1, probe=1)),
                        ("challenge", dict(run=1, hypothesis=" ")), ("suggest", dict(probes=[])),
                        ("show", dict(path="../case.json", start=1, end=1))])
        with patch("subprocess.run", side_effect=AssertionError("unexpected worker")):
            for i, (name, args) in enumerate(invalid):
                with self.subTest(name=name, case=i), self.assertRaises(ValueError):
                    session.invoke(name, args)
        approve.assert_not_called()
        self.assertEqual(session.invoke("status"), before)

    def test_direct_and_impact_are_charged_per_input_and_bound_to_the_target(self):
        packet, report = self.history
        self.assertEqual(self.direct, dict(run=1, remaining=2, result=packet))
        self.assertEqual(self.impact, dict(run=2, remaining=0, result=report))
        self.assertEqual(self.approved, [
            ("probe", dict(pin=self.review.pin, probes=DIRECT)),
            ("impact", dict(pin=self.review.pin, measurement=packet["measurement"], probe=2,
                            probes=IMPACT["probes"]))])
        self.assertEqual(packet["required"], [2])
        self.assertEqual(report["target"], TARGET)
        self.assertEqual(report["measurement"], packet["measurement"])
        self.assertEqual([r["relation"] for r in report["rows"]], ["matched_changed", "matched_same"])
        score, count = report["downstream"]["rows"]
        self.assertEqual([score[side]["value"] for side in ("before", "after")], [12, 13])
        self.assertEqual(count["comparison"], "same")
        self.assertEqual(report["downstream"]["required"], [1])

    def test_resumed_followups_use_the_selected_measurement(self):
        with patch("subprocess.run", side_effect=AssertionError("unexpected worker")):
            session = AgentSession(self.review, records=self.history, budget=4)
            self.assertEqual(session.tools()["runs"], [
                dict(run=1, tool="probe", changed=[2], count=2),
                dict(run=2, tool="impact", changed=[1], count=2)])
            plan = session.invoke("plan", dict(run=1, probe=2))
            self.assertEqual(plan["target"], TARGET)
            self.assertIn("team_score", [p["entry"]["function"] for p in plan["paths"]])
            for run, packet in enumerate((self.history[0], self.history[1]["downstream"]), 1):
                followup = session.invoke("challenge", dict(run=run, hypothesis="Only fourth place changed"))
                evidence = session.invoke("contracts", dict(run=run))
                self.assertEqual(followup["measurement"], packet["measurement"])
                self.assertEqual(evidence["measurement"], packet["measurement"])
                self.assertEqual([i["probe"] for i in evidence["items"]], packet["required"])
                self.assertTrue(followup["candidates"])
            self.assertEqual(session.invoke("status")["remaining"], 0)

    def test_coverage_is_per_target_and_retains_absorbed_attempts(self):
        with patch("subprocess.run", side_effect=AssertionError("unexpected worker")):
            host = AgentSession(self.review, records=self.history[:1])
            initial = host.invoke("coverage", dict(run=1, probe=2))
            self.assertEqual({r["function"] for r in initial["untried"]}, {"scoring_cars", "team_score"})
            self.assertTrue(all(r["sides"] == ["before", "after"] for r in initial["rows"]))
            restored = AgentSession(self.review, records=self.history)
            final = restored.invoke("coverage", dict(run=1, probe=2))
            self.assertEqual(final["untried"], [])
            relations = {r["entry"]["function"]:r["attempts"][0]["relation"] for r in final["rows"]}
            self.assertEqual(relations, {"team_score":"matched_changed", "scoring_cars":"matched_same"})
            self.assertTrue(restored.invoke("coverage", dict(run=1, probe=2, limit=1))["truncated"])
            for run, probe in ((1, 1), (2, 1), (1, True)):
                with self.assertRaises(ValueError):
                    restored.invoke("coverage", dict(run=run, probe=probe))

    def test_resume_validates_history_and_never_resets_the_budget(self):
        packet, report = self.history
        with patch("subprocess.run", side_effect=AssertionError("unexpected worker")):
            for history in ([report], [report, packet], [dict(packet, required=[])],
                            [packet, dict(report, fingerprint="changed")]):
                with self.assertRaises(ValueError):
                    AgentSession(self.review, records=history)
            with self.assertRaises(ValueError):
                AgentSession(self.review, budget=3, records=self.history)
            approve = Mock(return_value=True)
            session = AgentSession(self.review, budget=5, records=self.history, trusted=True, approve=approve)
            for name, args in (("probe", dict(probes=DIRECT)), ("impact", IMPACT)):
                with self.subTest(tool=name), self.assertRaises(ValueError):
                    session.invoke(name, args)
            approve.assert_not_called()
            self.assertEqual(session.tools()["remaining"], 1)
        extra = session.invoke("probe", dict(probes=[TARGET]))
        self.assertEqual((extra["run"], extra["remaining"]), (3, 0))
        extra["result"]["rows"].clear()
        self.assertEqual(session.invoke("result", dict(run=3))["rows"][0]["call"], TARGET)

    def test_failed_host_operation_has_no_record_or_charge(self):
        host = AgentSession(self.review, trusted=True, budget=1)
        with patch("session.measure", side_effect=OSError("unavailable")):
            with self.assertRaises(OSError):
                host.invoke("probe", dict(probes=[TARGET]))
        self.assertEqual(host.records(), [])
        restored = AgentSession(self.review, budget=1, records=host.records())
        self.assertEqual(host.tools()["remaining"], restored.tools()["remaining"])

    def test_mutable_outputs_cannot_change_host_state(self):
        history = deepcopy(self.history)
        session = AgentSession(self.review, records=history)
        history[0]["rows"].clear()
        session.tools()["runs"][0]["changed"].clear()
        session.invoke("status")["runs"][1]["changed"].clear()
        session.invoke("result", dict(run=1))["rows"].clear()
        session.records()[1]["downstream"]["rows"].clear()
        session.invoke("brief")["changed"].clear()
        self.assertEqual(session.records(), self.history)
        self.assertEqual(session.invoke("brief")["changed"], ["championship.py"])

    def test_stale_sources_block_reading_and_execution_before_approval(self):
        with TemporaryDirectory() as tmp, patch("subprocess.run", side_effect=AssertionError("unexpected worker")):
            root = copytree(CLAY, Path(tmp) / "clay")
            approve = Mock(return_value=True)
            session = AgentSession(review(root), trusted=True, records=self.history, approve=approve)
            (root / "before" / "standings.py").write_text("# changed\n", encoding="utf-8")
            for name, args in (("brief", {}), ("result", dict(run=1)), ("probe", dict(probes=DIRECT)),
                               ("impact", IMPACT)):
                with self.subTest(tool=name), self.assertRaisesRegex(ValueError, "Source changed"):
                    session.invoke(name, args)
            approve.assert_not_called()
            with self.assertRaises(ValueError):
                AgentSession(review(root), records=self.history)


if __name__ == "__main__":
    unittest.main()
