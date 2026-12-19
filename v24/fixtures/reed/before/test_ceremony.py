import unittest

import ceremony


class CeremonyTests(unittest.TestCase):
    def test_open_division(self):
        self.assertEqual(ceremony.ribbon_code(10, [6, 8, 8, 9, 10]), "AG")
        self.assertTrue(ceremony.gala_invite(10, [6, 8, 8, 9, 10]))

    def test_low_marks(self):
        self.assertFalse(ceremony.gets_certificate(6, [2, 3, 4, 5, 9], 1))
