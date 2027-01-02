"""Güncel sezonun maçlarını, yeni oynanan maçların kadrolarını ve takım kadrolarını çeker.

Kullanım: python pipeline/fetch_daily.py

Cache'te olan maç kadrosu bir daha istenmez. Bir kaynak yanıt vermezse ya da bozuk veri dönerse
cache'teki son geçerli veri korunur ve durum loga yazılır.
"""
from __future__ import annotations

import argparse
import logging
import sys
from pathlib import Path

import numpy as np
import pandas as pd

import config
import espn
from common import SourceError, get_many, http_get, setup_logging, write_csv_atomic
from fetch_history import cross_check, load_matches, parse_football_data, read_matches, season_path
from teams import TeamRegistry

log = logging.getLogger("pipeline.daily")

# Kaynağın birkaç sonucu iptal etmesi olağandır; daha fazlasının kaybolması bozuk veridir.
MAX_LOST_RESULTS = 2
# Kadrosu yayımlanmayan maç bu kadar gün denenir, sonra "kadro yok" diye işaretlenir.
LINEUP_RETRY_DAYS = 7
LINEUP_BATCH = 400


# --- Güncel sezonun maçları --------------------------------------------------

def check_matches(df: pd.DataFrame, old: pd.DataFrame | None, competition: str) -> None:
    league = config.LEAGUES.get(competition)
    if league and len(df[df["stage"] == "regular"]) < league.expected_fixtures:
        raise SourceError(f"{league.expected_fixtures} maç beklenirken {len(df)} geldi")
    if old is not None:
        done, before = ((x["status"] == "FINISHED").sum() for x in (df, old))
        if done < before - MAX_LOST_RESULTS:
            raise SourceError(f"biten maç sayısı {before} iken {done} oldu")


def drop_replayed(df: pd.DataFrame, league: config.League) -> pd.DataFrame:
    """Aynı çiftin fazladan kaydı (ertelenen maçın eski kaydı) atılır: bitmiş olan, sonra en geç tarihli kalır."""
    if league.split_after:
        return df
    order = df.assign(done=df["status"] == "FINISHED").sort_values(["done", "date"])
    extra = order[order["stage"] == "regular"].duplicated(["home_team_id", "away_team_id"], keep="last")
    return df.drop(index=extra[extra].index)


def fetch_current(competition: str, registry: TeamRegistry) -> pd.DataFrame:
    season = config.CURRENT_SEASON
    df = espn.fetch_matches(competition, season, registry)
    if league := config.LEAGUES.get(competition):
        df = drop_replayed(df, league)
        url = config.FOOTBALL_DATA_URL.format(season=config.season_code(season), league=league.code)
        try:
            df = cross_check(df, parse_football_data(http_get(url).content), league, season)
        except SourceError as e:  # sezon başında dosya henüz yoktur ya da adları eşleştirecek kadar maç oynanmamıştır
            log.warning("%s: football-data karşılaştırması yapılamadı: %s", league.name, e)
    path = season_path(competition, season)
    check_matches(df, read_matches(path) if path.exists() else None, competition)
    return df


def update_matches(registry: TeamRegistry) -> list[str]:
    """Yenilenemeyen yarışmaları döndürür; onların eski dosyası yerinde kalır."""
    results, errors = get_many(list(config.COMPETITIONS), lambda c: fetch_current(c, registry))
    for competition, df in results.items():
        if len(df):
            write_csv_atomic(df, season_path(competition, config.CURRENT_SEASON))
    for competition, e in errors.items():
        log.warning("%s fikstürü alınamadı, cache korunuyor: %s", competition, e)
    log.info("Güncel sezon: %d yarışma yenilendi, %d biten maç.", len(results),
             sum((df["status"] == "FINISHED").sum() for df in results.values()))
    return list(errors)


# --- Maç kadroları -----------------------------------------------------------

def lineup_path(competition: str, date: str) -> Path:
    return config.LINEUPS_DIR / competition / f"{date[:7]}.csv"


def load_lineups() -> pd.DataFrame:
    """Maç kadroları; kart ve kendi kalesine gol sayıları da eklenir."""
    frames = [pd.read_csv(p, dtype={"formation": str}) for p in sorted(config.LINEUPS_DIR.glob("*/*.csv"))]
    counts = espn.INCIDENT_COLUMNS[2:]
    if not frames:
        return pd.DataFrame(columns=[*espn.LINEUP_COLUMNS, *counts])
    rows = pd.concat(frames)[espn.LINEUP_COLUMNS].merge(load_incidents(), on=["event_id", "player_id"], how="left")
    return rows.fillna(dict.fromkeys(counts, 0)).astype(dict.fromkeys(counts, int))


def load_stats() -> pd.DataFrame:
    """Kulüp ve milli maçların oyuncu istatistikleri. Kaynakta olmayan alan NaN'dır."""
    frames = [pd.read_csv(p) for p in sorted(config.STATS_DIR.glob("*/*.csv"))]
    if not frames:
        return pd.DataFrame(columns=espn.STAT_COLUMNS, dtype=float)
    return pd.concat(frames).drop_duplicates(["event_id", "player_id"], keep="last")


def save_stats(folder: str, rows: dict[str, list[tuple]]) -> None:
    """`rows`: {dosya adı (yıl ya da ay): STAT_COLUMNS satırları}; dosyanın sonuna eklenir."""
    for name, new in rows.items():
        path = config.STATS_DIR / folder / f"{name}.csv"
        old = [pd.read_csv(path, dtype=str, keep_default_na=False)] if path.exists() else []
        write_csv_atomic(pd.concat([*old, pd.DataFrame(new, columns=espn.STAT_COLUMNS).astype(str)]), path)


def load_incidents() -> pd.DataFrame:
    if not config.INCIDENTS_CSV.exists():
        return pd.DataFrame(columns=espn.INCIDENT_COLUMNS, dtype=int)
    return pd.read_csv(config.INCIDENTS_CSV).reindex(columns=espn.INCIDENT_COLUMNS, fill_value=0)


def save_incidents(rows: list[tuple]) -> None:
    df = pd.concat([load_incidents(), pd.DataFrame(rows, columns=espn.INCIDENT_COLUMNS)])
    df = df.drop_duplicates(["event_id", "player_id"], keep="last").sort_values(["event_id", "player_id"])
    write_csv_atomic(df, config.INCIDENTS_CSV)


def wanted_lineups(matches: pd.DataFrame, cached: set[int]) -> pd.DataFrame:
    """Kapsamdaki on ligden en az bir takımın oynadığı, kadrosu henüz çekilmemiş maçlar."""
    ours = set(zip(*[matches.loc[matches["competition"].isin(config.LEAGUES), c]
                     for c in ("season", "home_team_id")]))
    has_ours = [(s, h) in ours or (s, a) in ours
                for s, h, a in zip(matches["season"], matches["home_team_id"], matches["away_team_id"])]
    return matches[matches["season"].isin(config.LINEUP_SEASONS) & (matches["status"] == "FINISHED")
                   & ~matches["awarded"] & (matches["event_id"] > 0) & np.array(has_ours)
                   & ~matches["event_id"].isin(cached)]


def update_lineups(matches: pd.DataFrame, registry: TeamRegistry) -> tuple[int, int, dict[int, str]]:
    """(çekilen maç, kalan maç, oyuncu adları). Her partiden sonra yazılır; yarıda kesilirse baştan başlamaz.
    Kadrosu olup istatistiği eksik olan maç yalnızca istatistiği için yeniden istenir."""
    lineups = load_lineups()
    known = set(lineups["event_id"])
    published = set(lineups.loc[lineups["player_id"].notna(), "event_id"])
    todo = wanted_lineups(matches, known - (published - set(load_stats()["event_id"])))
    names: dict[int, str] = {}
    fetched = 0
    stale = (pd.Timestamp.now(tz="UTC") - pd.Timedelta(days=LINEUP_RETRY_DAYS)).strftime("%Y-%m-%dT%H:%M:%SZ")
    for i in range(0, len(todo), LINEUP_BATCH):
        batch = {m.event_id: m for m in todo.iloc[i:i + LINEUP_BATCH].itertuples()}
        results, errors = get_many(list(batch), lambda e: espn.fetch_lineups(
            batch[e].competition, e, batch[e].extra_time, registry))
        new: dict[Path, list] = {}
        incidents: list[tuple] = []
        stats: dict[str, dict[str, list]] = {}
        for event, (rows, found, bad, numbers) in results.items():
            m = batch[event]
            if not rows:
                if m.date > stale:
                    continue
                rows = [(event, "", "", "", "", "", "", "")]
            names |= found
            incidents += bad
            fetched += 1
            if numbers:
                stats.setdefault(m.competition, {}).setdefault(m.date[:7], []).extend(numbers)
            if event in known:
                continue
            new.setdefault(lineup_path(m.competition, m.date), []).extend(rows)
        if incidents:  # önce bu: kadrosu yazılmış maç bir daha istenmez
            save_incidents(incidents)
        for competition, months in stats.items():
            save_stats(competition, months)
        for path, rows in new.items():
            old = pd.read_csv(path, dtype=str, keep_default_na=False) if path.exists() else None
            df = pd.DataFrame(rows, columns=espn.LINEUP_COLUMNS).astype(str)
            write_csv_atomic(pd.concat([old, df]) if old is not None else df, path)
        log.info("Maç kadroları: %d/%d", min(i + LINEUP_BATCH, len(todo)), len(todo))
        for event, e in list(errors.items())[:3]:
            log.warning("Maç %d kadrosu alınamadı: %s", event, e)
        if any("rate limit" in str(e) for e in errors.values()):
            break
    return fetched, len(todo) - fetched, names


# --- Savunma müdahaleleri ------------------------------------------------------

def load_interventions() -> pd.DataFrame:
    frames = [pd.read_csv(p) for p in sorted(config.INTERVENTIONS_DIR.glob("*/*.csv"))]
    return pd.concat(frames) if frames else pd.DataFrame(columns=espn.INTERVENTION_COLUMNS)


def update_interventions(matches: pd.DataFrame, registry: TeamRegistry, limit: int | None = None) -> int:
    """On ligin takımlarının, kadrosu çekilmiş maçlarındaki savunma müdahalelerini tamamlar; en yeni maç önce.
    Kalan istek sayısını döndürür. Bu veri olmadan da model çalışır."""
    domestic = matches[matches["competition"].isin(config.LEAGUES)]
    members = set(zip(domestic["season"], domestic["home_team_id"]))
    lineups = load_lineups()
    pairs = set(zip(*[lineups.dropna(subset=["player_id", "team_id"])[c] for c in ("event_id", "team_id")]))
    have = load_interventions()
    have = set(zip(have["event_id"], have["team_id"]))
    number = {t: e for e, t in registry.ids.items()}
    todo = [(m.event_id, t, m.competition, m.date[:7]) for m in matches.sort_values("date", ascending=False).itertuples()
            for t in (m.home_team_id, m.away_team_id)
            if (m.event_id, t) in pairs and (m.event_id, t) not in have and (m.season, t) in members and t in number]
    jobs = todo[:config.INTERVENTION_REQUESTS if limit is None else limit]
    done = 0
    for i in range(0, len(jobs), LINEUP_BATCH):
        results, errors = get_many(jobs[i:i + LINEUP_BATCH], lambda j: espn.fetch_interventions(j[2], j[0], j[1], number[j[1]]))
        new: dict[Path, list] = {}
        for (_, _, competition, month), rows in results.items():
            new.setdefault(config.INTERVENTIONS_DIR / competition / f"{month}.csv", []).extend(rows)
        for path, rows in new.items():
            old = [pd.read_csv(path, dtype=str, keep_default_na=False)] if path.exists() else []
            write_csv_atomic(pd.concat([*old, pd.DataFrame(rows, columns=espn.INTERVENTION_COLUMNS).astype(str)]), path)
        done += len(results)
        log.info("Savunma müdahaleleri: %d/%d", min(i + LINEUP_BATCH, len(jobs)), len(jobs))
        for job, e in list(errors.items())[:3]:
            log.warning("Maç %d savunma verisi alınamadı: %s", job[0], e)
        if len(errors) > len(results):  # adres kapalı ya da sınır doldu; yarın sürer
            break
    return len(todo) - done


# --- Takım kadroları ---------------------------------------------------------

def update_squads(matches: pd.DataFrame, registry: TeamRegistry, names: dict[int, str]) -> list[str]:
    """Kadrosu yenilenemeyen takımları döndürür; onların cache'teki kadrosu korunur."""
    now = matches[(matches["season"] == config.CURRENT_SEASON) & matches["competition"].isin(config.LEAGUES)]
    league_of = dict(zip(now["home_team_id"], now["competition"]))
    numbers = {t: e for e, t in registry.ids.items()}

    def fetch(team: str) -> list[tuple]:
        rows = espn.fetch_squad(league_of[team], numbers[team])
        if len(rows) < config.MIN_PLAYERS_PER_TEAM:
            raise SourceError(f"{team}: yalnızca {len(rows)} oyuncu geldi")
        return rows

    results, errors = get_many(sorted(league_of), fetch)
    old = pd.read_csv(config.SQUADS_CSV) if config.SQUADS_CSV.exists() else pd.DataFrame(columns=espn.SQUAD_COLUMNS)
    fresh = pd.DataFrame([(t, r[0]) for t, rows in results.items() for r in rows], columns=espn.SQUAD_COLUMNS)
    kept = old[old["team_id"].isin(league_of) & ~old["team_id"].isin(results)]
    squads = pd.concat([x for x in (kept, fresh) if len(x)])
    write_csv_atomic(squads.sort_values(espn.SQUAD_COLUMNS), config.SQUADS_CSV)

    # Oyuncu kütüğü yalnızca büyür: takımdan ayrılanın adı ve doğum tarihi kaybolmaz.
    known = {}
    if config.PLAYERS_CSV.exists():
        old_players = pd.read_csv(config.PLAYERS_CSV, dtype=object).reindex(columns=espn.PLAYER_COLUMNS).fillna("")
        for r in old_players.itertuples(index=False):
            known[int(r.player_id)] = [r.name, r.birth_date, r.group, r.nationality]
    for pid, name in names.items():
        known.setdefault(pid, [name, "", "", ""])[0] = name
    for rows in results.values():
        for pid, name, *facts in rows:
            before = known.get(pid, ["", "", "", ""])
            known[pid] = [name, *(new or old for new, old in zip(facts, before[1:]))]
    write_csv_atomic(pd.DataFrame([(p, *v) for p, v in sorted(known.items())], columns=espn.PLAYER_COLUMNS),
                     config.PLAYERS_CSV)
    for team, e in errors.items():
        log.warning("%s kadrosu alınamadı, cache korunuyor: %s", team, e)
    log.info("Kadrolar: %d takım yenilendi, %d oyuncu.", len(results), len(squads))
    return list(errors)


def main(argv: list[str] | None = None) -> int:
    argparse.ArgumentParser(description=__doc__).parse_args(argv)
    registry = TeamRegistry()
    update_matches(registry)
    registry.save()
    missing = [c for c in config.LEAGUES if not season_path(c, config.CURRENT_SEASON).exists()]
    if missing:
        log.error("Güncel sezon fikstürü hiç yok: %s", ", ".join(missing))
        return 1
    matches = load_matches()
    fetched, left, names = update_lineups(matches, registry)
    log.info("%d maçın kadrosu çekildi, %d maç sonraki çalıştırmaya kaldı.", fetched, left)
    update_squads(matches, registry, names)
    if left := update_interventions(matches, registry):
        log.warning("%d takım-maçın savunma verisi sonraki çalıştırmaya kaldı.", left)
    registry.save()
    return 0


if __name__ == "__main__":
    setup_logging()
    sys.exit(main())
