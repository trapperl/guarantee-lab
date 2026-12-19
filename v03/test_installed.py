"""Offline subprocess tests for the CPython and Pillow adapters."""
import importlib.util
import json
from pathlib import Path
import subprocess
import sys
import unittest


SCRIPT = Path(__file__).resolve().with_name("installed.py")


class InstalledTests(unittest.TestCase):
    def invoke(self, adapter, data, *, error=False, no_site=False):
        cmd = [sys.executable, "-I", "-B"]
        if no_site:
            cmd.append("-S")
        cmd.append(str(SCRIPT))
        if adapter is not None:
            cmd.append(adapter)
        source = data if isinstance(data, str) else json.dumps(data)
        run = subprocess.run(cmd, input=source, capture_output=True, text=True,
                             cwd=SCRIPT.parent, timeout=30)
        self.assertEqual(run.returncode, 2 if error else 0, run.stderr or run.stdout[:300])
        self.assertEqual(run.stderr, "")
        report = json.loads(run.stdout)
        if error:
            self.assertEqual(set(report), {"error"})
            self.assertTrue(report["error"])
        else:
            self.assertEqual(set(report), {"values", "runtime", "library"})
            self.assertRegex(report["runtime"], r"^CPython [0-9]+\.[0-9]+\.[0-9]+")
            self.assertTrue(all(type(n) is int for n in report["values"]))
        return report

    def test_empty_prefix_all_pairs(self):
        report = self.invoke("empty-prefix", {"indices": list(range(65536))})
        self.assertEqual(report["library"], "str.startswith")
        self.assertEqual(report["values"], [int(a <= b) for a in range(256)
                                            for b in range(256)])

    def test_signature_all_in_scope(self):
        inputs = [n * 256 + flag for n in range(3, 256) for flag in (0, 1)]
        report = self.invoke("utf8-signature", {"indices": inputs}, no_site=True)
        self.assertIn("utf-8-sig", report["library"])
        self.assertEqual(report["values"], [0, 3] * 253)

    @unittest.skipUnless(importlib.util.find_spec("PIL"), "Pillow is optional")
    def test_transparency_all_in_scope(self):
        indices = [256, 257] + list(range(255 * 256, 65536))
        report = self.invoke("png-transparency", {"indices": indices})
        self.assertTrue(report["library"].startswith("Pillow "))
        self.assertEqual(report["values"], [0, 255] + list(range(256)))

    def test_missing_dependency(self):
        report = self.invoke("png-transparency", {"indices": [257]}, no_site=True, error=True)
        self.assertIn("unavailable", report["error"])

    def test_domain_errors_never_return_partial_lists(self):
        self.invoke("utf8-signature", {"indices": [2 * 256]}, error=True)
        self.invoke("utf8-signature", {"indices": [768, 769, 770]}, error=True)
        if importlib.util.find_spec("PIL"):
            for i in (0, 258, 512):
                with self.subTest(i=i):
                    report = self.invoke("png-transparency", {"indices": [i]}, error=True)
                    self.assertIn("outside", report["error"])

    def test_noncontiguous_inputs_and_order(self):
        report = self.invoke("empty-prefix", {"indices": [1, 256, 257, 512, 65535]})
        self.assertEqual(report["values"], [1, 0, 1, 0, 1])

    def test_invalid_id_and_shape(self):
        for name in (None, "unknown"):
            self.invoke(name, {"indices": [0]}, error=True)
        for req in ("{", "[]", '{"indices":[1],"indices":[2]}', {}, {"indices": 1},
                    {"indices": [0], "answer": 12}, {"indices": []}):
            with self.subTest(req=req):
                self.invoke("empty-prefix", req, error=True)
        for invalid in ([True], [-1], [65536], [0.0], ["1"], [None], [1, 1], [4, 2]):
            with self.subTest(indices=invalid):
                self.invoke("empty-prefix", {"indices": invalid}, error=True)


if __name__ == "__main__":
    unittest.main()
