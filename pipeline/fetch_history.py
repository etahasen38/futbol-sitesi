"""Tamamlanmış son 5 sezonun maç sonuçlarını football-data.co.uk'den indirir.

Kullanım: python pipeline/fetch_history.py [--force]
"""
from __future__ import annotations

import argparse
import io
import logging
import sys

import pandas as pd

import config
from common import SourceError, http_get, setup_logging, write_csv_atomic
from teams import team_id

log = logging.getLogger("pipeline.history")

COLUMNS = ["season", "league", "date", "home_team_id", "away_team_id",
           "home_team", "away_team", "home_goals", "away_goals", "awarded"]


def parse_results(raw: bytes, league: config.League, season: int) -> pd.DataFrame:
    """football-data CSV'sini ortak biçime çevirir. Skoru olmayan satırları atar."""
    try:
        text = raw.decode("utf-8-sig")
    except UnicodeDecodeError:
        text = raw.decode("latin-1")
    try:
        df = pd.read_csv(io.StringIO(text), on_bad_lines="warn")
    except (pd.errors.ParserError, pd.errors.EmptyDataError) as e:
        raise SourceError(f"{league.code} {season}: CSV okunamadı ({e})") from e
    missing = {"Date", "HomeTeam", "AwayTeam", "FTHG", "FTAG"} - set(df.columns)
    if missing:
        raise SourceError(f"{league.code} {season}: eksik sütunlar {sorted(missing)}")
    df = df.dropna(subset=["Date", "HomeTeam", "AwayTeam", "FTHG", "FTAG"])
    # Oynanmadan ya da yarıda kalıp hükmen 3-0 yazılan maçların şut istatistiği olmaz.
    # Skorları gerçek güç farkını göstermediği için Elo hesabı bunları atlamalı.
    no_stats = df["HS"].isna() if "HS" in df else pd.Series(False, index=df.index)
    margin = (df["FTHG"] - df["FTAG"]).abs()
    awarded = no_stats & (margin == 3) & (df[["FTHG", "FTAG"]].min(axis=1) == 0)
    return pd.DataFrame({
        "season": season,
        "league": league.contract_code,
        "date": pd.to_datetime(df["Date"], dayfirst=True, format="mixed").dt.strftime("%Y-%m-%d"),
        "home_team_id": df["HomeTeam"].map(team_id),
        "away_team_id": df["AwayTeam"].map(team_id),
        "home_team": df["HomeTeam"],
        "away_team": df["AwayTeam"],
        "home_goals": df["FTHG"].astype(int),
        "away_goals": df["FTAG"].astype(int),
        "awarded": awarded,
    }, columns=COLUMNS)


def fetch_results(league: config.League, season: int) -> pd.DataFrame:
    url = config.FOOTBALL_DATA_URL.format(season=config.season_code(season), league=league.code)
    return parse_results(http_get(url).content, league, season)


def check_season(df: pd.DataFrame, league: config.League, season: int) -> None:
    """Tamamlanmış sezonda her takım çifti iki kez oynar: n * (n - 1) maç."""
    teams = pd.unique(df[["home_team_id", "away_team_id"]].values.ravel())
    expected = len(teams) * (len(teams) - 1)
    if df.duplicated(["home_team_id", "away_team_id"]).any():
        raise SourceError(f"{league.code} {season}: yinelenen maç var")
    if len(df) < expected * 0.9:
        raise SourceError(f"{league.code} {season}: {expected} maç beklenirken {len(df)} geldi")
    if len(df) != expected:
        log.warning("%s %s: %d maç beklenirken %d geldi", league.name, season, expected, len(df))


def missing_seasons(df: pd.DataFrame) -> list[str]:
    have = set(zip(df["league"], df["season"]))
    return [f"{lg.code} {s}" for lg in config.LEAGUES.values() for s in config.HISTORY_SEASONS
            if (lg.contract_code, s) not in have]


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--force", action="store_true", help="dosya varsa da yeniden indir")
    args = parser.parse_args(argv)

    if config.HISTORY_CSV.exists() and not args.force:
        old = pd.read_csv(config.HISTORY_CSV)
        log.info("%s zaten var (%d satır), indirme atlandı.", config.HISTORY_CSV.name, len(old))
        if gaps := missing_seasons(old):
            log.warning("Dosyada eksik sezonlar var: %s. --force ile yeniden indir.", ", ".join(gaps))
        return 0

    frames = []
    try:
        for league in config.LEAGUES.values():
            for season in config.HISTORY_SEASONS:
                df = fetch_results(league, season)
                check_season(df, league, season)
                log.info("%s %d/%02d: %d maç (%d hükmen)", league.name, season,
                         (season + 1) % 100, len(df), df["awarded"].sum())
                frames.append(df)
    except SourceError as e:
        # Eksik geçmişle Elo hesaplanmasın: ya hepsi yazılır ya hiçbiri.
        log.error("Geçmiş indirilemedi, dosya yazılmadı: %s", e)
        return 1

    out = pd.concat(frames).sort_values(["date", "league", "home_team_id"])
    write_csv_atomic(out, config.HISTORY_CSV)
    log.info("%s yazıldı: %d satır", config.HISTORY_CSV.name, len(out))
    return 0


if __name__ == "__main__":
    setup_logging()
    sys.exit(main())
