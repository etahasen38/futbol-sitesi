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
from common import RateLimitError, SourceError, get_json, get_many, setup_logging, slugify, write_csv_atomic
from national_engine import COUNTRY_NAMES, rank_teams

log = logging.getLogger("pipeline.national")

MATCH_COLUMNS = ["event_id", "competition", "date", "home_id", "away_id", "home_goals", "away_goals", "venue"]
TEAM_COLUMNS = ["espn_id", "id", "name"]
SQUAD_COLUMNS = ["espn_id", "player_id"]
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
    update_call_ups([int(n) for n in rank_teams(matches)["espn_id"].head(config.NATIONAL_TOP)])
    return 0


if __name__ == "__main__":
    setup_logging()
    sys.exit(main())
