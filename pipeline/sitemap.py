"""web/public/sitemap.xml ve robots.txt: sitedeki her sayfanın adresi.

run_pipeline.py her çalışmada yazar. Tek başına çalıştırılırsa (python pipeline/sitemap.py) üretilmiş JSON'ları okur.
"""
from __future__ import annotations

import json
import logging
from xml.sax.saxutils import escape

import config

log = logging.getLogger("pipeline.sitemap")

# site.json boşken yazılır; web derlemesi yerine Cloudflare'in verdiği adresi koyar (web/prerender.ts ile aynı)
PLACEHOLDER = "https://site-adresi.invalid"
SITE_JSON = config.OUTPUT_DIR.parents[1] / "site.json"
MAX_URLS = 50_000  # sitemap protokolünün sınırı


def site_url() -> str:
    return json.loads(SITE_JSON.read_text(encoding="utf-8"))["url"].rstrip("/") or PLACEHOLDER


def _played(fixtures: list[dict]) -> dict[str, str]:
    """Takımın son oynadığı maçın günü"""
    last: dict[str, str] = {}
    for f in fixtures:
        if f["status"] == "FINISHED":
            for team in (f["home_team_id"], f["away_team_id"]):
                last[team] = max(last.get(team, ""), f["date"][:10])
    return last


def page_dates(files: dict) -> dict[str, str | None]:
    """{adres: sayfanın içeriğinin en son değiştiği gün}. Bilinmiyorsa None, arama motoruna uydurma tarih verilmez."""
    leagues = [files[f"leagues/{code}"] for code in config.LEAGUES]
    cups, qualifiers = files["uefa_tournaments"]["tournaments"], files["uefa_tournaments"]["qualifiers"]
    fixtures = [f for x in (*leagues, *cups) for f in x["fixtures"]] + qualifiers
    last = _played(fixtures)
    pages: dict[str, str | None] = dict.fromkeys(
        ["/", "/players", "/teams", "/national-teams", "/compare", "/match-simulator", "/builder", *(f"/uefa/{c['id']}" for c in cups)])
    for lg in leagues:
        pages |= dict.fromkeys(f"/{page}/{lg['id']}" for page in ("league", "simulator", "players", "teams"))
    pages |= {f"/team/{t['id']}": last.get(t["id"]) for x in (*leagues, *cups) for t in x["teams"]}
    pages |= {f"/player/{p['id']}": p["recent_matches"][0]["date"] if p["recent_matches"] else None
              for lg in leagues for p in lg["players"]}
    pages |= {f"/national-team/{t['id']}": None for t in files["national_teams"]["teams"]}
    pages |= {f"/match/{f['id']}": f["date"][:10] if f["status"] == "FINISHED" else None for f in fixtures}
    return pages


def sitemap(pages: dict[str, str | None], base: str) -> str:
    if len(pages) > MAX_URLS:
        raise ValueError(f"sitemap.xml en çok {MAX_URLS} adres taşır, {len(pages)} var; dosyayı böl.")
    rows = [f"<url><loc>{escape(base + path)}</loc>{f'<lastmod>{day}</lastmod>' if day else ''}</url>" for path, day in pages.items()]
    return ('<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'
            + "\n".join(rows) + "\n</urlset>\n")


def write(files: dict) -> None:
    base, pages = site_url(), page_dates(files)
    public = config.OUTPUT_DIR.parent
    (public / "sitemap.xml").write_text(sitemap(pages, base), encoding="utf-8")
    (public / "robots.txt").write_text(f"User-agent: *\nAllow: /\n\nSitemap: {base}/sitemap.xml\n", encoding="utf-8")
    log.info("sitemap.xml yazıldı: %d sayfa.", len(pages))


if __name__ == "__main__":
    logging.basicConfig(level=logging.INFO, format="%(message)s")
    names = ["uefa_tournaments", "national_teams", *(f"leagues/{code}" for code in config.LEAGUES)]
    write({n: json.loads((config.OUTPUT_DIR / f"{n}.json").read_text(encoding="utf-8")) for n in names})
