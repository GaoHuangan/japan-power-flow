import csv
import io
import json
import logging
import math
import unicodedata
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime
from pathlib import Path

import requests

from collector import JST

CACHE = Path(__file__).with_name("market.json")
AREAS = "北海道 东北 东京 中部 北陆 关西 中国 四国 九州".split()
JP = "北海道 東北 東京 中部 北陸 関西 中国 四国 九州".split()
URLS = """denkiyoho.hepco.co.jp/area/data/juyo_01_{}.csv
setsuden.nw.tohoku-epco.co.jp/common/demand/juyo_02_{}.csv
www.tepco.co.jp/forecast/html/images/juyo-d1-j.csv
powergrid.chuden.co.jp/denki_yoho_content_data/juyo_cepco003.csv
www.rikuden.co.jp/nw/denki-yoho/csv/juyo_05_{}.csv
www.kansai-td.co.jp/yamasou/juyo_06_{}.csv
www.energia.co.jp/nw/jukyuu/sys/juyo_07_{}.csv
www.yonden.co.jp/nw/denkiyoho/juyo_08_{}.csv
www.kyuden.co.jp/td_power_usages/csv/juyo-hourly-{}.csv""".split()


def number(value):
    n = float(value)
    if not math.isfinite(n):
        raise ValueError("Invalid value")
    return n


def loads(raw, day, hourly=False):
    active = False
    points = []
    for row in csv.reader(io.StringIO(unicodedata.normalize("NFKC", raw.decode("cp932")))):
        if len(row) < 3:
            continue
        if row[0].strip() == "DATE":
            active = ("5分" in row[2] or hourly) and "万kW" in row[2] and "実績" in row[2]
        elif active and row[0].strip() == day and row[2].strip():
            stamp = datetime.strptime(day + " " + row[1].strip(), "%Y/%m/%d %H:%M")
            points.append([stamp.strftime("%H:%M"), round(number(row[2])*10, 3)])
    if not points:
        raise ValueError("No same-day 5 minute measurements")
    return sorted(points)


def prices(raw, day):
    result = {}
    for row in csv.DictReader(io.StringIO(raw.decode("utf-8-sig"))):
        if row["受渡日"] == day:
            result[int(row["時刻コード"])-1] = [
                number(row[f"エリアプライス{name}(円/kWh)"]) for name in JP]
    return [result[i] for i in range(48)]


def reserves(obj, day):
    if obj["todayRange"] != day:
        raise ValueError("Wrong reserve date")
    areas = {int(item["areaCd"]): item["areaRsvRateItems"]
             for item in obj["todayAreaRsvRateList"]}
    def value(item):
        if item["blkOutSts"] != "0" or item["areaRsvRate"] is None:
            return None
        return number(item["areaRsvRate"])
    return [[value(areas[i][j]) for i in range(1, 10)] for j in range(48)]


def get(url, **kwargs):
    response = requests.get(url, timeout=(6, 18), **kwargs)
    response.raise_for_status()
    return response


def spot_volumes(raw, day):
    """Nationwide bids and cleared energy per half hour, in MWh."""
    values = {}
    for row in csv.DictReader(io.StringIO(raw.decode("utf-8-sig"))):
        if row["受渡日"] == day:
            values[int(row["時刻コード"])-1] = {
                key: number(row[field])/1000 for key, field in (
                    ("buy", "買い入札量(kWh)"), ("sell", "売り入札量(kWh)"),
                    ("cleared", "約定総量(kWh)"))}
    return [values[i] for i in range(48)]


def bid_groups(groups, curves, day, rates):
    """Use only published groups. Never assign system bids to a single area."""
    result = [[] for _ in range(48)]
    keys = {}
    def rows(raw):
        for row in csv.DictReader(io.StringIO(raw.decode("utf-8-sig"))):
            if row["電力受渡日"] != day.replace("/", ""):
                raise ValueError("Inconsistent delivery day")
            slot = int(row["商品コード"])-1
            if not 0 <= slot < 48:
                raise ValueError("Invalid slot")
            group = row["分断エリア連番"].strip()
            if group:
                yield (slot, group), row
    for key, row in rows(groups):
        slot = key[0]
        names = row["エリアグループ"].split("・")
        indices = [JP.index(name) for name in names]
        if len({rates[slot][i] for i in indices}) != 1:
            continue
        item = {"areas": [AREAS[i] for i in indices], "price": rates[slot][indices[0]]}
        keys[key] = item
        result[slot].append(item)
    for key, row in rows(curves):
        item = keys.get(key)
        if item is not None and number(row["入札価格(円/kWh)"]) == item["price"]:
            item["buy"] = number(row["買入札量累積(MW)"])
            item["sell"] = number(row["売入札量累積(MW)"])
    if not keys:
        raise ValueError("No area groups")
    return result


def spot_file(kind, suffix):
    page = "https://www.jepx.jp/electricpower/market-data/spot/"
    if kind != "spot_summary":
        page += "bid_curves.html"
    return get("https://www.jepx.jp/js/csv_read.php",
               params=dict(dir=kind, file=f"{kind}_{suffix}.csv"),
               headers={"Referer": page, "Cache-Control": "no-cache"}).content


def intraday_prices(raw, day):
    """JEPX national average by delivery slot. Header encoding varies by file."""
    values = [None] * 48
    found = False
    for row in csv.reader(io.StringIO(raw.decode("ascii", errors="replace"))):
        if not row or row[0] != day:
            continue
        if len(row) != 9 or not 1 <= int(row[1]) <= 48:
            raise ValueError("Unexpected JEPX intraday row")
        found = True
        # Date, slot, open, high, low, close, average, kWh, trade count.
        if row[6].strip() not in ("", "-") and int(row[8] or 0) > 0:
            values[int(row[1])-1] = number(row[6])
    if not found:
        raise ValueError("Missing JEPX intraday delivery day")
    return values


def intraday_file(year):
    return get("https://www.jepx.jp/js/csv_read.php",
               params=dict(dir="intraday", file=f"intraday_{year}.csv"),
               headers={"Referer": "https://www.jepx.jp/electricpower/market-data/intraday/",
                        "Cache-Control": "no-cache"}).content


def enrich(data, now, errors, summary=None):
    day = data["day"]
    try:
        raw = intraday_file(now.year - (now.month < 4))
        data["intraday"] = intraday_prices(raw, day)
    except Exception:
        errors.append("intraday")
        logging.exception("JEPX intraday")
    if not data.get("prices") or not data.get("spot"):
        try:
            raw = summary or spot_file("spot_summary", now.year - (now.month < 4))
            data["prices"] = prices(raw, day)
            data["spot"] = spot_volumes(raw, day)
        except Exception:
            errors.append("prices")
            logging.exception("JEPX summary")
    if data.get("prices") and not data.get("groups"):
        try:
            suffix = day.replace("/", "")
            data["groups"] = bid_groups(spot_file("spot_splitting_areas", suffix),
                                        spot_file("spot_bid_curves", suffix), day, data["prices"])
        except Exception:
            errors.append("groups")
            logging.exception("JEPX groups")


def kyushu_history(raw, day):
    """Half-hour averages. Kyushu's positive tie-line values indicate exports."""
    text = raw.decode("cp932")
    rows = csv.DictReader(io.StringIO(text[text.index("DATE,TIME,"):]))
    result = [None] * 48
    for row in rows:
        if row["DATE"] != day.replace("/", ""):
            continue
        h, m = map(int, row["TIME"].split(":")[:2])
        end = h * 60 + m
        if not 30 <= end <= 1440 or end % 30:
            raise ValueError("Unexpected Kyushu interval")
        result[end // 30 - 1] = {"load": number(row["エリア需要"]),
                                "net": -number(row["連系線"])}
    return result


def add_kyushu(data):
    month = data["day"].replace("/", "")[:6]
    url = f"https://www.kyuden.co.jp/td_area_jukyu/csv/eria_jukyu_{month}_09.csv"
    try:
        data["kyushu"] = kyushu_history(get(url).content, data["day"])
    except (requests.RequestException, ValueError, KeyError):
        logging.warning("Kyushu monthly data unavailable for %s", month)


def collect(cache=CACHE, date=None):
    now = date or datetime.now(JST)
    day = now.strftime("%Y/%m/%d")
    data = json.loads(cache.read_text("utf8")) if cache.exists() else {}
    if data.get("day") != day:
        data = dict(day=day, areas=AREAS, loads={})
    errors = []
    enrich(data, now, errors)
    try:
        obj = get("https://web-kohyo.occto.or.jp/kks-web-public/home/dailyData",
                  params={"inputDate": day}).json()
        data["reserve"] = reserves(obj, day)
        data["published"] = obj["todayLastUpdate"]
    except Exception:
        errors.append("reserve")
        logging.exception("Reserve")
    def load(url):
        if date:
            url = url.replace("juyo-d1-j", "juyo_03_{}").replace("juyo_cepco003", "juyo_04_{}")
        return loads(get("https://" + url.format(now.strftime("%Y%m%d"))).content, day)
    with ThreadPoolExecutor(5) as pool:
        tasks = {area: pool.submit(load, url) for area, url in zip(AREAS, URLS)}
        for area, task in tasks.items():
            try:
                data["loads"][area] = task.result()
            except Exception:
                if date and area == "四国":
                    raw = get(f"https://www.yonden.co.jp/nw/denkiyoho/csv/juyo_shikoku_{date.year}.csv").content
                    data["loads"][area] = loads(raw, day, hourly=True)
                    data["hourly"] = [area]
                    continue
                logging.exception("Demand %s", area)
                errors.append(area)
    if date and "九州" not in data["loads"]:
        add_kyushu(data)
    data.update(errors=errors, checked=datetime.now(JST).isoformat())
    tmp = cache.with_suffix(".tmp")
    tmp.write_text(json.dumps(data, ensure_ascii=False), "utf8")
    tmp.replace(cache)


if __name__ == "__main__":
    collect()
