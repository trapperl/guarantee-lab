import unittest

from labels import cage_label, hub_name


class LabelsTest(unittest.TestCase):
    def test_morning_pickup(self):
        parcel = {"postcode": "ne1 4lp", "pickup": "08:30"}
        self.assertEqual(hub_name(parcel), "Tyne")
        self.assertEqual(cage_label(parcel), "Tyne-1 / NE1 4LP")
