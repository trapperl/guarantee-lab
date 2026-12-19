import unittest

from logbook import chart_label, drift_arrow, wind_group


class WindTest(unittest.TestCase):
    def test_cardinal_wind(self):
        self.assertEqual(chart_label(270), "W")
        self.assertEqual(wind_group("headland", 6), "N/NE")
        self.assertEqual(drift_arrow("pier", {"knots": 3, "from": 90}), "W")
