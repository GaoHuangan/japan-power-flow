import json
import logging
import re
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Thread

import collector
import market
import observations

ARCHIVE = Path(__file__).with_name("history")


def archive(source):
    raw = source.CACHE.read_bytes()
    data = json.loads(raw)
    day = data["checked"][:10]
    folder = ARCHIVE / day
    folder.mkdir(exist_ok=True, parents=True)
    target = folder / source.CACHE.name
    tmp = target.with_suffix(".tmp")
    tmp.write_bytes(raw)
    tmp.replace(target)
    observations.archive_cache(data)


def worker(collect):
    while True:
        start = time.monotonic()
        try:
            collect()
            archive(market if collect is market.collect else collector)
        except Exception:
            logging.getLogger(__name__).exception("%s update failed", collect.__module__)
        time.sleep(max(30, 300 - (time.monotonic() - start)))


class Handler(BaseHTTPRequestHandler):
    def do_GET(self):
        obs = re.fullmatch(r"/api/observations/(\d{4}-\d{2}-\d{2})(?:/(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}))?", self.path)
        if obs:
            try:
                payload = observations.snapshot(*obs.groups())
            except ValueError:
                return self.send_error(400)
            return self.send_bytes(json.dumps(payload, ensure_ascii=False, allow_nan=False).encode(), "application/json")
        files = {"/": ("index.html", "text/html; charset=utf-8"),
                 "/analysis.js": ("analysis.js", "text/javascript; charset=utf-8"),
                 "/analysis.css": ("analysis.css", "text/css"),
                 "/japan.svg": ("japan.svg", "image/svg+xml"),
                 "/locales.js": ("locales.js", "text/javascript; charset=utf-8"),
                 "/app.js": ("app.js", "text/javascript; charset=utf-8"),
                 "/style.css": ("style.css", "text/css"),
                 "/api/market": ("market.json", "application/json"),
                 "/api/flow": ("snapshot.json", "application/json")}
        match = re.fullmatch(r"(/api/(?:flow|market))/(\d{4}-\d{2}-\d{2})", self.path)
        if self.path == "/api/dates":
            days = [p.parent.name for p in ARCHIVE.glob("*/market.json")
                    if p.with_name("snapshot.json").exists() and re.fullmatch(r"\d{4}-\d{2}-\d{2}", p.parent.name)]
            return self.send_bytes(json.dumps(sorted(days, reverse=True)).encode(), "application/json")
        if match:
            name, mime = files[match[1]]
            path = ARCHIVE / match[2] / name
            if not path.is_file():
                return self.send_error(404)
            return self.send_bytes(path.read_bytes(), mime)
        if self.path not in files:
            self.send_error(404)
            return
        name, mime = files[self.path]
        path = Path(__file__).with_name(name)
        data = path.read_bytes() if path.exists() else b'{"lines":[]}'
        self.send_bytes(data, mime)

    def send_bytes(self, data, mime):
        self.send_response(200)
        self.send_header("Content-Type", mime)
        self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)


if __name__ == "__main__":
    server = ThreadingHTTPServer(("127.0.0.1", 8765), Handler)
    for job in (observations.worker, observations.slow_worker):
        Thread(target=job, daemon=True).start()
    for task in (market.collect, collector.collect):
        Thread(target=worker, args=(task,), daemon=True).start()
    print("http://127.0.0.1:8765", flush=True)
    server.serve_forever()
