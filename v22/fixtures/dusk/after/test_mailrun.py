import unittest

from mailrun import notice_batch


class MailRun(unittest.TestCase):
    def setUp(self):
        self.rows = [{"contact": "V-24", "expires": "2026-05-01"}]

    def test_upcoming(self):
        self.assertEqual(notice_batch(self.rows, "2026-04-28"),
                         [{"to": "V-24", "template": "upcoming"}])

    def test_expired(self):
        self.assertEqual(notice_batch(self.rows, "2026-05-02"), [])
