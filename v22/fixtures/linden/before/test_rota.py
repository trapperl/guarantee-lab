import unittest

from programme import SATURDAY, teaching_minutes
from reception import weekend_sheet
from rooms import can_follow


class StudioTests(unittest.TestCase):
    def test_short_reset(self):
        self.assertFalse(can_follow(780, 785))

    def test_lunch_break(self):
        self.assertTrue(can_follow(720, 780))

    def test_sunday(self):
        self.assertEqual(weekend_sheet("Sun"), ["11:00 tour", "12:30 rehearsal"])

    def test_billable_time(self):
        self.assertEqual(teaching_minutes(SATURDAY), 150)
