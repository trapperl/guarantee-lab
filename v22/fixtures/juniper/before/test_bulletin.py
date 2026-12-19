import unittest

from bulletin import weekly_bulletin
from pickups import pickup_date


class CollectionTests(unittest.TestCase):
    def test_midweek(self):
        self.assertEqual(pickup_date("2025-04-16"), "2025-04-22")

    def test_year_end(self):
        self.assertEqual(pickup_date("2023-12-31"), "2024-01-02")

    def test_weekly_run(self):
        notice = weekly_bulletin(2025, 16)
        self.assertEqual(notice["collection"], "2025-04-15")
        self.assertEqual(notice["route"], 2)
        self.assertIn("finishing", notice["crews"])
