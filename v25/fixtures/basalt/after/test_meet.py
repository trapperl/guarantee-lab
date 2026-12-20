import unittest

import gates
import relay
import review
import finish


class MeetTests(unittest.TestCase):
    def test_wrapped_gate(self):
        self.assertEqual(gates.race_card(65000, 1464, 0), "00:10.00")

    def test_shared_place(self):
        self.assertEqual(relay.split_rank([0, 12000, 27250], 2, 250, [1400, 1500]), 2)
        self.assertEqual(finish.result_line([17, 120], [17, 120]), "joint first")

    def test_clip_crosses_minute(self):
        self.assertEqual(review.ticker("58+250", "08+290"), "10.1")
