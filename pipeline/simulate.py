"""Sezonun kalanını simüle eder: beklenen puan, şampiyonluk, ilk 4 ve küme düşme olasılıkları."""
from __future__ import annotations

import numpy as np
import pandas as pd

import config


def simulate_league(league: config.League, fixtures: pd.DataFrame, ratings: pd.DataFrame,
                    n_sims: int | None = None) -> pd.DataFrame:
    """Goller DATA_CONTRACT.md'deki beklenen gol formülüyle Poisson dağılımından çekilir."""
    n_sims = n_sims or config.SIMULATIONS
    rng = np.random.default_rng(config.SIMULATION_SEED)
    r = ratings.set_index("team_id")
    teams = list(r.index)
    index = {t: i for i, t in enumerate(teams)}
    n = len(teams)
    att, dfn = r["attack_rating"].to_numpy(), r["defense_rating"].to_numpy()

    done = fixtures[fixtures["status"] == "FINISHED"]
    mu_h, mu_a = (done["home_goals"].mean(), done["away_goals"].mean()) if len(done) else (1.5, 1.2)

    # Puan ve averaj [simülasyon, takım, rakip] olarak tutulur; ikili averaj buradan çıkar.
    pts = np.zeros((n_sims, n, n), dtype=np.int16)
    gd = np.zeros((n_sims, n, n), dtype=np.int16)
    goals_for = np.zeros((n_sims, n), dtype=np.int16)
    for m in fixtures.itertuples():
        h, a = index[m.home_team_id], index[m.away_team_id]
        if m.status == "FINISHED":
            hg, ag = np.full(n_sims, int(m.home_goals)), np.full(n_sims, int(m.away_goals))
        else:
            hg = rng.poisson(mu_h * att[h] * dfn[a], n_sims)
            ag = rng.poisson(mu_a * att[a] * dfn[h], n_sims)
        pts[:, h, a] += np.where(hg > ag, 3, hg == ag).astype(np.int16)
        pts[:, a, h] += np.where(ag > hg, 3, hg == ag).astype(np.int16)
        gd[:, h, a] += (hg - ag).astype(np.int16)
        gd[:, a, h] += (ag - hg).astype(np.int16)
        goals_for[:, h] += hg.astype(np.int16)
        goals_for[:, a] += ag.astype(np.int16)

    deducted = np.array([config.POINT_DEDUCTIONS.get(t, 0) for t in teams])
    points = pts.sum(axis=2) - deducted
    keys = [rng.random((n_sims, n)), goals_for, gd.sum(axis=2)]  # son anahtar en önemlisi
    if league.tiebreak == "head_to_head":
        tied = points[:, :, None] == points[:, None, :]
        keys += [(gd * tied).sum(axis=2), (pts * tied).sum(axis=2)]
    order = np.lexsort([*keys, points], axis=1)[:, ::-1]
    rank = np.empty_like(order)
    np.put_along_axis(rank, order, np.arange(n)[None, :], axis=1)

    played = pd.concat([done["home_team_id"], done["away_team_id"]]).value_counts()
    home_pts = np.where(done["home_goals"] > done["away_goals"], 3, done["home_goals"] == done["away_goals"])
    away_pts = np.where(done["away_goals"] > done["home_goals"], 3, done["home_goals"] == done["away_goals"])
    current = pd.concat([pd.Series(home_pts.astype(int), index=done["home_team_id"]),
                         pd.Series(away_pts.astype(int), index=done["away_team_id"])]).groupby(level=0).sum()
    return pd.DataFrame({
        "team_id": teams,
        "played": [int(played.get(t, 0)) for t in teams],
        "points": [int(current.get(t, 0)) - int(d) for t, d in zip(teams, deducted)],
        "expected_points": points.mean(axis=0),
        "title_prob": (rank == 0).mean(axis=0),
        "top4_prob": (rank < 4).mean(axis=0),
        "relegation_prob": (rank >= n - league.relegation_slots).mean(axis=0),
    })
