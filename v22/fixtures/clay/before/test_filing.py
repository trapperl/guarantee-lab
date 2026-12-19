import unittest

from filing import filing_folder


class FilingTest(unittest.TestCase):
    def test_march(self):
        self.assertEqual(filing_folder({"period": "2025-03"}), "payroll/2025-03-01")

    def test_return_incomplete_row(self):
        self.assertIsNone(filing_folder({"period": "2025-3"}))
