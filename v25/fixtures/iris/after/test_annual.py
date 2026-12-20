import unittest

import archive
import margins
import prints


class AnnualTests(unittest.TestCase):
    def test_opening_pages(self):
        self.assertEqual(margins.running_head("spring", 1, "desk"), "G. F. Wood")
        self.assertEqual(margins.running_head("spring", 2, "desk"), "IRIS")

    def test_archived_translation(self):
        self.assertEqual(archive.acknowledgement("1.b", True), "Translated by S. Ali")
        self.assertFalse(archive.translation_flag("1.a"))

    def test_plate_pair(self):
        self.assertEqual(prints.colophon(1, "verso"), "Plate 2 / L. Lo")
        self.assertTrue(prints.joint_credit(1))
