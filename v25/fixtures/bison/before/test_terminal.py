import unittest

from clearance import seal_review
from depot import storage_blocks
from invoices import bonded_rent
from operations import generator_shifts


class GateTest(unittest.TestCase):
    def test_free_time(self):
        self.assertEqual(storage_blocks(480, "dry"), 0)

    def test_tariff_day(self):
        self.assertEqual(bonded_rent("rail", 1, "lunch", False), 3200)
        self.assertEqual(generator_shifts("quay", 2, "lunch", False), 6)

    def test_filed_papers(self):
        self.assertEqual(seal_review("barge", 4, "swing", True), "electronic")
