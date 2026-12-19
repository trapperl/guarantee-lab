import unittest

from cues import chapter_boundary, subtitle_range


class CueTest(unittest.TestCase):
    def test_film_alignment(self):
        self.assertEqual(chapter_boundary(2, 3, "film"), 120)
        self.assertEqual(subtitle_range(250, 500, "film"), [6, 17])
