"""Milli maçları ve milli takımların son açıklanan kadrolarını çeker.

Kullanım: python pipeline/fetch_national.py

Bitmiş takvim yılları bir daha indirilmez. Bir turnuva yanıt vermezse o turnuvanın cache'teki maçları korunur.
Milli takımlar eksik kalsa da kulüp verisi güncellenir; bu yüzden hatalar yalnızca loga yazılır.
"""
from __future__ import annotations

import argparse
import logging
import sys
from datetime import date
from pathlib import Path

import pandas as pd

import config
import espn
from common import RateLimitError, SourceError, get_json, get_many, setup_logging, slugify, write_csv_atomic
from fetch_daily import load_stats, save_stats
from national_engine import COUNTRY_NAMES, rank_teams

log = logging.getLogger("pipeline.national")

MATCH_COLUMNS = ["event_id", "competition", "date", "home_id", "away_id", "home_goals", "away_goals", "venue"]
TEAM_COLUMNS = ["espn_id", "id", "name"]
LINEUP_RETRY_DAYS, LINEUP_BATCH = 7, 400
SQUAD_COLUMNS = ["espn_id", "player_id"]
# Kulüp kadrolarıyla aynı sütunlar; `team_id` ESPN'in milli takım numarasıdır, uzatmalı maçta süre 120 dakikaya kadar çıkar.
LINEUP_COLUMNS = [*espn.LINEUP_COLUMNS, *espn.INCIDENT_COLUMNS[2:]]
MAX_LOST_RESULTS = 2
CALL_UP_RANGE = (11, 40)   # bunun dışındaki liste aday kadro değildir (ESPN bazı ülkelerde eski oyuncuları da sayar)


def matches_path(year: int) -> Path:
    return config.NATIONAL_DIR / "matches" / f"{year}.csv"


def years(today: date) -> list[int]:
    return list(range(today.year - config.NATIONAL_YEARS, today.year + 1))


def parse_events(events: list[dict], competition: str) -> tuple[pd.DataFrame, dict[int, str]]:
    """Oynanmış maçlar ve {ESPN numarası: ad}. `venue`: maçın kimin ülkesinde oynandığı (home, away, neutral)."""
    finals = config.NATIONAL_COMPETITIONS[competition][2]
    rows, names = [], {}
    for ev in events:
        status = ev["status"]["type"]
        if not status["completed"] or not status["name"].startswith(("STATUS_FULL", "STATUS_FINAL")):
            continue
        game = ev["competitions"][0]
        sides = {c["homeAway"]: c for c in game["competitors"]}
        home, away = (sides[s]["team"]["displayName"] for s in ("home", "away"))
        country = ((game.get("venue") or {}).get("address") or {}).get("country")
        country = COUNTRY_NAMES.get(country, country)
        venue = ("home" if country == home or (not country and not finals) else
                 "away" if country == away else "neutral")
        for s in ("home", "away"):
            names[int(sides[s]["team"]["id"])] = sides[s]["team"]["displayName"]
        rows.append((int(ev["id"]), competition, pd.Timestamp(ev["date"]).strftime("%Y-%m-%dT%H:%M:%SZ"),
                     int(sides["home"]["team"]["id"]), int(sides["away"]["team"]["id"]),
                     int(sides["home"]["score"]), int(sides["away"]["score"]), venue))
    return pd.DataFrame(rows, columns=MATCH_COLUMNS).drop_duplicates("event_id"), names


def fetch_competition(competition: str, year: int) -> tuple[pd.DataFrame, dict[int, str]]:
    url = config.ESPN_BASE_URL.format(slug=competition) + "/scoreboard"
    try:
        return parse_events(get_json(url, {"dates": year, "limit": 1000}).get("events", []), competition)
    except (KeyError, IndexError, TypeError, ValueError) as e:
        raise SourceError(f"{competition} {year}: ESPN milli maç biçimi beklenenden farklı ({e!r})") from e


def load_national_teams() -> pd.DataFrame:
    path = config.NATIONAL_DIR / "teams.csv"
    return pd.read_csv(path) if path.exists() else pd.DataFrame(columns=TEAM_COLUMNS)


def load_national_matches() -> pd.DataFrame:
    paths = sorted((config.NATIONAL_DIR / "matches").glob("*.csv"))
    if not paths:
        return pd.DataFrame(columns=MATCH_COLUMNS)
    first = max(int(p.stem) for p in paths) - config.NATIONAL_YEARS
    return pd.concat([pd.read_csv(p) for p in paths if int(p.stem) >= first]).sort_values(
        ["date", "event_id"]).reset_index(drop=True)


def load_call_ups() -> pd.DataFrame:
    path = config.NATIONAL_DIR / "squads.csv"
    return pd.read_csv(path) if path.exists() else pd.DataFrame(columns=SQUAD_COLUMNS, dtype=int)


def update_matches(today: date) -> None:
    wanted = [y for y in years(today) if y == today.year or not matches_path(y).exists()
              or (y == today.year - 1 and today.month == 1)]  # yıl sonunda oynanan maçlar için bir ay daha
    results, errors = get_many([(c, y) for y in wanted for c in config.NATIONAL_COMPETITIONS],
                               lambda job: fetch_competition(*job))
    teams = load_national_teams()
    known = {int(e): (i, n) for e, i, n in teams.itertuples(index=False)}
    for year in wanted:
        path = matches_path(year)
        old = pd.read_csv(path) if path.exists() else pd.DataFrame(columns=MATCH_COLUMNS)
        frames = []
        for competition in config.NATIONAL_COMPETITIONS:
            before = old[old["competition"] == competition]
            new, names = results.get((competition, year), (before, {}))
            if len(new) < len(before) - MAX_LOST_RESULTS:
                log.warning("%s %d: %d maç %d oldu, cache korunuyor", competition, year, len(before), len(new))
                new = before
            for number, name in names.items():
                known.setdefault(number, (slugify(name), name))
            frames.append(new)
        missing = [c for c, y in errors if y == year]
        if missing and not path.exists():
            log.warning("%d milli maçları eksik kaldı, yazılmadı: %s", year, ", ".join(missing))
            continue
        frames = [f for f in frames if len(f)]
        if frames:
            write_csv_atomic(pd.concat(frames).sort_values(["date", "event_id"]), path)
    if known:
        write_csv_atomic(pd.DataFrame([(e, *v) for e, v in sorted(known.items())], columns=TEAM_COLUMNS),
                         config.NATIONAL_DIR / "teams.csv")
    for (competition, year), e in list(errors.items())[:3]:
        log.warning("%s %d alınamadı: %s", competition, year, e)
    log.info("Milli maçlar: %d istek, %d hata.", len(results) + len(errors), len(errors))


class _Numbers:
    """parse_lineups'a kulüp kütüğü yerine verilir: milli takım kulüp listesine yazılmaz, numarasıyla kalır."""

    @staticmethod
    def add(number: int, name: str) -> int:
        return number


def fetch_lineup(competition: str, event_id: int) -> tuple[list[tuple], list[tuple]]:
    """(kadro satırları, istatistik satırları)"""
    summary = get_json(config.ESPN_BASE_URL.format(slug=competition) + "/summary", {"event": event_id})
    try:
        status = summary["header"]["competitions"][0]["status"]["type"]["name"]
        length = 120 if status.endswith(("AET", "PEN")) else 90
        rows, _, incidents = espn.parse_lineups(summary, event_id, length, _Numbers)
        stats = espn.parse_stats(summary, event_id, length)
    except (KeyError, IndexError, TypeError, ValueError) as e:
        raise SourceError(f"{competition} {event_id}: ESPN milli maç kadrosu beklenenden farklı ({e!r})") from e
    extra = {pid: counts for _, pid, *counts in incidents}
    return [(*r, *extra.get(r[2], (0, 0, 0))) for r in rows], stats


def load_national_lineups() -> pd.DataFrame:
    frames = [pd.read_csv(p, dtype={"formation": str}) for p in sorted((config.NATIONAL_DIR / "lineups").glob("*.csv"))]
    return pd.concat(frames, ignore_index=True) if frames else pd.DataFrame(columns=LINEUP_COLUMNS)


def update_national_lineups(matches: pd.DataFrame) -> None:
    """Oyuncu verisinin başladığı sezondan beri oynanan milli maçların kadroları. Cache'teki maç bir daha istenmez.
    Kadrosu yayımlanmamış maç bir süre daha denenir, sonra oyuncusuz bir satırla işaretlenir."""
    path = config.NATIONAL_DIR / "lineups"
    lineups = load_national_lineups()
    known, published = set(lineups["event_id"]), set(lineups.loc[lineups["player_id"] > 0, "event_id"])
    todo = matches[(matches["date"] >= f"{config.LINEUP_SEASONS[0]}-07-01")
                   & ~matches["event_id"].isin(known - (published - set(load_stats()["event_id"])))]
    stale = (pd.Timestamp.now(tz="UTC") - pd.Timedelta(days=LINEUP_RETRY_DAYS)).strftime("%Y-%m-%dT%H:%M:%SZ")
    fetched = 0
    for i in range(0, len(todo), LINEUP_BATCH):
        batch = {m.event_id: m for m in todo.iloc[i:i + LINEUP_BATCH].itertuples()}
        results, errors = get_many(list(batch), lambda e: fetch_lineup(batch[e].competition, e))
        new: dict[str, list[tuple]] = {}
        stats: dict[str, list[tuple]] = {}
        for event, (rows, numbers) in results.items():
            if not rows and batch[event].date > stale:
                continue
            fetched += 1
            stats.setdefault(batch[event].date[:4], []).extend(numbers)
            if event in known:
                continue
            new.setdefault(batch[event].date[:4], []).extend(rows or [(event, 0, 0, "", 0, 0, 0, 0, 0, 0, 0)])
        save_stats("national", {year: rows for year, rows in stats.items() if rows})
        for year, rows in new.items():
            file = path / f"{year}.csv"
            old = [pd.read_csv(file, dtype={"formation": str})] if file.exists() else []
            write_csv_atomic(pd.concat([*old, pd.DataFrame(rows, columns=LINEUP_COLUMNS)]), file)
        for event, e in list(errors.items())[:3]:
            log.warning("Milli maç %d kadrosu alınamadı: %s", event, e)
        if any(isinstance(e, RateLimitError) for e in errors.values()):
            break
    log.info("Milli maç kadroları: %d çekildi, %d sonraki çalıştırmaya kaldı.", fetched, len(todo) - fetched)


def fetch_call_ups(number: int) -> list[int]:
    """Son açıklanan kadro; hiçbir turnuvada yoksa boş."""
    for slug in config.NATIONAL_ROSTERS:
        try:
            data = get_json(config.ESPN_BASE_URL.format(slug=slug) + f"/teams/{number}/roster")
            ids = [int(a["id"]) for a in data["athletes"]]
        except RateLimitError:
            raise
        except (SourceError, KeyError, TypeError, ValueError):  # takım o turnuvada yoksa HTTP 404 gelir
            continue
        if CALL_UP_RANGE[0] <= len(ids) <= CALL_UP_RANGE[1]:
            return ids
    return []


def update_call_ups(numbers: list[int]) -> None:
    results, errors = get_many(numbers, fetch_call_ups)
    old = load_call_ups()
    fresh = {n: ids for n, ids in results.items() if ids}
    rows = [(n, p) for n, ids in fresh.items() for p in ids]
    kept = old[~old["espn_id"].isin(fresh)]
    out = pd.concat([x for x in (kept, pd.DataFrame(rows, columns=SQUAD_COLUMNS)) if len(x)] or [old])
    write_csv_atomic(out.sort_values(SQUAD_COLUMNS), config.NATIONAL_DIR / "squads.csv")
    log.info("Milli kadrolar: %d takım yenilendi, %d takımda kadro yok ya da alınamadı.", len(fresh),
             len(numbers) - len(fresh))


def main(argv: list[str] | None = None) -> int:
    argparse.ArgumentParser(description=__doc__).parse_args(argv)
    update_matches(date.today())
    matches = load_national_matches()
    if matches.empty:
        return 1
    update_national_lineups(matches)
    update_call_ups([int(n) for n in rank_teams(matches)["espn_id"].head(config.NATIONAL_TOP)])
    return 0


if __name__ == "__main__":
    setup_logging()
    sys.exit(main())
