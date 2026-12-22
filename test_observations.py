import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

import observations as obs


class ObservationTests(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        db = patch.object(obs, "DB", Path(temp.name) / "o.db")
        db.start()
        self.addCleanup(db.stop)

    def test_cutoff_uses_trade_time_across_midnight(self):
        day = "2025-06-02"
        with patch.object(obs, "datetime", wraps=obs.datetime) as clock:
            for minute in (12, 15):
                clock.now.return_value = obs.datetime(
                    2025, 6, 1, 20, minute, tzinfo=obs.JST
                )
                obs.save(day, "links", minute)
        self.assertEqual(obs.snapshot(day, "2025-06-01T20:14:00")["links"]["data"], 12)
        self.assertEqual(obs.snapshot(day)["links"]["data"], 15)
        self.assertEqual(obs.snapshot(day, "2025-06-01T20:11:00"), {})
        self.assertEqual(obs.snapshot("2025-06-01"), {})

    def test_interval_end_direction_and_gaps(self):
        header = "連系線,年月日,時刻,方向,空容量,計画潮流,広域調整枠,マージン,運用容量,運用容量決定要因,運用容量拡大分空容量,運用容量拡大分計画潮流,運用容量拡大分運用容量,送電ＮＧ情報件数,送電ＮＧ情報延べ容量,最新更新年月日時刻"
        raw = (
            header
            + "\n関門連系線,2026/12/22,24:00,逆方向,-103,-2547,0,,-2650,周波数,0,0,0,0,0,2026/12/22 16:39:45"
        )
        slots = obs.links(raw, "2026-12-22")["中国 九州"]
        self.assertEqual(slots[0], [None, None])
        self.assertEqual(slots[47][1]["free"], -103)
        self.assertIsNone(slots[47][1]["margin"])
        with self.assertRaises(ValueError):
            obs.links(raw, "2026-12-21")

    def test_masked_demand_not_displayed(self):
        obs.store_balance(
            {
                "todayRange": "2025/06/02",
                "todayLastUpdate": "12:00",
                "todayAreaRsvRateList": [
                    {
                        "areaCd": "09",
                        "areaRsvRateItems": [{"blkOutSts": "1", "areaKyu": 10}],
                    }
                ],
            }
        )
        self.assertEqual(
            obs.snapshot("2025-06-02")["balance"]["data"]["areas"]["九州"], [None]
        )

    def test_renewables_combined_and_unpublished(self):
        raw = (
            "meta\n20261222,12:00:00,20261222\n"
            "DATE,時間コマ,時間帯_自,時間帯_至,需要,発電,エリア風力・太陽光発電量(kWh)\n"
            "20261222,2,0:30,1:00,500,0,125\n"
        ).encode("cp932")
        slots = obs.parse_energy(raw, "2026-12-22")["slots"]
        self.assertIsNone(slots[0])
        self.assertEqual(slots[1], [1, 0, 0.25])
