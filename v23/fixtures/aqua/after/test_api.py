import unittest

import checkout


class PostageTests(unittest.TestCase):
    def test_parcel_price(self):
        cents = checkout.quote_postage(480)
        self.assertIsInstance(cents, int)
        self.assertGreater(cents, 0)
