import unittest

import schedule


class BookingTests(unittest.TestCase):
    def test_billing_unit(self):
        credits = schedule.studio_cost(47, 8)
        self.assertGreater(credits, 0)
        self.assertEqual(credits % 8, 0)
