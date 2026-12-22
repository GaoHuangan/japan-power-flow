import unittest
from market import loads, prices, reserves, JP
from collector import parse


class TestMarket(unittest.TestCase):
    def test_load_excludes_hourly_and_other_days(self):
        raw = ("DATE,TIME,当日実績(万kW)\n2026/12/22,1:00,2000\n"
               "DATE,TIME,当日実績（５分間隔値）(万kW)\n"
               "2026/12/21,23:55,39\n2026/12/22,0:00,0\n2026/12/22,0:05,325\n"
               "2026/12/22,0:10,\n").encode("cp932")
        self.assertEqual(loads(raw, "2026/12/22"), [["00:00", 0], ["00:05", 3250]])
        with self.assertRaises(ValueError):
            loads(raw, "2026/12/23")

    def test_area_and_slot_order(self):
        header = "受渡日,時刻コード," + ",".join(f"エリアプライス{a}(円/kWh)" for a in JP)
        values = [f"2026/12/22,{i},{i},2,3,4,5,6,7,8,9" for i in range(48, 0, -1)]
        p = prices("\n".join([header]+values).encode(), "2026/12/22")
        self.assertEqual(p[0][0], 1)
        self.assertEqual(p[47][0], 48)
        self.assertEqual(p[2][8], 9)

    def test_reserve_area_not_wide(self):
        areas = [{"areaCd": str(i), "areaRsvRateItems": [
            {"areaRsvRate": i, "koikRsvRate": 25, "blkOutSts": "0"} for _ in range(48)
        ]} for i in range(9, 0, -1)]
        areas[0]["areaRsvRateItems"][0]["blkOutSts"] = "1"
        r = reserves({"todayRange": "today", "todayAreaRsvRateList": areas}, "today")
        self.assertIsNone(r[0][8])
        self.assertEqual(r[47], list(range(1, 10)))

    def test_reverse_capacity_independent_from_flow(self):
        raw = ("連系線,対象日付,対象時刻,潮流実績,空容量(順方向),空容量(逆方向)\n"
               "A,2026/12/22,12:00,-2312,2545.7,-115.689\n"
               "A,2026/12/22,12:05,,0,\n").encode("cp932")
        cap = {}
        points = parse(raw, "A", cap)
        self.assertEqual(len(points), 1)
        self.assertEqual(points[0][1], -2312)
        self.assertEqual(list(cap.values()), [[2545.7, 115.689], [0, None]])
