"""v3.0: mevki güçleri, UEFA turnuvaları ve milli takımlar."""
from datetime import date

import pandas as pd
import pytest

import config
import espn
import fetch_history
import fetch_national
import national_engine as ne
import strength
import uefa
from teams import TeamRegistry
from test_fetch import DOWN, Response, event, web  # noqa: F401
from test_models import make_model

CB, ST = "CB", "ST"


# --- Mevki güçleri ---

def chart(starter=1800.0, reserve=None, slots=1, emergency=1500.0):
    rows = [(1, reserve)] if reserve else []
    return {"emergency_elo": emergency, "level": 1.0, "positions": {
        p: {"slots": slots, "starters": [(2, starter)] * max(slots, 1), "reserves": rows} for p in config.POSITIONS}}


def test_score_scale_and_formula():
    assert strength.score(1560) == 50 and strength.score(1640) == 60
    assert strength.score(100) == 0 and strength.score(5000) == 100
    s = strength.positional_strength(chart(1800, 1700))
    assert s["positions"]["ST"] == {"score": 77.5, "starters": 80.0, "depth": 67.5, "slots": 1}
    assert set(s["lines"].values()) == {77.5}


def test_weak_or_missing_reserve_lowers_the_score():
    score = [strength.positional_strength(chart(1800, r))["positions"]["ST"]["score"] for r in (1750, 1600, None)]
    assert score[0] > score[1] > score[2]


def test_unused_position_does_not_count_in_its_line():
    c = chart(1800, 1800)
    c["positions"]["AM"] = {"slots": 0, "starters": [], "reserves": []}
    s = strength.positional_strength(c)
    assert s["positions"]["AM"]["score"] < 50 and s["lines"]["MID"] == 80.0


def test_team_charts_follow_the_lineups():
    model = make_model(rest=[(109, 150)])
    s = model.snapshot(model.today)
    c = strength.team_charts(model, s)["galatasaray"]
    assert [i for i, _ in c["positions"]["ST"]["starters"]] == [109]
    assert [i for i, _ in c["positions"]["ST"]["reserves"]] == [150]
    assert c["positions"]["CB"]["slots"] == len(c["positions"]["CB"]["starters"]) == 2
    assert c["positions"]["LW"]["reserves"] == []
    floor = s["team_level"].iat[0] + config.ROLE_WEIGHT * (config.RESERVE_SHARE - 0.5)
    assert c["average_elo"] == pytest.approx(s["team_level"].iat[0], abs=0.06)
    assert c["emergency_elo"] == pytest.approx(floor - config.NO_BACKUP_PENALTY, abs=0.06)


# --- UEFA ---

SEEDS = [f"t{i:02d}" for i in range(36)]


def cup_matches(finished=True, extra=()):
    """Her takım sekiz maç oynar; numarası küçük olan hep kazanır."""
    rows = []
    for gap in range(1, 5):
        for i in range(36):
            h, a = i, (i + gap) % 36
            rows.append(cup_match(len(rows) + 1, "league-phase", h, a, (1, 0) if h < a else (0, 1)) if finished
                        else cup_match(len(rows) + 1, "league-phase", h, a))
    return pd.DataFrame([*rows, *extra]).astype({"home_goals": "Int64", "away_goals": "Int64"})


def cup_match(eid, stage, h, a, score=None, **extra):
    return {"event_id": eid, "season": 2026, "competition": "UCL", "stage": stage, "date": f"2026-10-01T{eid % 24:02d}:00:00Z",
            "home_team_id": SEEDS[h], "away_team_id": SEEDS[a], "status": "FINISHED" if score else "SCHEDULED",
            "home_goals": score[0] if score else None, "away_goals": score[1] if score else None, "neutral": False,
            "extra_time": False, "awarded": False, "advances": None, **extra}


def simulate(matches, elo=None, n=400):
    return uefa.simulate_cup("UCL", matches, elo or {t: 1500.0 for t in SEEDS}, n_sims=n)[0].set_index("team_id")


def test_cup_probabilities_add_up():
    t = simulate(cup_matches(finished=False))
    assert t[["top8_prob", "playoff_prob", "eliminated_prob", "final_prob", "title_prob"]].sum().tolist() == pytest.approx(
        [8, 16, 12, 2, 1])
    assert (t["played"] == 0).all()


def test_finished_league_phase_is_certain_and_stronger_team_wins_more():
    m = cup_matches()
    t = simulate(m, {s: 1500 + 400 * (s == "t03") for s in SEEDS})
    assert t["top8_prob"].isin([0, 1]).all() and (t["top8_prob"] == (t["position"] <= 8)).all()
    assert (t["eliminated_prob"] == (t["position"] > 24)).all()
    assert (t.loc[t["eliminated_prob"] == 1, "title_prob"] == 0).all()
    assert t["title_prob"].idxmax() == "t03"


def test_table_tiebreaks():
    rows = [cup_match(1, "league-phase", 0, 1, (1, 1)), cup_match(2, "league-phase", 2, 3, (2, 2)),
            cup_match(3, "league-phase", 4, 5, (3, 0))]
    t = uefa.table(pd.DataFrame(rows), SEEDS[:6])
    # Beraberliklerde çok gol atan, sonra golü deplasmanda atan öndedir.
    assert t["team_id"].tolist() == ["t04", "t03", "t02", "t01", "t00", "t05"]


def test_known_ties_and_shootout_decide():
    m = cup_matches()
    order = simulate(m)["position"].sort_values().index.map(SEEDS.index).tolist()
    ties = [(order[23 - k], order[8 + k]) for k in range(8)]
    legs = []
    for i, (low, high) in enumerate(ties):   # alt sıradakiler iki maçı da kazanır, biri penaltılarla
        legs.append(cup_match(200 + i, "knockout-round-playoffs", low, high, (1, 0)))
        legs.append(cup_match(300 + i, "knockout-round-playoffs", high, low, (1, 0) if i == 0 else (0, 1),
                              extra_time=i == 0, advances="away" if i == 0 else None) | {"date": "2026-11-01T00:00:00Z"})
    t = simulate(cup_matches(extra=legs))
    out = [SEEDS[high] for _, high in ties]
    assert (t.loc[out, "title_prob"] == 0).all() and (t.loc[out, "playoff_prob"] == 1).all()


def test_no_draw_yet_means_no_tournament():
    assert uefa.simulate_cup("UCL", cup_matches().head(0), {}) is None


def test_shootout_winner_is_parsed():
    e = event(5, 1, 2, (1, 1), "STATUS_FINAL_PEN", slug="round-of-16")
    # Ev sahibi rövanşı kazandı ama penaltılarda elendi
    e["competitions"][0]["competitors"][0] |= {"winner": True, "advance": False}
    e["competitions"][0]["competitors"][1] |= {"winner": False, "advance": True}
    final = event(7, 1, 2, (1, 1), "STATUS_FINAL_PEN", slug="final")
    final["competitions"][0]["competitors"][0]["winner"] = True
    normal = event(6, 2, 1, (2, 0))
    normal["competitions"][0]["competitors"][0]["advance"] = True
    df = espn.parse_events([e, normal, final], "UCL", 2026, TeamRegistry()).set_index("event_id")
    assert df.at[5, "advances"] == "away" and df.at[7, "advances"] == "home" and pd.isna(df.at[6, "advances"])


def test_old_cache_without_new_columns_is_readable(tmp_path):
    path = tmp_path / "x.csv"
    cup_matches().drop(columns="advances").to_csv(path, index=False)
    assert fetch_history.read_matches(path)["advances"].isna().all()


# --- Milli takımlar ---

def national_event(eid, home, away, score, country=None, status="STATUS_FULL_TIME", day="2026-06-10"):
    ids = {"Spain": 164, "Bosnia-Herzegovina": 452, "Andorra": 587, "Türkiye": 465}
    return {"id": str(eid), "date": f"{day}T18:00Z", "status": {"type": {"name": status, "completed": status != "STATUS_SCHEDULED"}},
            "competitions": [{"venue": {"address": {"country": country}} if country else {}, "competitors": [
                {"homeAway": s, "score": str(g), "team": {"id": str(ids[t]), "displayName": t}}
                for s, t, g in (("home", home, score[0]), ("away", away, score[1]))]}]}


def test_national_venue_and_status():
    events = [national_event(1, "Spain", "Andorra", (3, 0), "Spain"), national_event(2, "Spain", "Andorra", (3, 0), "Andorra"),
              national_event(3, "Bosnia-Herzegovina", "Spain", (0, 1), "Bosnia and Herzegovina"),
              national_event(4, "Spain", "Türkiye", (0, 0), "Germany"), national_event(5, "Spain", "Türkiye", (0, 0)),
              national_event(6, "Spain", "Türkiye", (0, 0), status="STATUS_CANCELED")]
    df, names = fetch_national.parse_events(events, "uefa.nations")
    assert df["venue"].tolist() == ["home", "away", "home", "neutral", "home"] and len(names) == 4
    assert fetch_national.parse_events(events, "fifa.world")[0]["venue"].iat[4] == "neutral"


def national_matches(rounds=8):
    teams, rows = [1, 2, 3, 4], []   # numarası küçük olan kazanır
    for r in range(rounds):
        for h in teams:
            for a in teams:
                if h != a:
                    rows.append((len(rows) + 1, "uefa.nations", f"{2024 + r // 3}-{r % 3 + 3:02d}-{h * 4 + a:02d}T18:00:00Z", h, a,
                                 int(h < a), int(a < h), "home"))
    return pd.DataFrame(rows, columns=fetch_national.MATCH_COLUMNS)


def test_national_ranking_order_and_history():
    r = ne.rank_teams(national_matches())
    assert r["espn_id"].tolist() == [1, 2, 3, 4] and set(r["confederation"]) == {"UEFA"}
    h = ne.elo_history(r["log"].iat[0])
    assert len(h) == 8 and h[-1]["elo"] == round(r["elo"].iat[0], 1)


def test_home_advantage_goes_to_the_real_host():
    m = national_matches()
    flipped = m.assign(home_id=m["away_id"], away_id=m["home_id"], home_goals=m["away_goals"], away_goals=m["home_goals"], venue="away")
    a, b = (ne.rank_teams(x).set_index("espn_id")["elo"] for x in (m, flipped))
    assert a.to_numpy() == pytest.approx(b[a.index].to_numpy())


def test_last_call_up_beats_citizenship():
    p = pd.DataFrame({"player_id": [1, 2, 3, 4], "nationality": ["Spain", "Spain", None, "Bosnia and Herzegovina"]})
    calls = pd.DataFrame({"espn_id": [465, 465, 164], "player_id": [2, 1, 1]})
    names = {164: "Spain", 465: "Türkiye", 452: "Bosnia-Herzegovina"}
    assert ne.nationality(p, calls, names).fillna(0).tolist() == [164, 465, 0, 452]


def test_country_names_use_the_national_team_spelling():
    registry = pd.DataFrame({"player_id": [1, 2, 3, 4], "nationality": ["Cape Verde Islands", "Spain", None, "Atlantis"]})
    teams = pd.DataFrame({"espn_id": [1, 2, 3], "name": ["Cape Verde", "Spain", "Türkiye"]})
    calls = pd.DataFrame({"espn_id": [3], "player_id": [2]})
    players = pd.DataFrame({"player_id": [4, 3, 2, 1]}, index=[7, 8, 9, 10])
    assert ne.country_names(players, registry, calls, teams).tolist() == ["Atlantis", None, "Türkiye", "Cape Verde"]


def pool(counts):
    rows = [(p, 1500.0 + i) for p, n in counts.items() for i in range(n)]
    return pd.DataFrame([(k + 1, p, (), e) for k, (p, e) in enumerate(rows)],
                        columns=["player_id", "primary", "secondary", "player_elo"])


def test_squad_has_26_with_every_position():
    squad = ne.pick_squad(pool({**dict.fromkeys(config.POSITIONS, 5), "ST": 40}))
    count = squad["primary"].value_counts()
    assert len(squad) == 26 and count["GK"] == 3 and count["CB"] >= 4 and (count >= 2).all()


def test_missing_position_is_null_in_national_strength():
    s = strength.positional_strength(ne.squad_chart(pool({"GK": 1, "CB": 1, "LB": 1, "RB": 1, "ST": 2})))
    assert s["positions"]["GK"]["score"] == 42.5 and s["positions"]["GK"]["depth"] is None
    assert s["positions"]["CB"]["score"] is None and s["lines"]["DEF"] is None and s["lines"]["MID"] is None


def test_national_fetch_caches_past_years_and_survives_outage(web, monkeypatch):  # noqa: F811
    monkeypatch.setattr(config, "NATIONAL_FIRST_YEAR", 2025)
    monkeypatch.setattr(config, "NATIONAL_COMPETITIONS", {"uefa.nations": (2.0, "UEFA", False)})
    for year in (2025, 2026):
        web.events["uefa.nations", year] = [national_event(year * 10 + i, "Spain", "Andorra", (2, 0), "Spain", day=f"{year}-06-1{i}")
                                            for i in range(4)]
    fetch_national.update_matches(date(2026, 12, 24))
    assert len(fetch_national.load_national_matches()) == 8
    web.calls.clear()
    fetch_national.update_matches(date(2026, 12, 25))
    assert web.count("scoreboard") == 1
    before = fetch_national.load_national_matches()
    web.broken = DOWN
    fetch_national.update_matches(date(2026, 12, 25))
    web.broken = {"scoreboard": Response({"events": []})}
    fetch_national.update_matches(date(2026, 12, 25))
    assert fetch_national.load_national_matches().equals(before)


def test_call_ups_fall_back_and_reject_long_lists(web):  # noqa: F811
    def roster(n):
        return Response({"athletes": [{"id": str(i)} for i in range(n)]})
    web.broken = {"fifa.friendly/": roster(94), "uefa.nations/": Response({}, 404), "concacaf": roster(0), "fifa.world/": roster(26)}
    assert len(fetch_national.fetch_call_ups(465)) == 26
    web.broken["fifa.world/"] = roster(0)
    assert fetch_national.fetch_call_ups(465) == []
