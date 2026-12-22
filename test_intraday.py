import unittest

from market import intraday_prices


class IntradayTests(unittest.TestCase):
    def test_delivery_slot_average_and_missing(self):
        raw = (b"2026/12/21,18,1,2,1,2,1.50,300,2\n"
               b"2026/12/22,18,30.30,50,15.01,30.21,35.33,1035800,312\n"
               b"2026/12/22,19,0,0,0,0,0,0,0\n")
        self.assertEqual(intraday_prices(raw, "2026/12/22"), [None]*17+[35.33]+[None]*30)
        with self.assertRaises(ValueError):
            intraday_prices(raw, "2026/12/23")

    def test_reject_invalid_slot(self):
        with self.assertRaises(ValueError):
            intraday_prices(b"2026/12/22,0,1,2,1,2,1.50,300,2", "2026/12/22")
