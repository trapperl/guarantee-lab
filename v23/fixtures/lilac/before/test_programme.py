import unittest

from lettering import index_line
from programme import card_title, listing


class ProgrammeTests(unittest.TestCase):
    def test_preserve_distributor_case(self):
        self.assertEqual(card_title("sky", "  sKy  "), "sKy")

    def test_blank_artwork(self):
        self.assertEqual(card_title("north  gate", " "), "North Gate")

    def test_listing(self):
        self.assertEqual(listing("BLUE room", 3), "Blue Room — Screen 3")

    def test_index(self):
        self.assertEqual(index_line("short wave", 1997), "Short Wave (1997)")
