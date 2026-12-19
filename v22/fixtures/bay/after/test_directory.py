import unittest

from directory import directory_lines


class DirectoryTest(unittest.TestCase):
    def test_east_wing(self):
        self.assertEqual(directory_lines(), [
            "Room 12 — Purchasing",
            "Room 14 — Timesheets",
            "Room 17 — Travel claims",
        ])
