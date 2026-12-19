"""Follow a measured boundary change through small, independent Python checkouts."""
from copy import deepcopy
import json
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest
from unittest.mock import patch

TOOLS = Path(__file__).resolve().parents[1] / "v18"
sys.path.insert(0, str(TOOLS))
from contracts import assess_contracts
from discover import Review, digest
from effects import measure
from impact import impact, impact_request, plan_impact


def call(module, function, *args, **kwargs):
    return dict(import_root="src", module="depot." + module, function=function,
                args=list(args), kwargs=kwargs)


class ImpactTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        directory = tempfile.TemporaryDirectory()
        cls.addClassCleanup(directory.cleanup)
        cls.home = Path(directory.name)
        cls.marker = cls.home / "imported"
        cls.roots = [cls.home / side for side in ("before", "after")]
        for root, op, reroute in zip(cls.roots, ("<=", "<"), ("allowed(n)", "False")):
            package = root / "src/depot"
            package.mkdir(parents=True)
            (package / "__init__.py").write_text(f"open({str(cls.marker)!r}, 'w').close()\n")
            (package / "policy.py").write_text(
                "def accept(n, *, limit=1):\n"
                "    if n < 0: " + ("raise ValueError" if op == "<=" else "return False") + "\n"
                f"    return n {op} limit\n")
            (package / "alternate.py").write_text("def accept(n): return True\n")
            (package / "routes.py").write_text(
                "from .policy import accept as allowed\n"
                "from . import alternate\n"
                "def label(n):\n"
                "    return 'send' if allowed(n=n, limit=1) else 'hold'\n"
                "def mask(n):\n"
                "    allowed(n)\n"
                "    return 'queued'\n"
                "def unrelated(n): return alternate.accept(n)\n"
                f"def reroute(n): return {reroute}\n"
                "def batch(ns): return [allowed(n) for n in ns]\n"
                "def unsupported(n): return {allowed(n)}\n")
            (package / "dispatch.py").write_text(
                "from .routes import label\n"
                "def report(n): return {'action': label(n)}\n")
            (root / "test_dispatch.py").write_text(
                "from depot.dispatch import report\n"
                "assert report(1) == {'action': 'send'}\n"
                "assert report(compute())\n")
        cls.review = Review(*cls.roots, "Hold shipments at the limit")
        cls.target = call("policy", "accept", 1)
        cls.entry = call("dispatch", "report", 1)
        cls.probes = [cls.target, call("policy", "accept", 0), call("policy", "accept", -1),
                      call("missing", "accept", 1)]
        cls.packet = measure(cls.review, dict(pin=cls.review.pin, probes=cls.probes), trusted=True)
        cls.marker.unlink()

    def setUp(self):
        self.addCleanup(self.marker.unlink, missing_ok=True)

    def test_static_paths_and_literal_examples_do_not_import(self):
        packet = deepcopy(self.packet)
        with patch("subprocess.run", side_effect=AssertionError("unexpected worker")):
            plan = plan_impact(self.review, packet)
            again = plan_impact(self.review, packet)
            shallow = plan_impact(self.review, packet, depth=1)
            short = plan_impact(self.review, packet, limit=1)
        self.assertFalse(self.marker.exists())
        self.assertEqual(packet, self.packet)
        self.assertEqual(plan, json.loads(json.dumps(again)))
        self.assertEqual(plan["pin"], self.review.pin)
        self.assertEqual(plan["measurement"], packet["measurement"])
        self.assertEqual(plan["probe"], 1)
        self.assertEqual(plan["target"], self.target)
        self.assertIs(plan["releaseAuthorized"], False)
        paths = {(p["entry"]["module"], p["entry"]["function"], len(p["edges"]))
                 for p in plan["paths"]}
        self.assertIn(("depot.routes", "label", 1), paths)
        self.assertIn(("depot.dispatch", "report", 2), paths)
        self.assertNotIn(("depot.routes", "unrelated", 1), paths)
        self.assertEqual([p["side"] for p in plan["paths"] if p["entry"]["function"] == "reroute"],
                         ["before"])
        for path in plan["paths"]:
            entry = path["entry"]
            caller = entry["module"] + "." + entry["function"]
            for edge in path["edges"]:
                self.assertEqual(edge["side"], path["side"])
                self.assertEqual(edge["caller"], caller)
                source = self.review.excerpt(edge["side"], edge["path"], edge["start"], edge["end"])
                self.assertEqual(edge["text"], "\n".join(source["lines"]))
                caller = edge["callee"]
            self.assertEqual(caller, "depot.policy.accept")
        self.assertTrue(shallow["paths"])
        self.assertTrue(all(len(p["edges"]) == 1 for p in shallow["paths"]))
        self.assertEqual(len(short["paths"]), 1)
        self.assertTrue(short["truncated"])
        examples = [item for item in plan["examples"] if item["call"]["function"] == "report"]
        self.assertTrue(examples)
        for item in examples:
            self.assertEqual(item["match"], "name-only")
            self.assertEqual(item["call"], self.entry)
            source = self.review.excerpt(**item["source"])
            self.assertIn("report(1)", "\n".join(source["lines"]))

    def test_only_verified_changed_probes_are_eligible(self):
        self.assertEqual(self.packet["required"], [1, 3])
        self.assertEqual(plan_impact(self.review, self.packet, 3)["probe"], 3)
        for number in (True, 1.0, "1", -1, 0, 2, 4, 5):
            with self.subTest(number=number), self.assertRaises(ValueError):
                plan_impact(self.review, self.packet, number)
            with self.subTest(number=number), self.assertRaises(ValueError):
                impact_request(self.review, self.packet, number, [self.entry])
        for key in ("depth", "limit"):
            for value in (True, 0, 1000, "2", 1.0):
                with self.subTest(key=key, value=value), self.assertRaises(ValueError):
                    plan_impact(self.review, self.packet, **{key: value})
        dry = measure(self.review, dict(pin=self.review.pin, probes=self.probes))
        modified = deepcopy(self.packet)
        modified["rows"][0]["before"]["value"] = False
        request = impact_request(self.review, self.packet, 1, [self.entry])
        for invalid in (dry, modified, dict(self.packet, required=[2]), dict(self.packet, pin="stale")):
            with self.subTest(packet=invalid), self.assertRaises(ValueError):
                plan_impact(self.review, invalid)
            with self.subTest(packet=invalid), self.assertRaises(ValueError):
                impact(self.review, invalid, request, trusted=True)
        self.assertFalse(self.marker.exists())

    def test_validation_and_request_creation_never_execute_code(self):
        probes = [deepcopy(self.entry)]
        with patch("subprocess.run", side_effect=AssertionError("unexpected worker")):
            request = impact_request(self.review, self.packet, 1, probes)
            self.assertEqual(request, dict(pin=self.review.pin, measurement=self.packet["measurement"],
                                           probe=1, probes=probes))
            probes[0]["args"][0] = 9
            self.assertEqual(request["probes"], [self.entry])
            result = impact(self.review, self.packet, request)
        self.assertEqual(result["status"], "not_executed")
        self.assertEqual(result["rows"], [])
        self.assertEqual(result["downstream"]["status"], "not_executed")
        self.assertEqual(result["downstream"]["rows"], [])
        self.assertIs(result["releaseAuthorized"], False)
        self.assertFalse(self.marker.exists())

    def test_invalid_requests_cannot_enable_execution(self):
        request = impact_request(self.review, self.packet, 1, [self.entry])
        seven = [call("dispatch", "report", i) for i in range(7)]
        invalid = [[], seven, [self.entry, self.entry], [self.target], [dict(self.target, args=[0])],
                   [dict(self.entry, import_root=".")], [dict(self.entry, function="_private")],
                   [dict(self.entry, trusted=True)], [dict(self.entry, args=[object()])]]
        with patch("subprocess.run", side_effect=AssertionError("unexpected worker")):
            for probes in invalid:
                with self.subTest(probes=probes), self.assertRaises(ValueError):
                    impact_request(self.review, self.packet, 1, probes)
                with self.subTest(probes=probes), self.assertRaises(ValueError):
                    impact(self.review, self.packet, dict(request, probes=probes), trusted=True)
            for edit in (dict(pin="stale"), dict(measurement="stale"), dict(probe=True),
                         dict(probe=2), dict(trusted=True), dict(releaseAuthorized=True)):
                with self.subTest(edit=edit), self.assertRaises(ValueError):
                    impact(self.review, self.packet, dict(request, **edit), trusted=True)
            for trust in (1, "yes", None):
                with self.subTest(trust=trust), self.assertRaises(ValueError):
                    impact(self.review, self.packet, request, trusted=trust)
        self.assertFalse(self.marker.exists())

    def test_source_and_intent_drift_are_rejected_before_import(self):
        request = impact_request(self.review, self.packet, 1, [self.entry])
        other = Review(*self.roots, "Keep the prior limit")
        with self.assertRaises(ValueError):
            impact(other, self.packet, request, trusted=True)
        source = self.roots[1] / "src/depot/dispatch.py"
        self.addCleanup(source.write_bytes, source.read_bytes())
        source.write_text("def report(n): return None\n")
        with self.assertRaises(ValueError):
            plan_impact(self.review, self.packet)
        with self.assertRaises(ValueError):
            impact(self.review, self.packet, request, trusted=True)
        self.assertFalse(self.marker.exists())

    def test_source_drift_during_tracing_invalidates_plain_measurements(self):
        request = impact_request(self.review, self.packet, 1, [call("routes", "mask", 1)])
        extra = self.roots[0] / "guide.md"
        self.addCleanup(extra.unlink, missing_ok=True)

        def changed_source(root, call, target):
            extra.write_text("New guidance for callers.\n")
            return dict(observation=dict(kind="return", value="queued"),
                        trace=dict(status="not_reached", hits=0, matched=0, frames=[]))

        with patch("impact.run_traced", side_effect=changed_source), self.assertRaises(ValueError):
            impact(self.review, self.packet, request, trusted=True)
        self.assertTrue(extra.exists())

    def test_traces_distinguish_boundary_calls_from_other_causes(self):
        callers = [self.entry, call("routes", "mask", 1), call("routes", "label", True),
                   call("routes", "unrelated", 1), call("routes", "reroute", 1),
                   call("routes", "unsupported", 1)]
        request = impact_request(self.review, self.packet, 1, callers)
        original = deepcopy(request)
        result = impact(self.review, self.packet, request, trusted=True)
        self.assertEqual(request, original)
        self.assertTrue(self.marker.exists())
        self.assertEqual(result["status"], "measured")
        self.assertEqual(result["measurement"], self.packet["measurement"])
        self.assertEqual(result["fingerprint"], digest({k: v for k, v in result.items() if k != "fingerprint"}))
        self.assertIs(result["releaseAuthorized"], False)
        rows = result["rows"]
        self.assertEqual([row["probe"] for row in rows], list(range(1, 7)))
        self.assertEqual([row["relation"] for row in rows],
                         ["matched_changed", "matched_same", "other_input",
                          "not_reached", "route_changed", "unknown"])
        for side in ("before", "after"):
            matched, masked, other, unrelated, rerouted, _ = (row[side] for row in rows)
            self.assertEqual((matched["status"], matched["hits"], matched["matched"]), ("matched", 1, 1))
            self.assertEqual(masked["status"], "matched")
            self.assertEqual((other["status"], other["hits"], other["matched"]), ("other_input", 1, 0))
            self.assertEqual((unrelated["status"], unrelated["hits"]), ("not_reached", 0))
            self.assertEqual(rerouted["status"], "matched" if side == "before" else "not_reached")
            frames = matched["frames"]
            self.assertEqual([frame["function"] for frame in frames], ["report", "label", "accept"])
            for frame in frames:
                self.review.excerpt(side, frame["path"], frame["line"], frame["line"])
        downstream = result["downstream"]
        self.assertEqual([r["call"] for r in downstream["rows"]], callers)
        self.assertEqual([r["comparison"] for r in downstream["rows"]],
                         ["changed", "same", "changed", "same", "changed", "unknown"])
        self.assertEqual(downstream["required"], [1, 3, 5])
        first = downstream["rows"][0]
        self.assertEqual(first["before"], dict(kind="return", value={"action": "send"}))
        self.assertEqual(first["after"], dict(kind="return", value={"action": "hold"}))

    def test_a_later_hit_can_match_even_if_the_first_misses(self):
        request = impact_request(self.review, self.packet, 1, [call("routes", "batch", [0, 1, 2])])
        row, = impact(self.review, self.packet, request, trusted=True)["rows"]
        self.assertEqual(row["relation"], "matched_changed")
        for side in ("before", "after"):
            trace = row[side]
            self.assertEqual((trace["hits"], trace["matched"]), (3, 1))

    def test_changed_observations_or_inconsistent_traces_are_unknown(self):
        request = impact_request(self.review, self.packet, 1, [call("routes", "mask", 1)])
        matched = dict(status="matched", hits=1, matched=1, frames=[])
        skipped = dict(status="not_reached", hits=0, matched=0, frames=[])
        observed = dict(kind="return", value="queued")
        changed = dict(observation=dict(kind="return", value="instrumented"), trace=matched)
        # Before, both traces change the result. After, the result agrees but the route varies.
        traces = [changed, changed, dict(observation=observed, trace=matched),
                  dict(observation=observed, trace=skipped)]
        with patch("impact.run_traced", side_effect=traces) as trace:
            result = impact(self.review, self.packet, request, trusted=True)
        self.assertEqual(trace.call_count, 4)
        row, = result["rows"]
        self.assertEqual(row["relation"], "unknown")
        for side in ("before", "after"):
            self.assertEqual(row[side]["status"], "unknown")
            self.assertEqual(result["downstream"]["rows"][0][side], observed)

    def test_prior_exception_and_downstream_contract_assessment(self):
        caller = call("routes", "label", -1)
        request = impact_request(self.review, self.packet, 3, [caller])
        result = impact(self.review, self.packet, request, trusted=True)
        self.assertEqual(result["rows"][0]["relation"], "matched_changed")
        downstream = result["downstream"]
        self.assertEqual(downstream, measure(self.review, dict(pin=self.review.pin, probes=[caller]), trusted=True))
        self.assertEqual(downstream["rows"][0]["comparison"], "changed_from_exception")
        self.assertEqual(downstream["rows"][0]["before"], dict(kind="raise", type="ValueError"))
        self.marker.unlink()

        def view(label, side, reason):
            evidence = dict(side=side, path="src/depot/policy.py", start=1, end=3)
            return dict(label=label, reason=reason, evidence=[evidence])

        decision = dict(probe=1,
                        documentation=view("silent", "before", "No negative example in the function."),
                        goal=view("unclear", "after", "The stated goal covers the limit."),
                        compatibility=view("break", "before", "Negative inputs used to raise."))
        response = dict(measurement=downstream["measurement"], decisions=[decision])
        report = assess_contracts(self.review, downstream, response)
        self.assertTrue(report["needs_review"])
        self.assertIs(report["releaseAuthorized"], False)
        self.assertFalse(self.marker.exists())

    def test_cli_defaults_to_validation_and_rejects_duplicate_fields(self):
        def cli(*args, error=False):
            command = [sys.executable, "-B", TOOLS / "investigate.py", *self.roots,
                       "--intent", self.review.intent, *args]
            result = subprocess.run(command, capture_output=True, text=True)
            self.assertEqual(result.returncode, 2 if error else 0, result.stderr)
            self.assertNotIn("Traceback", result.stderr)
            if not error:
                return json.loads(result.stdout)

        packet = self.home / "packet.json"
        packet.write_text(json.dumps(self.packet))
        path = self.home / "request.json"
        request = impact_request(self.review, self.packet, 1, [self.entry])
        path.write_text(json.dumps(request))
        self.assertEqual(cli("trace-callers", packet, "--probe", "1"), plan_impact(self.review, self.packet))
        cli("trace-callers", packet, "--probe", "2", error=True)
        self.assertEqual(cli("impact", packet, path), impact(self.review, self.packet, request))
        path.write_text('{"probe":2,' + json.dumps(request)[1:])
        cli("impact", packet, path, "--trust-code", error=True)
        self.assertFalse(self.marker.exists())
        path.write_text(json.dumps(request))
        result = cli("impact", packet, path, "--trust-code")
        self.assertEqual(result["rows"][0]["relation"], "matched_changed")
        self.assertTrue(self.marker.exists())


if __name__ == "__main__":
    unittest.main()
