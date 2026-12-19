import unittest

from cutting import cutting_list
from fabric import offcut, order_size


class FabricTests(unittest.TestCase):
    def test_round_to_stock_units(self):
        self.assertEqual(order_size(70, 1), {"units": 4, "centimetres": 100})

    def test_remnant(self):
        cuts = cutting_list(120, 2)
        self.assertEqual(offcut(120, 2, 300), 300 - sum(cuts))

    def test_short_roll(self):
        with self.assertRaises(ValueError):
            offcut(80, 3, 180)

    def test_empty_order(self):
        with self.assertRaises(ValueError):
            order_size(90, 0)
