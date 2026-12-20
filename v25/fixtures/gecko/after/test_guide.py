import unittest

from messages import pickup_message
from registry import station_id
from tickets import day_extension
from transfers import bus_family


class GuideTest(unittest.TestCase):
    def test_main_platform(self):
        self.assertEqual(station_id("library-04"), "library")

    def test_early_service(self):
        self.assertEqual(pickup_message("L1", "city", 2, "screen"), "L1 to Park")
        self.assertEqual(bus_family("F4", "city", 1), "waterfront")

    def test_evening_ticket(self):
        self.assertEqual(day_extension("L2", "city", 11), 100)
