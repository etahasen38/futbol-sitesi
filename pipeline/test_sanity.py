"""Üretilen JSON'ların futbol açısından mantıklı olduğunu denetler ve özet tabloları basar.

Önce run_pipeline.py çalışmalı. Tabloları görmek için: pytest pipeline/test_sanity.py -s
Beklentiler oyuncu adı içermez; form değişince testler boşuna kırılmasın.
"""
import gzip
import json

import numpy as np
import pandas as pd
import pytest

import config
from player_engine import league_targets
from contract import check_outputs
from elo_engine import expected_score, run_pool
from fetch_history import load_matches

LEAGUES = list(config.LEAGUES)
# Transfermarkt Süper Lig kadro değerleri (milyon euro, 21 Aralık 2026). Değer katsayıları seçilirken de bunlara bakıldı.
SQUAD_VALUES = {"galatasaray": 364.5, "besiktas": 260.9, "fenerbahce": 250.6, "trabzonspor": 183.2, "goztepe": 67.2,
                "basaksehir": 64.4, "corum": 54.5, "samsunspor": 48.7, "rizespor": 45.8, "kasimpasa": 45.7,
                "amedspor": 41.9, "konyaspor": 32.4, "alanyaspor": 32.1, "kocaelispor": 30.5,
                "genclerbirligi": 28.5, "gaziantep": 25.7, "erzurumspor": 19.2, "eyupspor": 11.8}


@pytest.fixture(scope="module")
def files():
    names = ["meta", "search_index", "explore", "uefa_rankings", "uefa_tournaments", "national_teams", "teams", "players", "fixtures",
             "season_movers", *(f"{d}/{c}" for d in ("leagues", "weekly") for c in LEAGUES)]
    paths = {n: config.OUTPUT_DIR / f"{n}.json" for n in names}
    assert all(p.exists() for p in paths.values()), "Önce run_pipeline.py çalıştır"
    return {n: json.loads(p.read_text(encoding="utf-8")) for n, p in paths.items()}


@pytest.fixture(scope="module")
def teams(files):
    frames = [pd.DataFrame(files[f"leagues/{c}"]["teams"]).assign(league=c)
              .merge(pd.DataFrame(files[f"leagues/{c}"]["standings"]), left_on="id", right_on="team_id") for c in LEAGUES]
    return pd.concat(frames, ignore_index=True)


@pytest.fixture(scope="module")
def players(files):
    p = pd.concat([pd.DataFrame(files[f"leagues/{c}"]["players"]).assign(league=c) for c in LEAGUES], ignore_index=True)
    return p.assign(value_m=p["market_value_eur"] / 1e6)


def show(title, table):
    print(f"\n{title}\n{table.to_string(index=False)}")


def test_outputs_match_contract(files):
    check_outputs(files)


def test_file_sizes():
    rows = [(str(p.relative_to(config.OUTPUT_DIR)), p.stat().st_size / 1024, len(gzip.compress(p.read_bytes())) / 1024)
            for p in sorted(config.OUTPUT_DIR.rglob("*.json"))]
    show("Dosya boyutları (KB)", pd.DataFrame(rows, columns=["dosya", "ham", "gzip"]).round(0))
    zipped = {name: size for name, _, size in rows}
    assert zipped["search_index.json"] < 250 and zipped["meta.json"] < 5
    assert all(size < 250 for size in zipped.values())


# --- Global Elo ---

def test_league_strength_order(files):
    show("Lig gücü", pd.DataFrame(files["meta"]["leagues"])[["id", "avg_elo", "team_count", "player_count"]])
    elo = {x["id"]: x["avg_elo"] for x in files["meta"]["leagues"]}
    top5 = {"ENG-1", "ESP-1", "GER-1", "ITA-1", "FRA-1"}
    assert min(elo[c] for c in top5) > max(v for c, v in elo.items() if c not in top5)
    assert max(elo, key=elo.get) == "ENG-1"


def test_elo_predicts_european_matches():
    """Son üç sezonun UEFA maçlarında tahmin hatası, lig farkını bilmeyen sabit tahmininkinden belirgin düşük."""
    g = run_pool(load_matches()).games
    g = g[g["competition"].isin(["UCL", "UEL", "UECL"]) & (g["season"] >= config.CURRENT_SEASON - 3)]
    p = np.array([expected_score(h, a, n) for h, a, n in zip(g["home_elo"], g["away_elo"], g["neutral"])])
    s = 0.5 + 0.5 * np.sign((g["home_goals"] - g["away_goals"]).to_numpy(float))
    error, blind = ((p - s) ** 2).mean(), ((s.mean() - s) ** 2).mean()
    print(f"\nUEFA maçları: {len(g)}, hata {error:.4f}, sabit tahmin {blind:.4f}")
    assert error < 0.93 * blind


def test_uefa_rankings(files):
    r = files["uefa_rankings"]
    show("Avrupa ilk 10 takım", pd.DataFrame(r["teams"]).head(10)[["rank", "name", "league", "elo"]])
    show("Avrupa ilk 10 oyuncu", pd.DataFrame(r["players"]).head(10)[
        ["rank", "name", "team", "primary_position", "player_elo", "impact_elo"]])
    assert len(r["teams"]) == len(r["players"]) == 100
    assert len({t["league"] for t in r["teams"][:10]}) >= 3
    assert len({t["league"] for t in r["teams"]}) >= 7


@pytest.mark.parametrize("league", LEAGUES)
def test_elo_follows_the_table(teams, league):
    t = teams[teams["league"] == league]
    best = t.nlargest(1, "elo").iloc[0]
    assert best["position"] <= 5
    assert t["elo"].corr(t["points"]) > 0.6
    assert t["attack_rating"].mean() == pytest.approx(1, abs=0.01)


def test_team_history_covers_the_window(teams):
    first = teams["elo_history"].str[0].str["date"].min()
    assert first < f"{config.HISTORY_SEASONS[0]}-09-01"
    assert all(h[-1]["elo"] == e for h, e in zip(teams["elo_history"], teams["elo"]))


# --- Mevki güçleri ---

def test_positional_strength(teams):
    s = pd.json_normalize(teams["positional_strength"].tolist())
    lines = s[[f"lines.{k}" for k in config.POSITION_LINES]].set_axis(list(config.POSITION_LINES), axis=1)
    show("En güçlü 10 takımın hatları", pd.concat([teams[["name", "elo"]], lines], axis=1).nlargest(10, "elo"))
    scores = s[[f"positions.{p}.score" for p in config.POSITIONS]]
    assert scores.notna().all(axis=None) and scores.mean().between(42, 55).all()
    assert (scores.max() > 80).all() and (scores.isin([0, 100]).mean() < 0.03).all()
    assert lines.mean(axis=1).corr(teams["elo"]) > 0.9
    starters = [sum(c["slots"] for c in d["positions"].values()) for d in teams["depth_chart"]]
    assert np.mean(starters) == pytest.approx(11, abs=1.5)


# --- UEFA turnuvaları ve milli takımlar ---

def test_uefa_tournaments(files):
    for cup in files["uefa_tournaments"]["tournaments"]:
        t = pd.DataFrame(cup["standings"]).merge(pd.DataFrame(cup["teams"]), left_on="team_id", right_on="id")
        show(cup["name"], t.nlargest(8, "title_prob")[["position", "name", "elo", "points", "top8_prob", "playoff_prob",
                                                       "eliminated_prob", "title_prob"]])
        assert t["league"].isna().eq(t["positional_strength"].isna()).all()
        assert t["elo"].corr(t["title_prob"]) > 0.4 and t["title_prob"].max() < 0.6 or t["title_prob"].max() == 1


def test_national_teams(files):
    t = pd.DataFrame(files["national_teams"]["teams"])
    t["kadro (M€)"] = (t["squad_value_eur"] / 1e6).round()
    t["oyuncu"] = t["squad"].str.len()
    show("Milli takımlar", t.head(15)[["rank", "name", "elo", "oyuncu", "call_ups_covered", "call_ups", "kadro (M€)"]])
    assert len(t) == config.NATIONAL_TOP and t["elo"].is_monotonic_decreasing
    assert (t["confederation"] == "UEFA").sum() >= 25 and t["confederation"].nunique() >= 5
    assert {"Spain", "France", "Argentina", "Brazil", "England"} <= set(t.head(12)["name"])
    assert t.set_index("name").at["Türkiye", "oyuncu"] == config.NATIONAL_SQUAD_SIZE
    players = [p["id"] for s in t["squad"] for p in s]
    assert len(players) == len(set(players))


# --- Oyuncular ---

def test_positions(players):
    known = players[~players["position_estimated"]]
    assert set(known["primary_position"]) == set(config.POSITIONS)
    share = known["primary_position"].value_counts(normalize=True)
    assert share.between(0.02, 0.25).all()
    regular = players[players["minutes_season"] > 600]
    assert not regular["position_estimated"].any() or regular["position_estimated"].mean() < 0.01


def test_outside_players(files, players):
    """Kapsam dışı takımın oyuncusu hiçbir listede yoktur; oradan yeni gelen 270 dakikadan önce ilk 100'e girmez."""
    teams = {t["id"] for c in LEAGUES for t in files[f"leagues/{c}"]["teams"]}
    assert {x["team"] for x in files["search_index"] if x["type"] == "player"} <= teams
    came = players[players["is_external_uefa"]]
    short = came[came["minutes_season"] + came["minutes_uefa"] < config.EXTERNAL_MIN_MINUTES]
    show("Dış ligden gelenler", pd.DataFrame({"toplam": [len(came)], "270 dakikanın altında": [len(short)]}))
    assert not set(short["id"]) & {p["id"] for p in files["uefa_rankings"]["players"]}
    assert 0 < len(came) < 0.1 * len(players)


def test_top_impact(players, teams):
    top = players.nlargest(10, "impact_elo")
    show("impact_elo ilk 10", top[["name", "team_id", "primary_position", "player_elo", "impact_elo"]])
    assert top["impact_elo"].between(25, 45).all() and top["team_id"].nunique() >= 6
    # Zayıf takımın yıldızı zirveye çıkmaz: ilk 5'in takımları kendi liginin ilk %60'ında
    rank = teams.groupby("league")["elo"].rank(ascending=False, pct=True)
    assert (rank[teams["id"].isin(top.head(5)["team_id"])] <= 0.6).all()
    assert (players.loc[players["history"].str.len() == 1, "impact_elo"].abs() < 15).all()


def test_impact_follows_playing_time(players):
    minutes = players["minutes_season"] + players["minutes_uefa"]
    most = minutes.groupby(players["team_id"]).transform("max")
    rare, regular = (most > 900) & (minutes < 0.1 * most), (most > 900) & (minutes > 0.7 * most)
    assert (players.loc[rare, "impact_elo"].abs() < 5).all()
    assert (players.loc[regular, "impact_elo"] >= 0).mean() > 0.75


def test_attack_and_defense_impact(players):
    p = players[players["impact_elo"] > 10]
    share = (p["attack_impact_elo"] / p["impact_elo"]).groupby(p["primary_position"]).mean()
    assert share["ST"] > 0.8 and share["CM"] == pytest.approx(0.5, abs=0.02) and share["CB"] < 0.2 and share["GK"] == 0


def test_value_bands(players):
    """Hedef: Avrupa'nın en iyi 100 oyuncusu 50-190, Süper Lig'in ilk üçü 25-80 milyon euro."""
    for code in ("ENG-1", "ESP-1", "TUR-1"):
        show(f"{code} değer ilk 10", players[players["league"] == code].nlargest(10, "value_m")[
            ["name", "team_id", "primary_position", "age", "player_elo", "value_m"]])
    top = players.nlargest(100, "value_m")["value_m"].to_numpy()
    assert 130 <= top[0] <= 190 and 80 <= top[19] <= 115 and 50 <= top[-1] <= 75
    assert players[players["league"] == "TUR-1"].nlargest(3, "value_m")["value_m"].between(25, 80).all()


@pytest.mark.parametrize("league", LEAGUES)
def test_league_value_total(players, league):
    total = players.loc[players["league"] == league, "market_value_eur"].sum()
    assert total == pytest.approx(league_targets()[league], rel=0.35)


def test_squad_values_track_transfermarkt(players):
    model = players.groupby("team_id")["value_m"].sum()
    model = model[[t for t in SQUAD_VALUES if t in model.index]]
    real = pd.Series(SQUAD_VALUES)[model.index]
    show("Süper Lig kadro değeri (milyon euro)", pd.DataFrame(
        {"takım": model.index, "model": model.round(1).values, "transfermarkt": real.values}))
    assert np.corrcoef(np.log(model), np.log(real))[0, 1] > 0.75
    big = real[real > 150].index
    # Güçlü ligden gelen oyuncu Elo'sunu koruduğu, takımların Elo'su da sezon başında lig ortalamasına çekilmediği için
    # çok transfer yapan güçlü kadro yüksek çıkar.
    assert (model[big] / real[big]).between(0.65, 1.6).all()


def test_recent_matches_are_consistent(players):
    p = players[players["recent_matches"].str.len() > 0]
    assert (p["recent_matches"].str.len() <= config.RECENT_MATCHES).all()
    dates = [[m["date"] for m in r] for r in p["recent_matches"]]
    assert all(d == sorted(d, reverse=True) for d in dates)
    move = pd.Series([abs(m["elo_delta"]) for r in p["recent_matches"] for m in r if m["elo_delta"] is not None])
    assert move.median() < 15 and move.quantile(0.99) < 90


def test_single_match_value_moves_are_small(players):
    rows = [(p.name, m["goals"] + m["assists"], m["value_delta"], p.market_value_eur) for p in
            players[["name", "recent_matches", "market_value_eur"]].itertuples(index=False)
            for m in p.recent_matches if m["value_delta"] is not None]
    d = pd.DataFrame(rows, columns=["oyuncu", "katkı", "değişim", "değer"])
    show("Tek maçta en çok artan ve düşen", pd.concat([d.nlargest(5, "değişim"), d.nsmallest(5, "değişim")]))
    assert d["değişim"].max() <= config.VALUE_MATCH_LIMIT_EUR[1] and d["değişim"].min() >= -config.VALUE_MATCH_LIMIT_EUR[0]
    assert (d.loc[d["katkı"] > 0, "değişim"] < 0).mean() < 0.01   # yalnızca kırmızı kart ve kendi kalesine gol


def test_season_stats(players):
    s = pd.json_normalize(players["season_stats"].tolist())
    assert (s["by_competition.league.minutes"] == players["minutes_season"].to_numpy()).all()
    assert (s["by_competition.uefa.minutes"] == players["minutes_uefa"].to_numpy()).all()
    assert s["percentiles.elo_pct"].notna().eq(s["minutes"] >= config.PERCENTILE_MIN_MINUTES).all()
    middle = s.groupby(players["primary_position"].to_numpy())["percentiles.elo_pct"].median()
    assert middle.between(47, 52).all()
    assert 2 < s["yellow_cards"].sum() / load_matches().query(
        "season == @config.CURRENT_SEASON and status == 'FINISHED'").shape[0] < 6


# --- Haftalar ---

@pytest.mark.parametrize("league", LEAGUES)
def test_weekly_summary(files, league):
    data, weekly = files[f"leagues/{league}"], files[f"weekly/{league}"]
    fixtures = pd.DataFrame(data["fixtures"])
    sizes = fixtures.groupby("round").size()
    assert (sizes <= len(data["teams"]) // 2).all() and sizes.index.tolist() == list(range(1, len(sizes) + 1))
    # Son haftalar dolu olmalı: maç oynandıysa takımların Elo'su değişmiştir.
    for r in weekly["rounds"]:
        if r is weekly["rounds"][-1] and not any(t["elo_delta"] for t in r["teams"]):
            continue  # bugün başlayan haftanın henüz biten maçı yok
        assert any(t["elo_delta"] for t in r["teams"]) and r["players"]["elo_up"]
        assert abs(sum(t["title_prob_delta"] for t in r["teams"])) < 0.005
    title = pd.DataFrame([{t["team_id"]: t["title_prob_delta"] for t in r["teams"]} for r in weekly["rounds"]])
    assert title.abs().max(axis=None) < 0.6


# --- Veri ---

def test_cache_is_complete():
    m = load_matches()
    done = m[m["status"] == "FINISHED"]
    counts = done.groupby(["competition", "season"]).size()
    for code in LEAGUES:
        for season in config.HISTORY_SEASONS:
            assert counts[code, season] >= 220, (code, season)
    assert m[m["season"] < config.CURRENT_SEASON]["status"].eq("FINISHED").all()
    assert m["event_id"].is_unique


# --- İlk 11 ve yaş tavanı ---

def test_depth_chart_eleven_is_made_of_regulars(teams, players):
    rows = [(t.id, p, s["id"]) for t in teams.itertuples() for p, c in t.depth_chart["positions"].items() if c["slots"] for s in c["starters"]]
    eleven = pd.DataFrame(rows, columns=["team", "position", "player"])
    assert not eleven.duplicated(["team", "player"]).any()
    assert (eleven.groupby("team").size() >= 11).mean() > 0.95
    assert all(sum(c["slots"] for c in t.depth_chart["positions"].values()) == 11 for t in teams.itertuples())
    minutes = players.set_index("id")["minutes_season"] + players.set_index("id")["minutes_uefa"]
    most = players.assign(m=players["id"].map(minutes)).groupby("team_id")["m"].max()
    low = eleven["player"].map(minutes) < 0.1 * eleven["team"].map(most)
    assert low.mean() < 0.01


def test_veterans_outside_the_top_leagues_stay_affordable(players):
    old = players[(players["age"] >= 32) & (players["primary_position"] != "GK")]
    assert old.loc[old["league"] == "TUR-1", "value_m"].max() < 40
    assert players["value_m"].max() < 190
