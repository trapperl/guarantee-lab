import unittest

import estimate
import hanging
import press
import proof


class ShopTests(unittest.TestCase):
    def test_upright_card(self):
        self.assertEqual(press.card_stop("front", 1), 64)
        self.assertEqual(proof.overlay("S-VS", "art"), [0, 0, 101, 144])

    def test_folio(self):
        self.assertEqual(hanging.rail_length("long"), 263)
        self.assertEqual(estimate.tape_rolls("L-VR", 7), 2)
