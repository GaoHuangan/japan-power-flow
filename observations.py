"""Versioned public OCCTO observations. All timestamps are Japan local time."""

import csv
import io
import json
import logging
import sqlite3
import time
import zlib
from contextlib import closing
from datetime import datetime, timedelta
from pathlib import Path

import requests
from bs4 import BeautifulSoup

from collector import BASE, JST, NAMES, ROUTES
from market import AREAS, JP, get, number, prices, spot_file

ROOT = Path(__file__).parent / "history"
DB = ROOT / "observations.sqlite3"
GEN = "https://hatsuden-kokai.occto.or.jp/hks-web-public/"
DAY = "%Y-%m-%d"


def connect():
    DB.parent.mkdir(exist_ok=True)
    db = sqlite3.connect(DB, timeout=10)
    db.execute(
        "CREATE TABLE IF NOT EXISTS snapshots (day TEXT, kind TEXT, seen TEXT, payload BLOB, PRIMARY KEY(day,kind,seen))"
    )
    return db


def save(day, kind, data):
    seen = datetime.now(JST).isoformat()
    with closing(connect()) as db, db:
        db.execute(
            "INSERT INTO snapshots VALUES (?,?,?,?)",
            (
                day,
                kind,
                seen,
                zlib.compress(json.dumps(data, ensure_ascii=False).encode()),
            ),
        )


def snapshot(day, cutoff=None):
    datetime.strptime(day, DAY).replace(tzinfo=JST)
    now = datetime.now(JST)
    limit = (
        min(datetime.fromisoformat(cutoff).replace(tzinfo=JST), now) if cutoff else now
    )
    result = {}
    with closing(connect()) as db:
        for kind in (
            "links",
            "balance",
            "hz50",
            "hz60",
            "stops",
            "units",
            "faults",
            "work",
            "prices",
            "flow",
            "mix",
            "solar",
            "forecast",
            "actual",
            "bg",
        ):
            row = db.execute(
                "SELECT seen,payload FROM snapshots WHERE day=? AND kind=? AND seen<=? ORDER BY seen DESC LIMIT 1",
                (day, kind, limit.isoformat()),
            ).fetchone()
            if row:
                result[kind] = {
                    "seen": row[0],
                    "data": json.loads(zlib.decompress(row[1])),
                }
    return result


def archive_cache(data):
    if "lines" in data:
        save(data["checked"][:10], "flow", data["lines"])
    else:
        save(
            data["day"].replace("/", "-"),
            "prices",
            {k: data.get(k) for k in ("prices", "intraday", "groups", "spot", "loads")},
        )


class Public:
    def __init__(self, form="CF01S010C"):
        self.session = requests.Session()
        self.form = form
        self.request("LOGIN_login")
        self.session.headers["Referer"] = BASE + "LOGIN_login"
        self.request("MENU_show", {})
        page = self.request(
            f"{form}?fwExtention.pathInfo={form}&fwExtention.prgbrh=0", {}
        )
        doc = BeautifulSoup(page.content, "html.parser", from_encoding="utf8")
        self.fields = {i["name"]: i.get("value", "") for i in doc.select("input[name]")}
        self.initial = self.action("initDisplay")

    def request(self, path, data=None):
        r = self.session.request(
            "GET" if data is None else "POST", BASE + path, data=data, timeout=(8, 75)
        )
        r.raise_for_status()
        return r

    def action(self, name):
        self.fields["fwExtention.actionSubType"] = name
        res = self.request(self.form, self.fields)
        if name == "download":
            if "attachment" not in res.headers.get("Content-Disposition", ""):
                raise ValueError("Expected OCCTO CSV")
            return res.content.decode("cp932")
        obj = res.json()["root"]
        if obj.get("errMessage"):
            raise ValueError(str(obj["errMessage"])[:220])
        for group in obj["bizRoot"].values():
            for key, item in group.items():
                if isinstance(item, dict) and "value" in item:
                    self.fields[key] = item["value"]
        return obj["bizRoot"]

    def download(self, **fields):
        self.fields.update(fields)
        self.action("print")
        self.action("ok")
        return self.action("download")


def numeric(v):
    return None if v.strip() in ("", "-", "－", "ー") else number(v.replace(",", ""))


def links(raw, day):
    result = {}
    for r in csv.DictReader(io.StringIO(raw)):
        if r["年月日"].replace("/", "-") != day:
            continue
        h, m = map(int, r["時刻"].split(":"))
        slot = (60 * h + m) // 30 - 1
        if m not in (0, 30) or not 0 <= slot < 48:
            raise ValueError("Unexpected interval")
        name = r["連系線"]
        key = ROUTES[NAMES.index(name)] if name in NAMES else name
        cells = result.setdefault(key, [[None, None] for _ in range(48)])
        direction = ["順方向", "逆方向"].index(r["方向"])
        values = [
            numeric(r[k])
            for k in (
                "空容量",
                "計画潮流",
                "広域調整枠",
                "マージン",
                "運用容量",
                "運用容量拡大分空容量",
                "運用容量拡大分計画潮流",
                "運用容量拡大分運用容量",
                "送電ＮＧ情報件数",
                "送電ＮＧ情報延べ容量",
            )
        ]
        cells[slot][direction] = dict(
            zip(
                (
                    "free",
                    "plan",
                    "adjust",
                    "margin",
                    "limit",
                    "extraFree",
                    "extraPlan",
                    "extraLimit",
                    "ng",
                    "ngMW",
                ),
                values,
            ),
            cause=r["運用容量決定要因"],
            updated=r["最新更新年月日時刻"],
        )
    if not result:
        raise ValueError("No matching delivery day")
    return result


def store_balance(obj):
    data = {}
    for row in obj.get("todayAreaRsvRateList") or []:
        area = (AREAS + ["冲绳"])[int(row["areaCd"]) - 1]
        data[area] = [
            item if item.get("blkOutSts") == "0" else None
            for item in row["areaRsvRateItems"]
        ]
    if data:
        save(
            obj["todayRange"].replace("/", "-"),
            "balance",
            {
                "areas": data,
                "published": obj["todayLastUpdate"],
                "blocks": obj.get("todayBlockInfoList"),
            },
        )


def generation(day):
    with requests.Session() as s:
        s.get(GEN + "home", timeout=20).raise_for_status()
        s.post(
            GEN + "disclaimer-agree/next", data={"agreed": "0"}, timeout=20
        ).raise_for_status()
        page = s.get(GEN + "info/hks", timeout=20)
        doc = BeautifulSoup(page.content, "html.parser")
        fields = [
            (
                i["name"],
                day.replace("-", "/")
                if i["name"] in ("tgtDateDateFrom", "tgtDateDateTo")
                else i.get("value", ""),
            )
            for i in doc.select("input[name]")
            if i.get("type") not in ("radio", "checkbox") or i.has_attr("checked")
        ]
        if s.post(GEN + "info/hks/search", data=fields, timeout=40).json()[
            "errorMessages"
        ]:
            raise ValueError("No generation results")
        raw = s.get(GEN + "info/hks/downloadCsv", params=fields, timeout=45).content
    rows = csv.reader(io.StringIO(raw.decode("utf-8-sig")))
    header = next(rows)
    if len(header) < 54 or header[6] != "00:30[kWh]" or header[53] != "24:00[kWh]":
        raise ValueError("Unexpected unit data")
    units = {}
    for r in rows:
        if len(r) < 56 or r[1] not in JP or r[5].replace("/", "-") != day:
            continue
        units.setdefault(AREAS[JP.index(r[1])], []).append(
            {
                "station": r[2],
                "unit": r[3],
                "fuel": r[4],
                "kWh": [numeric(v) for v in r[6:54]],
                "updated": r[55],
            }
        )
    if units:
        save(day, "units", units)


def safe(fn, *args):
    try:
        fn(*args)
    except Exception:
        logging.getLogger(__name__).exception("Public data %s", fn.__name__)


def fetch_links(c, day, tomorrow=False):
    date = day.replace("-", "/")
    raw = c.download(
        tabSntk="0",
        rklDataKnd="06" if tomorrow else "07",
        rklAllTermDwld="",
        rklNngp=date,
        rklNngpFrom=date,
        rklNngpTo=date,
        dvlSlashLblUpdaf="2",
    )
    save(day, "links", links(raw, day))


def frequency(c, day, hz):
    raw = c.download(
        tabSntk="1", areaAllTermDwld="", areaDataKnd="08" if hz == 50 else "09"
    )
    vals = {
        r["対象時刻"]: numeric(r["周波数"])
        for r in csv.DictReader(io.StringIO(raw))
        if r["対象日付"].replace("/", "-") == day
        and r["エリア区分"] == f"{hz}Hz系統"
        and r["周波数"].strip()
    }
    if vals:
        save(day, "hz" + str(hz), vals)


def stops(c, day):
    date = day.replace("-", "/")
    raw = c.download(
        tabSntk="0",
        rklDataKnd="12",
        rklAllTermDwld="",
        rklNngp=date,
        rklNngpFrom=date,
        rklNngpTo=date,
    )
    rows = csv.reader(io.StringIO(raw))
    if next(rows)[0] == "受付停止時刻":
        save(day, "stops", [r[:4] for r in rows if len(r) >= 4])


def collect():
    now = datetime.now(JST)
    day = now.strftime(DAY)
    tomorrow = (now + timedelta(days=1)).strftime(DAY)
    c = Public()
    safe(fetch_links, c, day)
    if now.hour >= 17:
        safe(fetch_links, c, tomorrow, True)
    for hz in (50, 60):
        safe(frequency, c, day, hz)
    safe(stops, c, day)
    if now.hour >= 17:
        safe(stops, c, tomorrow)


def events(day, is_work):
    c = Public("CA01S050C" if is_work else "CA01S080C")
    if is_work:
        c.fields.update(
            sgplnKknTo=c.fields["sgplnKknFrom"], **{"table1.dispRowNum": "500"}
        )
        c.action("initTable")
        table = c.action("headerInput")
    else:
        table = c.initial
    t = table["table"]["table1"]["table1"]
    rows = [
        {
            k: v["value"]
            for k, v in row.items()
            if k
            in (
                "area",
                "sgplnDaytime",
                "sgworkDaytime",
                "stopEqu",
                "sgCntnt",
                "workSts",
                "restPl",
                "fltKnNm",
                "occrDaytime",
                "unyrInfrncRklEqu",
            )
        }
        for row in t.get("rows", [])
    ]
    save(
        day,
        "work" if is_work else "faults",
        {"rows": rows, "pages": t.get("totalPage")},
    )


def balance_day(day):
    obj = get(
        "https://web-kohyo.occto.or.jp/kks-web-public/home/dailyData",
        params={"inputDate": day.replace("-", "/")},
    ).json()
    if obj.get("todayRange") == day.replace("-", "/"):
        store_balance(obj)


def kyushu_mix(day):
    month = day.replace("-", "")[:6]
    data = get(
        f"https://www.kyuden.co.jp/td_area_jukyu/csv/eria_jukyu_{month}_09.csv"
    ).content
    reader = csv.DictReader(
        io.StringIO("DATE,TIME" + data.decode("cp932").split("DATE,TIME", 1)[1])
    )
    slots = [None] * 48
    for row in reader:
        if row["DATE"] == day.replace("-", ""):
            h, m = map(int, row["TIME"].split(":")[:2])
            if not 30 <= h * 60 + m <= 1440 or m not in (0, 30):
                raise ValueError("Unexpected Kyushu interval")
            slots[(h * 60 + m) // 30 - 1] = {
                k: numeric(v) for k, v in row.items() if k and k not in ("DATE", "TIME")
            }
    if any(slots):
        save(day, "mix", slots)


def solar(day):
    from market import URLS

    raw = get("https://" + URLS[-1].format(day.replace("-", ""))).content.decode(
        "cp932"
    )
    values = {}
    index = None
    for r in csv.reader(io.StringIO(raw)):
        if r and r[0] == "DATE":
            index = next((i for i, k in enumerate(r) if "太陽光発電実績" in k), None)
        elif (
            index
            and len(r) > index
            and r[0] == day.replace("-", "/")
            and r[index].strip()
        ):
            values[r[1].zfill(5)] = number(r[index]) * 10
    if values:
        save(day, "solar", values)


def parse_energy(raw, day):
    """Kyushu publishes wind and solar as one figure. kWh per half-hour to average MW."""
    rows = csv.reader(io.StringIO(raw.decode("cp932")))
    next(rows)
    updated, timestamp, target = next(rows)
    if (
        target != day.replace("-", "")
        or next(rows)[6] != "エリア風力・太陽光発電量(kWh)"
    ):
        raise ValueError("Unexpected Kyushu series")
    slots = [None] * 48
    for row in rows:
        if row and row[0] == target and 1 <= int(row[1]) <= 48:
            slots[int(row[1]) - 1] = [
                number(v) / 500 if v.strip() else None for v in row[4:7]
            ]
    return {"slots": slots, "published": updated + " " + timestamp}


def energy(day, future=False):
    for code, kind in [("21110", "forecast"), ("22110", "actual"), ("23110", "bg")]:
        if future and kind == "actual":
            continue
        url = "https://www.kyuden.co.jp/td_power_usages/csv/kouhyo/imbalance/"
        try:
            raw = get(url + code + "_TSO9_0_" + day.replace("-", "") + ".csv").content
            save(day, kind, parse_energy(raw, day))
        except requests.HTTPError as exc:
            if exc.response.status_code != 404:
                raise


def slow_worker():
    while True:
        now = datetime.now(JST)
        day = now.strftime(DAY)
        for work in (False, True):
            safe(events, day, work)
        if (ROOT / "hks-consent").exists():
            for lag in range(1, 7):
                target = (now - timedelta(days=lag)).strftime(DAY)
                if "units" not in snapshot(target) or now.hour == 16:
                    safe(generation, target)
        for path in ROOT.glob("*/market.json"):
            day = path.parent.name
            if day[:7] < now.strftime("%Y-%m") and "mix" not in snapshot(day):
                safe(kyushu_mix, day)
        time.sleep(3600)


def historical(day):
    """Fetch final published values, stamped with the actual retrieval time."""
    safe(balance_day, day)
    safe(solar, day)
    safe(energy, day)
    if day[:7] < datetime.now(JST).strftime("%Y-%m"):
        safe(kyushu_mix, day)
    if (ROOT / "hks-consent").exists():
        safe(generation, day)
    c = Public()
    safe(fetch_links, c, day, True)
    date = day.replace("-", "/")
    c.fields.update(areaNngp=date, areaNngpFrom=date, areaNngpTo=date)
    for hz in (50, 60):
        safe(frequency, c, day, hz)
    safe(stops, c, day)


def tomorrow_prices(day):
    key = day.strftime(DAY)
    if "prices" not in snapshot(key):
        raw = spot_file("spot_summary", day.year - (day.month < 4))
        save(key, "prices", {"prices": prices(raw, day.strftime("%Y/%m/%d"))})


def worker():
    while True:
        start = time.monotonic()
        now = datetime.now(JST)
        for offset in (0, 1, 2):
            safe(balance_day, (now + timedelta(days=offset)).strftime(DAY))
        safe(solar, now.strftime(DAY))
        safe(energy, now.strftime(DAY))
        safe(collect)
        if now.hour >= 17:
            safe(tomorrow_prices, now + timedelta(days=1))
            safe(energy, (now + timedelta(days=1)).strftime(DAY), True)
        time.sleep(max(60, 300 - time.monotonic() + start))
