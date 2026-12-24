import logging
from datetime import date

import numpy as np
import pandas as pd
import pytest

import config
import player_engine as pe
import run_pipeline
import simulate
import team_elo
from contract import load_schemas

LEAGUE = config.LEAGUES["T1"]
TEAMS = ["galatasaray", "goztepe", "konyaspor", "rizespor"]


def history(rows):
    return pd.DataFrame(rows, columns=["season", "league", "date", "home_team_id", "away_team_id",
                                       "home_goals", "away_goals", "awarded"])


def season_fixtures(finished=0, teams=TEAMS):
    pairs = [(h, a) for h in teams for a in teams if h != a]
    return pd.DataFrame([{
        "id": f"m-{h}-{a}", "season": 2026, "league": "TUR-1", "date": f"2026-12-{i + 1:02d}T17:00:00Z",
        "home_team_id": h, "away_team_id": a, "status": "FINISHED" if i < finished else "SCHEDULED",
        "home_goals": 2 if i < finished else None, "away_goals": 1 if i < finished else None,
    } for i, (h, a) in enumerate(pairs)])


def squad(**changes):
    row = {"id": "p1", "name": "Oyuncu", "season": 2026, "league": "TUR-1", "team_id": "goztepe",
           "position": "FWD", "birth_date": None, "age": 25, "minutes_season": 900, "minutes_estimated": False,
           "goals": 0, "assists": 0, "source": "live", "fetched_at": ""}
    return {**row, **changes}


def rated(rows):
    teams = pd.DataFrame({"team_id": ["goztepe"], "elo": [1500.0], "defense_rating": [1.0], "played": [10]})
    return pe.build_players(pd.DataFrame(rows), teams, pd.DataFrame(columns=pe.HISTORY_COLUMNS),
                            date(2026, 12, 24)).set_index("id")


# --- Takım Elo'su ---

def test_single_match_matches_formula():
    m = history([[2025, "TUR-1", "2025-08-10", "goztepe", "konyaspor", 3, 0, False]])
    elo = team_elo.play_elo(m, LEAGUE, {2025: {"goztepe", "konyaspor"}})
    expected = 1 / (1 + 10 ** (-65 / 400))
    gain = 20 * LEAGUE.k_league * 1.75 * (1 - expected)
    assert elo["goztepe"] == pytest.approx(LEAGUE.base_elo + gain)
    assert elo["konyaspor"] == pytest.approx(LEAGUE.base_elo - gain)


def test_derby_raises_k():
    assert team_elo.match_k(LEAGUE, "fenerbahce", "galatasaray") == pytest.approx(
        team_elo.match_k(LEAGUE, "goztepe", "galatasaray") * config.DERBY_FACTOR)


def test_season_regression_and_promotion():
    out = team_elo.start_season({"a": 1600, "b": 1400, "c": 1200}, {"a", "b", "d"}, 1400)
    assert out["a"] - out["b"] == pytest.approx(160)   # 200 farkın %20'si silindi
    assert out["d"] == min(out.values())               # yükselen, düşenin yerini alır
    assert np.mean(list(out.values())) == pytest.approx(1400)


def test_awarded_matches_skipped_and_logged(caplog):
    caplog.set_level(logging.INFO)
    h = history([[2025, "TUR-1", "2025-08-10", "goztepe", "konyaspor", 3, 0, True],
                 [2025, "TUR-1", "2025-08-17", "konyaspor", "goztepe", 1, 0, False]])
    assert len(team_elo.load_matches(h, season_fixtures())) == 1
    assert "1 hükmen maç atlandı" in caplog.text


def test_weekly_delta_counts_only_last_seven_days():
    h = history([[2025, "TUR-1", "2025-08-10", t, u, 1, 1, False] for t, u in (TEAMS[:2], TEAMS[2:])])
    fx = season_fixtures(finished=1)  # tek maç 1 Aralık'ta
    late = team_elo.build_team_ratings(h, fx, date(2026, 12, 20))
    assert (late["elo_delta_7d"] == 0).all()
    fresh = team_elo.build_team_ratings(h, fx, date(2026, 12, 5)).set_index("team_id")["elo_delta_7d"]
    assert fresh["galatasaray"] > 0 and fresh["goztepe"] == pytest.approx(-fresh["galatasaray"])


# --- Simülasyon ---

def ratings(teams=TEAMS, att=(1.0,) * 4):
    return pd.DataFrame({"team_id": teams, "attack_rating": att[:len(teams)], "defense_rating": [1.0] * len(teams)})


def test_finished_season_is_deterministic_and_head_to_head_decides():
    # goztepe ve konyaspor eşit puanda; averaj konyaspor'un, ikili averaj goztepe'nin lehine.
    teams = ["goztepe", "konyaspor", "rizespor"]
    scores = {("goztepe", "konyaspor"): (1, 0), ("konyaspor", "goztepe"): (0, 0), ("goztepe", "rizespor"): (0, 1),
              ("rizespor", "goztepe"): (0, 1), ("konyaspor", "rizespor"): (9, 0), ("rizespor", "konyaspor"): (0, 1)}
    fx = season_fixtures(finished=6, teams=teams)
    fx[["home_goals", "away_goals"]] = [scores[k] for k in zip(fx["home_team_id"], fx["away_team_id"])]
    out = simulate.simulate_league(LEAGUE, fx, ratings(teams), 50).set_index("team_id")
    assert out.loc["goztepe", "points"] == out.loc["konyaspor", "points"] == 7
    assert out.loc["goztepe", "title_prob"] == 1


def test_stronger_attack_wins_more():
    out = simulate.simulate_league(LEAGUE, season_fixtures(), ratings(att=(1.8, 0.9, 0.9, 0.9)), 2000)
    assert out["title_prob"].idxmax() == 0
    assert out["title_prob"].sum() == pytest.approx(1)


# --- Oyuncular ---

def test_impact_stays_in_range_and_is_monotonic():
    x = pe.soft_limit(np.linspace(-500, 500, 201), -15, 45)
    assert x.min() >= -15 and x.max() <= 45 and (np.diff(x) >= 0).all()
    assert pe.soft_limit(1.0, -15, 45) == pytest.approx(1.0, abs=0.01)


def test_unknown_age_is_valued_as_25():
    p = rated([squad(id="a", age=None), squad(id="b", age=25), squad(id="c", age=33)])
    assert p.loc["a", "market_value_eur"] == p.loc["b", "market_value_eur"] > p.loc["c", "market_value_eur"]


def test_age_curve():
    f = [pe.age_factor(a) for a in range(24, 40)]
    assert f[:4] == [1.0] * 4 and all(a > b for a, b in zip(f[3:], f[4:]))
    assert pe.age_factor(29.0001) == pytest.approx(pe.age_factor(29), abs=1e-3)


def test_scorer_beats_teammate_and_small_sample_is_damped():
    p = rated([squad(id="star", goals=10), squad(id="avg"), squad(id="cameo", minutes_season=20, goals=1)])
    assert p.loc["star", "player_elo"] > p.loc["avg", "player_elo"]
    assert p.loc["star", "impact_elo"] > p.loc["cameo", "impact_elo"]
    assert p.loc["cameo", "player_elo"] < p.loc["star", "player_elo"]


def test_estimated_minutes_are_smoothed():
    df = pd.DataFrame([squad(id="a", minutes_season=900, minutes_estimated=True),
                       squad(id="b", minutes_season=90, minutes_estimated=True),
                       squad(id="c", minutes_season=0, minutes_estimated=True)])
    share = pe.minutes_share(df, pd.Series({"goztepe": 10}))
    assert share[0] <= config.MAX_ESTIMATED_SHARE and share[1] > 0.1 and share[2] == 0


def test_season_start_without_matches():
    p = rated([squad(minutes_season=0)])
    assert p["impact_elo"].iloc[0] == 0 and p["market_value_eur"].iloc[0] > 0


def test_weekly_player_delta():
    today = date(2026, 12, 24)
    p = pd.DataFrame({"id": ["a", "b"], "player_elo": [1510.0, 1500.0], "market_value_eur": [11, 10]})
    old = pd.DataFrame([["2026-12-17", config.MODEL_VERSION, "a", 1500.0, 9],
                        ["2026-12-17", config.MODEL_VERSION - 1, "b", 1.0, 1]], columns=pe.HISTORY_COLUMNS)
    out = pe.add_weekly_deltas(p, old, today).set_index("id")
    assert out.loc["a", "elo_delta_7d"] == 10 and out.loc["a", "value_delta_7d"] == 2
    assert pd.isna(out.loc["b", "elo_delta_7d"])  # eski formülün kaydı karşılaştırılmaz
    again = pe.updated_history(pe.updated_history(old, p, today), p, today)
    assert (again["date"] == today.isoformat()).sum() == 2


# --- Uçtan uca ---

def write_inputs():
    history([[2025, "TUR-1", "2025-08-10", t, u, 1, 0, False] for t, u in (TEAMS[:2], TEAMS[2:])]
            ).to_csv(config.HISTORY_CSV, index=False)
    season_fixtures(finished=5).to_csv(config.FIXTURES_CSV, index=False)
    pd.DataFrame([squad(id=f"p-{t}", team_id=t, age=None) for t in TEAMS]).to_csv(config.PLAYERS_CSV, index=False)


def test_pipeline_writes_contract_compliant_files():
    write_inputs()
    assert run_pipeline.main(["--skip-fetch"]) == 0
    assert sorted(p.name for p in config.OUTPUT_DIR.iterdir()) == ["fixtures.json", "players.json", "teams.json"]


def test_contract_violation_writes_nothing(monkeypatch):
    write_inputs()
    monkeypatch.setattr(config, "IMPACT_MAX", 500.0)
    monkeypatch.setattr(config, "ROLE_WEIGHT", 5000.0)
    assert run_pipeline.main(["--skip-fetch"]) == 1
    assert not config.OUTPUT_DIR.exists() and not config.PLAYER_HISTORY_CSV.exists()


def test_contract_age_is_nullable():
    age = load_schemas()["players"]["items"]["properties"]["age"]
    assert age["type"] == ["integer", "null"]
