"""Hafta numaraları, haftalık özet ve oyuncu değişimleri."""
from itertools import combinations

import numpy as np
import pandas as pd
import pytest

import config
import elo_engine as ee
import outputs
import simulate
import weekly
from rounds import assign_rounds, current_round, round_table
from test_models import TEAMS, lineup_rows, make_model, match, season, table


def schedule(teams=8, start="2026-08-15"):
    """Çift devreli lig: (hafta, tarih, ev, deplasman), çember yöntemiyle, haftada bir."""
    names, rows, order = [f"t{i}" for i in range(teams)], [], list(range(teams))
    for leg in range(2):
        for r in range(teams - 1):
            week = leg * (teams - 1) + r
            for i in range(teams // 2):
                a, b = names[order[i]], names[order[-1 - i]]
                if leg:
                    a, b = b, a
                day = pd.Timestamp(start) + pd.Timedelta(days=7 * week + i % 3)
                rows.append((week + 1, day.strftime("%Y-%m-%dT18:00:00Z"), a, b))
            order = [order[0], order[-1], *order[1:-1]]
    f = pd.DataFrame(rows, columns=["true", "date", "home_team_id", "away_team_id"])
    return f.assign(id=[f"m{i:03d}" for i in f.index])


def test_rounds_follow_a_regular_calendar():
    f = schedule().sample(frac=1, random_state=1)
    assert (assign_rounds(f) == f["true"]).all()


def test_postponed_and_early_matches_stay_in_their_round():
    f = schedule()
    late, early = f.index[f["true"] == 3][:2], f.index[f["true"] == 9][0]
    f.loc[late, "date"] = "2026-10-28T18:00:00Z"
    f.loc[early, "date"] = "2026-09-02T18:00:00Z"
    f["round"] = assign_rounds(f)
    assert (f["round"] == f["true"]).all()
    third = round_table(f)[2]
    assert str(np.datetime64(third.first_day, "D")) == "2026-08-29" and third.last_day - third.first_day < 7


def test_current_round_is_the_last_started():
    f = schedule()
    rounds = round_table(f.assign(round=assign_rounds(f)))
    first = rounds[0].first_day
    assert [current_round(rounds, first + d) for d in (-10, 0, 6, 7, 1000)] == [1, 1, 1, 2, 14]


def test_every_team_plays_once_a_round():
    f = schedule(6)
    f["round"] = assign_rounds(f)
    for _, g in f.groupby("round"):
        assert len(set(g["home_team_id"]) | set(g["away_team_id"])) == 6


# --- Simülasyon ve anlık durum ---

def fixtures_and_teams():
    rows = [match(i, "TUR-1", f"2026-09-{i + 1:02d}", h, a, *((2, 0) if i < 4 else ()))
            for i, (h, a) in enumerate([*combinations(TEAMS, 2), *((b, a) for a, b in combinations(TEAMS, 2))])]
    fx = table(rows)
    ratings = pd.DataFrame({"team_id": TEAMS, "attack_rating": [1.2, 1.0, 0.9, 0.9], "defense_rating": [0.9, 1.0, 1.0, 1.1]})
    return fx.assign(id=outputs.fixture_ids(fx)), ratings


def test_same_input_gives_the_same_season_and_goals_keep_their_mean():
    fx, ratings = fixtures_and_teams()
    a, b = (simulate.simulate_league(config.LEAGUES["TUR-1"], fx, ratings, 500) for _ in range(2))
    assert a.equals(b)
    u = np.random.default_rng(1).random(200_000)
    goals = simulate._goals(1.4, u)
    assert goals.mean() == pytest.approx(1.4, abs=0.02) and goals.var() == pytest.approx(1.4, abs=0.03)


def test_snapshots_are_reused_until_an_input_changes():
    fx, ratings = fixtures_and_teams()
    league = config.LEAGUES["TUR-1"]
    first = weekly.Snapshots("TUR-1")
    probs = first.title_probs(league, fx, ratings)
    first.write()
    again = weekly.Snapshots("TUR-1")
    assert again.title_probs(league, fx, ratings) == probs and again.computed == 0
    moved = fx.assign(date=fx["date"].mask(fx["status"] == "SCHEDULED", "2027-01-01T18:00:00Z"))
    again.title_probs(league, moved, ratings)       # yalnızca tarihi değişen maç sonucu değiştirmez
    assert again.computed == 0
    again.title_probs(league, fx.assign(home_goals=fx["home_goals"].replace(2, 3)), ratings)
    assert again.computed == 1


def test_as_of_hides_later_results():
    fx, _ = fixtures_and_teams()
    then = weekly.as_of(fx, int(np.datetime64("2026-09-02", "D").astype("int64")))
    assert (then["status"] == "FINISHED").sum() == 2 and then["home_goals"].notna().sum() == 2
    assert (fx["status"] == "FINISHED").sum() == 4


# --- Haftalık dosya ---

@pytest.fixture
def files():
    model = make_model(scorers=(109, 209))
    today = pd.Timestamp("2026-12-24")
    fx = outputs.with_elo(table(season(31, 2026)), model.run.games)
    fx = fx.assign(id=outputs.fixture_ids(fx))
    fx["round"] = assign_rounds(fx)
    teams = ee.build_teams(model.run, today)
    teams = teams.merge(simulate.simulate_league(config.LEAGUES["TUR-1"], fx, teams, 200), on="team_id")
    return model, teams, weekly.weekly_file(config.LEAGUES["TUR-1"], fx, teams, model, today, "x")


def test_weekly_changes_add_up_to_the_season(files, monkeypatch):
    model, teams, data = files
    assert [r["round"] for r in data["rounds"]] == list(range(1, data["current_round"] + 1))
    final = teams.set_index("team_id")
    rounds = [{t["team_id"]: t for t in r["teams"]} for r in data["rounds"]]
    for team in TEAMS:
        start = weekly.elo_at(model.run, [team], int(np.datetime64(data["rounds"][0]["first_day"], "D").astype("int64")) - 1)[team]
        assert sum(r[team]["elo_delta"] for r in rounds) == pytest.approx(final.at[team, "elo"] - start, abs=0.1 * len(rounds))
        assert rounds[-1][team]["points"] == final.at[team, "points"]
        for before, after in zip(rounds, rounds[1:]):
            assert after[team]["title_prob_delta"] == pytest.approx(after[team]["title_prob"] - before[team]["title_prob"], abs=2e-4)
    assert all(abs(sum(t["title_prob_delta"] for t in r["teams"])) < 0.002 for r in data["rounds"])


def test_player_changes_add_up():
    """Elo ve değer yalnızca maçta değiştiği için maç değişimlerinin toplamı iki günün farkıdır."""
    model = make_model(scorers=(109,))
    changes = model.season_changes()
    opening = int(changes["day"].min()) - 1
    before, after = model.day_state(opening), model.day_state(model.today)
    total = changes.groupby("player_id")["elo_delta"].sum()
    assert total.loc[109] == pytest.approx(after[0][list(model.pid).index(109)] - before[0][list(model.pid).index(109)])
    pairs = outputs.match_changes(changes)
    last = model.recent_matches(str.upper)[109][0]
    event = changes[changes["player_id"] == 109].iloc[-1]["event_id"]
    assert pairs[event, 109][0] == last["elo_delta"]


def test_mover_lists_are_signed_and_sorted(files):
    _, _, data = files
    for lists in (data["season"], *(r["players"] for r in data["rounds"])):
        up, down = ([p["elo_delta"] for p in lists[k]] for k in ("elo_up", "elo_down"))
        assert up == sorted(up, reverse=True) and down == sorted(down)
        assert all(x > 0 for x in up) and all(x < 0 for x in down)
    assert data["season"]["elo_up"] and len(data["season"]["elo_up"]) <= config.SEASON_MOVERS


def test_newcomer_of_the_season_is_not_a_season_mover():
    run = make_model().run
    rows = lineup_rows(run)
    late = run.games.loc[run.games["season"] == config.CURRENT_SEASON, "event_id"]
    rows["player_id"] = rows["player_id"].mask((rows["player_id"] == 109) & rows["event_id"].isin(late), 199)
    model = make_model(lineups=rows)
    changes = model.season_changes()
    assert changes.loc[changes["player_id"] == 199, "elo_delta"].isna().sum() == 1
    listed = {p["id"] for rows in weekly.season_movers(model, 99).values() for p in rows}
    assert "espn-199" not in listed and "espn-108" in listed
