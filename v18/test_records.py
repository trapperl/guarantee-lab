"""The public historical replay never imports a snapshot by default."""
import io
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

import investigate
import replay


class RecordTests(unittest.TestCase):
    def test_offline(self):
        with patch.object(investigate, "run_probe") as run:
            result = replay.replay()
            run.assert_not_called()
        cases = result["cases"]
        self.assertFalse(result["releaseAuthorized"])
        for key, n in {"river": 1, "forest": 1, "cloud": 4, "lake": 0}.items():
            self.assertEqual(len(cases[key]["restored_prior_returns"]), n)
            self.assertGreater(cases[key]["outside_diff"], 0)
            self.assertEqual(cases[key]["unchanged"], 2)
        self.assertEqual(sum(x["probes"] for x in cases.values()), 20)
        self.assertEqual(sum(x["unknown"] for x in cases.values()), 0)

    def test_stale_reports(self):
        for defect in ("pin", "comparison", "return"):
            data = replay.inputs()
            item = data["observations"]["river"]
            if defect == "pin":
                data["plans"]["river"]["pin"] = "wrong"
            elif defect == "comparison":
                item["observations"][0]["comparison"] = "same"
            else:
                item["observations"][0]["fix"]["value"] = True
            with self.assertRaises(ValueError):
                replay.case_report(data, "river")

    def test_reject_download_drift(self):
        with tempfile.TemporaryDirectory() as tmp, patch.object(
                replay, "urlopen", return_value=io.BytesIO(b"unexpected")):
            with self.assertRaisesRegex(ValueError, "Download mismatch"):
                replay.fetch(Path(tmp), replay.inputs())
            self.assertFalse(list(Path(tmp).iterdir()))

    def test_seat_demo(self):
        root = replay.HERE.parent / "demo"
        review = investigate.Review(root / "before", root / "after", "Simplify seat allocation")
        output = investigate.investigate(review, investigate.read(root / "plan.json"), trusted=True)
        self.assertEqual([r["comparison"] for r in output["observations"]], ["changed", "same", "same"])
        self.assertEqual(output["observations"][0]["after"]["value"], 0)


if __name__ == "__main__":
    unittest.main()
