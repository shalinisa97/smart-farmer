"""Fetch CC-licensed crop and hero photographs from Wikimedia Commons.

Run from the repository root:
    .venv\\Scripts\\python.exe scripts\\fetch_images.py

The script downloads landscape photographs into frontend/public/images, resizes/crops them with
Pillow and writes attribution metadata to frontend/src/data/image_credits.json (rendered in the
footer / About page and summarised in docs/IMAGE_CREDITS.md). All images are CC-BY / CC-BY-SA /
CC0 / public domain; each carries author + licence + source URL.
"""
from __future__ import annotations

import html
import io
import json
import re
import sys
import time
from pathlib import Path

import httpx
from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
OUT_DIR = ROOT / "frontend" / "public" / "images"
CREDITS_JSON = ROOT / "frontend" / "src" / "data" / "image_credits.json"
OUT_DIR.mkdir(parents=True, exist_ok=True)
CREDITS_JSON.parent.mkdir(parents=True, exist_ok=True)

API = "https://commons.wikimedia.org/w/api.php"
HEADERS = {
    "User-Agent": "SmartFarmerDemoBot/1.0 (educational demo project; contact: smartfarmer-demo@example.com) httpx",
    "Accept": "application/json",
}

# target file -> (search query, alternative queries, preferred crop size)
TARGETS: dict[str, dict] = {
    "crops/rice.jpg": {"queries": ["Paddy field India", "Rice paddy field Kerala"], "size": (900, 600)},
    "crops/wheat.jpg": {"queries": ["Wheat field Punjab India", "Wheat field India"], "size": (900, 600)},
    "crops/maize.jpg": {"queries": ["Maize field India", "Corn field maize plants"], "size": (900, 600)},
    "crops/ragi.jpg": {"queries": ["Finger millet field", "Ragi crop field Karnataka"], "size": (900, 600)},
    "crops/chickpea.jpg": {"queries": ["Chickpea field in Tamil Nadu", "Chickpea field"], "size": (900, 600)},
    "crops/green_gram.jpg": {"queries": ["Mung bean field", "Green gram plants"], "size": (900, 600)},
    "crops/groundnut.jpg": {"queries": ["Groundnut field India", "Peanut field"], "size": (900, 600)},
    "crops/soybean.jpg": {"queries": ["Soybean field", "Soyabean crop field India"], "size": (900, 600)},
    "crops/mustard.jpg": {"queries": ["Mustard field India", "Yellow mustard field"], "size": (900, 600)},
    "crops/cotton.jpg": {"queries": ["Cotton field India", "Cotton boll plant"], "size": (900, 600)},
    "crops/tomato.jpg": {"queries": ["Tomato field", "Tomato plants farm"], "size": (900, 600)},
    "crops/onion.jpg": {"queries": ["Onion field India", "Onion farm"], "size": (900, 600)},
    "crops/potato.jpg": {"queries": ["Potato field", "Potato plants field"], "size": (900, 600)},
    "crops/chilli.jpg": {"queries": ["Chilli field India", "Chili pepper plants farm"], "size": (900, 600)},
    "hero-farm.jpg": {"queries": ["Paddy fields India sunset", "Indian farmer field"], "size": (1400, 1000)},
    "section-field.jpg": {"queries": ["Terraced fields India", "Vegetable farm India"], "size": (1200, 800)},
    "section-market.jpg": {"queries": ["Vegetable market India", "Market in India vegetables"], "size": (1200, 800)},
}


def strip_html(text: str) -> str:
    return re.sub(r"\s+", " ", html.unescape(re.sub(r"<[^>]+>", "", text or ""))).strip()


def get_with_retry(url: str, params: dict | None = None, timeout: int = 30, attempts: int = 5) -> httpx.Response:
    """GET with polite backoff when Wikimedia rate-limits (HTTP 429)."""
    delay = 6
    last_exc: Exception | None = None
    for _ in range(attempts):
        try:
            r = httpx.get(url, params=params, headers=HEADERS, timeout=timeout, follow_redirects=True)
            if r.status_code == 429:
                wait = int(r.headers.get("Retry-After") or delay)
                print(f"  429 rate limit — waiting {min(wait, 45)}s")
                time.sleep(min(wait, 45))
                delay = min(delay * 2, 45)
                continue
            r.raise_for_status()
            return r
        except Exception as exc:  # pragma: no cover - network hiccup
            last_exc = exc
            time.sleep(delay)
            delay = min(delay * 2, 45)
    raise RuntimeError(f"request failed after retries: {last_exc}")


def search(query: str, limit: int = 8) -> list[dict]:
    params = {
        "action": "query", "format": "json", "generator": "search", "gsrsearch": query,
        "gsrnamespace": 6, "gsrlimit": limit, "prop": "imageinfo",
        "iiprop": "url|extmetadata|size|mime", "iiurlwidth": 1400,
    }
    r = get_with_retry(API, params=params)
    pages = (r.json().get("query") or {}).get("pages") or {}
    return sorted(pages.values(), key=lambda p: p.get("index", 0))


def pick(candidates: list[dict]) -> dict | None:
    scored = []
    for p in candidates:
        ii = (p.get("imageinfo") or [{}])[0]
        meta = ii.get("extmetadata") or {}
        w, h = ii.get("width") or 0, ii.get("height") or 0
        mime = ii.get("mime") or ""
        if not w or not h or "jpeg" not in mime:
            continue
        title = p.get("title", "")
        if re.search(r"map|logo|diagram|chart|locator|flag|stamp|coin|poster|drawing|illustration", title, re.I):
            continue
        ratio = w / h
        if ratio < 1.15 or ratio > 2.2:
            continue
        score = (ii.get("width", 0) >= 1600) * 2 + (1.25 <= ratio <= 1.8) * 2
        scored.append((score, -p.get("index", 99), p))
    scored.sort(key=lambda t: (t[0], t[1]), reverse=True)
    return scored[0][2] if scored else None


def fetch_bytes(url: str) -> bytes:
    r = get_with_retry(url, timeout=60)
    return r.content


def process(raw: bytes, size: tuple[int, int], out: Path) -> bool:
    try:
        img = Image.open(io.BytesIO(raw)).convert("RGB")
    except Exception:
        return False
    tw, th = size
    tr = tw / th
    w, h = img.size
    r = w / h
    if r > tr:  # too wide -> crop sides
        nw = int(h * tr)
        left = (w - nw) // 2
        img = img.crop((left, 0, left + nw, h))
    else:  # too tall -> crop top/bottom (slightly above centre keeps horizons pleasant)
        nh = int(w / tr)
        top = int((h - nh) * 0.38)
        img = img.crop((0, top, w, top + nh))
    img = img.resize((tw, th), Image.LANCZOS)
    out.parent.mkdir(parents=True, exist_ok=True)
    img.save(out, "JPEG", quality=84, optimize=True, progressive=True)
    return True


def main() -> int:
    credits: dict[str, dict] = {}
    if CREDITS_JSON.exists():
        try:
            credits = json.loads(CREDITS_JSON.read_text(encoding="utf-8"))
        except Exception:
            credits = {}
    only = set(sys.argv[1:])
    failures = []
    for rel, cfg in TARGETS.items():
        if only and rel not in only:
            continue
        out = OUT_DIR / rel
        if out.exists() and rel not in only:
            print("exists", rel)
            continue
        chosen = None
        for q in cfg["queries"]:
            try:
                chosen = pick(search(q))
            except Exception as exc:  # pragma: no cover - network hiccup
                print("  search error", q, exc)
            if chosen:
                break
            time.sleep(2.5)
        if not chosen:
            failures.append(rel)
            print("NO CANDIDATE", rel)
            continue
        ii = chosen["imageinfo"][0]
        meta = ii.get("extmetadata") or {}
        url = ii.get("thumburl") or ii.get("url")
        try:
            raw = fetch_bytes(url)
            if not process(raw, cfg["size"], out):
                raise RuntimeError("not a valid image")
        except Exception as exc:
            failures.append(rel)
            print("FAILED", rel, exc)
            continue
        credits[rel] = {
            "file": rel.replace("\\", "/"),
            "title": chosen.get("title", "").replace("File:", ""),
            "author": strip_html((meta.get("Artist") or {}).get("value", ""))[:160] or "Wikimedia Commons contributor",
            "license": strip_html((meta.get("LicenseShortName") or {}).get("value", "")) or "See source",
            "license_url": strip_html((meta.get("LicenseUrl") or {}).get("value", "")),
            "source": ii.get("descriptionurl") or ("https://commons.wikimedia.org/wiki/" + chosen.get("title", "").replace(" ", "_")),
            "query": cfg["queries"][0],
        }
        print("ok", rel, "<-", credits[rel]["title"], "|", credits[rel]["license"], "|", credits[rel]["author"][:50])
        time.sleep(2.5)
    CREDITS_JSON.write_text(json.dumps(credits, ensure_ascii=False, indent=2), encoding="utf-8")
    print("credits written:", len(credits), "failures:", failures)
    return 1 if failures else 0


if __name__ == "__main__":
    raise SystemExit(main())
