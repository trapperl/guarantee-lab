import unittest

from checkout import order_summary, renewal_price
from van import route_fee, shared_stop


class SubscriptionTests(unittest.TestCase):
    def test_return_credit(self):
        self.assertEqual(renewal_price(1), 2175)

    def test_collection(self):
        order = order_summary(1, "collect")
        self.assertEqual(order["total"], order["produce"] + order["handling"])

    def test_neighbours(self):
        self.assertEqual(shared_stop(1, 2), 213)

    def test_empty_van(self):
        with self.assertRaises(ValueError):
            route_fee(0)
