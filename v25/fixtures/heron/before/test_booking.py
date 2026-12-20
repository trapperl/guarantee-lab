import unittest

from account import member_level
from activities import bike_hours
from mailers import dining_package
from rewards import stay_points


class StayTest(unittest.TestCase):
    def test_double_points(self):
        self.assertEqual(stay_points(8500, 2, True), 340)

    def test_week_over_midnight(self):
        self.assertEqual(member_level("hill", 4, 4, "direct"), "gold")
        self.assertEqual(dining_package("park", 6, 0, "club"), "breakfast")

    def test_rental(self):
        self.assertEqual(bike_hours("lake", 2, 3, "direct"), 1)
        self.assertEqual(bike_hours("lake", 2, 3, "agent"), 0)
