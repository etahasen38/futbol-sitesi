"""Lig maçlarını haftalara ayırır. Kaynak hafta numarası vermez, haftalar takvimden bulunur.

Her takım her haftada bir maç oynar. Maçlar bu kurala uyarak tarihi en yakın haftaya yerleştirilir; ertelenen ya da
öne alınan maç, tarihi uzak olsa da iki takımının da boş kaldığı kendi haftasında kalır.
"""
from __future__ import annotations

import logging
from dataclasses import dataclass

import numpy as np
import pandas as pd
from scipy.optimize import LinearConstraint, milp
from scipy.sparse import coo_array

log = logging.getLogger("pipeline.rounds")

FAR_DAYS = 10      # bundan uzak maç "ertelenmiş" sayılır; uzaklığı artık önemli değildir
FAR_WEIGHT = 0.001  # yine de yakın olan hafta yeğlenir
CORE_DAYS = 7      # haftanın asıl maçları, en çok maçın sığdığı bu uzunluktaki aralıktadır


@dataclass(frozen=True)
class Round:
    number: int
    first_day: int  # haftanın asıl maçlarının ilk ve son günü (1970'ten beri gün); ertelenen maçlar sayılmaz
    last_day: int


def _core(days: np.ndarray) -> tuple[int, int]:
    """Haftanın asıl maçlarının ilk ve son günü."""
    days = np.sort(days)
    inside = np.searchsorted(days, days + CORE_DAYS, side="left") - np.arange(len(days))
    first = int(inside.argmax())
    return int(days[first]), int(days[first + inside[first] - 1])


def _days(fixtures: pd.DataFrame) -> np.ndarray:
    return fixtures["date"].str[:10].to_numpy(dtype="datetime64[D]").astype("int64")


def _assign(teams: np.ndarray, days: np.ndarray, centres: np.ndarray) -> np.ndarray | None:
    """Uzaklık toplamı en küçük yerleşim: her maç bir haftada, her takım haftada en çok bir maçta."""
    games, rounds, n = len(days), len(centres), teams.max() + 1
    gap = np.abs(days[:, None] - centres[None, :])
    cost = (np.minimum(gap, FAR_DAYS) + FAR_WEIGHT * gap).ravel()
    column = np.arange(games * rounds)
    game, week = np.divmod(column, rounds)
    ones = np.ones(len(column))
    once = coo_array((ones, (game, column)), shape=(games, len(column))).tocsr()
    busy = coo_array((np.tile(ones, 2), (np.concatenate([teams[game, s] * rounds + week for s in (0, 1)]), np.tile(column, 2))),
                     shape=(n * rounds, len(column))).tocsr()
    result = milp(cost, integrality=ones, bounds=(0, 1), options={"time_limit": 60},
                  constraints=[LinearConstraint(once, 1, 1), LinearConstraint(busy, 0, 1)])
    return result.x.reshape(games, rounds).argmax(axis=1) if result.x is not None else None


def assign_rounds(fixtures: pd.DataFrame) -> pd.Series:
    """Tek ligin maçlarının hafta numarası (1'den başlar), `fixtures` ile aynı indekste."""
    if fixtures.empty:
        return pd.Series(dtype="int64", index=fixtures.index)
    f = fixtures.sort_values(["date", "id"])
    days = _days(f)
    code = {t: i for i, t in enumerate(sorted(set(f["home_team_id"]) | set(f["away_team_id"])))}
    teams = np.stack([f[c].map(code).to_numpy() for c in ("home_team_id", "away_team_id")], axis=1)
    # Başlangıç: takımların k. maçlarının ortanca günü
    long = pd.DataFrame({"team": teams.T.ravel(), "day": np.tile(days, 2)}).sort_values(["team", "day"], kind="stable")
    nth = long.groupby("team").cumcount()
    centres = long.groupby(nth)["day"].median().to_numpy()
    week = None
    for _ in range(5):
        found = _assign(teams, days, centres)
        if found is None:
            break
        week = found
        moved = pd.Series(days).groupby(week).median().reindex(range(len(centres))).fillna(pd.Series(centres)).to_numpy()
        if np.array_equal(moved, centres):
            break
        centres = moved
    if week is None:
        log.warning("Haftalar takvimden bulunamadı; takımların maç sırası kullanıldı.")
        order = pd.Series(nth.to_numpy(), index=long.index).sort_index().to_numpy().reshape(2, -1)
        week = order.max(axis=0)
        return pd.Series(week + 1, index=f.index).reindex(fixtures.index)
    first = [_core(days[week == w])[0] if (week == w).any() else centres[w] for w in range(len(centres))]
    place = np.argsort(np.argsort(first, kind="stable"))
    return pd.Series(place[week] + 1, index=f.index).reindex(fixtures.index)


def round_table(fixtures: pd.DataFrame) -> list[Round]:
    """`fixtures`: tek ligin `round` sütunu olan maçları."""
    out = []
    for number, days in pd.Series(_days(fixtures), index=fixtures.index).groupby(fixtures["round"]):
        out.append(Round(int(number), *_core(days.to_numpy())))
    return out


def current_round(rounds: list[Round], today: int) -> int:
    """Son başlayan hafta; sezon başlamadıysa ilk hafta."""
    started = [r.number for r in rounds if r.first_day <= today]
    return max(started, default=1)
