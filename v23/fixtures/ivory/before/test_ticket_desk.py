import unittest

import pier_fees
import ticket_desk


class TicketTests(unittest.TestCase):
    def test_pedestrian(self):
        self.assertEqual(ticket_desk.quote("single"), 5)

    def test_two_crossings(self):
        self.assertEqual(ticket_desk.return_fare("standard"), 14)

    def test_day_ticket_carries_one_cycle(self):
        self.assertEqual(ticket_desk.quote("day", "standard"), ticket_desk.quote("day"))

    def test_party(self):
        self.assertEqual(pier_fees.cycle_group(["standard", "none", "standard"]), 4)

    def test_bad_product(self):
        with self.assertRaises(ValueError):
            ticket_desk.quote("month")
