import unittest

import signs


class SignTests(unittest.TestCase):
    def test_inbound(self):
        self.assertEqual(signs.departure_text("S/in"), "S to Lake End")
        self.assertEqual(signs.platform_text("S/in"), "S TO LAKE END")

    def test_pocket_map(self):
        self.assertEqual(signs.map_label("S/out"), "Ctr")
