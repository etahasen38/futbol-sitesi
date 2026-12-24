import json
from datetime import date

import pandas as pd
import pytest
import requests

import common
import config
import fetch_daily
import fetch_history
from teams import TEAMS, _LOOKUP, team_id


class Response:
    def __init__(self, body=None, status=200, headers=None):
        self.status_code, self.headers = status, headers or {}
        self.content = body if isinstance(body, bytes) else json.dumps(body).encode()

    def json(self):
        return json.loads(self.content)


def event(home, away, score=None, status="STATUS_FULL_TIME", day="2026-08-14"):
    done = score is not None
    h, a = score or (0, 0)
    return {"season": {"year": 2026}, "date": f"{day}T18:00Z",
            "status": {"type": {"name": status if done else "STATUS_SCHEDULED", "completed": done}},
            "competitions": [{"competitors": [
                {"homeAway": "home", "score": str(h), "team": {"displayName": home}},
                {"homeAway": "away", "score": str(a), "team": {"displayName": away}}]}]}


def roster(first_id, year=2026, apps=2):
    return {"season": {"year": year}, "athletes": [
        {"id": str(first_id + i), "displayName": f"Oyuncu {first_id + i}", "position": {"abbreviation": "D"},
         "dateOfBirth": "2000-01-01T08:00Z",
         "statistics": {"splits": {"categories": [{"stats": [
             {"name": "appearances", "value": apps}, {"name": "subIns", "value": min(apps, 1)}]}]}}}
        for i in range(16)]}


CSV = b"Date,HomeTeam,AwayTeam,FTHG,FTAG,HS\n14/08/2026,Galatasaray,Fenerbahce,2,1,10\n"


class FakeWeb:
    """İki takımlı sahte lig. `broken` ile seçilen adresler bozulur."""

    def __init__(self):
        self.broken = {}
        self.events = [event("Galatasaray", "Fenerbahce", (2, 1)), event("Fenerbahce", "Galatasaray")]
        self.calls = []

    def get(self, url, params=None, **_):
        self.calls.append(url)
        for part, answer in self.broken.items():
            if part in url:
                if isinstance(answer, Exception):
                    raise answer
                return answer
        if "football-data" in url:
            return Response(CSV)
        if "scoreboard" in url:
            return Response({"events": self.events if params["dates"] == 2026 else []})
        if url.endswith("/teams"):
            return Response({"sports": [{"leagues": [{"teams": [
                {"team": {"id": "1", "displayName": "Galatasaray"}},
                {"team": {"id": "2", "displayName": "Fenerbahce"}}]}]}]})
        return Response(roster(100 if "/1/" in url else 200))


@pytest.fixture
def web(monkeypatch):
    fake = FakeWeb()
    monkeypatch.setattr(requests, "get", fake.get)
    return fake


def status():
    return json.loads(config.STATUS_JSON.read_text())


DOWN = {"": requests.ConnectionError()}


# --- Günlük çekim ---

def test_live_run(web):
    assert fetch_daily.main([]) == 0
    fx = pd.read_csv(config.FIXTURES_CSV)
    assert list(fx["status"]).count("FINISHED") == 1
    assert fx.loc[fx.status == "SCHEDULED", "home_goals"].isna().all()
    assert len(pd.read_csv(config.PLAYERS_CSV)) == 32
    assert status()["all_live"]


def test_outage_keeps_last_good(web):
    fetch_daily.main([])
    fixtures, players = config.FIXTURES_CSV.read_text(), pd.read_csv(config.PLAYERS_CSV)
    web.broken = DOWN
    assert fetch_daily.main([]) == 0
    assert config.FIXTURES_CSV.read_text() == fixtures
    after = pd.read_csv(config.PLAYERS_CSV)
    assert set(after["source"]) == {"last_good"}
    pd.testing.assert_frame_equal(after.drop(columns="source"), players.drop(columns="source"))
    assert not status()["all_live"]


def test_rate_limit_falls_back_to_seed_and_says_so(web, caplog):
    fetch_daily.main(["--write-seed"])
    config.PLAYERS_CSV.unlink()
    web.broken = {"/roster": Response({}, 429, {"Retry-After": "3600"})}
    web.calls.clear()
    assert fetch_daily.main([]) == 0
    assert sum("/roster" in u for u in web.calls) == 1  # limit gelince kaynağı zorlamaz
    assert "SEED (YEDEK) KADRO KULLANILIYOR" in caplog.text
    assert set(pd.read_csv(config.PLAYERS_CSV)["source"]) == {"seed"}
    # Sonraki çalıştırmada da seed, "son geçerli veri" gibi gösterilmez.
    fetch_daily.main([])
    assert set(pd.read_csv(config.PLAYERS_CSV)["source"]) == {"seed"}


def test_one_broken_squad_does_not_affect_the_other(web):
    fetch_daily.main([])
    web.broken = {"/2/roster": Response({"season": {"year": 2026}, "athletes": []})}
    assert fetch_daily.main([]) == 0
    assert status()["leagues"]["TUR-1"]["player_teams_by_source"] == \
        {"live": 1, "last_good": 1, "seed": 0, "none": 0}


def test_squad_with_lost_stats_is_rejected(web):
    fetch_daily.main([])
    web.broken = {"/1/roster": Response(roster(100, apps=0))}
    fetch_daily.main([])
    assert status()["leagues"]["TUR-1"]["player_teams_by_source"]["last_good"] == 1


def test_incomplete_fixture_list_is_rejected(web):
    fetch_daily.main([])
    web.events = web.events[:1]
    fetch_daily.main([])
    assert len(pd.read_csv(config.FIXTURES_CSV)) == 2
    assert status()["leagues"]["TUR-1"]["fixtures_source"] == "last_good"


def test_malformed_payload_does_not_crash(web):
    fetch_daily.main([])
    web.broken = {"scoreboard": Response({"events": [{"bozuk": 1}]}), "/teams": Response({"sports": []})}
    assert fetch_daily.main([]) == 0
    web.broken = {"espn": Response(b"<html>bakim</html>")}
    assert fetch_daily.main([]) == 0


def test_no_data_anywhere_exits_1_without_writing(web):
    web.broken = DOWN
    assert fetch_daily.main([]) == 1
    assert not config.FIXTURES_CSV.exists() and not config.PLAYERS_CSV.exists()


def test_seed_not_overwritten_when_not_live(web):
    fetch_daily.main(["--write-seed"])
    before = config.PLAYERS_SEED_CSV.read_text()
    web.broken = {"/roster": Response({}, 429, {"Retry-After": "3600"})}
    fetch_daily.main(["--write-seed"])
    assert config.PLAYERS_SEED_CSV.read_text() == before


def test_second_source_completes_missing_result(web):
    web.events = [event("Galatasaray", "Fenerbahce"), event("Fenerbahce", "Galatasaray")]
    fetch_daily.main([])
    fx = pd.read_csv(config.FIXTURES_CSV).set_index("home_team_id")
    assert fx.loc["galatasaray", "status"] == "FINISHED" and fx.loc["galatasaray", "home_goals"] == 2


def test_postponed_match_is_scheduled_with_same_id():
    lg = config.LEAGUES["T1"]
    a = fetch_daily.parse_espn_events([event("Galatasaray", "Fenerbahce", (0, 0), "STATUS_POSTPONED")], lg)
    b = fetch_daily.parse_espn_events([event("Galatasaray", "Fenerbahce", (1, 0), day="2026-11-02")], lg)
    assert a.loc[0, "status"] == "SCHEDULED" and pd.isna(a.loc[0, "home_goals"])
    assert b.loc[0, "status"] == "FINISHED" and a.loc[0, "id"] == b.loc[0, "id"]


def test_age():
    assert fetch_daily.age_on("2000-12-25", date(2026, 12, 24)) == 25
    assert fetch_daily.age_on("2000-12-24", date(2026, 12, 24)) == 26
    assert fetch_daily.age_on(None, date(2026, 12, 24)) is None


# --- Geçmiş ---

HISTORY = (b"Date,HomeTeam,AwayTeam,FTHG,FTAG,HS\n"
           b"14/08/2025,Galatasaray,Fenerbahce,2,1,10\n02/03/2026,Fenerbahce,Galatasaray,3,0,\n")


def test_history_downloads_once_unless_forced(web):
    web.broken = {"football-data": Response(HISTORY)}
    assert fetch_history.main([]) == 0
    df = pd.read_csv(config.HISTORY_CSV)
    assert list(df["date"]) == ["2025-08-14", "2026-03-02"]
    assert list(df["awarded"]) == [False, True]
    assert fetch_history.main([]) == 0 and len(web.calls) == 1
    assert fetch_history.main(["--force"]) == 0 and len(web.calls) == 2


def test_history_failure_keeps_old_file(web):
    web.broken = {"football-data": Response(HISTORY)}
    fetch_history.main([])
    before = config.HISTORY_CSV.read_text()
    web.broken = {"football-data": Response({}, 503)}
    assert fetch_history.main(["--force"]) == 1
    assert config.HISTORY_CSV.read_text() == before


# --- Yardımcılar ---

def test_team_names_from_all_sources_agree():
    for names in (["Man United", "Man Utd", "Manchester United"], ["Buyuksehyr", "Istanbul Basaksehir"],
                  ["Goztep", "Goztepe", "Göztepe"], ["Nott'm Forest", "Nottingham Forest"],
                  ["Erzurumspor", "Erzurum BB"]):
        assert len({team_id(n) for n in names}) == 1


def test_aliases_do_not_collide():
    for tid, (name, aliases) in TEAMS.items():
        assert all(_LOOKUP[common.slugify(a)] == tid for a in (tid, name, *aliases))


def test_season_rolls_over_in_july(monkeypatch):
    monkeypatch.delenv("FUTBOL_SEASON", raising=False)
    assert config.season_start_year(date(2027, 6, 30)) == 2026
    assert config.season_start_year(date(2027, 7, 1)) == 2027
    assert config.season_code(2026) == "2627"
