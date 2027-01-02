import dataclasses
import importlib.util
import json
import sys

import numpy as np
import pandas as pd
import pytest

import config
import elo_engine as ee
import fetch_daily
import fetch_history
import outputs
import player_engine as pe
import run_pipeline
import simulate
from contract import load_schemas
from test_fetch import web  # noqa: F401

TODAY = pd.Timestamp("2026-12-24")
TEAMS = ["galatasaray", "goztepe", "konyaspor", "rizespor"]


def match(eid, competition, day, home, away, hg=None, ag=None, season=2026, **extra):
    return {"event_id": eid, "season": season, "competition": competition, "stage": "regular",
            "date": f"{day}T18:00:00Z", "home_team_id": home, "away_team_id": away,
            "status": "FINISHED" if hg is not None else "SCHEDULED", "home_goals": hg, "away_goals": ag,
            "neutral": False, "extra_time": False, "awarded": False, **extra}


def table(rows):
    return pd.DataFrame(rows).astype({"home_goals": "Int64", "away_goals": "Int64"})


def season(first_id, year, score=(1, 1)):
    return [match(first_id + i, "TUR-1", f"{year}-09-{i + 1:02d}", h, a, *score, season=year)
            for i, (h, a) in enumerate((h, a) for h in TEAMS for a in TEAMS if h != a)]


# --- Takım Elo'su ---

def test_single_match_matches_formula():
    run = ee.run_pool(table([*season(1, 2026), match(50, "TUR-1", "2026-10-10", "goztepe", "konyaspor", 3, 0)]))
    g = run.games.iloc[-1]
    expected = 1 / (1 + 10 ** ((g.away_elo - g.home_elo - 65) / 400))
    assert g.elo_change == pytest.approx(20 * 1.75 * (1 - expected))
    assert run.final["goztepe"] == pytest.approx(g.home_elo + g.elo_change)
    assert run.final["konyaspor"] == pytest.approx(g.away_elo - g.elo_change)


def test_uefa_weights_and_derby():
    k = ee.match_k("TUR-1", "a", "b")
    assert ee.match_k("UCL", "a", "b") == pytest.approx(1.25 * k)
    assert ee.match_k("TUR-1", "fenerbahce", "galatasaray") == pytest.approx(1.15 * k)


def test_configured_cup_factors():
    spec = importlib.util.spec_from_file_location("real_config", config.__file__)
    real = importlib.util.module_from_spec(spec)
    sys.modules["real_config"] = real
    spec.loader.exec_module(real)
    assert {c: real.CUPS[c].k_factor for c in ("UCL", "UEL", "UECL")} == {"UCL": 1.25, "UEL": 1.10, "UECL": 1.05}
    assert len(real.LEAGUES) == 10


def test_neutral_venue_has_no_home_advantage():
    assert ee.expected_score(1500, 1500, neutral=True) == 0.5
    assert ee.expected_score(1500, 1500) > 0.5


def test_only_uefa_matches_move_the_league_average():
    domestic = season(1, 2026, (3, 0))
    run = ee.run_pool(table(domestic))
    assert np.mean([run.final[t] for t in TEAMS]) == pytest.approx(config.ANCHOR_ELO)
    cup = match(60, "UCL", "2026-10-01", "galatasaray", "yabanci", 4, 0)
    run = ee.run_pool(table([*domestic, cup]))
    before = np.mean([run.at(t, "2026-09-30T00:00:00Z") for t in TEAMS])
    assert np.mean([run.final[t] for t in TEAMS]) > before


def test_starting_elo_learns_league_gap_from_uefa_matches():
    other = [f"x{i}" for i in range(4)]
    rows = season(1, 2026) + [
        {**m, "event_id": m["event_id"] + 100, "competition": "ESP-1",
         "home_team_id": other[TEAMS.index(m["home_team_id"])], "away_team_id": other[TEAMS.index(m["away_team_id"])]}
        for m in season(1, 2026)]
    rows += [match(200 + i, "UCL", f"2026-10-{i + 1:02d}", x, t, 2, 0) for i, (x, t) in enumerate(zip(other, TEAMS))]
    members = {"TUR-1": set(TEAMS), "ESP-1": set(other)}
    elo, _ = ee.starting_elo(table(rows), members)
    assert np.mean([elo[t] for t in other]) - np.mean([elo[t] for t in TEAMS]) > 100
    assert np.mean([elo[t] for t in TEAMS]) == pytest.approx(config.ANCHOR_ELO)


def test_new_season_changes_nobody_and_places_promoted_teams():
    before, now = {"L": {"a", "b", "c"}}, {"L": {"a", "b", "d"}}
    out = ee.start_season({"a": 1600.0, "b": 1400.0, "c": 1200.0}, before, now)
    assert out == {"a": 1600.0, "b": 1400.0, "c": 1200.0, "d": 1200.0}   # hiç Elo'su olmayan, düşenin yerini alır
    assert ee.start_season(out, now, {"L": {"a", "b", "c"}}) == out        # geri dönen takım kendi Elo'suyla gelir


def test_team_elo_changes_only_in_matches():
    """Yaz arası, devre arası ve milli ara: takımın Elo'su yalnızca kendi maçında değişir."""
    rows = [*season(1, 2025, (2, 0)), *season(31, 2026, (0, 1)), match(60, "TUR-1", "2026-12-20", "goztepe", "konyaspor", 2, 0)]
    run = ee.run_pool(table(rows))
    for team in TEAMS:
        played = set(run.games.loc[(run.games["home_team_id"] == team) | (run.games["away_team_id"] == team), "date"].str[:10])
        days = [d.strftime("%Y-%m-%d") for d in pd.date_range("2025-09-01", "2027-06-30")]
        elo = [run.at(team, d + "T23:59:59Z") for d in days]
        moved = {d for d, a, b in zip(days[1:], elo, elo[1:]) if a is not None and a != b}
        assert moved and moved <= played


def test_awarded_matches_are_skipped():
    rows = [*season(1, 2026), match(50, "TUR-1", "2026-10-10", "goztepe", "konyaspor", 3, 0, awarded=True)]
    assert 50 not in set(ee.run_pool(table(rows)).games["event_id"])


def test_weekly_delta_and_history():
    rows = [*season(1, 2026), match(50, "TUR-1", "2026-12-20", "goztepe", "konyaspor", 2, 0)]
    run = ee.run_pool(table(rows))
    teams = ee.build_teams(run, TODAY).set_index("team_id")
    assert teams.at["goztepe", "elo_delta_7d"] == pytest.approx(-teams.at["konyaspor", "elo_delta_7d"])
    assert teams.at["goztepe", "elo_delta_7d"] > 0 and teams.at["rizespor", "elo_delta_7d"] == 0
    history = ee.team_history(run, "goztepe", ee.month_ends("2026-09-01", TODAY))
    assert [h["date"] for h in history] == ["2026-09-30", "2026-10-31", "2026-11-30", "2026-12-24"]
    assert history[-1]["elo"] > history[-2]["elo"]


# --- Simülasyon ---

def fixtures(teams=TEAMS, finished=0):
    pairs = [(h, a) for h in teams for a in teams if h != a]
    rows = [match(i, "TUR-1", f"2026-12-{i + 1:02d}", h, a, *((2, 1) if i < finished else (None, None)))
            for i, (h, a) in enumerate(pairs)]
    return table(rows).assign(id=[f"m{i}" for i in range(len(rows))])


def ratings(teams=TEAMS, att=None):
    return pd.DataFrame({"team_id": teams, "attack_rating": att or [1.0] * len(teams), "defense_rating": 1.0})


def league(**changes):
    return dataclasses.replace(config.LEAGUES["TUR-1"], team_count=4, **changes)


@pytest.mark.parametrize("rule, champion", [("head_to_head", "goztepe"), ("goal_difference", "konyaspor")])
def test_tiebreak_rules(rule, champion):
    teams = ["goztepe", "konyaspor", "rizespor"]
    scores = {("goztepe", "konyaspor"): (1, 0), ("konyaspor", "goztepe"): (0, 0), ("goztepe", "rizespor"): (0, 1),
              ("rizespor", "goztepe"): (0, 1), ("konyaspor", "rizespor"): (9, 0), ("rizespor", "konyaspor"): (0, 1)}
    fx = fixtures(teams, finished=6)
    fx[["home_goals", "away_goals"]] = [scores[k] for k in zip(fx["home_team_id"], fx["away_team_id"])]
    out = simulate.simulate_league(league(tiebreak=rule), fx, ratings(teams), 50).set_index("team_id")
    assert out.at["goztepe", "points"] == out.at["konyaspor", "points"] == 7
    assert out.at[champion, "title_prob"] == 1 and out.at[champion, "position"] == 1


def test_wins_decide_in_belgium():
    # a: 1 galibiyet 2 mağlubiyet, b: 3 beraberlik; averaj b'nin lehine
    fx = table([match(1, "TUR-1", "2026-12-01", "a", "c", 1, 0), match(2, "TUR-1", "2026-12-02", "c", "a", 4, 0),
                match(3, "TUR-1", "2026-12-03", "d", "a", 4, 0), match(4, "TUR-1", "2026-12-04", "b", "c", 0, 0),
                match(5, "TUR-1", "2026-12-05", "b", "d", 0, 0), match(6, "TUR-1", "2026-12-06", "d", "b", 0, 0)])
    out = simulate.simulate_league(league(tiebreak="wins"), fx.assign(id="x"), ratings(list("abcd")), 20)
    place = out.set_index("team_id")["position"]
    assert place["a"] < place["b"]


def test_stronger_attack_wins_more():
    out = simulate.simulate_league(league(), fixtures(), ratings(att=[1.8, 0.9, 0.9, 0.9]), 2000)
    assert out["title_prob"].idxmax() == 0 and out["title_prob"].sum() == pytest.approx(1)


def test_split_keeps_the_bottom_half_below():
    """4 takım, 3 hafta sonra bölünme: 3. sıradaki takım kalan maçını kazansa da ilk 2'ye giremez."""
    split = league(split_after=3, tiebreak="goal_difference")
    pairs = [("a", "b"), ("c", "d"), ("a", "c"), ("b", "d"), ("a", "d"), ("b", "c")]
    fx = table([match(i, "TUR-1", f"2026-12-{i + 1:02d}", h, a, 2 if i != 1 else 1, 0 if i != 1 else 1)
                for i, (h, a) in enumerate(pairs)]).assign(id="x")
    assert split.expected_fixtures == 6
    out = simulate.simulate_league(split, fx, ratings(list("abcd")), 500).set_index("team_id")
    assert out.loc[["a", "b"], "title_prob"].sum() == pytest.approx(1)
    assert out["expected_points"].sum() > out["points"].sum() + 4   # bölünme sonrası maçlar da oynandı


# --- Oyuncular ---

FORMATION = "4-3-3"


def lineup_rows(run, scorers=(), rest=()):
    """Her maçta iki takımın 11'i; oyuncu numarası = takım*100 + yer. `rest`: (oyuncu, yerine oynayan)."""
    swap, rows = dict(rest), []
    for g in run.games.itertuples():
        for team in (g.home_team_id, g.away_team_id):
            if team not in TEAMS:
                continue
            for place in range(1, 12):
                pid = (TEAMS.index(team) + 1) * 100 + place
                if pid in swap and g.event_id % 4 == 0:
                    pid = swap[pid]
                rows.append((g.event_id, team, pid, FORMATION, place, 90, int(pid in scorers), 0))
    return pd.DataFrame(rows, columns=["event_id", "team_id", "player_id", "formation", "place", "minutes", "goals",
                                       "assists"])


def make_model(lineups=None, births=None, extra_squad=(), cups=(), international=None, **options):
    rows = [*season(1, 2025), *season(31, 2026), *cups]
    run = ee.run_pool(table(sorted(rows, key=lambda m: m["date"])))
    lineups = lineup_rows(run, **options) if lineups is None else lineups
    ids = sorted(set(lineups["player_id"]) | {p for p, _ in extra_squad})
    squads = pd.DataFrame([(TEAMS[p // 100 - 1], p) for p in ids], columns=["team_id", "player_id"])
    groups = dict(extra_squad)
    registry = pd.DataFrame({"player_id": ids, "name": [f"P{i}" for i in ids],
                             "birth_date": [(births or {}).get(i, "2001-01-01") for i in ids],
                             "group": [groups.get(i, "MID") for i in ids]})
    return pe.PlayerModel(run, lineups, squads, registry, TODAY, international)


def built(**kwargs):
    return make_model(**kwargs).build().set_index("player_id")


def test_every_formation_has_eleven_valid_slots():
    for name, slots in config.FORMATION_SLOTS.items():
        assert len(slots) == 11 and slots.count("GK") == 1 and set(slots) <= set(config.POSITIONS), name
    assert pe.slot_position("4-3-3", 9) == "ST" and pe.slot_position("4-3-3", 0) is None


def test_primary_and_secondary_positions():
    rows = pd.DataFrame([(1, "CB", 900), (1, "RB", 300), (1, "LB", 200), (1, "DM", 180), (2, "ST", 900), (2, "LW", 90),
                         (3, None, 500)], columns=["player_id", "position", "minutes"])
    out = pe.positions_of(rows.assign(weighted=rows["minutes"]))
    assert out.at[1, "primary"] == "CB" and out.at[1, "secondary"] == ("RB", "LB")
    assert out.at[2, "primary"] == "ST" and not isinstance(out.at[2, "secondary"], tuple)
    assert 3 not in out.index


def test_unused_player_gets_group_position_and_no_impact():
    p = built(extra_squad=[(150, "FWD")]).loc[150]
    assert p["primary"] == "ST" and p["position_estimated"] and p["impact_elo"] == 0
    assert p["market_value_eur"] > 0 and pd.isna(p["elo_delta_7d"])


def test_replacement_is_the_best_reserve_in_the_same_position():
    # 109 santrfor, 150 onun yedeği (maçların dörtte biri)
    model = make_model(rest=[(109, 150)])
    s = model.snapshot(model.today)
    elo = pd.Series(model.effective_elo(s).to_numpy(), index=model.pid)
    replacement = pd.Series(model.replacement_elo(s).to_numpy(), index=model.pid)
    assert replacement[109] == pytest.approx(elo[150])
    assert replacement[111] < elo[150]                       # sol kanadın kendi yedeği yok: taban


def test_secondary_position_counts_at_85_percent():
    model = make_model(rest=[(109, 150)])
    i, j = (list(model.pid).index(x) for x in (150, 111))
    model.players.at[i, "secondary"] = ("LW",)
    s = model.snapshot(model.today)
    floor = model.reserve_floor(s)
    expected = floor[i] + 0.85 * (model.effective_elo(s)[i] - floor[i])
    assert model.replacement_elo(s)[j] == pytest.approx(max(floor[j] - config.NO_BACKUP_PENALTY, expected))


def test_better_reserve_lowers_impact():
    weak, strong = built(rest=[(109, 150)]), built(rest=[(109, 150)], scorers=(150,))
    assert strong.at[109, "impact_elo"] < weak.at[109, "impact_elo"]


def with_paper_star(player=150, elo=300.0):
    """109'un yedeği 150 neredeyse hiç oynamaz ama kâğıt üstünde ondan çok güçlüdür."""
    model = make_model(rest=[(109, 150)])
    rows = model.rows[["event_id", "team_id", "player_id", "formation", "place", "minutes", "goals", "assists"]]
    keep = (rows["player_id"] != 150) | (rows["event_id"] == 32)
    model = make_model(lineups=rows[keep].assign(minutes=rows["minutes"].where(rows["player_id"] != 150, 10)))
    s = model.snapshot(model.today)
    s.loc[list(model.pid).index(player), "player_elo"] += elo
    return model, s


def test_unused_reserve_does_not_hurt_the_starter():
    model, s = with_paper_star()
    out = model.impact(s).set_index(pd.Index(model.pid))
    assert abs(out.at[150, "impact_elo"]) < 1.5                              # oynamayan sıfıra yakın
    assert out.at[150, "effective_elo"] < s["player_elo"][list(model.pid).index(150)] - 150
    assert out.at[109, "impact_elo"] > 0
    plain = model.impact(model.snapshot(model.today)).set_index(pd.Index(model.pid))
    assert out.at[109, "impact_elo"] >= plain.at[109, "impact_elo"] - 6


def test_regular_starter_above_the_team_is_never_negative():
    model = make_model(rest=[(109, 150)], scorers=(150,))
    s = model.snapshot(model.today)
    s.loc[list(model.pid).index(150), "player_elo"] += 500                   # yedek gerçekten çok daha güçlü olsa bile
    out = model.impact(s)
    above = out["effective_elo"] >= s["team_level"]
    assert above.any() and (out.loc[above, "impact_elo"] >= 0).all()


def test_usage_is_the_share_of_team_minutes():
    model = make_model(rest=[(109, 150)])
    share = pd.Series(model.usage(), index=model.pid)
    assert share[101] == pytest.approx(1) and share[150] < 0.4 < share[109] < 1
    unused = make_model(extra_squad=((150, "FWD"),))
    assert pd.Series(unused.usage(), index=unused.pid)[150] < 0.15


def test_impact_is_split_by_position():
    p = built()
    assert (p["attack_impact_elo"] + p["defense_impact_elo"]).to_numpy() == pytest.approx(p["impact_elo"].to_numpy())
    striker, keeper = p.loc[109], p.loc[101]
    assert abs(striker["attack_impact_elo"]) > abs(striker["defense_impact_elo"])
    assert keeper["attack_impact_elo"] == 0
    split = config.ATTACK_SPLIT
    assert split["ST"] > split["AM"] > split["CM"] == 0.5 > split["CB"] > split["GK"]


def test_scorer_is_rated_higher_and_ages_matter():
    p = built(scorers=(109,), births={110: None, 210: "2001-12-24", 310: "1990-01-01"})
    assert p.at[109, "player_elo"] > p.at[209, "player_elo"]
    assert pd.isna(p.at[110, "age"]) and p.at[310, "age"] == 36
    assert p.at[310, "market_value_eur"] < p.at[210, "market_value_eur"]


def value_parts(model, **changes):
    """Bugünkü durumun `changes` ile değiştirilmiş kopyasındaki ham değerler, oyuncu numarasına göre."""
    s = model.snapshot(model.today).assign(**changes)
    return pd.Series(model._raw_value(s, model.today).to_numpy(), index=model.pid)


def test_top_of_a_position_grows_faster_than_exponential(monkeypatch):
    monkeypatch.setattr(config, "VALUE_BEND_ELO", 9999.0)
    model = make_model()
    model.snapshot(model.today)
    model._tail.loc["ST"] = [1600.0, 1700.0]
    value = [value_parts(model, player_elo=e, performance=0.0)[109] for e in (1400, 1500, 1600, 1700, 1800)]
    steps = np.diff(np.log(value))
    assert steps[0] == pytest.approx(steps[1]) and steps[1] < steps[2] < steps[3]


def test_league_and_absence_hold_back_talent_less():
    model = make_model()
    model.snapshot(model.today)
    model._tail[:] = 9999.0
    def ratio(talent, **change):
        return (value_parts(model, performance=talent, **change) / value_parts(model, performance=talent))[109]
    assert ratio(0.0, league_gap=300.0) == pytest.approx(1)
    assert ratio(120.0, league_gap=300.0, uefa_factor=1.0) > 1
    # UEFA'da oynayan, primin kendisi dışında da lig farkını daha çok kapatır
    assert ratio(120.0, league_gap=300.0, uefa_factor=1.1) > 1.1 * ratio(120.0, league_gap=300.0, uefa_factor=1.0)
    assert ratio(120.0, share=0.45) > ratio(0.0, share=0.45)


def test_young_productive_attacker_premium(monkeypatch):
    monkeypatch.setattr(config, "VALUE_PERFORMANCE_SHARE", dict.fromkeys(config.POSITIONS, 1.0))
    model = make_model(births={109: "2002-06-01", 209: "1996-01-01", 104: "2002-06-01"})
    model.snapshot(model.today)
    model._tail[:] = 9999.0
    gain = (value_parts(model, performance=120.0, league_gap=0.0, share=0.9)
            / value_parts(model, performance=0.0, league_gap=0.0, share=0.9))
    assert gain[109] == pytest.approx(1.2) and gain[209] == pytest.approx(1) and gain[104] == pytest.approx(1)


def test_market_pays_less_for_defensive_performance():
    model = make_model()
    model.snapshot(model.today)
    model._tail[:] = 9999.0
    elo = model.snapshot(model.today)["player_elo"]
    gain = value_parts(model, performance=100.0, player_elo=elo + 100) / value_parts(model, performance=0.0, player_elo=elo)
    assert gain[109] > gain[104] > 1 and gain[109] > gain[101] > 1


def external_model(matches):
    """150 numaralı santrfor önce kapsam dışı "yabanci" ile UCL'de, sonra Galatasaray'da `matches` maç oynar."""
    cups = [match(80, "UCL", "2025-07-20", "yabanci", "fenerbahce", 3, 0)]
    run = ee.run_pool(table(sorted([*season(1, 2025), *season(31, 2026), *cups], key=lambda m: m["date"])))
    rows = lineup_rows(run)
    last = rows[(rows["team_id"] == "galatasaray") & (rows["place"] == 9)].tail(matches)
    extra = last.assign(player_id=150, goals=3)
    abroad = last.head(1).assign(event_id=80, team_id="yabanci", player_id=150)
    return make_model(lineups=pd.concat([rows, abroad, extra]), cups=cups, extra_squad=[(150, "FWD")])


def test_player_from_outside_is_flagged_and_damped(monkeypatch):
    monkeypatch.setattr(config, "MATCH_ELO_LIMIT", 1e9)
    elo = {}
    for n in (1, 2, 3, 4):
        model = external_model(n)
        i = list(model.pid).index(150)
        assert model.players["is_external_uefa"].sum() == 1 and model.players.at[i, "is_external_uefa"]
        damped = model.snapshot(model.today).at[i, "player_elo"]
        model.players["is_external_uefa"] = False
        model._states()
        free = model.snapshot(model.today)
        start = free.at[i, "level"] + config.ROLE_WEIGHT * (config.RESERVE_SHARE - 0.5)
        elo[n] = (damped - start) / (free.at[i, "player_elo"] - start)
    assert list(elo.values()) == pytest.approx([0.25, 0.5, 0.75, 1.0])


def test_players_of_outside_teams_are_never_listed():
    model = external_model(4)
    assert set(model.players["team_id"]) <= set(TEAMS) and "yabanci" not in set(model.rows["team_id"])


def test_versatility_and_uefa_premiums():
    model = make_model()
    base = model.snapshot(model.today)["raw_value"].to_numpy()
    model.players.at[0, "secondary"], model.players.at[1, "secondary"] = ("CB",), ("CB", "RB")
    ratio = model.snapshot(model.today)["raw_value"].to_numpy() / base
    assert ratio[:3] == pytest.approx([1.03, 1.05, 1.0])

    cups = [match(80 + i, "UCL", f"2026-10-{i + 1:02d}", "galatasaray", "yabanci", 1, 1) for i in range(8)]
    model = make_model(cups=cups)
    factor = pd.Series(model.snapshot(model.today)["uefa_factor"].to_numpy(), index=model.pid)
    assert factor[109] == pytest.approx(1.10) and factor[209] == 1


def test_snapshot_uses_only_the_past():
    """Sonradan oynanan maçlar geçmiş bir günün Elo'sunu değiştirmez (mevki dışında)."""
    model = make_model(scorers=(109,))
    day = int(pe.day_number(["2026-09-05"])[0])
    before = model.snapshot(day)["player_elo"].to_numpy()
    cut = model.rows[model.rows["day"] <= day]
    model.rows = cut.reset_index(drop=True)
    model._index()   # mevki ölçeği (position_fit) bütün veriden gelir, yeniden ölçülmez
    assert model.snapshot(day)["player_elo"].to_numpy() == pytest.approx(before)


def test_recent_matches_and_history():
    model = make_model(scorers=(109,))
    recent = model.recent_matches(str.upper)[109]
    assert len(recent) == config.RECENT_MATCHES
    assert [m["date"] for m in recent] == sorted((m["date"] for m in recent), reverse=True)
    assert recent[0]["goals"] == 1 and recent[0]["opponent"].isupper()
    history = model.history(["2025-09-10", "2026-10-31", "2026-12-24"])[109]
    assert [h["date"] for h in history] == ["2026-10-31", "2026-12-24"]   # ısınma dönemi yazılmaz
    now = model.build().set_index("player_id").loc[109]
    assert history[-1]["market_value_eur"] == now["market_value_eur"]


def step(value, target, goals=0, assists=0, cup=False, punished=False, weight=1.0):
    """match_step'in euro karşılığı."""
    m = pd.DataFrame([dict(goals=goals, assists=assists, cup=cup, punished=punished, weight=weight, pull=weight)])
    return value * (np.exp(pe.match_step(np.log([value]), np.log([target]), m)[0]) - 1)


def test_match_step_is_capped():
    million = 1_000_000
    assert step(10 * million, 90 * million) == pytest.approx(0.035 * 10 * million)
    assert step(10 * million, million) == pytest.approx(-0.025 * 10 * million)
    assert step(10 * million, 90 * million, cup=True) == pytest.approx(0.05 * 10 * million)
    assert step(10 * million, million, cup=True) == pytest.approx(-0.03 * 10 * million)
    assert step(150 * million, 300 * million, goals=3) == pytest.approx(2.5 * million)
    assert step(150 * million, 50 * million, cup=True) == pytest.approx(-2 * million)
    assert 1.4 * million < step(95 * million, 95 * million, goals=2) < 2.5 * million


def test_scorer_never_loses_value_unless_punished():
    assert step(9e7, 5e7) < 0
    assert step(9e7, 5e7, goals=1) > 0 and step(9e7, 5e7, assists=1) > 0
    assert step(9e7, 5e7, goals=1, punished=True) < 0
    assert step(1e7, 1e7, goals=1, weight=1.5) > step(1e7, 1e7, goals=1) > step(1e7, 1e7, goals=1, weight=0.5) > 0


def test_published_value_follows_the_steps(monkeypatch):
    monkeypatch.setattr(config, "VALUE_START_MATCHES", 5)
    model = make_model(scorers=(109,))
    path, settled = model._walk({c: lg.market_factor for c, lg in config.LEAGUES.items()})
    ratio = path[1:] / path[:-1] - 1
    known = settled[:-1]                       # ilk değerleme dönemi sınırların dışındadır
    assert known.any() and not known.all()
    assert ratio[known].max() <= 0.035 + 1e-9 and ratio[known].min() >= -0.025 - 1e-9
    deltas = [m["value_delta"] for m in model.recent_matches(str.upper)[109] if m["value_delta"] is not None]
    assert deltas and min(deltas) >= 0
    assert model.build()["market_value_eur"].tolist() == pe.round_value(path[-1]).tolist()


def test_newcomer_has_no_value_delta_yet():
    model = make_model(scorers=(109,))         # herkesin maç sayısı ilk değerleme dönemini bitirmeye yetmez
    assert all(m["value_delta"] is None for m in model.recent_matches(str.upper)[109])
    assert pd.isna(model.build().set_index("player_id").at[109, "value_delta_7d"])


def test_season_stats_split_and_percentiles():
    cup = match(99, "UCL", "2026-12-08", TEAMS[0], TEAMS[1], hg=0, ag=0)
    model = make_model(scorers=(109,), cups=(cup,))
    players = model.build()
    stats = model.season_stats(players)
    s, row = stats[109], players.set_index("player_id").loc[109]
    parts = s["by_competition"]
    assert parts["uefa"] == {"matches": 1, "minutes": 90, "goals": 1, "assists": 0}
    assert parts["league"]["minutes"] == row["minutes_season"] and parts["league"]["goals"] == row["goals_season"]
    assert all(s[k] == parts["league"][k] + parts["uefa"][k] for k in ("matches", "minutes", "goals", "assists"))
    assert s["ga"] == s["goals"] and s["goals_per_90"] == s["ga_per_90"] == 1 and s["avg_minutes"] == 90
    assert s["percentiles"]["ga_per_90_pct"] == 99      # mevkisinde gol atan tek oyuncu
    assert s["clean_sheets"] is None and stats[101]["clean_sheets"] >= 1


def test_season_stats_of_unused_player():
    model = make_model(extra_squad=((150, "MID"),))
    s = model.season_stats(model.build())[150]
    assert s["matches"] == 0 and s["ga_per_90"] is None and s["avg_minutes"] is None and s["percentiles"] is None


def test_percentile_scale():
    groups = pd.Series([1, 2, 2, 5, 7]).groupby([0, 0, 0, 0, 1])
    assert pe.percentile(groups).fillna(-1).tolist() == [0, 50, 50, 99, -1]


def test_transferred_player_takes_the_new_team():
    run_lineups = make_model().rows[["event_id", "team_id", "player_id", "formation", "place", "minutes", "goals",
                                     "assists"]].copy()
    late = run_lineups[(run_lineups["player_id"] == 209) & (run_lineups["event_id"] > 36)].index
    run_lineups.loc[late, "team_id"] = "goztepe"
    model = make_model(lineups=run_lineups)
    assert model.players.set_index("player_id").at[209, "team_id"] == "goztepe"
    share = pd.Series(model.snapshot(model.today)["share"].to_numpy(), index=model.pid)
    assert 0 < share[209] <= 1


def test_impact_limits_and_age_curve():
    x = pe.soft_limit(np.linspace(-500, 500, 201), -15, 45)
    assert x.min() >= -15 and x.max() <= 45 and (np.diff(x) >= 0).all()
    assert pe.age_factor(np.array([np.nan]), "ST")[0] == 1


def test_age_bands_by_position():
    bands = {(17, 22): (1.05, 1.25), (23, 26): (1, 1), (27, 28): (0.88, 0.95), (29, 30): (0.70, 0.80), (31, 33): (0.40, 0.58), (34, 34): (0.20, 0.24), (35, 35): (0.12, 0.17), (36, 38): (0.08, 0.10)}
    outfield = [p for p in config.POSITIONS if p != "GK"]
    for position in outfield:
        for (first, last), (low, high) in bands.items():
            f = pe.age_factor(np.arange(first, last + 1) + 0.5, position)      # yaşın ortası
            assert low - 1e-9 <= f.min() and f.max() <= high + 1e-9, (position, first)
        assert (np.diff(pe.age_factor(np.arange(26.5, 38), position)) < 0).all()
    middle = np.array([31.5, 32.5, 33.5])
    assert (pe.age_factor(middle, "ST") < pe.age_factor(middle, "CM")).all()
    assert (pe.age_factor(middle, "CM") < pe.age_factor(middle, "CB")).all()
    keeper = pe.age_factor(np.array([26.5, 32.0, 34.5, 36.5]), "GK")
    assert keeper[1] == 1 and (keeper[2:] > 1.5 * pe.age_factor(np.array([34.5, 36.5]), "ST")).all()


# --- Kaçırılan maçlar, transfer ve milli maçlar ---

def day(text):
    return int(pe.day_number([text])[0])


def elo(model, player, date):
    return model.snapshot(day(date)).at[list(model.pid).index(player), "player_elo"]


def role_path(model, player):
    """Oyuncunun kulübünün her maçından sonraki süre payı."""
    keys = model.state_key
    return model.state[keys // pe.DAY_BASE == player][:, 1]


def without(player, events):
    """Oyuncunun verilen maçlarda hiç oynamadığı kadro kayıtları."""
    rows = make_model().rows
    gone = (rows["player_id"] == player) & rows["event_id"].isin(events)
    return rows.loc[~gone, ["event_id", "team_id", "player_id", "formation", "place", "minutes", "goals", "assists"]]


def club_events(team, year=2026):
    return [m["event_id"] for m in season(31 if year == 2026 else 1, year) if team in (m["home_team_id"], m["away_team_id"])]


def test_nothing_changes_while_the_club_has_no_match():
    model = make_model(scorers=(109,))
    summer = model.snapshot(day("2025-10-01"))["player_elo"].to_numpy()
    assert model.snapshot(day("2026-08-31"))["player_elo"].to_numpy() == pytest.approx(summer, abs=1e-9)
    autumn, winter = (model.values(day(d))[0] for d in ("2026-10-01", "2026-12-23"))
    assert (winter >= autumn * (1 - 1e-9)).all()


def official_days(model):
    club = set(zip(model.rows["player_id"], model.rows["day"]))
    games = model.international[model.international["weight"] > 0]
    return club | set(zip(games["player_id"], games["day"]))


def test_elo_changes_only_in_official_matches():
    """Kaçırılan maç, sezon arası, transfer ve hazırlık maçı Elo'yu değiştirmez; tek maçtaki değişim sınırlıdır."""
    lineups = moved_model(1500.0, 1700.0).rows
    lineups = lineups[~((lineups["player_id"] == 109) & lineups["event_id"].isin(club_events(TEAMS[0])[2:]))]
    friendly = international_rows(110, "INT-F", goals=5)
    model = make_model(lineups=lineups[["event_id", "team_id", "player_id", "formation", "place", "minutes", "goals", "assists"]],
                       international=pd.concat([friendly, international_rows(111, "INT-WC", goals=5)]))
    played, before = official_days(model), None
    for d in range(model.day0, model.today + 1):
        s = model.snapshot(d)
        now = s["player_elo"].to_numpy()
        if before is not None:
            change = np.where(seen, np.abs(now - before), 0)
            assert change.max() <= config.MATCH_ELO_LIMIT + 1e-9
            assert all((model.pid[i], d) in played for i in np.flatnonzero(change > 1e-9))
        before, seen = now, s["seen"].to_numpy()


def test_return_from_injury_is_not_punished():
    events = club_events(TEAMS[0])
    back = role_path(make_model(lineups=without(109, events[:4])), 109)
    assert (np.diff(back) >= -1e-9).all()


def moved_model(weak, strong, wins=None):
    """209 sezon arasında goztepe'den galatasaray'a geçer; takım seviyeleri elle verilir."""
    rows = make_model().rows[["event_id", "team_id", "player_id", "formation", "place", "minutes", "goals", "assists"]].copy()
    moved, new = rows["player_id"] == 209, rows["event_id"] > 12
    rows.loc[moved & new, "team_id"] = TEAMS[0]
    rows = rows[~(moved & new) | rows["event_id"].isin(club_events(TEAMS[0]))].drop_duplicates(["event_id", "player_id"])
    model = make_model(lineups=rows)
    model.level[model.team_code[TEAMS[0]]], model.level[model.team_code[TEAMS[1]]] = weak, strong
    if wins is not None:
        model.rows["result"] = float(wins)
    model._states()
    return model


@pytest.mark.parametrize("old, new", [(1700.0, 1500.0), (1500.0, 1800.0)])
def test_transfer_keeps_the_elo_in_both_directions(monkeypatch, old, new):
    monkeypatch.setattr(config, "RESULT_K", 0.0)            # maç sonuçlarının etkisi olmadan taban hiç değişmez
    model = moved_model(new, old)
    base = model.state[model.state_key // pe.DAY_BASE == 209][:, 2]
    assert base == pytest.approx(np.full(len(base), old))


def test_results_move_a_transferred_player():
    last = {wins: elo(moved_model(1500.0, 1700.0, wins), 209, "2026-12-23") for wins in (True, False)}
    keep = elo(moved_model(1500.0, 1700.0), 209, "2026-08-31")
    assert last[True] > keep > last[False]


def test_player_weaker_than_the_new_team_rises_faster():
    def gain(level):
        path = moved_model(1500.0, level, True)
        base = path.state[path.state_key // pe.DAY_BASE == 209][:, 2]
        return base[-1] - base[-7]
    assert gain(1300.0) > gain(1500.0) > 0 and gain(1700.0) > 0


def test_base_far_from_the_team_moves_faster_but_only_in_matches(monkeypatch):
    """Üst ligden gelenin Elo'su transfer günü aynen kalır, sonra kaybettikçe farkı küçük olandan hızlı iner."""
    def path(level, gap=config.RESULT_GAP):
        monkeypatch.setattr(config, "RESULT_GAP", gap)
        model = moved_model(1500.0, level, False)
        return model.state[model.state_key // pe.DAY_BASE == 209][:, 2]
    def fall(base):
        return base[-7] - base[-1]
    far, slow = path(1800.0), path(1800.0, 1e9)
    assert fall(far) > fall(path(1550.0)) > 0
    assert fall(far) > 1.5 * fall(slow) > 0
    assert np.abs(np.diff(far)).max() <= config.RESULT_K * (1 + config.RESULT_GAP_LIMIT / 60.0)


def test_value_curve_flattens_above_the_bend():
    model = make_model()
    model.snapshot(model.today)
    model._tail[:] = 9999.0
    bend = config.VALUE_BEND_ELO
    value = [value_parts(model, player_elo=bend + d, performance=0.0)[109] for d in (-200, -100, 0, 100, 200)]
    steps = np.diff(np.log(value))
    assert steps[:2] == pytest.approx(100 / config.VALUE_ELO_SCALE) and steps[2:] == pytest.approx(100 / config.VALUE_ELO_SCALE_TOP)


def test_age_cap_is_soft_and_shrinks_with_age_and_league(monkeypatch):
    assert pe.soft_ceiling(np.array([1e6, 200e6]), np.array([50e6, 50e6])) == pytest.approx([1e6, 50e6], rel=0.01)
    assert pe.soft_ceiling(np.array([200e6]), np.array([np.inf])) == pytest.approx([200e6])
    model = make_model(births={109: "1994-06-01", 209: "1990-06-01", 110: "2000-01-01"})
    model.snapshot(model.today)
    model._target_path()
    (name, league), = config.LEAGUES.items()
    monkeypatch.setattr(config, "LEAGUES", {name: league, "BIG": dataclasses.replace(league, market_target_eur=10 * league.market_target_eur)})
    n, at = len(model.pid), {p: i for i, p in enumerate(model.pid)}
    small, large = (model._age_caps(np.array([lg] * n))[-1] for lg in (name, "BIG"))
    assert np.isinf(large[at[110]]) and large[at[109]] > large[at[209]]
    assert small[at[109]] < large[at[109]]


def chosen(players, slots):
    """eleven()'i elle verilmiş oyuncularla çalıştırır: {ad: (asıl mevki, yan mevkiler, süre payı, Elo)}"""
    names = list(players)
    frame = pd.DataFrame({"team_id": "x", "primary": [players[n][0] for n in names], "secondary": [players[n][1] for n in names]})
    model = pe.PlayerModel.__new__(pe.PlayerModel)
    model.players, model._eleven = frame, None
    model.slots = {("x", q): k for q, k in slots.items()}
    model.usage = lambda: pd.Series([players[n][2] for n in names])
    model.effective_elo = lambda s: pd.Series([float(players[n][3]) for n in names])
    model.reserve_floor = lambda s: pd.Series(1500.0, index=frame.index)
    out = model.eleven(pd.DataFrame({"seen": True}, index=frame.index))
    return {n: q for n, q in zip(names, out) if isinstance(q, str)}


def test_only_player_with_the_label_does_not_start_without_minutes():
    # Fenerbahçe, Ocak 2027: 164 dakika oynayan tek DM, çok oynayan CM'lerin önüne geçmez
    fb = {"yedek": ("DM", (), 0.06, 1700), "a": ("CM", (), 0.8, 1650), "b": ("CM", (), 0.7, 1640)}
    assert chosen(fb, {"DM": 1, "CM": 1}).keys() == {"a", "b"}
    # Beşiktaş: AM etiketli yedek yerine çok oynayan CM ya da kanat
    for stand_in in ("CM", "LW", "RW"):
        bjk = {"yedek": ("AM", (), 0.15, 1700), "a": (stand_in, (), 0.6, 1600)}
        assert chosen(bjk, {"AM": 1}) == {"a": "AM"}


def test_minutes_come_before_elo_and_the_label_before_neighbours():
    assert chosen({"az": ("ST", (), 0.15, 1900), "çok": ("ST", (), 0.5, 1500)}, {"ST": 1}) == {"çok": "ST"}
    assert chosen({"dm": ("DM", (), 0.5, 1550), "cm": ("CM", (), 0.55, 1560)}, {"DM": 1}) == {"dm": "DM"}
    assert chosen({"yedek": ("DM", (), 0.1, 1500)}, {"DM": 1}) == {"yedek": "DM"}      # başka kimse yoksa o oynar
    assert chosen({"st": ("ST", (), 0.9, 1800)}, {"GK": 1}) == {}                      # uymayan mevkiye kimse konmaz


def test_slots_always_add_up_to_eleven():
    share = pd.Series({("x", "GK"): 1.0, ("x", "CB"): 2.4, ("x", "LB"): 0.9, ("x", "RB"): 0.9, ("x", "DM"): 0.6, ("x", "CM"): 1.5,
                       ("x", "AM"): 0.07, ("x", "LW"): 1.0, ("x", "RW"): 1.0, ("x", "ST"): 1.63})
    out = pe.whole_eleven(share)
    assert sum(out.values()) == 11 and out["x", "AM"] == 0 and out["x", "GK"] == 1


def international_rows(player, kind="INT-WC", goals=2, date="2026-11-15", credit=1.0):
    return pd.DataFrame([dict(player_id=player, event_id=9001, team_id=465, date=f"{date}T18:00:00Z", competition=kind, season=2026, opponent="Spain",
                              minutes=90, goals=goals, assists=0, weight=config.INTERNATIONAL_WEIGHTS[kind], expected_conceded=1.2, conceded=1.0, expected_scored=1.2, scored=2.0,
                              credit=credit, punished=False, yellow_cards=0, red_cards=0, own_goals=0)])


def test_international_matches_count_by_weight(monkeypatch):
    monkeypatch.setattr(config, "MATCH_ELO_LIMIT", 1e9)
    plain = elo(make_model(), 109, "2026-12-23")
    gains = [elo(make_model(international=international_rows(109, kind)), 109, "2026-12-23") - plain for kind in ("INT-WC", "INT-CONT", "INT-Q", "INT-F")]
    assert gains == sorted(gains, reverse=True) and gains[-2] > 0 and gains[-1] == 0     # hazırlık maçı sayılmaz
    assert list(config.INTERNATIONAL_WEIGHTS.values()) == [1.50, 1.35, 1.10, 0.0]
    before = make_model(international=international_rows(109))
    assert elo(before, 109, "2026-11-14") == pytest.approx(elo(make_model(), 109, "2026-11-14"))


def test_international_matches_have_their_own_line():
    model = make_model(international=international_rows(109))
    s = model.season_stats(model.build())
    assert s[109]["by_competition"]["international"] == {"matches": 1, "minutes": 90, "goals": 2, "assists": 0}
    assert s[109]["goals"] == 0 and s[110]["by_competition"]["international"]["matches"] == 0
    last = model.recent_matches(str.upper)[109][0]
    assert last["competition"] == "INT-WC" and last["opponent"] == "Spain" and last["opponent_elo"] is None


# --- Çıktılar ---

def test_fixture_id_survives_postponement_and_repeats():
    a = table([match(5, "SCO-1", "2026-08-01", "celtic", "rangers"), match(9, "SCO-1", "2027-01-02", "celtic", "rangers")])
    b = a.assign(date=["2027-05-01T18:00:00Z", "2027-01-02T18:00:00Z"])
    assert list(outputs.fixture_ids(a)) == ["sco-1-2026-celtic-rangers", "sco-1-2026-celtic-rangers-2"]
    assert list(outputs.fixture_ids(b)) == list(outputs.fixture_ids(a))


def test_json_text_is_valid_and_one_record_per_line():
    data = {"a": 1, "rows": [{"x": "ş"}, {"x": None}], "empty": []}
    assert json.loads(outputs.to_text(data)) == data
    assert '\n{"x":"ş"},\n' in outputs.to_text(data)


def test_pipeline_end_to_end(web, monkeypatch):  # noqa: F811
    fetch_history.main([])
    fetch_daily.main([])
    monkeypatch.setattr(config, "SIMULATIONS", 200)
    assert run_pipeline.main(["--skip-fetch"]) == 0
    written = {str(p.relative_to(config.OUTPUT_DIR)) for p in config.OUTPUT_DIR.rglob("*") if p.is_file()}
    assert written == {"meta.json", "search_index.json", "explore.json", "uefa_rankings.json", "uefa_tournaments.json", "national_teams.json", "season_movers.json", "leagues/TUR-1.json", "weekly/TUR-1.json", "matches/TUR-1.json", "matches/UCL.json",
                       "teams.json", "players.json", "fixtures.json"}
    data = json.loads((config.OUTPUT_DIR / "leagues/TUR-1.json").read_text())
    assert len(data["teams"]) == 2 and len(data["players"]) == 32 and len(data["fixtures"]) == 2
    played = [f for f in data["fixtures"] if f["status"] == "FINISHED"]
    assert played and all(f["home_elo"] and f["away_elo"] and f["elo_change"] is not None for f in played)
    assert all(f["home_elo"] is f["elo_change"] is None for f in data["fixtures"] if f["status"] == "SCHEDULED")
    matches = json.loads((config.OUTPUT_DIR / "matches/TUR-1.json").read_text())["matches"]
    assert {m["id"] for m in matches} <= {f["id"] for f in played}
    assert all(len(m["home"]) >= 11 and m["home"][0][2] for m in matches)


def test_contract_violation_writes_nothing(web, monkeypatch):  # noqa: F811
    fetch_history.main([])
    fetch_daily.main([])
    monkeypatch.setattr(config, "SIMULATIONS", 200)
    monkeypatch.setattr(outputs, "player_id", lambda pid: f"Bozuk Kimlik {pid}")
    assert run_pipeline.main(["--skip-fetch"]) == 1
    assert not config.OUTPUT_DIR.exists()


def test_missing_cache_is_reported():
    assert run_pipeline.main(["--skip-fetch"]) == 1


def test_contract_positions_match_config():
    schemas = load_schemas()
    player = schemas["league"]["properties"]["players"]["items"]["properties"]
    assert player["primary_position"]["enum"] == list(config.POSITIONS)
    assert schemas["players"]["items"]["properties"]["age"]["type"] == ["integer", "null"]


# --- Maç yoksa değişim yok, kaçırılan maçta değer kaybı ---

def long_season(year=2026, weeks=40, first_id=100):
    """Göztepe ve diğerleri arasında haftada bir maç; her takım her hafta oynar."""
    pairs = [(TEAMS[0], TEAMS[1]), (TEAMS[2], TEAMS[3])]
    days = pd.date_range(f"{year - 1}-12-01", periods=weeks, freq="7D")
    return [match(first_id + 2 * w + i, "TUR-1", d.strftime("%Y-%m-%d"), *(p if w % 2 else p[::-1]), 1, 1, season=year - 1 if d < pd.Timestamp(f"{year}-07-01") else year)
            for w, d in enumerate(days) for i, p in enumerate(pairs)]


def absent_model(out_from=20, out_to=32, international=None):
    """109, `out_from`-`out_to` haftalarında takımı oynarken sahada yoktur."""
    run = ee.run_pool(table(long_season()))
    rows = lineup_rows(run)
    week = (rows["event_id"] - 100) // 2
    rows = rows[~((rows["player_id"] == 109) & week.between(out_from, out_to - 1))]
    return make_model_from(run, rows)


def make_model_from(run, lineups, today=TODAY):
    ids = sorted(set(lineups["player_id"]))
    squads = pd.DataFrame([(TEAMS[p // 100 - 1], p) for p in ids], columns=["team_id", "player_id"])
    registry = pd.DataFrame({"player_id": ids, "name": [f"P{i}" for i in ids], "birth_date": "2001-01-01", "group": "MID"})
    return pe.PlayerModel(run, lineups, squads, registry, today)


def test_value_falls_after_the_third_missed_match_and_recovers():
    model = absent_model()
    i = list(model.pid).index(109)
    missed = model.missed[model.missed["index"] == i]
    assert missed["count"].tolist() == list(range(1, 13))               # oynayınca sıfırlanır
    steps = np.array([model.values(d)[0][i] / model.values(d - 1)[0][i] for d in missed["day"]])
    assert steps[:3] == pytest.approx(1) and steps[3:] == pytest.approx(1 - config.VALUE_MISSED_LOSS)
    low, before = model.values(missed["day"].max())[0][i], model.values(missed["day"].min() - 1)[0][i]
    back = model.values(model.today)[0][i]
    assert low < back <= before * 1.02                                   # oynadıkça geri gelir
    elo = [model.snapshot(d)["player_elo"][i] for d in range(missed["day"].min() - 1, missed["day"].max() + 1)]
    assert np.ptp(elo) == 0                                              # kaçırılan maç Elo'yu değiştirmez


def test_loss_of_an_absent_player_is_capped():
    model = absent_model(12, 40)
    i = list(model.pid).index(109)
    day = model.missed.loc[model.missed["index"] == i, "day"]
    assert model.missed.loc[model.missed["index"] == i, "count"].max() == 28
    ratio = model.values(model.today)[0][i] / model.values(day.min() - 1)[0][i]
    assert ratio == pytest.approx(max(1 - config.VALUE_MISSED_LOSS_CAP, (1 - config.VALUE_MISSED_LOSS) ** 25))


def test_cap_is_reached(monkeypatch):
    monkeypatch.setattr(config, "VALUE_MISSED_LOSS", 0.05)
    model = absent_model(12, 40)
    i = list(model.pid).index(109)
    day = model.missed.loc[model.missed["index"] == i, "day"].min()
    assert model.values(model.today)[0][i] / model.values(day - 1)[0][i] == pytest.approx(1 - config.VALUE_MISSED_LOSS_CAP)


def test_no_match_no_change():
    """Kulübünün maçı olmayan günlerde ne Elo ne değer değişir."""
    model = absent_model(0, 0)
    played = set(model.rows["day"])
    for day in range(model.day0 + config.PLAYER_HISTORY_WARMUP_DAYS + 1, model.today + 1):
        if day not in played:
            (a, b, _), (c, d, _) = model.day_state(day - 1), model.day_state(day)
            assert np.array_equal(a, c) and np.array_equal(b, d)


def test_later_matches_do_not_rewrite_the_past(monkeypatch):
    """Bir günün Elo'su, sonradan oynanan maçlar bilinse de bilinmese de aynıdır."""
    monkeypatch.setattr(config, "CALIBRATION_SEASONS", 1)   # başlangıç Elo'ları, kesme gününden önce bitmiş sezondan
    matches = table(long_season())
    full_run = ee.run_pool(matches)
    lineups = lineup_rows(full_run, scorers=(109, 209))
    cut = pd.Timestamp("2026-08-10")
    late = matches["date"].str[:10] > cut.strftime("%Y-%m-%d")
    early = matches.assign(status=matches["status"].mask(late, "SCHEDULED"))
    full, then = make_model_from(full_run, lineups), make_model_from(ee.run_pool(early), lineups, cut)
    assert then.snapshot(then.today)["player_elo"].to_numpy() == pytest.approx(full.snapshot(then.today)["player_elo"].to_numpy(), abs=1e-9)
