"""Puan durumu ve sezonun kalanının simülasyonu."""
from __future__ import annotations

import zlib

import numpy as np
import pandas as pd

import config


def standings(fixtures: pd.DataFrame, teams: list[str]) -> pd.DataFrame:
    """Oynanmış maçlardan puan tablosu; silinen puanlar düşülür."""
    done = fixtures[fixtures["status"] == "FINISHED"]
    sides = [done.rename(columns={f"{us}_team_id": "team_id", f"{us}_goals": "goals_for",
                                  f"{them}_goals": "goals_against"})[["team_id", "goals_for", "goals_against"]]
             for us, them in (("home", "away"), ("away", "home"))]
    r = pd.concat(sides).astype({"goals_for": int, "goals_against": int})
    r = r.assign(played=1, won=r["goals_for"] > r["goals_against"], drawn=r["goals_for"] == r["goals_against"],
                 lost=r["goals_for"] < r["goals_against"])
    t = r.groupby("team_id").sum().reindex(teams, fill_value=0).astype(int)
    t["goal_difference"] = t["goals_for"] - t["goals_against"]
    t["points"] = 3 * t["won"] + t["drawn"] - [config.POINT_DEDUCTIONS.get(x, 0) for x in teams]
    return t.rename_axis("team_id").reset_index()


class _Table:
    """n_sims ayrı sezonun tablosu. Puan ve averaj [sim, takım, rakip] tutulur; ikili averaj buradan çıkar."""

    def __init__(self, n_sims: int, teams: list[str], league: config.League, rng: np.random.Generator) -> None:
        n = len(teams)
        self.league, self.rng, self.shape = league, rng, (n_sims, n)
        self.pts = np.zeros((n_sims, n, n), dtype=np.int16)
        self.gd = np.zeros((n_sims, n, n), dtype=np.int16)
        self.goals = np.zeros((n_sims, n), dtype=np.int16)
        self.wins = np.zeros((n_sims, n), dtype=np.int16)
        self.deducted = np.array([config.POINT_DEDUCTIONS.get(t, 0) for t in teams])
        self.half = np.zeros((n_sims, n), dtype=np.int8)  # bölünmeden sonra üst yarı 1, alt yarı 0

    def add(self, h, a, hg, ag) -> None:
        """h ve a tek takım numarası ya da simülasyon başına bir numara olabilir."""
        s = np.arange(self.shape[0])
        hg, ag = np.asarray(hg, np.int16), np.asarray(ag, np.int16)
        for us, them, f, c in ((h, a, hg, ag), (a, h, ag, hg)):
            self.pts[s, us, them] += np.where(f > c, 3, f == c).astype(np.int16)
            self.gd[s, us, them] += f - c
            self.goals[s, us] += f
            self.wins[s, us] += f > c

    def points(self) -> np.ndarray:
        return self.pts.sum(axis=2) - self.deducted

    def order(self) -> np.ndarray:
        """[sim, sıra] -> takım numarası"""
        points = self.points()
        keys = [self.rng.random(self.shape), self.goals, self.gd.sum(axis=2)]  # son anahtar en önemlisi
        if self.league.tiebreak == "wins":
            keys.append(self.wins)
        elif self.league.tiebreak == "head_to_head":
            tied = points[:, :, None] == points[:, None, :]
            keys += [(self.gd * tied).sum(axis=2), (self.pts * tied).sum(axis=2)]
        return np.lexsort([*keys, points, self.half], axis=1)[:, ::-1]


def _goals(mean: float, u: np.ndarray) -> np.ndarray:
    """Poisson dağılımının ters dönüşümü: 0-1 arası sayıdan gol."""
    k = np.arange(1, 30)
    cdf = np.exp(-mean) * np.cumsum(np.concatenate([[1.0], np.cumprod(mean / k)]))
    return np.searchsorted(cdf, u)


def simulate_league(league: config.League, fixtures: pd.DataFrame, ratings: pd.DataFrame,
                    n_sims: int | None = None) -> pd.DataFrame:
    """Goller DATA_CONTRACT.md'deki beklenen gol formülüyle Poisson dağılımından çekilir.

    Her maçın rastgele sayıları kimliğinden türetilir. Böylece iki ayrı günün simülasyonu aynı şansı kullanır ve
    haftalar arasındaki fark simülasyon gürültüsünden değil, oynanan maçlardan gelir."""
    n_sims = n_sims or config.SIMULATIONS
    rng = np.random.default_rng(config.SIMULATION_SEED)
    r = ratings.set_index("team_id")
    teams = list(r.index)
    index = {t: i for i, t in enumerate(teams)}
    n = len(teams)
    att, dfn = r["attack_rating"].to_numpy(), r["defense_rating"].to_numpy()
    done = fixtures[fixtures["status"] == "FINISHED"]
    mu_h, mu_a = (float(done["home_goals"].mean()), float(done["away_goals"].mean())) if len(done) else (1.5, 1.2)

    table = _Table(n_sims, teams, league, rng)

    def play(games: pd.DataFrame) -> None:
        for m in games.itertuples():
            h, a = index[m.home_team_id], index[m.away_team_id]
            if m.status == "FINISHED":
                hg, ag = np.full(n_sims, int(m.home_goals)), np.full(n_sims, int(m.away_goals))
            else:
                u = np.random.default_rng([config.SIMULATION_SEED, zlib.crc32(str(m.id).encode())]).random((2, n_sims))
                hg, ag = _goals(mu_h * att[h] * dfn[a], u[0]), _goals(mu_a * att[a] * dfn[h], u[1])
            table.add(h, a, hg, ag)

    fixtures = fixtures.sort_values(["date", "id"], kind="stable")
    if league.split_after:
        # Lig ikiye bölünür: her yarı kendi içinde birer maç daha yapar, alt yarı üst yarıyı geçemez.
        before, after = fixtures.iloc[:league.expected_fixtures], fixtures.iloc[league.expected_fixtures:]
        play(before)
        order = table.order()
        np.put_along_axis(table.half, order[:, :n // 2], 1, axis=1)
        if len(after):
            play(after)
        else:  # bölünme fikstürü henüz belli değil: ev sahibi kura ile
            s = np.arange(n_sims)
            for first in (0, n // 2):
                for i in range(first, first + n // 2):
                    for j in range(i + 1, first + n // 2):
                        flip = rng.random(n_sims) < 0.5
                        x, y = order[s, i], order[s, j]
                        h, a = np.where(flip, x, y), np.where(flip, y, x)
                        table.add(h, a, rng.poisson(mu_h * att[h] * dfn[a]), rng.poisson(mu_a * att[a] * dfn[h]))
    else:
        play(fixtures)

    order = table.order()
    rank = np.empty_like(order)
    np.put_along_axis(rank, order, np.arange(n)[None, :], axis=1)
    now = standings(fixtures, teams)
    now["expected_points"] = table.points().mean(axis=0)
    now["title_prob"] = (rank == 0).mean(axis=0)
    now["top4_prob"] = (rank < 4).mean(axis=0)
    now["relegation_prob"] = (rank >= n - league.relegation_slots).mean(axis=0)
    now["position"] = current_position(league, fixtures[fixtures["status"] == "FINISHED"], teams)
    return now


def current_position(league: config.League, done: pd.DataFrame, teams: list[str]) -> np.ndarray:
    """Bugünkü sıra, ligin kendi eşitlik kuralıyla."""
    table = _Table(1, teams, league, np.random.default_rng(0))
    index = {t: i for i, t in enumerate(teams)}
    for k, m in enumerate(done.itertuples()):
        if league.split_after and k == league.expected_fixtures:
            np.put_along_axis(table.half, table.order()[:, :len(teams) // 2], 1, axis=1)
        table.add(index[m.home_team_id], index[m.away_team_id], int(m.home_goals), int(m.away_goals))
    place = np.empty(len(teams), dtype=int)
    place[table.order()[0]] = np.arange(1, len(teams) + 1)
    return place
