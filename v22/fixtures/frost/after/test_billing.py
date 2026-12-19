import unittest

from billing import parse_acts
from stages import headliner


class ProgrammeTests(unittest.TestCase):
    def test_extra_dividers(self):
        self.assertEqual(parse_acts(" Ada || Pip |"), ["Ada", "Pip"])

    def test_cellar_listing(self):
        self.assertEqual(headliner("cellar"), "Amber Days")
