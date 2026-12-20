import unittest

import broadcast
import counter
import members
import stewards


class TheatreTests(unittest.TestCase):
    def test_pair(self):
        self.assertEqual(counter.coupon(8, "guest"), "Admit one / P-B-09")
        self.assertEqual(stewards.tariff("red/016"), 38)

    def test_members(self):
        self.assertTrue(members.at_aisle("beech", 9))
        self.assertEqual(members.entrance("oak", 2), "east")

    def test_suspended_camera(self):
        self.assertEqual(broadcast.camera_hold("suspended", "wings"), "bridge-wings")
