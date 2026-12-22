"""Download missing historical observations for one prior JST day."""
import argparse
import json
from datetime import datetime

import collector
import market
import observations
from server import ARCHIVE


def backfill(day):
    if day.date() >= datetime.now(collector.JST).date():
        raise ValueError("Choose a past JST date")
    folder = ARCHIVE / day.date().isoformat()
    folder.mkdir(parents=True, exist_ok=True)
    power = folder / "market.json"
    flows = folder / "snapshot.json"
    if not power.exists() or json.loads(power.read_text("utf8")).get("errors"):
        market.collect(power, day)
    else:
        saved = json.loads(power.read_text("utf8"))
        market.enrich(saved, day, saved.setdefault("errors", []))
        power.write_text(json.dumps(saved, ensure_ascii=False), "utf8")
    collector.collect(flows, day.strftime("%Y/%m/%d"))
    observations.safe(observations.historical,day.date().isoformat())
    data = json.loads(flows.read_text("utf8"))
    missing = [l["route"] for l in data["lines"] if not l["series"] or l.get("failed")]
    if missing:
        raise SystemExit("Missing routes: " + ", ".join(missing))


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("date", help="YYYY-MM-DD")
    backfill(datetime.strptime(parser.parse_args().date, "%Y-%m-%d").replace(tzinfo=collector.JST))
