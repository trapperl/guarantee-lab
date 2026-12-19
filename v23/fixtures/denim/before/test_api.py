import unittest

from assets import file_name


class AssetTests(unittest.TestCase):
    def test_png_extension(self):
        name = file_name("Cloud Sketch.png")
        self.assertTrue(name.endswith(".png"))
