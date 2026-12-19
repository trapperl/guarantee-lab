import unittest

import kiln
import studio


class BookingTests(unittest.TestCase):
    def test_overnight(self):
        self.assertEqual(studio.unload_at("15:45", "clear"), "05:50")

    def test_exact_fit(self):
        self.assertTrue(studio.fits_slot("satin", 850))
        self.assertFalse(studio.fits_slot("satin", 849))

    def test_cooling_period(self):
        for glaze in ["clear", "satin", "celadon"]:
            with self.subTest(glaze=glaze):
                self.assertEqual(kiln.cycle_minutes(glaze) - kiln.shutdown_minutes(glaze), 480)

    def test_unlisted_glaze(self):
        with self.assertRaises(ValueError):
            studio.unload_at("07:00", "sample")
