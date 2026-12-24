"""Tamamlanmış sezonların maçlarını (10 lig + UEFA) cache'e indirir.

Kullanım: python pipeline/fetch_history.py [--force]

Maçlar ESPN'den gelir. Lig maçları football-data.co.uk ile karşılaştırılır: hükmen sonuçlar oradan
işaretlenir, ESPN'de eksik kalan maçlar eklenir. Cache'te olan sezon bir daha indirilmez.
"""
from __future__ import annotations

import argparse
import io
import logging
import sys
from pathlib import Path

import pandas as pd

import config
import espn
from common import SourceError, get_many, http_get, setup_logging, write_csv_atomic
from teams import TeamRegistry

log = logging.getLogger("pipeline.history")


def season_path(competition: str, season: int) -> Path:
    return config.MATCHES_DIR / competition / f"{season}.csv"


def read_matches(path: Path) -> pd.DataFrame:
    return pd.read_csv(path, dtype={"home_goals": "Int64", "away_goals": "Int64"}).reindex(columns=espn.MATCH_COLUMNS)


def load_matches() -> pd.DataFrame:
    """Cache'teki bütün maçlar, tarih sırasında."""
    first = config.CURRENT_SEASON - config.HISTORY_SEASON_COUNT
    frames = [read_matches(p) for p in sorted(config.MATCHES_DIR.glob("*/*.csv"))
              if p.parent.name in config.COMPETITIONS and first <= int(p.stem) <= config.CURRENT_SEASON]
    if not frames:
        raise FileNotFoundError(2, "maç cache'i boş", str(config.MATCHES_DIR))
    return pd.concat(frames).sort_values(["date", "event_id"]).reset_index(drop=True)


# --- football-data.co.uk karşılaştırması -------------------------------------

def parse_football_data(raw: bytes) -> pd.DataFrame:
    try:
        text = raw.decode("utf-8-sig")
    except UnicodeDecodeError:
        text = raw.decode("latin-1")
    try:
        df = pd.read_csv(io.StringIO(text), on_bad_lines="warn")
        df = df.dropna(subset=["Date", "HomeTeam", "AwayTeam", "FTHG", "FTAG"])
        # Oynanmadan ya da yarıda kalıp hükmen 3-0 (Belçika'da 5-0) yazılan maçın şut istatistiği olmaz.
        no_stats = df["HS"].isna() if "HS" in df else pd.Series(False, index=df.index)
        margin, low = (df["FTHG"] - df["FTAG"]).abs(), df[["FTHG", "FTAG"]].min(axis=1)
        return pd.DataFrame({
            "date": pd.to_datetime(df["Date"], dayfirst=True, format="mixed"),
            "home": df["HomeTeam"], "away": df["AwayTeam"],
            "home_goals": df["FTHG"].astype(int), "away_goals": df["FTAG"].astype(int),
            "awarded": no_stats & (margin >= 3) & (low == 0)}).reset_index(drop=True)
    except (KeyError, ValueError, pd.errors.ParserError, pd.errors.EmptyDataError) as e:
        raise SourceError(f"football-data CSV okunamadı ({e!r})") from e


def match_names(ours: pd.DataFrame, theirs: pd.DataFrame) -> dict[str, str]:
    """football-data takım adı -> kimlik. Ad benzerliğine değil, aynı gün aynı skorlu maç sayısına bakar."""
    def results(df, home, away):
        day = pd.to_datetime(df["date"]).dt.tz_localize(None).dt.normalize()
        out: dict[str, set] = {}
        for team, venue in ((home, "H"), (away, "A")):
            for t, d, hg, ag in zip(df[team], day, df["home_goals"], df["away_goals"]):
                out.setdefault(t, set()).add((venue, d, hg, ag))
        return out

    mine, other = results(ours, "home_team_id", "away_team_id"), results(theirs, "home", "away")
    pairs = sorted(((len(a & b), name, tid) for name, a in other.items() for tid, b in mine.items()), reverse=True)
    names: dict[str, str] = {}
    for common, name, tid in pairs:
        if common >= 5 and name not in names and tid not in names.values():
            names[name] = tid
    return names


def cross_check(ours: pd.DataFrame, theirs: pd.DataFrame, league: config.League, season: int) -> pd.DataFrame:
    played = ours[(ours["status"] == "FINISHED") & (ours["stage"] == "regular")]
    names = match_names(played, theirs)
    if unknown := set(theirs["home"]) - set(names):
        raise SourceError(f"football-data adları eşleşmedi: {sorted(unknown)}")
    theirs = theirs.assign(home=theirs["home"].map(names), away=theirs["away"].map(names))
    ours, added, differ = ours.copy(), [], 0
    days = pd.to_datetime(ours["date"]).dt.tz_localize(None)
    meetings = theirs.groupby(["home", "away"]).size()
    for n, m in enumerate(theirs.itertuples()):
        same = ours[(ours["home_team_id"] == m.home) & (ours["away_team_id"] == m.away)]
        # Tarihe yalnızca çift aynı sahada birden çok kez oynadıysa bakılır (İskoçya, Belçika play-off'u).
        if len(same) > 1 or meetings[m.home, m.away] > 1:
            same = same[(days[same.index] - m.date).abs() < pd.Timedelta(days=4)]
        if same.empty:
            added.append({"event_id": -(season * 100_000 + n + list(config.LEAGUES).index(league.contract_code) * 1000),
                          "season": season, "competition": league.contract_code, "stage": "regular",
                          "date": m.date.strftime("%Y-%m-%dT12:00:00Z"), "home_team_id": m.home,
                          "away_team_id": m.away, "status": "FINISHED", "home_goals": m.home_goals,
                          "away_goals": m.away_goals, "neutral": False, "extra_time": False, "awarded": m.awarded})
            continue
        i = same.index[0]
        if m.awarded:
            ours.loc[i, "awarded"] = True
        if m.awarded or ours.at[i, "status"] != "FINISHED":
            ours.loc[i, ["status", "home_goals", "away_goals"]] = ["FINISHED", m.home_goals, m.away_goals]
        elif (ours.at[i, "home_goals"], ours.at[i, "away_goals"]) != (m.home_goals, m.away_goals):
            differ += 1
            log.warning("%s %d %s-%s: ESPN %s-%s, football-data %d-%d", league.name, season, m.home, m.away,
                        ours.at[i, "home_goals"], ours.at[i, "away_goals"], m.home_goals, m.away_goals)
    if added:
        ours = pd.concat([ours, pd.DataFrame(added)]).astype({"home_goals": "Int64", "away_goals": "Int64"})
    log.info("%s %d: %d maç, football-data ile %d skor farkı, %d eksik maç eklendi, %d hükmen",
             league.name, season, len(ours), differ, len(added), ours["awarded"].sum())
    return ours.sort_values(["date", "event_id"]).reset_index(drop=True)


def fetch_season(competition: str, season: int, registry: TeamRegistry) -> pd.DataFrame:
    df = espn.fetch_matches(competition, season, registry)
    if competition in config.LEAGUES:
        league = config.LEAGUES[competition]
        url = config.FOOTBALL_DATA_URL.format(season=config.season_code(season), league=league.code)
        df = cross_check(df, parse_football_data(http_get(url).content), league, season)
    if df.empty:
        raise SourceError(f"{competition} {season}: maç gelmedi")
    return df


def needs_download(competition: str, season: int) -> bool:
    """Dosya yoksa ya da sezon bitmeden kalmış (oynanmamış maç içeren) bir dosyaysa indirilir."""
    path = season_path(competition, season)
    return not path.exists() or (read_matches(path)["status"] != "FINISHED").any()


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--force", action="store_true", help="cache'teki sezonları da yeniden indir")
    args = parser.parse_args(argv)

    jobs = [(c, s) for c in config.COMPETITIONS for s in config.HISTORY_SEASONS
            if args.force or needs_download(c, s)]
    if not jobs:
        log.info("Geçmiş sezonların hepsi cache'te, indirme yok.")
        return 0
    registry = TeamRegistry()
    results, errors = get_many(jobs, lambda job: fetch_season(*job, registry))
    registry.save()
    for (competition, season), df in results.items():
        write_csv_atomic(df, season_path(competition, season))
    log.info("%d sezon dosyası yazıldı, %d maç.", len(results), sum(map(len, results.values())))
    for job, e in errors.items():
        log.error("%s %d indirilemedi: %s", *job, e)
    # Eksik geçmişle Elo hesaplanmasın.
    return 1 if any(not season_path(*job).exists() for job in errors) else 0


if __name__ == "__main__":
    setup_logging()
    sys.exit(main())
