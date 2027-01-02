"""Oyuncunun maç skoru: her mevki kendi istatistikleriyle ve kendi dağılımına göre ölçülür.

Her sinyal, o mevkinin (ya da rakibin gücünün) beklettiği miktardan farktır; 0 "mevkisi kadar" demektir. Sinyaller mevkinin
oyuncuları arasındaki yayılıma bölünüp config.SCORE_WEIGHTS ile toplanır, toplam da aynı biçimde ölçeklenir. Böylece 1.0,
hangi mevkide olursa olsun "mevkisindeki düzenli oyunculardan bir standart sapma iyi" anlamına gelir.
Kaynakta olmayan sinyalin ağırlığı o maçta olanlara dağılır; hiçbir ek istatistik yoksa geriye sahadayken atılan ve yenen
goller ile gol ve asist kalır.
"""
from __future__ import annotations

from dataclasses import dataclass, field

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
    total_counted: pd.Series  # müdahale verisi olan maçlarda `total`; ek sinyal toplam skorun yayılımını değiştirir
    # Yarışma ve mevki başına 90 dakikada ortalama savunma müdahalesi: kaynak bazı liglerde daha azını sayıyor.
    interventions: dict[tuple[str, str], float] = field(default_factory=dict)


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
    out["interventions"] = np.nan  # fit sonrası _centered ekler
    return pd.DataFrame(out)[SIGNALS]


def intervention_rates(rows: pd.DataFrame, position: pd.Series) -> dict[tuple[str, str], float]:
    known = rows[rows["interventions"].notna()]
    g = known.groupby([known["competition"], position[known.index]])[["interventions", "minutes"]].sum()
    g = g[(g["minutes"] >= 90 * config.INTERVENTION_MIN_MATCHES) & (g["interventions"] > 0)]
    return (g["interventions"] / g["minutes"] * 90).to_dict()


def _interventions(rows: pd.DataFrame, position: pd.Series, rates: dict) -> pd.Series:
    """Müdahale sayısının, o yarışmada o mevkinin beklenenine oranından farkı. Topa daha çok sahip olan güçlü takımın
    savunmacısından daha az müdahale beklenir."""
    if not rates or not {"interventions", "edge"} <= set(rows):  # milli maçta yok
        return pd.Series(np.nan, index=rows.index)
    rate = pd.Series([rates.get(k, np.nan) for k in zip(rows["competition"], position)], index=rows.index)
    usual = rate * (1 - config.INTERVENTION_EDGE * rows["edge"] / 100).clip(0.5, 1.5)
    return pd.to_numeric(rows["interventions"]) / usual - rows["minutes"] / 90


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


def _centered(rows: pd.DataFrame, position: pd.Series, save_rate: float, mean: pd.DataFrame, rates: dict) -> pd.DataFrame:
    out = _signals(rows, save_rate) - mean.loc[position].to_numpy() * (rows["minutes"] / 90).to_numpy()[:, None]
    return out.assign(interventions=_interventions(rows, position, rates))


def fit(rows: pd.DataFrame, position: pd.Series, recent: pd.DataFrame | None = None, recent_position: pd.Series | None = None) -> Fit:
    """`rows`: kulüp maçları; `position`: her satırdaki oyuncunun asıl mevkisi.

    Savunma müdahalesi kaynakta 2026/27'de başladığı için ölçeği ayrı bir dönemden, `recent` satırlarından bulunur."""
    keepers = rows[position == "GK"]
    save_rate = 0.7
    if "saves" in keepers and "goals_against" in keepers:
        known = keepers.dropna(subset=["saves", "goals_against"])
        faced = known["saves"].sum() + known["goals_against"].sum()
        save_rate = known["saves"].sum() / faced if faced else save_rate
    raw = _signals(rows, save_rate)
    part = raw.notna().mul(rows["minutes"] / 90, axis=0).groupby(position).sum()
    mean = (raw.groupby(position).sum() / part.where(part > 0)).reindex(config.POSITIONS).fillna(0)
    rates = {} if recent is None or "interventions" not in recent else intervention_rates(recent, recent_position)
    centered = _centered(rows, position, save_rate, mean, rates)
    spread = _spread(centered, rows, position, config.SCORE_MIN_SPREAD)
    if rates:
        values = _interventions(recent, recent_position, rates).to_frame("interventions")
        spread["interventions"] = _spread(values, recent, recent_position, config.SCORE_MIN_SPREAD)["interventions"]
    total = _spread(_combine(centered, position, spread).to_frame("total"), rows, position, config.SCORE_MIN_TOTAL)["total"]
    counted = total
    if rates:
        late = _centered(recent, recent_position, save_rate, mean, rates)
        late = late[late["interventions"].notna()]
        widths = [_spread(_combine(x, recent_position[x.index], spread).to_frame("total"), recent.loc[x.index],
                          recent_position[x.index], config.SCORE_MIN_TOTAL)["total"] for x in (late, late.assign(interventions=np.nan))]
        counted = total * widths[0] / widths[1]
    return Fit(save_rate, mean, spread, total, counted, rates)


def match_scores(rows: pd.DataFrame, position: pd.Series, fitted: Fit) -> np.ndarray:
    """Maç başına skor; dakikayla orantılıdır, 90 dakikalık ortalaması oyuncunun mevki içindeki z-skorudur."""
    centered = _centered(rows, position, fitted.save_rate, fitted.mean, fitted.interventions)
    total = np.where(centered["interventions"].notna(), fitted.total_counted.loc[position], fitted.total.loc[position])
    return _combine(centered, position, fitted.spread).to_numpy() / total
