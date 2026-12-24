"""Takım Elo'su ile hücum ve savunma çarpanları.

Delta_E = K * G * (S - E_beklenen)
  K: K_BASE * lig katsayısı * derbi çarpanı
  G: gol farkı çarpanı
  S: sonuç (1 / 0.5 / 0)
"""
from __future__ import annotations

import logging
from datetime import date, timedelta

import numpy as np
import pandas as pd

import config

log = logging.getLogger("pipeline.elo")

MATCH_COLUMNS = ["season", "league", "date", "home_team_id", "away_team_id", "home_goals", "away_goals"]


def load_matches(history: pd.DataFrame, fixtures: pd.DataFrame) -> pd.DataFrame:
    """Geçmiş ve güncel sezonun oynanmış maçları, tarih sırasında. Hükmen maçlar atlanır."""
    awarded = history["awarded"].astype(bool)
    log.info("Elo hesabında %d hükmen maç atlandı: %s", awarded.sum(),
             history[awarded].groupby(["league", "season"]).size().to_dict())
    current = fixtures[fixtures["status"] == "FINISHED"].copy()
    current["date"] = current["date"].str[:10]
    out = pd.concat([history.loc[~awarded, MATCH_COLUMNS], current[MATCH_COLUMNS]])
    return out.astype({"home_goals": int, "away_goals": int}).sort_values(
        ["date", "home_team_id"]).reset_index(drop=True)


def expected_score(home_elo: float, away_elo: float) -> float:
    return 1 / (1 + 10 ** ((away_elo - home_elo - config.HOME_ADVANTAGE) / 400))


def goal_factor(goal_diff: int) -> float:
    """1 farkta 1, 2 farkta 1.5, 3 farkta 1.75; sonrasında her gol 1/8 ekler."""
    gd = abs(goal_diff)
    return 1.0 if gd <= 1 else 1.5 if gd == 2 else (11 + gd) / 8


def match_k(league: config.League, home: str, away: str) -> float:
    derby = config.DERBY_FACTOR if frozenset((home, away)) in config.DERBIES else 1.0
    return config.K_BASE * league.k_league * derby


def start_season(ratings: dict[str, float], teams: set[str], base: float) -> dict[str, float]:
    """Yeni sezon: kalanlar ortalamaya %20 yaklaşır, yükselenler düşenlerin ortalamasını devralır."""
    if not ratings:
        return {t: base for t in teams}
    kept = {t: base + (ratings[t] - base) * (1 - config.SEASON_REGRESSION) for t in teams & ratings.keys()}
    gone = [ratings[t] for t in ratings.keys() - teams]
    newcomer = float(np.mean(gone)) if gone else base
    out = {t: kept.get(t, newcomer) for t in teams}
    # Takım sayısı değişse de lig ortalaması sabit kalsın.
    shift = base - np.mean(list(out.values()))
    return {t: r + shift for t, r in out.items()}


def play_elo(matches: pd.DataFrame, league: config.League, season_teams: dict[int, set[str]],
             until: str | None = None) -> dict[str, float]:
    """Tek ligin maçlarını sırayla oynatır. `until` (dahil) verilirse o günkü Elo'yu döndürür."""
    ratings: dict[str, float] = {}
    for season in sorted(season_teams):
        games = matches[matches["season"] == season]
        if until is not None:
            if ratings and (games.empty or games["date"].iloc[0] > until):
                break
            games = games[games["date"] <= until]
        ratings = start_season(ratings, season_teams[season], league.base_elo)
        for m in games.itertuples():
            home, away = m.home_team_id, m.away_team_id
            gd = m.home_goals - m.away_goals
            score = 0.5 + 0.5 * np.sign(gd)
            delta = (match_k(league, home, away) * goal_factor(gd)
                     * (score - expected_score(ratings[home], ratings[away])))
            ratings[home] += delta
            ratings[away] -= delta
    return ratings


def goal_ratings(matches: pd.DataFrame, elo: dict[str, float], base: float,
                 today: date) -> dict[str, tuple[float, float]]:
    """Gol çarpanları: {takım: (hücum, savunma)}, lig ortalaması 1.0.

    Yakın maçların ağırlığı fazladır ve rakip gücü hesaba katılır. Az maçı olan takım,
    Elo'sunun işaret ettiği değere yakın kalır.
    """
    teams = sorted(elo)
    index = {t: i for i, t in enumerate(teams)}
    prior = np.exp(config.ELO_TO_LOG_RATING * (np.array([elo[t] for t in teams]) - base))
    m = matches[matches["home_team_id"].isin(index) & matches["away_team_id"].isin(index)]
    att, dfn = prior.copy(), 1 / prior
    if len(m):
        h, a = (m[c].map(index).to_numpy() for c in ("home_team_id", "away_team_id"))
        hg, ag = m["home_goals"].to_numpy(float), m["away_goals"].to_numpy(float)
        days = (pd.Timestamp(today) - pd.to_datetime(m["date"])).dt.days.to_numpy()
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


def build_team_ratings(history: pd.DataFrame, fixtures: pd.DataFrame, today: date) -> pd.DataFrame:
    """Güncel sezonun takımları: team_id, league, elo, elo_delta_7d, attack_rating, defense_rating."""
    matches = load_matches(history, fixtures)
    week_ago = (today - timedelta(days=7)).isoformat()
    rows = []
    for league in config.LEAGUES.values():
        code = league.contract_code
        m = matches[matches["league"] == code]
        # Takım listesi hükmen maçlar dahil bütün fikstürden alınır.
        seasons = {s: set(g["home_team_id"]) | set(g["away_team_id"])
                   for s, g in history[history["league"] == code].groupby("season")}
        seasons[config.CURRENT_SEASON] = set(fixtures.loc[fixtures["league"] == code, "home_team_id"])
        now, before = play_elo(m, league, seasons), play_elo(m, league, seasons, until=week_ago)
        goals = goal_ratings(m, now, league.base_elo, today)
        rows += [{"team_id": t, "league": code, "elo": now[t],
                  "elo_delta_7d": now[t] - before[t] if t in before else None,
                  "attack_rating": goals[t][0], "defense_rating": goals[t][1]} for t in sorted(now)]
        log.info("%s: %d maç oynatıldı, Elo aralığı %.0f-%.0f", league.name, len(m),
                 min(now.values()), max(now.values()))
    return pd.DataFrame(rows)
