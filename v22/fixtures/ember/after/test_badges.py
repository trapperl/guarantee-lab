import unittest

from badges import badge_style
from swatches import parse_palette


class ThemeTests(unittest.TestCase):
    def test_field_spacing(self):
        self.assertEqual(parse_palette(" ink = blue ; "), {"ink": "blue"})

    def test_host(self):
        self.assertEqual(badge_style("host"), {"color": "white", "background": "darkgreen"})
