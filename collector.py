import time
import csv, io, json, logging, math
from datetime import datetime, timedelta, timezone
from pathlib import Path

import requests
from bs4 import BeautifulSoup

JST = timezone(timedelta(hours=9))
BASE = "https://occtonet3.occto.or.jp/public/dfw/RP11/OCCTO/SD/"
FORM = "CA01S070C"
CACHE = Path(__file__).with_name("snapshot.json")
ROUTES = ["北海道 东北", "东北 东京", "东京 中部", "中部 环网", "环网 北陆",
          "环网 关西", "关西 中国", "关西 四国", "中国 四国", "中国 九州"]
NAMES = "北海道・本州間電力連系設備 相馬双葉幹線 周波数変換設備 中部フェンス 北陸フェンス 関西フェンス 西播東岡山線・山崎智頭線 阿南紀北直流幹線 本四連系線 関門連系線".split()


def parse(raw, expected, capacity=None):
    series = []
    for row in csv.DictReader(io.StringIO(raw.decode("cp932"))):
        if row["連系線"] != expected:
            raise ValueError(row["連系線"])
        hour, minute = map(int, row["対象時刻"].split(":"))
        start = datetime.strptime(row["対象日付"], "%Y/%m/%d").replace(tzinfo=JST)
        stamp = start + timedelta(hours=hour, minutes=minute)
        if capacity is not None:
            pair = []
            for key in ("空容量(順方向)", "空容量(逆方向)"):
                value = row[key].strip()
                n = abs(float(value)) if value else None
                pair.append(n if n is not None and math.isfinite(n) else None)
            capacity[stamp.isoformat()] = pair
        if not row["潮流実績"].strip():
            continue
        mw = float(row["潮流実績"])
        if not math.isfinite(mw):
            raise ValueError("Invalid MW")
        series.append([stamp.isoformat(), mw])
    return sorted(series)


def collect(cache=CACHE, day=None):
    lines = [dict(route=r, name=n, series=[]) for r, n in zip(ROUTES, NAMES)]
    if cache.exists():
        cached = {l["name"]: l for l in json.loads(cache.read_text("utf8"))["lines"]}
        lines = [cached.get(l["name"], l) for l in lines]
    with requests.Session() as session:
        def fetch(path, data=None):
            res = session.request("GET" if data is None else "POST", BASE + path,
                                  data=data, timeout=(10, 45))
            res.raise_for_status()
            return res

        def submit(fields, action):
            fields["fwExtention.actionSubType"] = action
            res = fetch(FORM, fields)
            if action == "download":
                return res.content
            obj = res.json()["root"]
            if obj.get("errMessage"):
                raise ValueError(obj["errMessage"])
            for group in obj["bizRoot"].values():
                for key, item in group.items():
                    if isinstance(item, dict) and "value" in item:
                        fields[key] = item["value"]

        def connect():
            session.cookies.clear()
            fetch("LOGIN_login")
            session.headers["Referer"] = BASE + "LOGIN_login"
            fetch("MENU_show", {})
            page = fetch(f"{FORM}?fwExtention.pathInfo={FORM}&fwExtention.prgbrh=0", {})
            soup = BeautifulSoup(page.content, "html.parser", from_encoding="utf8")
            initial = {i["name"]: i.get("value", "") for i in soup.select("input[name]")}

            submit(initial, "initDisplay")
            options = initial["tgtRklHdn"].split(",")
            codes = dict(zip(options[1::2], options[::2]))
            return initial, codes

        initial = None
        for idx, line in enumerate(lines, 1):
            if day and line["series"] and not line.get("failed"):
                continue
            for attempt in range(2):
                try:
                    if initial is None:
                        initial, codes = connect()
                    fields = dict(initial, tgtRkl=codes[line["name"]])
                    if day:
                        fields["spcDay"] = day
                    submit(fields, "headerInput")
                    submit(fields, "ok")
                    capacity = {}
                    data = parse(submit(fields, "download"), line["name"], capacity)
                    if day and any(not t.startswith(day.replace("/", "-")) and t[11:16] != "00:00" for t, _ in data):
                        raise ValueError("Unexpected measurement date")
                    if not data:
                        raise ValueError("No measurements")
                    line.update(series=data, capacity=capacity, fetched=datetime.now(JST).isoformat(), failed=False)
                    print(idx, data[-1], flush=True)
                    break
                except Exception as exc:
                    initial = None
                    line["failed"] = True
                    logging.warning("Line %d attempt %d: %s", idx, attempt+1, exc)
                    if attempt == 0:
                        time.sleep(3)
            tmp = cache.with_suffix(".tmp")
            tmp.write_text(json.dumps(dict(lines=lines, checked=datetime.now(JST).isoformat())), "utf8")
            tmp.replace(cache)


if __name__ == "__main__":
    collect()
