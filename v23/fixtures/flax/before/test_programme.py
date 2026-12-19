import unittest

from credits import index_line
from programme import door_sign, playbill


class ProgrammeTests(unittest.TestCase):
    def test_index(self):
        self.assertEqual(index_line("Johanna Mae", "Wu", 4), "J. M. Wu · 4")

    def test_stage_name(self):
        listing = playbill("Return", "Alex", "Day", billing="  Lagoon  ")
        self.assertEqual(listing, "Return / Lagoon")

    def test_blank_billing(self):
        self.assertEqual(playbill("A", "Kit", "Tan", billing=" "), "A / K. Tan")

    def test_sign(self):
        self.assertEqual(door_sign("Ida", "Chan"), "I. CHAN")
