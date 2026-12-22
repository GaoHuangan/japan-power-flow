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
                  groups=[[dict(areas=["九州"],buy=12014,sell=12035.3)] +
                          [dict(areas=[name]) for name in AREAS[:-1]]]*48,
                  spot=[dict(buy=40213.5, sell=43587.2, cleared=31724.8)]*48,
                  intraday=[None]*27+[35.33]+[None]*20,
                  prices=[[13.25, 14.77, 21.32, 17.24, 12.64, 11.49, 9.86, 8.15, 7.92]]*48,
                  reserve=[[14.28, 9.94, 8.35, 11.7, 17.03, 14.54, 10.42, 19.85, 22.4]]*48,
                  loads={a: [["13:30", n]] for a,n in zip(AREAS, [3520,10400,36700,17200,3880,18360,7460,3320,9280])},
                  published="2026/05/20 13:01", checked=DAY+"T13:35:00+09:00")
    return {"flow": {"lines": lines}, "market": market, "dates": [DAY]}


def test_map():
    data = demo()

    def respond(route):
        path = route.request.url.split("://")[1].partition("/")[2]
        if path.startswith("api/observations/"):
            slot = [{"free": 12, "plan": 320, "limit": 450, "margin": 118, "cause": "周波数"}, {"free": -2}]
            seen = DAY+"T10:00:00+09:00"
            obs = {"links": {"seen": seen, "data": {
                       "中国 九州": [slot]*48,
                       "中国 四国": [[{"free": 140}, {"free": -8}]]*48,
                       "关西 中国": [[{"free": 25}, {"free": -50}]]*48}},
                   "prices": {"seen": seen, "data": {"prices": data["market"]["prices"]}},
                   "stops": {"seen": seen, "data": []}}
            route.fulfill(json=obs if path.endswith("10:05:00") else {})
        elif path.startswith("api/"):
            route.fulfill(json=data[path.split("/")[1]])
        elif path in ("", "analysis.css", "analysis.js", "locales.js", "app.js", "style.css", "japan.svg"):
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
        assert "¥35.33" in page.locator("#intra").inner_text()
        page.locator("#back").click()
        assert "—" in page.locator("#intra").inner_text()
        page.locator("#next").click()
        assert "¥35.33" in page.locator("#map").text_content()
        assert "¥13.40" in page.locator("#map").text_content()
        assert page.locator("aside").evaluate("e=>getComputedStyle(e).backgroundColor") == "rgb(255, 255, 255)"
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
        if "--screenshots" in sys.argv:
            page.locator("[data-mode=flow]").click()
            page.locator("#health").evaluate("el => el.textContent = '演示数据 · 历史回看'")
            page.screenshot(path=ROOT / "docs/region.png", animations="disabled")
        assert "九州日前 ¥7.92" in page.locator("#netPanel").inner_text()
        assert "全国时间前均价 ¥35.33" in page.locator("#netPanel").inner_text()
        page.locator("#record").click()
        assert page.locator("#grid tr.sel td").all_text_contents()[1:3] == ["7.92", "35.33"]
        page.locator("#done").click()
        assert page.locator(".trace").count() == 6
        assert "送出 1,024" in page.locator(".relation").inner_text()
        assert "受入 1,504" in page.locator(".relation").inner_text()
        assert "12,014.0" in page.locator(".trace").last.inner_text()
        assert "関門連系線" in page.locator("#netPanel").inner_text()
        assert page.locator("#map g[opacity='0.22'] .wire").count() == 18
        page.locator("#findImports").click()
        assert page.locator("#grid tbody tr").count() > 0
        page.locator("#grid tbody tr").first.click()
        assert "净受电" in page.locator(".net").inner_text()
        page.locator("#allRoutes").click()
        assert page.locator("#list").is_visible()
        # The inspector may change height, but the map and controls must stay put.
        for width in (1280, 1041, 683, 390):
            page.set_viewport_size({"width": width, "height": 800})
            page.locator("#reset").click()
            page.locator("#plus").click()
            svg = page.locator("#map")
            def layout():
                return (svg.bounding_box(), svg.get_attribute("viewBox"),
                        page.locator("#timeline").bounding_box())
            before = layout()
            page.locator("[data-area='关西'] .card").click()
            assert layout() == before, (width, before, layout())
            page.locator("#areaSelect").select_option(label="中国")
            assert layout() == before, (width, before, layout())
            page.locator("[data-mode='flow']").click()
            assert layout() == before, (width, before, layout())
            page.locator("#areaSelect").select_option(value="")
            assert layout() == before, (width, before, layout())
        page.locator("#reset").click()
        # A short pointer wobble is a click. A drag pans without selecting a card.
        page.set_viewport_size({"width": 1280, "height": 800})
        page.locator("#plus").click()
        card = page.locator("[data-area='关西'] .card").bounding_box()
        x, y = card["x"]+30, card["y"]+15
        view = svg.get_attribute("viewBox")
        page.mouse.move(x, y)
        page.mouse.down()
        page.mouse.move(x+3, y+3)
        page.mouse.up()
        assert page.locator("#areaSelect").input_value() == "关西"
        assert svg.get_attribute("viewBox") == view
        page.locator("#allRoutes").click()
        page.mouse.move(x, y)
        page.mouse.down()
        page.mouse.move(x+45, y+10, steps=5)
        page.mouse.up()
        moved = svg.get_attribute("viewBox")
        assert moved != view and page.locator("#areaSelect").input_value() == ""
        page.mouse.move(x+90, y+30)
        assert svg.get_attribute("viewBox") == moved
        page.locator("#reset").click()
        assert svg.get_attribute("viewBox") == "0 0 1100 810"
        # Stacked layouts must reserve vertical space for the absolute SVG.
        for width in (683, 390, 680, 981, 1040, 1041, 1440):
            page.set_viewport_size({"width": width, "height": 820})
            box = page.locator("#map").bounding_box()
            assert box and box["height"] >= 280, (width, box)
            assert page.locator("#map .card").first.is_visible()
            assert page.locator("#timeline").bounding_box()["y"] >= box["y"] + box["height"] - 1
        for width in (685, 538):
            page.set_viewport_size({"width": width, "height": 621})
            page.evaluate("window.scrollTo(0,0)")
            initial_view = svg.get_attribute("viewBox")
            timeline = page.locator("#timeline").bounding_box()
            assert timeline["y"] + timeline["height"] <= 621
            for name in ("九州", "北海道", "四国", "关西"):
                page.locator(f"[data-area='{name}'] .card").click()
                assert page.locator("#areaSelect").input_value() == name
                assert svg.get_attribute("viewBox") == initial_view
                assert page.evaluate("window.scrollY") == 0
                assert page.locator("#timeline").bounding_box() == timeline
        page.select_option("#areaSelect", "中国")
        page.select_option("#peer", "九州")
        page.locator("#plus").click()
        view = svg.get_attribute("viewBox")
        selected_time = page.locator("#moment").inner_text()
        for lang, name in (("en", "Chugoku"), ("ja", "中国"), ("zh", "中国")):
            page.select_option("#language", lang)
            assert name in page.locator("#netPanel h2").inner_text()
            assert page.locator("#peer").input_value() == "九州"
            assert page.locator("#moment").inner_text() == selected_time
            assert svg.get_attribute("viewBox") == view
            assert page.evaluate("document.body.scrollWidth <= innerWidth")
        page.locator(".trace svg").first.click()
        assert page.locator("#moment").inner_text() != selected_time
        page.select_option("#language", "en")
        page.reload()
        assert page.locator("#language").input_value() == "en"
        assert page.locator("#areaSelect option[value='九州']").text_content() == "Kyushu"
        page.click("#gridOpen")
        page.wait_for_selector("#gridArea")
        page.select_option("#gridSlot", "47")
        assert "23:30" in page.inner_text("#researchBody")
        page.click("#rClose")
        page.click("#buyOpen")
        page.fill("#tradeAt", DAY+"T10:05:00")
        page.select_option("#slot", "26")
        page.fill("#mw", "10")
        page.fill("#price", "22")
        page.click("#purchase button")
        page.wait_for_selector("#answer table")
        assert "Snapshot covers volume" in page.inner_text("#answer")
        assert "5.000 MWh" in page.inner_text("#answer")
        page.fill("#tradeAt", DAY+"T09:59:00")
        page.click("#purchase button")
        page.wait_for_selector("#answer table")
        assert "Insufficient data" in page.inner_text("#answer")
        assert "Snapshot covers volume" not in page.inner_text("#answer")
        page.reload()
        page.click("#buyOpen")
        assert page.locator("#orderList option").count() == 3
        page.select_option("#orderList", "0")
        page.wait_for_selector("#answer table")
        assert "Snapshot covers volume" in page.inner_text("#answer")
        page.click("#rClose")
        for lang in ("ja", "en", "zh"):
            page.select_option("#language", lang)
            for width in (390, 1280):
                page.set_viewport_size({"width": width, "height": 790})
                for button in ("#gridOpen", "#buyOpen"):
                    page.click(button)
                    if button == "#gridOpen":
                        page.wait_for_selector("#gridArea")
                    assert page.locator("#researchDialog").evaluate("e=>e.scrollWidth <= e.clientWidth")
                    page.click("#rClose")
        if "--screenshots" in sys.argv:
            page.set_viewport_size({"width": 1360, "height": 1380})
            page.click("#buyOpen")
            page.select_option("#orderList", "0")
            page.wait_for_selector("#answer table")
            page.locator("#researchDialog").screenshot(
                path=ROOT / "docs/purchase.png", animations="disabled",
                style="#researchDialog .scroll {max-height: none}",
            )
        browser.close()


if __name__ == "__main__":
    test_map()
