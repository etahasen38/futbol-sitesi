"""Oyuncunun maç skoru: her mevki kendi istatistikleriyle ve kendi dağılımına göre ölçülür.

Her sinyal, o mevkinin (ya da rakibin gücünün) beklettiği miktardan farktır; 0 "mevkisi kadar" demektir. Sinyaller mevkinin
oyuncuları arasındaki yayılıma bölünüp config.SCORE_WEIGHTS ile toplanır, toplam da aynı biçimde ölçeklenir. Böylece 1.0,
hangi mevkide olursa olsun "mevkisindeki düzenli oyunculardan bir standart sapma iyi" anlamına gelir.
Kaynakta olmayan sinyalin ağırlığı o maçta olanlara dağılır; hiçbir ek istatistik yoksa geriye sahadayken atılan ve yenen
goller ile gol ve asist kalır.
"""
from __future__ import annotations

from dataclasses import dataclass

import numpy as np
import pandas as pd

import config

SIGNALS = sorted({name for weights in config.SCORE_WEIGHTS.values() for name in weights})
COUNTED = ("goals", "assists", "key_passes", "shots", "shots_on_target", "fouled")  # zayıf rakibe karşı `credit` ile azalır


@dataclass
class Fit:
    """Mevki başına (satır: mevki, sütun: sinyal) 90 dakikalık ortalama ve oyuncular arası yayılım."""
    save_rate: float
    mean: pd.DataFrame
    spread: pd.DataFrame
    total: pd.Series


def _signals(rows: pd.DataFrame, save_rate: float) -> pd.DataFrame:
    """Maçtaki ham sinyaller; büyük olan iyidir, kaynakta olmayan NaN'dır."""
    def column(name: str, default=np.nan) -> pd.Series:
        return pd.to_numeric(rows[name]).astype(float) if name in rows else pd.Series(default, index=rows.index)

    part = rows["minutes"] / 90
    out = {name: column(name) * column("credit", 1.0) for name in COUNTED}
    # Gol dakikası bilinmeyen maçta skor, oynanan süreye bölünür.
    against = column("goals_against").fillna(rows["conceded"] * part)
    scored = column("goals_for").fillna(rows["scored"] * part)
    expected = rows["expected_conceded"] * part
    out["defending"] = expected - against
    out["adjusted_plus_minus"] = scored - rows["expected_scored"] * part + out["defending"]
    out["clean_sheet"] = ((against == 0) - np.exp(-expected)).where(rows["minutes"] >= config.CLEAN_SHEET_MIN_MINUTES, 0.0)
    out["saves"] = column("saves")
    out["shot_stopping"] = out["saves"] - save_rate * (out["saves"] + against)
    out["discipline"] = -(column("fouls") * config.FOUL_CARD_SHARE + column("yellow_cards", 0) + config.RED_CARD_WEIGHT * column("red_cards", 0))
    return pd.DataFrame(out)[SIGNALS]


def _spread(values: pd.DataFrame, rows: pd.DataFrame, position: pd.Series, floor: float) -> pd.DataFrame:
    """Düzenli oynayanların, az maça karşı ortalamaya çekilmiş 90 dakikalık değerlerinin standart sapması."""
    part = values.notna().mul(rows["minutes"] / 90, axis=0)
    keys = [position, rows["player_id"]]
    played = part.groupby(keys).sum()
    rate = values.groupby(keys).sum() / (played + config.STATS_PRIOR_MINUTES / 90)
    return (rate.where(played >= config.SCORE_MIN_MATCHES).groupby(level=0).std()
            .reindex(config.POSITIONS).fillna(0).clip(lower=floor))


def _combine(centered: pd.DataFrame, position: pd.Series, spread: pd.DataFrame) -> pd.Series:
    weights = pd.DataFrame(config.SCORE_WEIGHTS).T.reindex(columns=SIGNALS).fillna(0).loc[position].to_numpy()
    present = np.where(centered.notna(), weights, 0).sum(axis=1)
    score = (centered.fillna(0).to_numpy() * weights / spread.loc[position].to_numpy()).sum(axis=1)
    return pd.Series(np.divide(score, present, out=np.zeros(len(score)), where=present > 0), index=centered.index)


def _centered(rows: pd.DataFrame, position: pd.Series, save_rate: float, mean: pd.DataFrame) -> pd.DataFrame:
    return _signals(rows, save_rate) - mean.loc[position].to_numpy() * (rows["minutes"] / 90).to_numpy()[:, None]


def fit(rows: pd.DataFrame, position: pd.Series) -> Fit:
    """`rows`: kulüp maçları; `position`: her satırdaki oyuncunun asıl mevkisi."""
    keepers = rows[position == "GK"]
    save_rate = 0.7
    if "saves" in keepers and "goals_against" in keepers:
        known = keepers.dropna(subset=["saves", "goals_against"])
        faced = known["saves"].sum() + known["goals_against"].sum()
        save_rate = known["saves"].sum() / faced if faced else save_rate
    raw = _signals(rows, save_rate)
    part = raw.notna().mul(rows["minutes"] / 90, axis=0).groupby(position).sum()
    mean = (raw.groupby(position).sum() / part.where(part > 0)).reindex(config.POSITIONS).fillna(0)
    centered = _centered(rows, position, save_rate, mean)
    spread = _spread(centered, rows, position, config.SCORE_MIN_SPREAD)
    total = _spread(_combine(centered, position, spread).to_frame("total"), rows, position, config.SCORE_MIN_TOTAL)["total"]
    return Fit(save_rate, mean, spread, total)


def match_scores(rows: pd.DataFrame, position: pd.Series, fitted: Fit) -> np.ndarray:
    """Maç başına skor; dakikayla orantılıdır, 90 dakikalık ortalaması oyuncunun mevki içindeki z-skorudur."""
    score = _combine(_centered(rows, position, fitted.save_rate, fitted.mean), position, fitted.spread)
    return score.to_numpy() / fitted.total.loc[position].to_numpy()
