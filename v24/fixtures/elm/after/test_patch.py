import unittest

import patch


class PatchTests(unittest.TestCase):
    def test_house_rig(self):
        self.assertEqual(patch.addresses(["W1", "B4"], "house"), [1, 5])
        self.assertEqual(patch.house_capacity(["W1", "B4"]), 500)

    def test_manual_desk(self):
        self.assertEqual(patch.bank_count(["B4"], "tour"), 2)
