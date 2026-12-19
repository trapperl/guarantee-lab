import unittest

from standings import scoring_cars, team_score


class ResultsTest(unittest.TestCase):
    def test_three_cars(self):
        order = ["Oak", "Oak", "Oak"]
        self.assertEqual(team_score("Oak", order), 18)
        self.assertEqual(scoring_cars("Oak", order), 3)
