"""Offline browser regression test. Run from the project root."""
import json
import math
import sys
from pathlib import Path

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from collector import ROUTES, NAMES
from market import AREAS

DAY = "2026-05-20"


def demo():
    lines = []
    for i, route in enumerate(ROUTES):
        series = []
        caps = {}
        for minute in range(5, 841, 5):
            stamp = f"{DAY}T{minute//60:02}:{minute%60:02}:00+09:00"
            mw = round((450 + 225*i) * math.sin(minute/138 + i) + 150*math.sin(minute/23))
            series.append([stamp, mw])
            caps[stamp] = [1234 + 30*i, 25 + 111*i]
        lines.append(dict(name=NAMES[i], route=route, series=series, capacity=caps))
    market = dict(day=DAY.replace("-", "/"), areas=AREAS, errors=[],
                  prices=[[13.25, 14.77, 21.32, 17.24, 12.64, 11.49, 9.86, 8.15, 7.92]]*48,
                  reserve=[[14.28, 9.94, 8.35, 11.7, 17.03, 14.54, 10.42, 19.85, 22.4]]*48,
                  loads={a: [["13:30", n]] for a,n in zip(AREAS, [3520,10400,36700,17200,3880,18360,7460,3320,9280])},
                  published="2026/05/20 13:01", checked=DAY+"T13:35:00+09:00")
    return {"flow": {"lines": lines}, "market": market, "dates": [DAY]}


def test_map():
    data = demo()

    def respond(route):
        path = route.request.url.split("://")[1].partition("/")[2]
        if path.startswith("api/"):
            route.fulfill(json=data[path.split("/")[1]])
        elif path in ("", "app.js", "style.css", "japan.svg"):
            route.fulfill(path=ROOT / (path or "index.html"))
        else:
            route.fulfill(status=404)

    with sync_playwright() as pw:
        browser = pw.chromium.launch(channel="chrome")
        page = browser.new_page(viewport={"width": 1440, "height": 940}, timezone_id="Asia/Tokyo")
        page.route("**/*", respond)
        page.clock.set_fixed_time(DAY+"T13:35:00+09:00")
        page.goto("http://localhost:8765/")
        page.locator("#back").click()
        page.get_by_text("13:30", exact=True).first.wait_for()
        colors = []
        for mode in ("flow", "cap"):
            page.locator(f"[data-mode={mode}]").click()
            wires = page.locator(".wire").evaluate_all("els=>els.map(e=>getComputedStyle(e).stroke)")
            assert len(wires) == 20
            assert wires[::2] == wires[1::2]
            assert len(set(wires)) == 10
            colors.append(wires)
            if "--screenshots" in sys.argv:
                page.locator("#health").evaluate("el => el.textContent = '演示数据 · 历史回看'")
                page.screenshot(path=ROOT / f"docs/{mode}.png", full_page=True, animations="disabled")
        assert colors[0] == colors[1]
        page.locator("#record").click()
        assert page.locator("#grid tbody tr").count() > 100
        page.locator("#done").click()
        page.locator("#areaSelect").select_option(label="九州")
        assert "関門連系線" in page.locator("#netPanel").inner_text()
        assert page.locator("#map g[opacity='0.22'] .wire").count() == 18
        page.locator("#findImports").click()
        assert page.locator("#grid tbody tr").count() > 0
        page.locator("#grid tbody tr").first.click()
        assert "净受电" in page.locator(".net").inner_text()
        page.locator("#allRoutes").click()
        assert page.locator("#list").is_visible()
        browser.close()


if __name__ == "__main__":
    test_map()
