"""Requirements may never name the Python function."""
from pathlib import Path
import sys
from tempfile import TemporaryDirectory
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "v18"))
from discover import Review
from effects import measure
from obligations import contracts


class Manuals(unittest.TestCase):
    def test_intent_terms_find_unnamed_policy(self):
        with TemporaryDirectory() as temp:
            root = Path(temp)
            for side, rule in (("before", "x > 2"), ("after", "x >= 2")):
                (root / side).mkdir()
                (root / side / "app.py").write_text(f"def choose(x): return {rule}\n")
                (root / side / "handbook.rst").write_text(
                    "Dispatch window\n---------------\nDispatch starts after the second hour.\n")
            r = Review(root / "before", root / "after", "Adjust dispatch window")
            call = dict(import_root=".", module="app", function="choose", args=[2], kwargs={})
            packet = measure(r, dict(pin=r.pin, probes=[call]), trusted=True)
            leads = contracts(r, packet)["items"][0]["leads"]
            manual = next(e for e in leads if e["match"] == "terms")
            self.assertIn("dispatch", manual["terms"])
            self.assertEqual(manual["path"], "handbook.rst")
            self.assertEqual(manual["side"], "before")
            self.assertIn("second hour", manual["text"])
