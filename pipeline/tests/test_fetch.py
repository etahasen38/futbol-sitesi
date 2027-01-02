import json
from datetime import date

import pandas as pd
import pytest
import requests

import common
import config
import espn
import fetch_daily
import fetch_history
from teams import TEAMS, _LOOKUP, TeamRegistry, team_id

NAMES = {1: "Galatasaray", 2: "Fenerbahce", 9: "Omonia"}


class Response:
    def __init__(self, body=None, status=200, headers=None):
        self.status_code, self.headers = status, headers or {}
        self.content = body if isinstance(body, bytes) else json.dumps(body).encode()

    def json(self):
        return json.loads(self.content)


def event(eid, home, away, score=None, status="STATUS_FULL_TIME", day="2026-08-14", season=2026, slug="2026-27-lig"):
    done = score is not None
    h, a = score or (0, 0)
    return {"id": str(eid), "season": {"year": season, "slug": slug}, "date": f"{day}T18:00Z",
            "status": {"type": {"name": status if done else "STATUS_SCHEDULED", "completed": done}},
            "competitions": [{"competitors": [
                {"homeAway": side, "score": str(g), "team": {"id": str(t), "displayName": NAMES[t]}}
                for side, t, g in (("home", home, h), ("away", away, a))]}]}


def lineup(team, first, goals=0):
    """11 kişilik kadro; ilk oyuncu 60. dakikada çıkar, yerine first+11 girer."""
    def stat(n):
        return [{"name": "totalGoals", "value": float(n)}, {"name": "goalAssists", "value": 0.0}]

    sub = [{"clock": {"displayValue": "60'"}, "substitution": True, "redCard": False}]
    players = [{"starter": True, "subbedIn": False, "subbedOut": i == 0, "formationPlace": str(i + 1),
                "athlete": {"id": str(first + i), "displayName": f"Oyuncu {first + i}"},
                "stats": stat(goals if i == 8 else 0), "plays": sub if i == 0 else None} for i in range(11)]
    bench = [{"starter": False, "subbedIn": i == 11, "subbedOut": False, "formationPlace": "0",
              "athlete": {"id": str(first + i), "displayName": f"Oyuncu {first + i}"}, "stats": stat(0),
              "plays": sub if i == 11 else None} for i in (11, 12)]
    return {"team": {"id": str(team), "displayName": NAMES[team]}, "formation": "4-3-3", "roster": players + bench}


def squad(first):
    return {"athletes": [{"id": str(first + i), "displayName": f"Oyuncu {first + i}",
                          "position": {"abbreviation": "GDMF"[min(i // 4, 3)]},
                          "dateOfBirth": "2000-01-01T08:00Z"} for i in range(16)]}


class FakeWeb:
    """İki takımlı lig ve bir kupa. `broken` ile seçilen adresler bozulur."""

    def __init__(self):
        self.broken, self.calls = {}, []
        self.events = {
            ("tur.1", 2025): [event(10, 1, 2, (2, 1), season=2025, day="2025-08-14"),
                              event(11, 2, 1, (3, 0), season=2025, day="2025-12-02")],
            ("tur.1", 2026): [event(20, 1, 2, (2, 1)), event(21, 2, 1, day="2026-12-30")],
            ("uefa.champions", 2025): [event(30, 1, 9, (1, 1), season=2025, day="2025-09-16", slug="league-phase")],
            ("uefa.champions", 2026): [event(31, 9, 1, (0, 1), day="2026-09-16", slug="league-phase")]}

    def get(self, url, params=None, **_):
        self.calls.append(url)
        for part, answer in self.broken.items():
            if part in url:
                if isinstance(answer, Exception):
                    raise answer
                return answer
        slug = url.split("/soccer/")[-1].split("/")[0]
        if "football-data" in url:
            return Response(b"Date,HomeTeam,AwayTeam,FTHG,FTAG,HS\n")
        if "scoreboard" in url:
            return Response({"events": self.events.get((slug, params["dates"]), [])})
        if "summary" in url:
            return Response({"rosters": [lineup(1, 100, goals=1), lineup(2, 200)]})
        return Response(squad(100 if "/1/" in url else 200))

    def count(self, part):
        return sum(part in u for u in self.calls)


@pytest.fixture
def web(monkeypatch):
    fake = FakeWeb()
    monkeypatch.setattr(requests, "get", fake.get)
    return fake


@pytest.fixture
def cached(web):
    assert fetch_history.main([]) == 0
    assert fetch_daily.main([]) == 0
    web.calls.clear()
    return web


DOWN = {"": requests.ConnectionError()}


def files():
    return {p: p.read_text() for p in config.CACHE_DIR.rglob("*.csv")}


# --- Cache ---

def test_first_run_fills_the_cache(cached):
    m = fetch_history.load_matches()
    assert len(m) == 6 and list(m["event_id"]) == [10, 30, 11, 20, 31, 21]
    lineups = fetch_daily.load_lineups()
    assert set(lineups["event_id"]) == {10, 11, 20, 30, 31}
    assert (config.LINEUPS_DIR / "TUR-1" / "2026-08.csv").exists()
    assert len(pd.read_csv(config.SQUADS_CSV)) == 32


def test_second_run_asks_only_for_the_current_season(cached):
    assert fetch_history.main([]) == 0
    assert cached.calls == []                       # geçmiş sezon bir daha indirilmez
    fetch_daily.main([])
    assert cached.count("/summary") == 0            # cache'teki maçın kadrosu istenmez
    assert cached.count("/scoreboard") == 4         # yalnızca güncel sezonun iki takvim yılı


def test_only_the_new_match_is_fetched(cached):
    cached.events["tur.1", 2026][1] = event(21, 2, 1, (0, 0), day="2026-12-20")
    fetch_daily.main([])
    assert cached.count("/summary") == 1
    assert 21 in set(fetch_daily.load_lineups()["event_id"])


def test_outage_keeps_everything(cached):
    before = files()
    cached.broken = DOWN
    assert fetch_daily.main([]) == 0
    assert files() == before


def test_rate_limit_stops_asking_and_next_run_resumes(web):
    fetch_history.main([])
    web.broken = {"/summary": Response({}, 429, {"Retry-After": "3600"})}
    web.calls.clear()
    assert fetch_daily.main([]) == 0
    assert web.count("/summary") == 1
    web.broken = {}
    fetch_daily.main([])
    assert fetch_daily.load_lineups()["event_id"].nunique() == 5


def test_no_data_anywhere_exits_1(web):
    web.broken = DOWN
    assert fetch_history.main([]) == 1 and fetch_daily.main([]) == 1
    assert not config.MATCHES_DIR.exists()


def test_incomplete_or_malformed_fixtures_are_rejected(cached):
    path = fetch_history.season_path("TUR-1", 2026)
    before = path.read_text()
    cached.events["tur.1", 2026] = cached.events["tur.1", 2026][:1]
    fetch_daily.main([])
    cached.broken = {"scoreboard": Response({"events": [{"bozuk": 1}]})}
    assert fetch_daily.main([]) == 0
    assert path.read_text() == before


def test_short_squad_keeps_the_old_one(cached):
    before = config.SQUADS_CSV.read_text()
    cached.broken = {"/2/roster": Response({"athletes": []})}
    assert fetch_daily.main([]) == 0
    assert config.SQUADS_CSV.read_text() == before


def test_unfinished_past_season_is_downloaded_again(cached):
    path = fetch_history.season_path("TUR-1", 2025)
    df = fetch_history.read_matches(path)
    df.loc[1, "status"] = "SCHEDULED"
    df.to_csv(path, index=False)
    assert fetch_history.main([]) == 0
    assert (fetch_history.read_matches(path)["status"] == "FINISHED").all()


# --- Ayrıştırma ---

def test_match_statuses():
    registry = TeamRegistry()
    df = espn.parse_events([
        event(1, 1, 2, (0, 0), "STATUS_POSTPONED"), event(2, 2, 1, (1, 1), "STATUS_FINAL_PEN"),
        event(3, 1, 9, (2, 0), slug="final"), event(4, 1, 2, (1, 0), season=2025)], "UCL", 2026, registry)
    df = df.set_index("event_id")
    assert list(df.index) == [1, 2, 3]
    assert df.loc[1, "status"] == "SCHEDULED" and pd.isna(df.loc[1, "home_goals"])
    assert df.loc[2, "extra_time"] and not df.loc[2, "neutral"]
    assert df.loc[3, "neutral"]


def test_lineup_minutes_goals_and_unused_subs():
    rows, names, _ = espn.parse_lineups({"rosters": [lineup(1, 100, goals=2)]}, 5, 90, TeamRegistry())
    by_player = {r[2]: r for r in rows}
    assert by_player[100][5] == 60 and by_player[111][5] == 30 and by_player[101][5] == 90
    assert by_player[108][6] == 2 and 112 not in by_player
    assert by_player[111][4] == 0 and names[100] == "Oyuncu 100"


def goal(team, clock, **extra):
    return {"scoringPlay": True, "team": {"id": str(team)}, "clock": {"displayValue": clock}, "type": {"type": "goal"}, **extra}


def summary(goals=(), score=(0, 0), commentary=(), **stats):
    sides = [lineup(1, 100), lineup(2, 200)]
    sides[0]["roster"][1]["stats"] = [{"name": k, "value": float(v)} for k, v in stats.items()]
    teams = [{"team": {"id": str(t)}, "score": str(s)} for t, s in zip((1, 2), score)]
    return {"rosters": sides, "keyEvents": list(goals), "commentary": list(commentary), "header": {"competitions": [{"competitors": teams}]}}


def stats_of(data):
    return {r[1]: dict(zip(espn.STAT_COLUMNS, r)) for r in espn.parse_stats(data, 5, 90)}


def test_goals_count_only_while_on_the_pitch():
    """100 numara 60. dakikada çıkar, yerine 111 girer."""
    out = stats_of(summary([goal(1, "10'"), goal(2, "60'"), goal(1, "61'"), goal(1, "90'+4'")], (3, 1)))
    on = {p: (out[p]["goals_for"], out[p]["goals_against"]) for p in (100, 111, 101, 201)}
    assert on == {100: (1, 1), 111: (2, 0), 101: (3, 1), 201: (1, 3)}
    assert stats_of(summary([goal(1, "10'")], (2, 0)))[101]["goals_for"] == ""        # eksik gol listesi kullanılmaz


def test_missing_statistics_stay_empty():
    shot = {"text": "Attempt missed. X right footed shot. Assisted by Y.", "play": {"type": {"type": "shot-off-target"}, "participants": [
        {"athlete": {"displayName": "Oyuncu 100"}}, {"athlete": {"displayName": "Oyuncu 101"}}]}}
    full = stats_of(summary(commentary=[shot], totalShots=3, shotsOnTarget=1, foulsCommitted=2))
    assert full[101]["shots"] == 3 and full[101]["key_passes"] == 1 and full[100]["shots"] == 0 and full[100]["key_passes"] == 0
    empty = stats_of(summary(totalShots=0))
    assert empty[101]["shots"] == empty[101]["saves"] == empty[101]["key_passes"] == ""


def test_old_matches_are_completed_once(cached):
    """İstatistiği eksik eski maç bir kez istenir, kadrosu yeniden yazılmaz; sonraki çalıştırma istek yapmaz."""
    before = fetch_daily.load_lineups()
    for path in config.STATS_DIR.rglob("*.csv"):
        path.unlink()
    fetch_daily.main([])
    assert cached.count("/summary") == 5 and fetch_daily.load_lineups().equals(before)
    assert set(fetch_daily.load_stats()["event_id"]) == set(before["event_id"])
    fetch_daily.main([])
    assert cached.count("/summary") == 5


def test_red_card_and_stoppage_time_minutes():
    side = lineup(1, 100)
    side["roster"][1]["plays"] = [{"clock": {"displayValue": "45'+2'"}, "redCard": True}]
    side["roster"][2]["stats"] = [{"name": "ownGoals", "value": 1.0}]
    side["roster"][3]["stats"] = [{"name": "yellowCards", "value": 1.0}]
    rows, _, incidents = espn.parse_lineups({"rosters": [side]}, 5, 90, TeamRegistry())
    assert {r[2]: r[5] for r in rows}[101] == 45
    assert incidents == [(5, 101, 1, 0, 0), (5, 102, 0, 1, 0), (5, 103, 0, 0, 1)]


def test_incidents_mark_lineup_rows(tmp_path, monkeypatch):
    monkeypatch.setattr(config, "LINEUPS_DIR", tmp_path / "lineups")
    monkeypatch.setattr(config, "INCIDENTS_CSV", tmp_path / "incidents.csv")
    path = fetch_daily.lineup_path("TUR-1", "2026-09-01")
    path.parent.mkdir(parents=True)
    pd.DataFrame([(5, "a", p, "4-3-3", 1, 90, 0, 0) for p in (1, 2)], columns=espn.LINEUP_COLUMNS).to_csv(path, index=False)
    assert (fetch_daily.load_lineups()[["red_cards", "own_goals", "yellow_cards"]] == 0).all(axis=None)
    fetch_daily.save_incidents([(5, 2, 1, 0, 0)])
    fetch_daily.save_incidents([(5, 2, 1, 0, 1), (6, 1, 0, 1, 0)])
    assert len(fetch_daily.load_incidents()) == 2
    assert fetch_daily.load_lineups()[["red_cards", "yellow_cards"]].values.tolist() == [[0, 0], [1, 1]]


def make_season(n=8):
    teams = [f"t{i}" for i in range(n)]
    pairs = [(h, a) for h in teams for a in teams if h != a]
    return pd.DataFrame([{**dict.fromkeys(espn.MATCH_COLUMNS), "event_id": i + 1, "season": 2025, "competition": "TUR-1",
                          "stage": "regular", "date": f"2025-{8 + i // 28:02d}-{i % 28 + 1:02d}T18:00:00Z",
                          "home_team_id": h, "away_team_id": a, "status": "FINISHED", "home_goals": i % 4,
                          "away_goals": i % 3, "neutral": False, "extra_time": False, "awarded": False}
                         for i, (h, a) in enumerate(pairs)]).astype({"home_goals": "Int64", "away_goals": "Int64"})


def test_cross_check_matches_names_by_results_and_repairs():
    ours = make_season()
    theirs = pd.DataFrame({"date": pd.to_datetime(ours["date"].str[:10]), "home": "Klub " + ours["home_team_id"],
                           "away": "Klub " + ours["away_team_id"], "home_goals": ours["home_goals"].astype(int),
                           "away_goals": ours["away_goals"].astype(int), "awarded": False})
    theirs.loc[4, "awarded"] = True
    out = fetch_history.cross_check(ours.drop(index=9), theirs, config.LEAGUES["TUR-1"], 2025)
    assert len(out) == len(ours)                                   # eksik maç eklendi
    assert out.loc[out["event_id"] < 0, "home_team_id"].tolist() == [ours.at[9, "home_team_id"]]
    assert out.loc[out["awarded"], "event_id"].tolist() == [5]


def test_football_data_awarded_flag():
    df = fetch_history.parse_football_data(
        b"Date,HomeTeam,AwayTeam,FTHG,FTAG,HS\n14/08/2025,A,B,2,1,10\n02/03/2026,B,A,3,0,\n03/03/2026,B,C,0,5,\n")
    assert list(df["awarded"]) == [False, True, True]


# --- Takım kimlikleri ---

def test_registry_keeps_ids_and_separates_namesakes():
    r = TeamRegistry()
    assert r.add(432, "Galatasaray") == "galatasaray"
    assert r.add(432, "Galatasaray SK") == "galatasaray"
    assert r.add(77, "Galatasaray") == "galatasaray-77"
    r.save()
    assert TeamRegistry().ids == r.ids


def test_aliases():
    for names in (["Man United", "Man Utd", "Manchester United"], ["Buyuksehyr", "Istanbul Basaksehir"]):
        assert len({team_id(n) for n in names}) == 1
    for tid, (name, aliases) in TEAMS.items():
        assert all(_LOOKUP[common.slugify(a)] == tid for a in (tid, name, *aliases))


def test_season_rolls_over_in_july(monkeypatch):
    monkeypatch.delenv("FUTBOL_SEASON", raising=False)
    assert config.season_start_year(date(2027, 6, 30)) == 2026
    assert config.season_start_year(date(2027, 7, 1)) == 2027
    assert config.season_code(2026) == "2627"


def test_interventions_are_read_per_player():
    ref = "http://x/seasons/2026/athletes/{}?lang=en"
    leaders = [{"value": v, "athlete": {"$ref": ref.format(p)}} for p, v in ((7, 5.0), (8, 0.0))]
    data = {"categories": [{"name": "goals", "leaders": leaders[:1]}, {"name": "defensiveInterventions", "leaders": leaders}]}
    assert espn.parse_interventions(data, 1, "goztepe") == [(1, "goztepe", 7, 5), (1, "goztepe", 8, 0)]
    for empty in ({}, {"categories": [{"name": "defensiveInterventions", "leaders": leaders[1:]}]}):
        assert espn.parse_interventions(empty, 1, "goztepe") == [(1, "goztepe", "", "")]   # kaynak saymamış
