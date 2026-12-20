import unittest

import bottles
import bulletin
import runoff
import trends


class NotebookTests(unittest.TestCase):
    def test_dilution(self):
        self.assertEqual(bottles.blank_corrected([[72, 8, 2], [36, 8, 4]], 20), 124)

    def test_series_with_gaps(self):
        self.assertEqual(trends.upward_crossings(["R00015", "-", "R00020"], 200), 1)
        self.assertEqual(bulletin.headline("field", [7, None]), "7 ug/L")

    def test_dry_days(self):
        self.assertEqual(runoff.coverage_percent([10, None, 5], [5, 2, 0]), 50)
