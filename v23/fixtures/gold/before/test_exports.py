import unittest

from accession import catalogue_link, shelf_mark
from exports import contact_sheet, image_pair


class ExportTests(unittest.TestCase):
    def test_large_item_number(self):
        self.assertEqual(shelf_mark(" ab/105712 "), "AB-105712")

    def test_non_numeric_item(self):
        with self.assertRaises(ValueError):
            shelf_mark("rs/42b")

    def test_contact_sheet(self):
        self.assertEqual(contact_sheet("ms/12010"), "MS-12010_sheet.pdf")

    def test_catalogue_and_image_share_id(self):
        identifier = catalogue_link("Ac/19").split("/")[-1]
        files = image_pair("Ac/19", "Back")
        self.assertEqual(files["master"], identifier + "_back.tif")
        self.assertEqual(files["preview"], identifier + "_back.jpg")
