import unittest

from archive import is_clipped, line_offset, peak_fraction


class ArchiveTest(unittest.TestCase):
    def test_isolated_line(self):
        scan = {"sweep": "forward", "totals": [2, 3, 9, 10]}
        self.assertEqual(peak_fraction(scan), 0.75)
        self.assertTrue(is_clipped(scan, 6))
        self.assertEqual(line_offset(scan, 0), 1)
