import unittest

from duty import issue_next


class Assignments(unittest.TestCase):
    def test_urgent_job_first(self):
        rows = [
            {"number": "M8", "room": 102, "priority": 1},
            {"number": "M9", "room": 210, "priority": 3},
        ]
        self.assertEqual(issue_next(rows, "Ali")["work_order"], "M9")

    def test_no_open_tickets(self):
        rows = [{"number": "M8", "room": 102, "priority": 1, "closed": True}]
        self.assertIsNone(issue_next(rows, "Ali"))
