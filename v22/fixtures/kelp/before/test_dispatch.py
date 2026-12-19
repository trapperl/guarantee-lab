import unittest

from runs import STANDING_LOADS
from slips import print_queue
from staging import load_sequence, stop_count


class DispatchTests(unittest.TestCase):
    def test_sort_stops(self):
        crates = [{"stop": 8, "tag": "BD2"}, {"stop": 2, "tag": "SZ1"}]
        self.assertEqual(load_sequence(crates), list(reversed(crates)))

    def test_one_per_stop(self):
        self.assertEqual(stop_count(STANDING_LOADS["river"]), 2)

    def test_station_slip(self):
        self.assertEqual(print_queue("station"), ["east / stop 4 / papers in GT5"])
