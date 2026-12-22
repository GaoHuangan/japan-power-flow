import unittest

from market import bid_groups, kyushu_history, spot_volumes


class TradeTests(unittest.TestCase):
    def test_half_hour_ending_and_export_sign(self):
        raw = ("DATE,TIME,エリア需要,連系線\n20260815,19:30,10850,-488\n"
               "20260815,24:00:00,9100,200\n").encode("cp932")
        result = kyushu_history(raw, "2026/08/15")
        self.assertEqual(result[38], {"load": 10850, "net": 488})
        self.assertEqual(result[47]["net"], -200)
        self.assertIsNone(result[39])

    def test_group_zero_is_not_nationwide(self):
        groups = ("電力受渡日,商品コード,エリアグループ,分断エリア連番\n"
                  "20260815,39,システムプライス,\n20260815,39,中国・九州,0\n").encode()
        curves = ("電力受渡日,商品コード,入札価格(円/kWh),売入札量累積(MW),買入札量累積(MW),分断エリア連番\n"
                  "20260815,39,12,500,400,\n20260815,39,12,100,80,0\n"
                  "20260815,39,13,105,73,0\n").encode()
        rates = [[12]*9 for _ in range(48)]
        data = bid_groups(groups, curves, "2026/08/15", rates)
        self.assertEqual(data[38], [dict(areas=["中国", "九州"], price=12, buy=80, sell=100)])
        self.assertFalse(data[39])
        with self.assertRaises(ValueError):
            bid_groups(groups, curves, "2026/08/16", rates)

    def test_national_kwh_to_mwh(self):
        raw = "受渡日,時刻コード,買い入札量(kWh),売り入札量(kWh),約定総量(kWh)\n"
        raw += "".join(f"2026/08/15,{i},1500,2500,1200\n" for i in range(1, 49))
        self.assertEqual(spot_volumes(raw.encode(), "2026/08/15")[0],
                         dict(buy=1.5, sell=2.5, cleared=1.2))
