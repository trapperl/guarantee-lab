import unittest

from catalog import aisle_counts
from shelves import read_shelf


class StockroomTests(unittest.TestCase):
    def test_bay_number(self):
        self.assertEqual(read_shelf("HA-004"), {"aisle": "HA", "bay": 4})

    def test_stock_grouping(self):
        self.assertEqual(aisle_counts(), {"BX": 2, "CH": 1})
