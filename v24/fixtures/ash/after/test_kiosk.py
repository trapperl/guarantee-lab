import unittest

import kiosk


class KioskTests(unittest.TestCase):
    def test_garden(self):
        self.assertEqual(kiosk.ingredient_index("G"), ["beans", "greens", "tomato"])
        self.assertFalse(kiosk.includes_fruit("G"))

    def test_breakfast(self):
        self.assertEqual(kiosk.topping_count("S"), 2)
