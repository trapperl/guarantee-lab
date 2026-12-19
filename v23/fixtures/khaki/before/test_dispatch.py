import unittest

from dispatch import fits_letter_limit, postage_cents
from packing import carton_grams


class DispatchTests(unittest.TestCase):
    def test_boundary_includes_paper(self):
        self.assertEqual(postage_cents(88), 95)
        self.assertEqual(postage_cents(89), 130)

    def test_board_limit(self):
        self.assertTrue(fits_letter_limit(445, "board"))
        self.assertFalse(fits_letter_limit(446, "board"))

    def test_carton(self):
        self.assertEqual(carton_grams("paper", 50), 600)

    def test_negative_weight(self):
        with self.assertRaises(ValueError):
            postage_cents(-2, "padded")
