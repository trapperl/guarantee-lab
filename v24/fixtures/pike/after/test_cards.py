import unittest

from cards import drill_prompt, index_letter, word_count


class CardTest(unittest.TestCase):
    def test_articles(self):
        self.assertEqual(drill_prompt({"noun": "arbre", "article": "elided"}), "l'arbre")
        card = {"noun": "table", "article": "la"}
        self.assertEqual(index_letter(card, "print"), "l")
        self.assertEqual(word_count(card, "plain"), 2)
