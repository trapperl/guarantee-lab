import unittest

from tabular import fields


class ExportTests(unittest.TestCase):
    def test_windows_line_end(self):
        self.assertEqual(fields("tape\tD3\t4\r\n"), ["tape", "D3", "4"])

    def test_single_field(self):
        self.assertEqual(fields("ruler"), ["ruler"])
