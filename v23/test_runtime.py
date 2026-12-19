"""Exercise tracing only on these synthetic, trusted modules."""
from pathlib import Path
import sys
import tempfile
import unittest
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "v18"))
import runner


def call(module, name, *args, **kwargs):
    return dict(import_root="src", module=module, function=name, args=list(args), kwargs=kwargs)


class RuntimeTests(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name)
        self.src = self.root / "src"
        self.src.mkdir()
        (self.src / "lib.py").write_text("def leaf(x=1): return x\n")
        self.target = call("lib", "leaf", 1)
        self.probe = call("use", "run")

    def run_source(self, source, target=None):
        (self.src / "use.py").write_text(source)
        return runner.run_traced(self.root, self.probe, self.target if target is None else target)

    def test_entry_snapshot_defaults_reexport_and_preferred_chain(self):
        (self.src / "lib.py").write_text(
            "def leaf(x, /, *rest, flag=True, **extra):\n"
            "    x.clear()\n"
            "    print('noise', flush=True)\n")
        (self.src / "api.py").write_text("from lib import leaf as public\n")
        target = call("api", "public", {"a": 1, "b": [False]}, 8, c=None)
        result = self.run_source(
            "from api import public as alias\n"
            "def via():\n"
            "    alias({'b': [False], 'a': 1}, 8, flag=True, c=None)\n"
            "def run():\n"
            "    alias({'secret': 'unreported'})\n"
            "    via()\n"
            "    via()\n"
            "    return 9\n", target)
        self.assertEqual(result["observation"], dict(kind="return", value=9))
        self.assertEqual(result["trace"], dict(status="matched", hits=3, matched=2, frames=[
            dict(path="src/use.py", function="run", line=6),
            dict(path="src/use.py", function="via", line=3),
            dict(path="src/lib.py", function="leaf", line=1)]))

    def test_strict_json_types_and_unsupported_values(self):
        target = call("lib", "leaf", x={"items": [1]})
        for value, expected in [("1", "matched"), ("True", "other_input"), ("1.0", "other_input"),
                                ("(1,)", "unknown"), ("object()", "unknown")]:
            with self.subTest(value=value):
                result = self.run_source("from lib import leaf\ndef run():\n"
                                         "    leaf({'items': [" + value + "]})\n", target)
                self.assertEqual(result["trace"]["status"], expected)
                self.assertEqual(result["observation"], dict(kind="return", value=None))
        # One unsupported input prevents making a negative claim about all entries.
        mixed = self.run_source("from lib import leaf\ndef run(): leaf(3); leaf(object())")
        self.assertEqual(mixed["trace"]["status"], "unknown")

    def test_import_side_effects_and_homonyms_are_not_downstream_calls(self):
        (self.src / "side.py").write_text("from lib import leaf\nleaf()\n")
        result = self.run_source(
            "from lib import leaf as real\n"
            "real(1)\n"
            "def leaf(x): return x\n"
            "def run():\n"
            "    import side\n"
            "    return leaf(1)\n")
        self.assertEqual(result["trace"], dict(status="not_reached", hits=0, matched=0, frames=[]))
        lazy = self.run_source("def run():\n    from lib import leaf\n    return leaf()\n")
        self.assertEqual(lazy["trace"]["status"], "matched")
        (self.src / "api.py").write_text("from lib import leaf as public\n")
        late = self.run_source("from lib import leaf\ndef run():\n    leaf()\n    import api\n",
                               call("api", "public", 1))
        self.assertEqual(late["trace"]["status"], "unknown")

    def test_missing_module_is_never_imported_for_a_trace(self):
        marker = self.root / "marker"
        (self.src / "lib.py").write_text(f"open({str(marker)!r}, 'w').close()\ndef leaf(x): pass")
        result = self.run_source("def run(): return 1")
        self.assertEqual(result["observation"], dict(kind="return", value=1))
        self.assertEqual(result["trace"]["status"], "unknown")
        self.assertFalse(marker.exists())

    def test_unverifiable_target_or_disguised_self_probe(self):
        for source, target in [
            ("from lib import leaf as run", self.target),
            ("from lib import leaf\ndef run(): return leaf()", call("lib", "leaf", y=1)),
            ("from json import loads\ndef run(): return loads('1')", call("use", "loads", "1")),
            ("def make():\n    def leaf(x): return x\n    return leaf\n"
             "leaf, other = make(), make()\ndef run(): return other(1)", call("use", "leaf", 1)),
        ]:
            with self.subTest(source=source):
                result = self.run_source(source, target)
                self.assertEqual(result["observation"], dict(kind="return", value=1))
                self.assertEqual(result["trace"]["status"], "unknown")

    def test_generator_starts_resume_and_detached_execution(self):
        (self.src / "lib.py").write_text("def leaf(x):\n    yield x\n    x += 1\n    yield x\n")
        result = self.run_source("from lib import leaf\ndef run(): yield from leaf(1)")
        self.assertEqual(result["observation"], dict(kind="return", value=[1, 2]))
        self.assertEqual(result["trace"]["status"], "matched")
        self.assertEqual(result["trace"]["hits"], 1)
        detached = self.run_source("from lib import leaf\ndef run(): return leaf(1)")
        self.assertEqual(detached["observation"], result["observation"])
        self.assertEqual(detached["trace"]["status"], "unknown")

    def test_failures_keep_observation_and_trace_separate(self):
        source = "from lib import leaf\ndef run(): leaf(1); raise KeyError('private')"
        result = self.run_source(source)
        self.assertEqual(result["observation"], dict(kind="raise", type="KeyError"))
        self.assertEqual(result["trace"]["status"], "matched")
        self.assertEqual(result["observation"], runner.run_probe(self.root, self.probe))
        stopped = self.run_source("import sys\nfrom lib import leaf\ndef run():\n"
                                  "    m = sys.monitoring\n    m.set_events(m.PROFILER_ID, 0)\n"
                                  "    return leaf(1)\n")
        self.assertEqual(stopped["trace"]["status"], "unknown")
        self.assertEqual(stopped["observation"], dict(kind="return", value=1))

    def test_replaced_function_or_defaults_never_match(self):
        for edit in ("lib.leaf = replacement", "lib.leaf.__defaults__ = (7,)",
                     "lib.leaf.__code__ = replacement.__code__"):
            with self.subTest(edit=edit):
                result = self.run_source(
                    "import lib\ndef replacement(x=1): return 7\n" + edit +
                    "\ndef run(): return lib.leaf()\n", call("lib", "leaf"))
                self.assertEqual(result["observation"], dict(kind="return", value=7))
                self.assertEqual(result["trace"]["status"], "unknown")

    def test_bounded_trace_and_worker(self):
        deep = self.run_source("from lib import leaf\ndef nested(n):\n"
                               "    return nested(n-1) if n else leaf()\n"
                               "def run(): return nested(20)\n")
        self.assertEqual(deep["trace"]["status"], "unknown")
        self.assertEqual(deep["observation"], dict(kind="return", value=1))
        with patch.object(runner, "TIMEOUT", 0.2):
            wait = self.run_source("import time\ndef run(): time.sleep(30)")
        self.assertEqual(wait["observation"], dict(kind="unknown", reason="Worker timed out"))
        self.assertEqual(wait["trace"]["status"], "unknown")
        with patch.object(runner.subprocess, "run") as spawn:
            for target in [None, {}, dict(self.target, import_root="."), dict(self.target, args=[1j])]:
                result = runner.run_traced(self.root, self.probe, target)
                self.assertEqual(result["trace"]["status"], "unknown")
                self.assertEqual(result["observation"]["kind"], "unknown")
            spawn.assert_not_called()


if __name__ == "__main__":
    unittest.main()
