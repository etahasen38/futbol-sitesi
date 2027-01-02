import numpy as np
import pandas as pd
import pytest

import config
import performance

STATS = ("shots", "shots_on_target", "saves", "fouls", "fouled", "key_passes")


def games(players=20, matches=12, seed=1):
    """Her mevkiden `players` oyuncunun `matches` tam maçı."""
    rng = np.random.default_rng(seed)
    rows = [dict(position=pos, player_id=i * 1000 + n, skill=(skill := rng.normal()), minutes=90, expected_conceded=1.3, expected_scored=1.3,
                 goals=rng.poisson(np.exp(0.4 * skill - 1.5)), assists=rng.poisson(0.1), goals_for=rng.poisson(1.3),
                 goals_against=rng.poisson(np.exp(-0.3 * skill)), shots=rng.poisson(1.5), shots_on_target=rng.poisson(0.5),
                 saves=rng.poisson(3) if pos == "GK" else 0, fouls=rng.poisson(1), fouled=rng.poisson(1), key_passes=rng.poisson(1))
            for i, pos in enumerate(config.POSITIONS) for n in range(players) for _ in range(matches)]
    return pd.DataFrame(rows).assign(conceded=lambda r: r["goals_against"], scored=lambda r: r["goals_for"])


def scores(rows, fitted=None):
    return performance.match_scores(rows, rows["position"], fitted or performance.fit(rows, rows["position"]))


def test_weights_cover_every_position():
    assert set(config.SCORE_WEIGHTS) == set(config.POSITIONS) == set(config.VALUE_PERFORMANCE_SHARE)
    assert all(sum(w.values()) == pytest.approx(1) for w in config.SCORE_WEIGHTS.values())


def test_every_position_has_the_same_scale():
    rows = games()
    average = rows.assign(z=scores(rows)).groupby(["position", "player_id"])["z"].mean()
    by_position = average.groupby(level=0)
    assert by_position.mean().abs().max() < 0.15
    spread = by_position.std()
    assert spread.max() / spread.min() == pytest.approx(1, abs=0.01)


@pytest.mark.parametrize("position, better", [
    ("GK", {"saves": 9}), ("GK", {"goals_against": 0}), ("CB", {"goals_against": 0}), ("CB", {"fouls": 0}), ("LB", {"key_passes": 6}),
    ("DM", {"goals_for": 6}), ("CM", {"key_passes": 6}), ("LW", {"shots_on_target": 5}), ("ST", {"goals": 3})])
def test_signals_of_a_position(position, better):
    rows = games()
    fitted = performance.fit(rows, rows["position"])
    match = rows[rows["position"] == position].head(1).assign(goals=0, goals_for=1, goals_against=2, fouls=3, saves=3 if position == "GK" else 0)
    assert scores(match.assign(**better), fitted)[0] > scores(match, fitted)[0]


def effect(position, fitted, rows, **change):
    """Tek maçta bir istatistiğin değişmesinin mevki skoruna etkisi."""
    match = rows[rows["position"] == position].head(1).assign(goals=0, assists=0, goals_for=1, goals_against=1)
    return scores(match.assign(**change), fitted)[0] - scores(match, fitted)[0]


def test_positions_are_judged_by_their_own_job():
    rows = games()
    fitted = performance.fit(rows, rows["position"])
    conceded = {p: effect(p, fitted, rows, goals_against=2) for p in config.POSITIONS}
    scored = {p: effect(p, fitted, rows, goals=1, goals_for=2) for p in config.POSITIONS}
    assert all(x < 0 for x in conceded.values())                       # adjusted_plus_minus her mevkide vardır
    assert max(conceded[p] for p in ("GK", "CB", "LB", "RB", "DM")) < 1.5 * conceded["ST"]
    assert scored["ST"] > -2 * conceded["ST"] and -conceded["CB"] > 0.5 * scored["CB"]


def with_interventions(rows, seed=2):
    """Her ikinci oyuncu mevkisinden çok müdahale eder; "B" yarışmasında kaynak yarısını sayar."""
    rng = np.random.default_rng(seed)
    busy = np.where(rows["player_id"] % 2 == 0, 8, 4)
    league = np.where(rows["player_id"] % 1000 < 10, "A", "B")
    return rows.assign(competition=league, edge=0.0, interventions=rng.poisson(busy) * np.where(league == "A", 2, 1))


def test_defensive_work_counts_for_defenders_only():
    rows = with_interventions(games())
    fitted = performance.fit(rows, rows["position"], rows, rows["position"])
    for position in config.POSITIONS:
        gain = effect(position, fitted, rows, interventions=30)
        assert gain > 0 if "interventions" in config.SCORE_WEIGHTS[position] else gain == 0
    assert effect("CB", fitted, rows, interventions=30) > effect("CM", fitted, rows, interventions=30) > 0
    rate = fitted.interventions                                        # kaynağın az saydığı lig cezalandırılmaz
    assert rate["A", "CB"] == pytest.approx(2 * rate["B", "CB"], rel=0.1)
    full, half = (rows[(rows["position"] == "CB") & (rows["competition"] == c)].head(1).assign(
        goals=0, assists=0, goals_for=1, goals_against=1, shots=0, shots_on_target=0, saves=0, fouls=0, fouled=0, key_passes=0,
        interventions=rate[c, "CB"]) for c in "AB")
    assert scores(full, fitted)[0] == pytest.approx(scores(half, fitted)[0])


def test_missing_interventions_are_neutral():
    rows = with_interventions(games())
    fitted = performance.fit(rows, rows["position"], rows, rows["position"])
    bare = scores(rows.assign(interventions=np.nan), fitted)
    assert bare == pytest.approx(scores(rows.drop(columns=["interventions", "edge"]), fitted)) and np.isfinite(bare).all()


def test_plus_minus_is_measured_against_the_expectation():
    rows = games()
    fitted = performance.fit(rows, rows["position"])
    for position in config.POSITIONS:
        assert config.SCORE_WEIGHTS[position]["adjusted_plus_minus"] > 0
        assert effect(position, fitted, rows, goals_for=2) > 0
    match = rows[rows["position"] == "DM"].head(1)                     # aynı skor, güçlü rakibe karşı daha değerli
    assert scores(match.assign(expected_scored=0.7), fitted)[0] > scores(match.assign(expected_scored=2.5), fitted)[0]


def test_stronger_opponent_excuses_goals_conceded():
    rows = games()
    fitted = performance.fit(rows, rows["position"])
    match = rows[rows["position"] == "CB"].head(1)
    assert scores(match.assign(expected_conceded=2.5), fitted)[0] > scores(match.assign(expected_conceded=0.7), fitted)[0]


def test_missing_statistics_fall_back_to_goals():
    rows = games()
    fitted = performance.fit(rows, rows["position"])
    bare = rows.assign(**dict.fromkeys(STATS, np.nan))
    out = pd.Series(scores(bare, fitted), index=bare.index)
    assert out.notna().all()
    for position in ("ST", "CM", "GK"):
        match = bare[bare["position"] == position].head(1).assign(goals=0, goals_for=1, goals_against=1)
        better = match.assign(goals_against=0) if position == "GK" else match.assign(goals=1)
        assert scores(better, fitted)[0] > scores(match, fitted)[0]
    # Gol dakikası da yoksa maçın skoru kullanılır.
    assert np.isfinite(scores(bare.assign(goals_for=np.nan, goals_against=np.nan), fitted)).all()


def test_league_without_key_passes_is_not_penalised():
    rows = games()
    fitted = performance.fit(rows, rows["position"])
    gap = scores(rows, fitted) - scores(rows.assign(key_passes=np.nan), fitted)
    assert pd.Series(gap).groupby(rows["position"]).mean().abs().max() < 0.02
