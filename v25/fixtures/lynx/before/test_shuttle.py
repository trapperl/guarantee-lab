import unittest

from boards import lobby_clock
from planner import journey_minutes
from reservations import evening_flight
from staffing import hall_team


class ShuttleTest(unittest.TestCase):
    def test_rush_hour_express(self):
        self.assertEqual(journey_minutes("central", True, True), 41)
        self.assertEqual(lobby_clock("museum", 3, 1), 465)

    def test_flight_connection(self):
        self.assertTrue(evening_flight("square", 10, 3))
        self.assertFalse(evening_flight("square", 17, 3))

    def test_sunday_staff(self):
        self.assertEqual(hall_team("museum", 5, 6), "relief")
