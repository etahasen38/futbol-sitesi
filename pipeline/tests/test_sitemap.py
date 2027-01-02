import xml.etree.ElementTree as ET

import config
import sitemap


def files():
    fixture = {"id": "tur-1-2026-a-b", "date": "2026-09-01T17:00:00Z", "home_team_id": "a", "away_team_id": "b", "status": "FINISHED"}
    empty = {"fixtures": [], "teams": [], "players": []}
    out = {f"leagues/{code}": {"id": code, **empty} for code in config.LEAGUES}
    out["leagues/TUR-1"] |= {
        "fixtures": [fixture, fixture | {"id": "tur-1-2026-b-a", "date": "2027-02-01T17:00:00Z", "status": "SCHEDULED"}],
        "teams": [{"id": "a"}, {"id": "b"}],
        "players": [{"id": "espn-1", "recent_matches": [{"date": "2026-09-01"}]}, {"id": "espn-2", "recent_matches": []}]}
    out["uefa_tournaments"] = {"qualifiers": [], "tournaments": [{"id": "UCL", "fixtures": [], "teams": [{"id": "a"}, {"id": "dis-takim"}]}]}
    out["national_teams"] = {"teams": [{"id": "turkiye"}]}
    return out


def test_every_page_is_listed_once_with_its_last_change():
    pages = sitemap.page_dates(files())
    assert pages["/team/a"] == pages["/player/espn-1"] == pages["/match/tur-1-2026-a-b"] == "2026-09-01"
    assert pages["/player/espn-2"] is pages["/match/tur-1-2026-b-a"] is pages["/team/dis-takim"] is None
    assert {"/", "/league/TUR-1", "/uefa/UCL", "/national-team/turkiye", "/match-simulator", "/builder"} <= set(pages)
    root = ET.fromstring(sitemap.sitemap(pages, "https://ornek.com"))
    locs = [e.text for e in root.iter("{http://www.sitemaps.org/schemas/sitemap/0.9}loc")]
    assert len(locs) == len(set(locs)) == len(pages)
    assert "https://ornek.com/team/a" in locs


def test_site_json_decides_the_address(tmp_path, monkeypatch):
    monkeypatch.setattr(sitemap, "SITE_JSON", tmp_path / "site.json")
    monkeypatch.setattr(config, "OUTPUT_DIR", tmp_path / "data")
    for url, expected in (("", sitemap.PLACEHOLDER), ("https://ornek.com/", "https://ornek.com")):
        (tmp_path / "site.json").write_text(f'{{"url": "{url}"}}')
        sitemap.write(files())
        assert f"Sitemap: {expected}/sitemap.xml" in (tmp_path / "robots.txt").read_text()
