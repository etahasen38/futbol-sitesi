"""Mevki derinliği ve mevki güçleri (positional_strength).

Derinlik tablosu ("chart"), her mevkinin ilk 11'ini ve yedeklerini o mevkideki Elo'larıyla tutar. Skorlar yalnızca bu
tablodan hesaplanır; web/src/sim/strength.ts aynı hesabı kadro değişikliğinden sonra yapar.
"""
from __future__ import annotations

import numpy as np
import pandas as pd

import config
from player_engine import PlayerModel


def score(elo: float | None) -> float | None:
    if elo is None:
        return None
    return round(float(np.clip(50 + (elo - config.POSITION_SCORE_ELO) / config.POSITION_SCORE_STEP, 0, 100)), 1)


def ranked(rows: list[tuple[float, int]]) -> list[tuple[int, float]]:
    """(oyuncu, Elo), güçlüden zayıfa."""
    return [(int(pid), round(float(elo), 1)) for elo, pid in sorted(rows, key=lambda x: (-round(x[0], 1), x[1]))]


def team_charts(model: PlayerModel, s: pd.DataFrame) -> dict[str, dict]:
    """{takım: {emergency_elo, average_elo, level, positions: {mevki: {slots, starters, reserves}}}}; `s`, bugünün snapshot'ıdır."""
    p = model.players
    place, elo, bench = model.bench(s)
    usage = model.usage()
    floor = model.reserve_floor(s)
    seen = s["seen"].to_numpy()
    out = {}
    for team, g in p.groupby("team_id"):
        first = g.index[0]
        emergency = round(float(floor[first] - config.NO_BACKUP_PENALTY), 1)
        positions = {}
        for position in config.POSITIONS:
            slots = model.slots.get((team, position), 0)
            chosen = [i for i in g.index if place[i] == position]
            if not slots:  # kullanılmayan mevki: 11'dekiler dahil, oraya uyanların en çok oynayanı
                fits = [(usage[i] * model.position_fit_of(i, position), -i) for i in g.index if seen[i]]
                chosen = [-max(fits)[1]] if fits and max(fits)[0] > 0 else []
            starters = [(floor[i] + model.position_fit_of(i, position) * (elo[i] - floor[i]), i) for i in chosen]
            used = {i for _, i in starters}
            reserves = [(e, i) for e, i in bench.get((team, position), ()) if i not in used]

            def named(rows):
                return ranked([(e, p.at[i, "player_id"]) for e, i in rows])
            positions[position] = {"slots": slots, "starters": named(starters),
                                   "reserves": named(reserves)[:config.DEPTH_RESERVES]}
        out[team] = {"emergency_elo": emergency, "average_elo": round(float(s.at[first, "team_level"]), 1),
                     "level": round(float(model.team_level(s.at[first, "team_elo"])), 4),
                     "positions": positions}
    return out


def positional_strength(chart: dict) -> dict:
    """10 mevkinin ve 4 hattın skoru. `emergency_elo` yoksa (milli takım) oyuncusuz mevki ve hat null olur."""
    emergency = chart.get("emergency_elo")
    positions, raw = {}, {}
    for position, c in chart["positions"].items():
        elos = [e for _, e in c["starters"]]
        missing = max(c["slots"], 1) - len(elos)
        if emergency is not None:
            elos += [emergency] * missing
        depth = max((e for e in (c["reserves"][0][1] if c["reserves"] else None, emergency) if e is not None), default=None)
        # Milli takımda yedek bilinmiyorsa skor yalnızca ilk 11'dendir.
        first = float(np.mean(elos)) if elos and (emergency is not None or missing <= 0) else None
        raw[position] = (None if first is None else first if depth is None
                         else config.STARTER_WEIGHT * first + (1 - config.STARTER_WEIGHT) * depth)
        positions[position] = {"score": score(raw[position]), "starters": score(first), "depth": score(depth),
                               "slots": c["slots"]}
    lines = {}
    for line, members in config.POSITION_LINES.items():
        weights = [chart["positions"][m]["slots"] for m in members]
        if not any(weights):
            weights = [1] * len(members)
        used = [(raw[m], w) for m, w in zip(members, weights) if w]
        lines[line] = None if any(r is None for r, _ in used) else score(
            sum(r * w for r, w in used) / sum(w for _, w in used))
    return {"lines": lines, "positions": positions}
