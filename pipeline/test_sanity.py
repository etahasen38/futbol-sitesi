"""Üretilen JSON'ların futbol açısından mantıklı olduğunu denetler ve sonuç tablolarını basar.

Önce run_pipeline.py çalışmalı. Tabloları görmek için: pytest pipeline/test_sanity.py -s
Beklentiler oyuncu ya da takım adı içermez; form değişince testler boşuna kırılmasın.
"""
import json

import numpy as np
import pandas as pd
import pytest

import config
from contract import check_outputs

LEAGUES = [lg.contract_code for lg in config.LEAGUES.values()]
# Transfermarkt lig toplamları (milyon euro, Aralık 2026)
MARKET_TOTALS = {"ENG-1": 13_970, "TUR-1": 1_607}
# Transfermarkt Süper Lig kadro değerleri (milyon euro, 21 Aralık 2026). Ayarda kullanılmadı, yalnızca denetim.
SQUAD_VALUES = {"galatasaray": 364.5, "besiktas": 260.9, "fenerbahce": 250.6, "trabzonspor": 183.2, "goztepe": 67.2,
                "basaksehir": 64.4, "corum": 54.5, "samsunspor": 48.7, "rizespor": 45.8, "kasimpasa": 45.7,
                "amedspor": 41.9, "konyaspor": 32.4, "alanyaspor": 32.1, "kocaelispor": 30.5,
                "genclerbirligi": 28.5, "gaziantep": 25.7, "erzurumspor": 19.2, "eyupspor": 11.8}


def load(name):
    path = config.OUTPUT_DIR / f"{name}.json"
    assert path.exists(), f"{path} yok, önce run_pipeline.py çalıştır"
    return json.loads(path.read_text(encoding="utf-8"))


@pytest.fixture(scope="module")
def teams():
    return pd.DataFrame(load("teams"))


@pytest.fixture(scope="module")
def players(teams):
    p = pd.DataFrame(load("players"))
    t = teams.set_index("id")
    p["league"] = p["team_id"].map(t["league"])
    p["share"] = p["minutes_season"] / (p["team_id"].map(t["played"]) * 90)
    p["value_m"] = p["market_value_eur"] / 1e6
    return p


def show(title, table):
    print(f"\n{title}\n{table.to_string(index=False)}")


def test_outputs_match_contract():
    check_outputs(load("teams"), load("players"), load("fixtures"))


@pytest.mark.parametrize("league", LEAGUES)
def test_top5_elo(teams, league):
    t = teams[teams["league"] == league]
    top = t.nlargest(5, "elo")
    show(f"{league} Elo ilk 5", top[["name", "elo", "elo_delta_7d", "attack_rating", "defense_rating",
                                     "points", "expected_points", "title_prob"]])
    by_points = list(t.sort_values("points", ascending=False)["id"])
    assert top["id"].iloc[0] in by_points[:4]
    assert len(set(top["id"]) & set(by_points[:8])) >= 4
    assert t["elo"].corr(t["points"]) > 0.6
    assert (top["attack_rating"] > 1).all() and (top["defense_rating"] < 1).all()


@pytest.mark.parametrize("league", LEAGUES)
def test_league_average_elo_is_stable(teams, league):
    base = next(lg.base_elo for lg in config.LEAGUES.values() if lg.contract_code == league)
    assert teams.loc[teams["league"] == league, "elo"].mean() == pytest.approx(base, abs=0.5)


@pytest.mark.parametrize("league", LEAGUES)
def test_top10_impact(players, league):
    p = players[players["league"] == league]
    top = p.nlargest(10, "impact_elo")
    show(f"{league} impact_elo ilk 10", top[["name", "team_id", "position", "minutes_season", "player_elo", "impact_elo"]])
    assert (top["share"] > 0.5).all()           # etki sahada kalarak kazanılır
    assert top["impact_elo"].between(10, 45).all()
    assert top["team_id"].nunique() >= 4        # tek takımın yan ürünü değil
    assert (p.loc[p["minutes_season"] == 0, "impact_elo"] == 0).all()


def test_top10_impact_overall(players):
    top = players.nlargest(10, "impact_elo")
    show("İki lig, impact_elo ilk 10", top[["name", "team_id", "position", "player_elo", "impact_elo"]])
    assert top["impact_elo"].iloc[0] > players.loc[players["league"] == "TUR-1", "impact_elo"].max()


@pytest.mark.parametrize("league", LEAGUES)
def test_top10_market_value(players, teams, league):
    p = players[players["league"] == league]
    top = p.nlargest(10, "market_value_eur")
    show(f"{league} piyasa değeri ilk 10", top[["name", "team_id", "position", "age", "player_elo", "value_m"]])
    strongest = teams[teams["league"] == league].nlargest(6, "elo")["id"]
    assert top["team_id"].isin(strongest).sum() >= 7
    assert (top["age"].fillna(config.NEUTRAL_AGE) <= 31).all()


def test_value_bands(players):
    """Hedef bantlar: PL süperstarı 140-180, elit PL oyuncusu 55-100, Süper Lig yıldızı 20-45 milyon euro."""
    pl = players[players["league"] == "ENG-1"].nlargest(40, "value_m")["value_m"].to_numpy()
    sl = players[players["league"] == "TUR-1"].nlargest(3, "value_m")["value_m"]
    assert 130 <= pl[0] <= 185
    assert (pl > 115).sum() <= 3
    assert 45 <= pl[-1] and pl[10] <= 100
    assert sl.between(20, 45).all()


def test_one_strong_team_does_not_fill_the_top10(players):
    top = players.nlargest(10, "market_value_eur")
    assert top["team_id"].value_counts().iloc[0] <= 5


def test_weak_team_star_does_not_beat_the_best(players, teams):
    """impact_elo zirvesi güçlü bir Premier League takımından olmalı; alt yarı takımları ilk 5'e girmez."""
    top = players.nlargest(5, "impact_elo")
    strong = {t for lg in LEAGUES for t in teams[teams["league"] == lg].nlargest(8, "elo")["id"]}
    assert set(top["team_id"]) <= strong
    assert top["league"].iloc[0] == "ENG-1"


def test_top10_market_value_overall(players):
    top = players.nlargest(10, "market_value_eur")
    show("İki lig, piyasa değeri ilk 10", top[["name", "team_id", "position", "age", "value_m"]])
    assert (top["league"] == "ENG-1").all()     # Süper Lig rekoru Premier League ilk 10'unun çok altında
    assert top["value_m"].iloc[0] < 300


@pytest.mark.parametrize("league", LEAGUES)
def test_league_value_total(players, league):
    total = players.loc[players["league"] == league, "value_m"].sum()
    assert total == pytest.approx(MARKET_TOTALS[league], rel=0.35)


def test_squad_values_track_transfermarkt(players):
    model = players.groupby("team_id")["value_m"].sum()
    model = model[[t for t in SQUAD_VALUES if t in model.index]]
    real = pd.Series(SQUAD_VALUES)[model.index]
    show("Süper Lig kadro değeri (milyon euro)", pd.DataFrame(
        {"takım": model.index, "model": model.round(1).values, "transfermarkt": real.values}))
    assert np.corrcoef(np.log(model), np.log(real))[0, 1] > 0.75


def test_awarded_matches_are_marked():
    assert pd.read_csv(config.HISTORY_CSV)["awarded"].sum() == 31
