"""UEFA turnuvaları: lig aşaması puan durumu ve şampiyona kadar Monte Carlo.

Kurallar UEFA 2026/27 talimatlarından (madde 18-19): ilk 8 son 16'ya kalır, 9-24 play-off oynar, eşleşmeler sıraya göre
belirlenen ikililer arasından kurayla çekilir. Elenen takımın yerini (ve rövanş ev sahipliğini) onu eleyen alır.
Kurası çekilmiş turlarda gerçek eşleşmeler ve oynanmış maçlar kullanılır.
"""
from __future__ import annotations

import numpy as np
import pandas as pd

import config
from simulate import standings

TIEBREAKS = ("points", "goal_difference", "goals_for", "away_goals", "won", "away_wins", "opponent_points")


def phase_games(matches: pd.DataFrame, cup: str, season: int) -> tuple[pd.DataFrame, pd.DataFrame]:
    """(lig aşaması, aynı 36 takımın eleme turu maçları). Takımı belli olmayan maçlar atılır."""
    m = matches[(matches["competition"] == cup) & (matches["season"] == season)].sort_values(["date", "event_id"])
    league = m[m["stage"] == config.UEFA_LEAGUE_STAGE]
    teams = set(league["home_team_id"]) | set(league["away_team_id"])
    known = m["home_team_id"].isin(teams) & m["away_team_id"].isin(teams)
    return league, m[m["stage"].isin(config.UEFA_KNOCKOUTS) & known]


def tournament_ratings(elo: dict[str, float]) -> dict[str, tuple[float, float]]:
    """{takım: (hücum, savunma)}: lig simülasyonundaki beklenen gol formülüne aynen girer."""
    mean = float(np.mean(list(elo.values())))
    return {t: (float(np.exp(k)), float(np.exp(-k)))
            for t, k in ((t, config.UEFA_ELO_TO_GOALS * (e - mean)) for t, e in elo.items())}


class Tournament:
    def __init__(self, cup: str, league: pd.DataFrame, knockouts: pd.DataFrame, elo: dict[str, float],
                 n_sims: int, seed: int) -> None:
        self.teams = sorted(elo)
        self.index = {t: i for i, t in enumerate(self.teams)}
        self.league, self.knockouts, self.n = league, knockouts, n_sims
        self.rng = np.random.default_rng(seed)
        self.mu = config.UEFA_GOALS[cup]
        ratings = tournament_ratings(elo)
        self.att, self.dfn = (np.array([ratings[t][k] for t in self.teams]) for k in (0, 1))
        self.sims = np.arange(n_sims)

    def goals(self, home, away, share: float = 1.0, neutral: bool = False):
        mu_h, mu_a = (sum(self.mu) / 2,) * 2 if neutral else self.mu
        return (self.rng.poisson(share * mu_h * self.att[home] * self.dfn[away], self.n),
                self.rng.poisson(share * mu_a * self.att[away] * self.dfn[home], self.n))

    def league_phase(self) -> tuple[np.ndarray, np.ndarray]:
        """([sim, sıra] -> takım, [sim, takım] puan)"""
        t = {k: np.zeros((self.n, len(self.teams)), int) for k in TIEBREAKS}
        opponents = np.zeros((len(self.teams),) * 2, int)
        for m in self.league.itertuples():
            h, a = self.index[m.home_team_id], self.index[m.away_team_id]
            opponents[h, a] += 1
            opponents[a, h] += 1
            hg, ag = ((np.full(self.n, int(m.home_goals)), np.full(self.n, int(m.away_goals)))
                      if m.status == "FINISHED" else self.goals(h, a))
            for i, us, them in ((h, hg, ag), (a, ag, hg)):
                t["points"][:, i] += np.where(us > them, 3, us == them)
                t["goal_difference"][:, i] += us - them
                t["goals_for"][:, i] += us
                t["won"][:, i] += us > them
            t["away_goals"][:, a] += ag
            t["away_wins"][:, a] += ag > hg
        t["opponent_points"] = t["points"] @ opponents
        lot = self.rng.random((self.n, len(self.teams)))
        if (self.league["status"] == "FINISHED").all():  # tablo kesinleşti: table() ile aynı sıra
            lot[:] = -np.arange(len(self.teams))
        order = np.lexsort([lot, *(t[k] for k in reversed(TIEBREAKS))], axis=1)[:, ::-1]
        return order, t["points"]

    def tie(self, first: np.ndarray, second: np.ndarray, legs: pd.DataFrame | None = None) -> np.ndarray:
        """İki maçlı eşleşmenin galibi. `first` ilk maçın, `second` rövanşın ev sahibidir."""
        done = [] if legs is None else [m for m in legs.itertuples() if m.status == "FINISHED"]
        total = np.zeros(self.n, int)  # `first` lehine gol farkı
        extra = False
        for leg, (home, away, sign) in enumerate(((first, second, 1), (second, first, -1))):
            if leg < len(done):
                hg, ag = int(done[leg].home_goals), int(done[leg].away_goals)
                extra |= bool(done[leg].extra_time)
                if isinstance(done[leg].advances, str):
                    return home if done[leg].advances == "home" else away
            else:
                hg, ag = self.goals(home, away)
            total += sign * (hg - ag)
        if len(done) < 2 and not extra:
            hg, ag = self.goals(second, first, config.EXTRA_TIME_SHARE)
            total = np.where(total == 0, ag - hg, total)
        shootout = self.rng.random(self.n) < 0.5
        return np.where((total > 0) | ((total == 0) & shootout), first, second)

    def known_ties(self, stage: str, count: int) -> list[pd.DataFrame] | None:
        """Kurası çekilmiş turun eşleşmeleri; tur tamamen belli değilse None."""
        games = self.knockouts[self.knockouts["stage"] == stage]
        pairs = [g for _, g in games.groupby([frozenset(x) for x in zip(games["home_team_id"], games["away_team_id"])])]
        return pairs if len(pairs) == count else None

    def play_known(self, ties: list[pd.DataFrame]) -> np.ndarray:
        """[sim, eşleşme] galipler"""
        return np.stack([self.tie(*(np.full(self.n, self.index[t]) for t in
                                    (g["home_team_id"].iat[0], g["away_team_id"].iat[0])), g) for g in ties], axis=1)

    def shuffled_pairs(self, a: np.ndarray, b: np.ndarray) -> tuple[np.ndarray, np.ndarray]:
        """Kura: iki takımın yarısı yer değiştirir."""
        flip = self.rng.random(self.n) < 0.5
        return np.where(flip, b, a), np.where(flip, a, b)

    def by_slot(self, winners: np.ndarray, ties: list[pd.DataFrame], slot: np.ndarray) -> tuple[np.ndarray, np.ndarray]:
        """Galip, eşleşmedeki iyi sıranın yerini devralır. Dönen: ([sim, eşleşme] sıraya dizili galipler, yeni yerler)."""
        pairs = np.array([[self.index[g["home_team_id"].iat[0]], self.index[g["away_team_id"].iat[0]]] for g in ties])
        best = np.minimum(slot[:, pairs[:, 0]], slot[:, pairs[:, 1]])
        order = np.argsort(best, axis=1)
        winners = np.take_along_axis(winners, order, axis=1)
        new = slot.copy()
        np.put_along_axis(new, winners, np.take_along_axis(best, order, axis=1), axis=1)
        return winners, new

    def run(self) -> dict[str, np.ndarray]:
        n = len(self.teams)
        order, points = self.league_phase()
        rank = np.empty_like(order)
        np.put_along_axis(rank, order, np.arange(n)[None, :], axis=1)
        s = self.sims

        # Play-off: 9/10-23/24, 11/12-21/22, 13/14-19/20, 15/16-17/18. Galipler sırasıyla 7/8, 5/6, 3/4, 1/2 ile eşleşir.
        if ties := self.known_ties("knockout-round-playoffs", 8):
            won = self.play_known(ties)
            sorted_winners, _ = self.by_slot(won, ties, rank)      # iyi sıradan kötüye: 9/10, ..., 15/16
        else:
            sorted_winners = np.empty((self.n, 8), int)
            for k in range(4):
                x, y = self.shuffled_pairs(order[:, 23 - 2 * k], order[:, 22 - 2 * k])
                sorted_winners[:, 2 * k] = self.tie(x, order[:, 8 + 2 * k])
                sorted_winners[:, 2 * k + 1] = self.tie(y, order[:, 9 + 2 * k])

        # Son 16: `last8[:, k]`, k. sıranın bracket'taki yerini tutan takımdır (0 = lider).
        if ties := self.known_ties("round-of-16", 8):
            last8, _ = self.by_slot(self.play_known(ties), ties, rank)
        else:
            last8 = np.empty((self.n, 8), int)
            for k in range(4):
                x, y = self.shuffled_pairs(sorted_winners[:, 6 - 2 * k], sorted_winners[:, 7 - 2 * k])
                last8[:, 2 * k] = self.tie(x, order[:, 2 * k])
                last8[:, 2 * k + 1] = self.tie(y, order[:, 2 * k + 1])

        # Çeyrek final: 1/2 ile 7/8, 3/4 ile 5/6 aynı kolda. Kolun hangi yarıda olduğu kurayla.
        if ties := self.known_ties("quarterfinals", 4):
            slot = np.full((self.n, n), n)
            np.put_along_axis(slot, last8, np.arange(8)[None, :], axis=1)
            last4, _ = self.by_slot(self.play_known(ties), ties, slot)
        else:
            low = self.shuffled_pairs(last8[:, 6], last8[:, 7])
            mid = self.shuffled_pairs(last8[:, 4], last8[:, 5])
            last4 = np.stack([self.tie(low[0], last8[:, 0]), self.tie(low[1], last8[:, 1]),
                              self.tie(mid[0], last8[:, 2]), self.tie(mid[1], last8[:, 3])], axis=1)

        if ties := self.known_ties("semifinals", 2):
            finalists = self.play_known(ties)
        else:
            x, y = self.shuffled_pairs(last4[:, 2], last4[:, 3])
            finalists = np.stack([self.tie(x, last4[:, 0]), self.tie(y, last4[:, 1])], axis=1)

        final = self.known_ties("final", 1)
        champion = self.final(finalists, final[0] if final else None)
        reached = {"title_prob": champion == np.arange(n)[:, None]}
        out = {k: v.mean(axis=1) for k, v in reached.items()}
        out["final_prob"] = np.bincount(finalists.ravel(), minlength=n) / self.n
        out["top8_prob"] = (rank < config.UEFA_TOP8).mean(axis=0)
        out["playoff_prob"] = ((rank >= config.UEFA_TOP8) & (rank < config.UEFA_PLAYOFF)).mean(axis=0)
        out["eliminated_prob"] = (rank >= config.UEFA_PLAYOFF).mean(axis=0)
        out["expected_points"] = points.mean(axis=0)
        return out

    def final(self, finalists: np.ndarray, game: pd.DataFrame | None) -> np.ndarray:
        x, y = finalists[:, 0], finalists[:, 1]
        if game is not None and game["status"].iat[0] == "FINISHED":
            m = game.iloc[0]
            home, away = self.index[m["home_team_id"]], self.index[m["away_team_id"]]
            gap = int(m["home_goals"]) - int(m["away_goals"]) or {"home": 1, "away": -1}.get(m["advances"], 0)
            coin = self.rng.random(self.n) < 0.5
            return np.where((gap > 0) | ((gap == 0) & coin), home, away)
        gap = np.subtract(*self.goals(x, y, neutral=True))
        gap = np.where(gap == 0, np.subtract(*self.goals(x, y, config.EXTRA_TIME_SHARE, neutral=True)), gap)
        return np.where((gap > 0) | ((gap == 0) & (self.rng.random(self.n) < 0.5)), x, y)


def table(league: pd.DataFrame, teams: list[str]) -> pd.DataFrame:
    """Bugünkü lig aşaması tablosu, UEFA'nın eşitlik kurallarıyla (son ölçüt: takım adı)."""
    t = standings(league, teams).set_index("team_id")
    done = league[league["status"] == "FINISHED"]
    away = done.assign(win=done["away_goals"] > done["home_goals"]).groupby("away_team_id")
    t["away_goals"] = away["away_goals"].sum()
    t["away_wins"] = away["win"].sum()
    pairs = pd.concat([league[["home_team_id", "away_team_id"]].set_axis(["us", "them"], axis=1),
                       league[["away_team_id", "home_team_id"]].set_axis(["us", "them"], axis=1)])
    t["opponent_points"] = pairs["them"].map(t["points"]).groupby(pairs["us"]).sum()
    t = t.fillna(0).reset_index().sort_values([*TIEBREAKS, "team_id"], ascending=[False] * len(TIEBREAKS) + [True])
    return t.assign(position=range(1, len(t) + 1))


def simulate_cup(cup: str, matches: pd.DataFrame, elo: dict[str, float], season: int | None = None,
                 n_sims: int | None = None) -> tuple[pd.DataFrame, pd.DataFrame] | None:
    """(puan durumu ve olasılıklar, bütün maçlar). Lig aşaması kurası henüz çekilmediyse None."""
    league, knockouts = phase_games(matches, cup, season or config.CURRENT_SEASON)
    teams = sorted(set(league["home_team_id"]) | set(league["away_team_id"]))
    if len(teams) != config.UEFA_TEAMS:
        return None
    result = Tournament(cup, league, knockouts, {t: elo[t] for t in teams}, n_sims or config.SIMULATIONS,
                        config.SIMULATION_SEED).run()
    return table(league, teams).merge(pd.DataFrame(result).assign(team_id=teams), on="team_id"), pd.concat([league, knockouts])
