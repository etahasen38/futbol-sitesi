"""Global takım Elo'su: 10 lig ve UEFA maçları tarih sırasında tek havuzda işlenir.

Delta = K * G * (S - E)
  K: K_BASE * yarışma çarpanı (UCL 1.25, UEL 1.10, UECL 1.05, lig ve elemeler 1.00) * derbi çarpanı
  G: gol farkı çarpanı
  S: sonuç (1 / 0.5 / 0; penaltılara kalan maç beraberlik sayılır)

Lig maçlarında puan ligin içinde el değiştirir, ligin ortalaması değişmez. Ligler arasındaki farkı
yalnızca UEFA maçları değiştirir.
"""
from __future__ import annotations

import logging
from bisect import bisect_right
from dataclasses import dataclass, field

import numpy as np
import pandas as pd

import config

log = logging.getLogger("pipeline.elo")

OUTSIDE = "OUTSIDE"  # kapsamdaki on lig dışından gelen UEFA rakipleri


def expected_score(home_elo: float, away_elo: float, neutral: bool = False) -> float:
    advantage = 0.0 if neutral else config.HOME_ADVANTAGE
    return 1 / (1 + 10 ** ((away_elo - home_elo - advantage) / 400))


def goal_factor(goal_diff: int) -> float:
    """1 farkta 1, 2 farkta 1.5, 3 farkta 1.75; sonrasında her gol 1/8 ekler."""
    gd = abs(goal_diff)
    return 1.0 if gd <= 1 else 1.5 if gd == 2 else (11 + gd) / 8


def match_k(competition: str, home: str, away: str) -> float:
    cup = config.CUPS.get(competition)
    derby = config.DERBY_FACTOR if frozenset((home, away)) in config.DERBIES else 1.0
    return config.K_BASE * (cup.k_factor if cup else 1.0) * derby


def league_members(matches: pd.DataFrame) -> dict[int, dict[str, set[str]]]:
    """{sezon: {lig: takımlar}}; hükmen ve oynanmamış maçlar da sayılır."""
    out: dict[int, dict[str, set[str]]] = {}
    own = matches[matches["competition"].isin(config.LEAGUES) & (matches["stage"] == "regular")]
    for (season, league), g in own.groupby(["season", "competition"]):
        out.setdefault(season, {})[league] = set(g["home_team_id"]) | set(g["away_team_id"])
    return out


def starting_elo(matches: pd.DataFrame, members: dict[str, set[str]], anchor: tuple[str, float] | None = None,
                 prior_sd: float = config.TEAM_PRIOR_SD) -> tuple[dict[str, float], dict[str, float]]:
    """İlk sezonların bütün sonuçlarına en iyi uyan başlangıç: ({takım: Elo}, {lig: ortalama}).

    Takım = lig ortalaması + sapma. Lig ortalamalarını birbirine bağlayan tek veri UEFA maçlarıdır.
    Sapmalar normal dağılımlı kabul edilir; az maçı olan takım lig ortalamasına yakın kalır.
    """
    anchor_group, anchor_elo = anchor or (config.ANCHOR_LEAGUE, config.ANCHOR_ELO)
    league_of = {t: lg for lg, teams in members.items() for t in teams}
    teams = sorted(set(matches["home_team_id"]) | set(matches["away_team_id"]))
    groups = sorted({league_of.get(t, OUTSIDE) for t in teams})
    ti = {t: i for i, t in enumerate(teams)}
    gi = {g: len(teams) + i for i, g in enumerate(groups)}
    n, size = len(matches), len(teams) + len(groups)
    x = np.zeros((n, size))
    rows = np.arange(n)
    for column, sign in (("home_team_id", 1.0), ("away_team_id", -1.0)):
        np.add.at(x, (rows, matches[column].map(ti)), sign)
        np.add.at(x, (rows, [gi[league_of.get(t, OUTSIDE)] for t in matches[column]]), sign)
    scale = np.log(10) / 400
    offset = np.where(matches["neutral"], 0.0, config.HOME_ADVANTAGE) * scale
    score = 0.5 + 0.5 * np.sign((matches["home_goals"] - matches["away_goals"]).to_numpy(float))
    sd = [config.OUTSIDE_PRIOR_SD if t not in league_of else prior_sd for t in teams]
    precision = np.concatenate([1 / (np.array(sd) * scale) ** 2, np.full(len(groups), 1e-3)])
    beta = np.zeros(size)
    for _ in range(30):  # Newton
        p = 1 / (1 + np.exp(-(x @ beta + offset)))
        gradient = x.T @ (score - p) - precision * beta
        hessian = (x * (p * (1 - p))[:, None]).T @ x + np.diag(precision)
        step = np.linalg.solve(hessian, gradient)
        beta += step
        if np.abs(step).max() < 1e-8:
            break
    elo = beta / scale
    shift = anchor_elo - elo[gi[anchor_group]] - np.mean([elo[ti[t]] for t in members[anchor_group]])
    means = {g: float(elo[i] + shift) for g, i in gi.items()}
    means.setdefault(OUTSIDE, min(means.values()))
    return {t: float(elo[i] + means[league_of.get(t, OUTSIDE)]) for t, i in ti.items()}, means


def start_season(ratings: dict[str, float], before: dict[str, set[str]], now: dict[str, set[str]]) -> dict[str, float]:
    """Kalanlar lig ortalamasına %20 yaklaşır; yükselenler düşenlerin ortalamasını devralır."""
    out = dict(ratings)
    for league, teams in now.items():
        old = before.get(league, set())
        if not old:
            continue
        mean = float(np.mean([ratings[t] for t in old]))
        gone = [ratings[t] for t in old - teams]
        for t in teams:
            out[t] = (ratings[t] + (mean - ratings[t]) * config.SEASON_REGRESSION if t in old
                      else float(np.mean(gone)) if gone else mean)
        # Düşenler ortalamanın altında olduğu için kalanların yaklaşması lig ortalamasını oynatır; geri alınır.
        if len(old) == len(teams):
            shift = mean - float(np.mean([out[t] for t in teams]))
            for t in teams:
                out[t] += shift
    return out


@dataclass
class EloRun:
    games: pd.DataFrame  # oynanan maçlar: home_elo, away_elo (maç öncesi) ve elo_change (ev sahibine göre)
    final: dict[str, float]
    members: dict[int, dict[str, set[str]]]
    log: dict[str, tuple[list[str], list[float]]] = field(repr=False)  # takım: (tarihler, o andan sonraki Elo)

    def at(self, team: str, moment: str) -> float | None:
        """Takımın `moment` anındaki (dahil) Elo'su."""
        dates, values = self.log.get(team, ([], []))
        i = bisect_right(dates, moment)
        return values[i - 1] if i else None

    def league_means(self, season: int) -> dict[str, float]:
        return {lg: float(np.mean([self.final[t] for t in teams])) for lg, teams in self.members[season].items()}


def run_pool(matches: pd.DataFrame) -> EloRun:
    """`matches` tarih sırasında olmalı. Hükmen maçlar atlanır."""
    members = league_members(matches)
    skipped = matches[matches["awarded"]]
    games = matches[(matches["status"] == "FINISHED") & ~matches["awarded"]].sort_values(
        ["season", "date", "event_id"]).reset_index(drop=True)
    seasons = sorted(members)
    first = seasons[0]
    in_calibration = games["season"] < first + config.CALIBRATION_SEASONS
    known: dict[str, set[str]] = {}
    for s in seasons[:config.CALIBRATION_SEASONS]:
        for lg, teams in members[s].items():
            known.setdefault(lg, set()).update(teams)
    ratings, means = starting_elo(games[in_calibration], known)
    log.info("Hesaba katılmayan hükmen maç: %d. Başlangıç lig ortalamaları: %s", len(skipped),
             {k: round(v) for k, v in sorted(means.items(), key=lambda kv: -kv[1])})

    opening = games.groupby("season")["date"].min().to_dict()
    history: dict[str, tuple[list[str], list[float]]] = {}

    def record(team: str, moment: str) -> None:
        dates, values = history.setdefault(team, ([], []))
        dates.append(moment)
        values.append(ratings[team])

    current = None
    pre_home, pre_away, change = np.zeros(len(games)), np.zeros(len(games)), np.zeros(len(games))
    columns = zip(games["season"], games["competition"], games["date"], games["home_team_id"], games["away_team_id"],
                  games["home_goals"].astype(int), games["away_goals"].astype(int), games["neutral"])
    for i, (season, competition, moment, home, away, hg, ag, neutral) in enumerate(columns):
        if season != current:
            if current is not None:
                ratings = start_season(ratings, members[current], members[season])
            current = season
            for teams in members[season].values():
                for t in teams:
                    ratings.setdefault(t, means[OUTSIDE])
                    record(t, opening[season])
        for t in (home, away):
            if t not in ratings:
                ratings[t] = means[OUTSIDE]
        h, a = ratings[home], ratings[away]
        gd = hg - ag
        score = 1.0 if gd > 0 else 0.5 if gd == 0 else 0.0
        delta = match_k(competition, home, away) * goal_factor(gd) * (score - expected_score(h, a, neutral))
        pre_home[i], pre_away[i], change[i] = h, a, delta
        ratings[home], ratings[away] = h + delta, a - delta
        record(home, moment)
        record(away, moment)
    return EloRun(games.assign(home_elo=pre_home, away_elo=pre_away, elo_change=change), ratings, members, history)


def month_ends(start: str, today: pd.Timestamp) -> list[str]:
    """Ay sonları ve bugün, "2026-11-30" biçiminde."""
    ends = pd.date_range(start[:10], today.strftime("%Y-%m-%d"), freq="ME").strftime("%Y-%m-%d").tolist()
    now = today.strftime("%Y-%m-%d")
    return ends if ends and ends[-1] == now else [*ends, now]


def team_history(run: EloRun, team: str, dates: list[str]) -> list[dict]:
    """Ay sonu Elo'ları. Takımın kapsamdaki bir ligde olmadığı aylar atlanır."""
    seasons = {s for s, leagues in run.members.items() if any(team in t for t in leagues.values())}
    out = []
    for d in dates:
        season = int(d[:4]) - (d[5:7] < "07")
        elo = run.at(team, d + "T23:59:59Z")
        if season in seasons and elo is not None:
            out.append({"date": d, "elo": round(elo, 1)})
    return out


def goal_ratings(games: pd.DataFrame, elo: dict[str, float], today: pd.Timestamp) -> dict[str, tuple[float, float]]:
    """Tek ligin gol çarpanları: {takım: (hücum, savunma)}, lig ortalaması 1.0.

    Yakın maçların ağırlığı fazladır ve rakip gücü hesaba katılır. Az maçı olan takım,
    Elo'sunun işaret ettiği değere yakın kalır.
    """
    teams = sorted(elo)
    index = {t: i for i, t in enumerate(teams)}
    values = np.array([elo[t] for t in teams])
    prior = np.exp(config.ELO_TO_LOG_RATING * (values - values.mean()))
    m = games[games["home_team_id"].isin(index) & games["away_team_id"].isin(index)]
    att, dfn = prior.copy(), 1 / prior
    if len(m):
        h, a = (m[c].map(index).to_numpy() for c in ("home_team_id", "away_team_id"))
        hg, ag = m["home_goals"].to_numpy(float), m["away_goals"].to_numpy(float)
        days = (today - pd.to_datetime(m["date"].str[:10])).dt.days.to_numpy()
        w = 0.5 ** (days / config.RATING_HALF_LIFE_DAYS)
        mu_h, mu_a = np.average(hg, weights=w), np.average(ag, weights=w)
        n, c = len(teams), config.RATING_PRIOR_GOALS

        def total(home_part, away_part):
            return np.bincount(h, w * home_part, n) + np.bincount(a, w * away_part, n)

        scored, conceded = total(hg, ag), total(ag, hg)
        for _ in range(100):
            att = (scored + c * prior) / (total(mu_h * dfn[a], mu_a * dfn[h]) + c)
            att /= att.mean()
            dfn = (conceded + c / prior) / (total(mu_a * att[a], mu_h * att[h]) + c)
            dfn /= dfn.mean()
    att, dfn = att / att.mean(), dfn / dfn.mean()
    return {t: (float(att[i]), float(dfn[i])) for t, i in index.items()}


def build_teams(run: EloRun, today: pd.Timestamp) -> pd.DataFrame:
    """Güncel sezonun takımları: team_id, league, elo, elo_delta_7d, attack_rating, defense_rating."""
    week_ago = (today - pd.Timedelta(days=7)).strftime("%Y-%m-%dT%H:%M:%SZ")
    rows = []
    for league, teams in run.members[config.CURRENT_SEASON].items():
        elo = {t: run.final[t] for t in teams}
        goals = goal_ratings(run.games[run.games["competition"] == league], elo, today)
        rows += [{"team_id": t, "league": league, "elo": elo[t],
                  "elo_delta_7d": elo[t] - before if (before := run.at(t, week_ago)) is not None else None,
                  "attack_rating": goals[t][0], "defense_rating": goals[t][1]} for t in sorted(teams)]
    return pd.DataFrame(rows)
