import unittest

from catalogue import cast_directory, ensemble_size


class CastTest(unittest.TestCase):
    def test_double_role(self):
        roles = [{"actor": "Emi", "character": "Jo"}, {"actor": "Emi", "character": "Sam"}]
        self.assertEqual(cast_directory(roles), ["Emi"])
        self.assertEqual(ensemble_size(roles), 1)
