"""Oyuncu Elo'su, takıma net etkisi (impact_elo) ve piyasa değeri.

Bütün katsayılar config.py'dedir.
"""
from __future__ import annotations

import logging
from datetime import date, timedelta

import numpy as np
import pandas as pd

import config

log = logging.getLogger("pipeline.players")

HISTORY_COLUMNS = ["date", "model_version", "id", "player_elo", "market_value_eur"]


def soft_cap(x, limit: float):
    """Sıfır civarında değiştirmez, büyüdükçe `limit`e yaklaşır ama geçmez."""
    return limit * np.tanh(np.asarray(x, dtype=float) / limit)


def soft_limit(x, low: float, high: float):
    x = np.asarray(x, dtype=float)
    return np.where(x >= 0, soft_cap(x, high), soft_cap(x, -low))


def minutes_share(players: pd.DataFrame, played: pd.Series) -> pd.Series:
    """Oyuncunun, takımının oynadığı sürenin ne kadarında sahada olduğu (0-1)."""
    available = players["team_id"].map(played).fillna(0) * 90
    share = (players["minutes_season"] / available.where(available > 0)).fillna(0).clip(0, 1)
    active = share > 0
    squad_mean = share.where(active).groupby(players["team_id"]).transform("mean")
    pull = config.ESTIMATED_SHARE_PULL
    smoothed = ((1 - pull) * share + pull * squad_mean).clip(upper=config.MAX_ESTIMATED_SHARE)
    return share.where(~(active & players["minutes_estimated"].astype(bool)), smoothed)


def attack_output(players: pd.DataFrame) -> pd.Series:
    """90 dakika başına (gol + 0.7 asist), aynı lig ve mevkinin ortalamasına göre fark."""
    contribution = players["goals"] + config.ASSIST_WEIGHT * players["assists"]
    groups = [players["league"], players["position"]]
    nineties = players["minutes_season"] / 90
    total = contribution.groupby(groups).transform("sum")
    time = nineties.groupby(groups).transform("sum")
    mean = (total / time.where(time > 0)).fillna(0)
    prior = config.STATS_PRIOR_MINUTES / 90
    return (contribution + prior * mean) / (nineties + prior) - mean


def age_factor(age) -> float:
    """24-27 yaş zirve (1.0). Öncesi doğrusal artar, 29'dan sonra giderek hızlanarak düşer."""
    age = config.NEUTRAL_AGE if pd.isna(age) else age
    if age < 24:
        return max(0.6, 1 - 0.04 * (24 - age))
    if age <= 27:
        return 1.0
    if age <= 29:
        return 1 - 0.075 * (age - 27)
    return 0.85 * float(np.exp(-0.18 * (age - 29) ** 1.25))


def value_players(p: pd.DataFrame) -> pd.Series:
    k_league = p["league"].map({lg.contract_code: lg.k_league for lg in config.LEAGUES.values()})
    low = config.VALUE_MIN_MINUTES_FACTOR
    value = (config.VALUE_BASE_EUR
             * np.exp((p["player_elo"] - config.VALUE_BASE_ELO) / config.VALUE_ELO_SCALE)
             * p["age"].map(age_factor)
             * p["position"].map(config.VALUE_POSITION)
             * k_league
             * (low + (1 - low) * p["share"]))
    knee = config.VALUE_KNEE_EUR
    value = value.where(value < knee, knee * (value / knee) ** config.VALUE_KNEE_POWER)
    step = np.where(value >= 1_000_000, 100_000, 10_000)
    return (np.round(value / step) * step).astype("int64")


def add_weekly_deltas(p: pd.DataFrame, history: pd.DataFrame, today: date) -> pd.DataFrame:
    """7 gün önceki (en çok 10 gün eski) kayıtla farkı alır. Kayıt yoksa boş kalır."""
    first, last = ((today - timedelta(days=d)).isoformat() for d in (10, 7))
    h = history[(history["model_version"] == config.MODEL_VERSION) & history["date"].between(first, last)]
    old = h.sort_values("date").drop_duplicates("id", keep="last").set_index("id")
    return p.assign(elo_delta_7d=p["player_elo"] - p["id"].map(old["player_elo"]),
                    value_delta_7d=p["market_value_eur"] - p["id"].map(old["market_value_eur"]))


def build_players(players: pd.DataFrame, teams: pd.DataFrame, history: pd.DataFrame,
                  today: date) -> pd.DataFrame:
    """`teams`: team_id, elo, defense_rating, played sütunları olan tablo."""
    t = teams.set_index("team_id")
    p = players[players["team_id"].isin(t.index)].copy()
    if len(p) < len(players):
        log.warning("Takımı bu sezon ligde olmayan %d oyuncu atlandı.", len(players) - len(p))
    p["share"] = minutes_share(p, t["played"])

    leagues = {lg.contract_code: lg for lg in config.LEAGUES.values()}
    base = p["league"].map({c: lg.base_elo for c, lg in leagues.items()})
    k_league = p["league"].map({c: lg.k_league for c, lg in leagues.items()})
    team_gap = p["team_id"].map(t["elo"]) - base

    level = base + config.TEAM_WEIGHT * team_gap
    role = config.ROLE_WEIGHT * (p["share"] - 0.5)
    attack = config.ATTACK_WEIGHT * attack_output(p)
    defense = (config.DEFENSE_WEIGHT * (1 - p["team_id"].map(t["defense_rating"]))
               * p["position"].map(config.DEFENSE_SHARE) * p["share"])
    p["player_elo"] = (level + role + soft_cap(attack + defense, config.PERFORMANCE_CAP)).round(1)

    # Yedek seviyesi: aynı takımda az süre alan, ortalama katkılı oyuncunun Elo'su.
    replacement = level + config.ROLE_WEIGHT * (config.RESERVE_SHARE - 0.5)
    # Az dakikalı oyuncunun etkisi sıfıra çekilir; zayıf takım ya da ligdeki aynı fark daha az sayılır.
    shrink = p["minutes_season"] / (p["minutes_season"] + config.IMPACT_PRIOR_MINUTES)
    strength = k_league * np.exp(team_gap / config.IMPACT_LEVEL_SCALE).clip(*config.IMPACT_LEVEL_RANGE)
    p["impact_elo"] = soft_limit(p["share"] * (p["player_elo"] - replacement)
                                 * shrink * strength * config.IMPACT_WEIGHT,
                                 config.IMPACT_MIN, config.IMPACT_MAX).round(1)
    p["market_value_eur"] = value_players(p)
    log.info("%d oyuncu değerlendi, %d oyuncunun yaşı bilinmiyor (%d yaş sayıldı).",
             len(p), p["age"].isna().sum(), config.NEUTRAL_AGE)
    return add_weekly_deltas(p, history, today)


def load_history() -> pd.DataFrame:
    try:
        return pd.read_csv(config.PLAYER_HISTORY_CSV)[HISTORY_COLUMNS]
    except FileNotFoundError:
        return pd.DataFrame(columns=HISTORY_COLUMNS)


def updated_history(history: pd.DataFrame, p: pd.DataFrame, today: date) -> pd.DataFrame:
    """Bugünün kaydını ekler (aynı gün tekrar çalışırsa yeniler), 14 günden eskileri siler."""
    keep = history[(history["date"] >= (today - timedelta(days=14)).isoformat())
                   & (history["date"] != today.isoformat())]
    new = p[["id", "player_elo", "market_value_eur"]].assign(
        date=today.isoformat(), model_version=config.MODEL_VERSION)[HISTORY_COLUMNS]
    return pd.concat([keep, new]) if len(keep) else new
