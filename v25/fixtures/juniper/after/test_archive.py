import unittest

import booklet
import contact_sheet
import player


class ArchiveTests(unittest.TestCase):
    def test_first_count_in(self):
        self.assertTrue(booklet.has_count_in(1))
        self.assertEqual(booklet.cue_label(1, "music"), "00:02.00")

    def test_pad_clips_at_origin(self):
        self.assertEqual(player.sector_address(1, 3), 0)
        self.assertEqual(player.elapsed(1, 3), "0:00")

    def test_first_thumbnail(self):
        self.assertEqual(contact_sheet.sheet_number("A", 1, False), 1)
        self.assertEqual(contact_sheet.coordinates("A", 1, False), [0, 90])
