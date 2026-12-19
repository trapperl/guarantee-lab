import unittest

from shelf import bin_card


class CardTests(unittest.TestCase):
    def test_card_identifies_item(self):
        card = bin_card("oats", bagged=False)
        self.assertIn("oats", card.casefold())
