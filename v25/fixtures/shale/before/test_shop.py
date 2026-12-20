import unittest

import dispatch
import racks
import sheets
import sundries


class WorkshopTests(unittest.TestCase):
    def test_grid_without_blade_loss(self):
        panel = [[400, 200], [0, 0, 0, 0], 0]
        self.assertEqual(sheets.sheet_count(panel, [800, 600], 0), 6)
        self.assertEqual(sheets.waste_percent(panel, [800, 600], 0), 0)

    def test_fitted_square(self):
        panel = [[300, 300], [8, 8, 8, 8], 3]
        self.assertIsNone(racks.first_bay(panel, [[305, 320]]))
        self.assertEqual(dispatch.sleeve_code(panel, 5), "350x350")
        self.assertEqual(sundries.wire_length(panel), 430)
