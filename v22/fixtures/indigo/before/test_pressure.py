import unittest

from archive import daily_range
from display import panel_rows
from pressure import parse_sample


class LoggerTests(unittest.TestCase):
    def test_zero_pad(self):
        self.assertEqual(parse_sample("0058"), 58)

    def test_bad_width(self):
        with self.assertRaises(ValueError):
            parse_sample("234")

    def test_display(self):
        lines = ["G2,1009\n", "G4,7?10", "missing"]
        self.assertEqual(panel_rows(lines), ["G2  100.9 kPa"])

    def test_daily_range(self):
        self.assertEqual(daily_range([994, 1010, 997]), 16)
