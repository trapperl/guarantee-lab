import unittest

from subtitles import available_locales, track_key


class SubtitleTest(unittest.TestCase):
    def test_duplicate_locales(self):
        self.assertEqual(track_key("part.2.FR_ca.vtt"), "part.2/fr-ca")
        self.assertEqual(available_locales(["a.fr_CA.vtt", "b.FR_ca.vtt"]), ["fr-ca"])
