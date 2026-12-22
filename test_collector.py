import unittest
from collector import parse


class TestMeasurements(unittest.TestCase):
    def test_actual_only_and_midnight(self):
        raw = ("連系線,対象日付,対象時刻,計画潮流(順方向),潮流実績\n"
               "関門連系線,2026/12/22,00:05,123,-2312\n"
               "関門連系線,2026/12/22,00:10,123,\n"
               "関門連系線,2026/12/22,24:00,123,0\n").encode("cp932")
        self.assertEqual(parse(raw, "関門連系線"), [
            ["2026-12-22T00:05:00+09:00", -2312],
            ["2026-12-23T00:00:00+09:00", 0],
        ])
        with self.assertRaises(ValueError):
            parse(raw, "中部フェンス")

    def test_non_numeric(self):
        with self.assertRaises(ValueError):
            parse("連系線,対象日付,対象時刻,潮流実績\nA,2026/12/22,00:05,NaN".encode("cp932"), "A")
