import unittest

import crossref
import directory
import exchange
import shelves


class CatalogTests(unittest.TestCase):
    def test_drawer_pair(self):
        self.assertEqual(directory.drawer_label("Voyage, Le"), "U-V")

    def test_accession_breaks_ties(self):
        books = [[45, "IL", ["Viaggio"]], [12, "", ["VIAGGIO"]]]
        self.assertEqual(shelves.run_sheet(books), [12, 45])

    def test_with_subheading(self):
        book = [2, "Casa blanca"]
        self.assertEqual(crossref.index_mark(book), "CAS")
        self.assertTrue(exchange.subheading_match(book, "blanca"))
