"""ESPN'den maç, maç kadrosu ve takım kadrosu okur; ortak tablo biçimine çevirir."""
from __future__ import annotations

import re

import pandas as pd

import config
from common import SourceError, get_json
from teams import TeamRegistry

MATCH_COLUMNS = ["event_id", "season", "competition", "stage", "date", "home_team_id", "away_team_id",
                 "status", "home_goals", "away_goals", "neutral", "extra_time", "awarded", "advances"]
LINEUP_COLUMNS = ["event_id", "team_id", "player_id", "formation", "place", "minutes", "goals", "assists"]
INCIDENT_COLUMNS = ["event_id", "player_id", "red_cards", "own_goals", "yellow_cards"]
PLAYER_COLUMNS = ["player_id", "name", "birth_date", "group", "nationality"]
SQUAD_COLUMNS = ["team_id", "player_id"]
NOT_PLAYED = ("POSTPONED", "CANCELED", "CANCELLED", "ABANDONED", "SUSPENDED", "FORFEIT")
GROUPS = {"G": "GK", "D": "DEF", "M": "MID", "F": "FWD"}


def _url(competition: str, path: str) -> str:
    slug = config.COMPETITIONS[competition].espn_slug
    return config.ESPN_BASE_URL.format(slug=slug) + path


# --- Maçlar ------------------------------------------------------------------

def shootout_winner(sides: dict[str, dict]) -> str | None:
    """İki maçlı turda "advance" doludur; tek maçlık finalde yalnızca "winner" gelir."""
    key = "advance" if any(c.get("advance") is not None for c in sides.values()) else "winner"
    return next((s for s in ("home", "away") if sides[s].get(key)), None)


def parse_events(events: list[dict], competition: str, season: int, registry: TeamRegistry) -> pd.DataFrame:
    rows = []
    for ev in events:
        if ev["season"]["year"] != season:
            continue
        game = ev["competitions"][0]
        sides = {c["homeAway"]: c for c in game["competitors"]}
        home, away = (registry.add(int(sides[s]["team"]["id"]), sides[s]["team"]["displayName"])
                      for s in ("home", "away"))
        status = ev["status"]["type"]
        dead = any(w in status["name"] for w in NOT_PLAYED)
        if dead and status["name"] != "STATUS_POSTPONED" and season != config.CURRENT_SEASON:
            continue  # geçmiş sezonda oynanmadan kapanmış maç
        finished = bool(status["completed"]) and not dead
        stage = ev["season"].get("slug", "")
        rows.append({
            "event_id": int(ev["id"]), "season": season, "competition": competition,
            # Lig aşamasının adı her yıl değişiyor; yalnızca play-off maçları ayrı tutulur.
            "stage": stage if competition in config.CUPS or "playoff" in stage else "regular",
            "date": pd.Timestamp(ev["date"]).strftime("%Y-%m-%dT%H:%M:%SZ"),
            "home_team_id": home, "away_team_id": away,
            "status": "FINISHED" if finished else "SCHEDULED",
            "home_goals": int(sides["home"]["score"]) if finished else None,
            "away_goals": int(sides["away"]["score"]) if finished else None,
            "neutral": bool(game.get("neutralSite")) or stage == "final",
            "extra_time": any(w in status["name"] for w in ("AET", "PEN")),
            "awarded": False,
            # Penaltılarla biten maçta turu geçen taraf; skor yalnızca 120 dakikayı gösterir.
            "advances": shootout_winner(sides) if "PEN" in status["name"] else None,
        })
    df = pd.DataFrame(rows, columns=MATCH_COLUMNS).astype({"home_goals": "Int64", "away_goals": "Int64"})
    return df.drop_duplicates("event_id", keep="last").sort_values(["date", "event_id"]).reset_index(drop=True)


def fetch_matches(competition: str, season: int, registry: TeamRegistry) -> pd.DataFrame:
    """Bir yarışmanın bir sezonu. ESPN tarih aralığı kabul etmiyor, takvim yılı kabul ediyor."""
    events: list[dict] = []
    for year in (season, season + 1):
        events += get_json(_url(competition, "/scoreboard"), {"dates": year, "limit": 1000}).get("events", [])
    try:
        return parse_events(events, competition, season, registry)
    except (KeyError, IndexError, TypeError, ValueError) as e:
        raise SourceError(f"{competition} {season}: ESPN fikstür biçimi beklenenden farklı ({e!r})") from e


# --- Maç kadroları -----------------------------------------------------------

def _minute(play: dict) -> int:
    """"45'+2'" -> 45: uzatma dakikaları süreye eklenmez."""
    found = re.match(r"\d+", play.get("clock", {}).get("displayValue", ""))
    return int(found.group()) if found else 0


def parse_lineups(summary: dict, event_id: int, length: int, registry: TeamRegistry) -> tuple[list, dict, list]:
    """Oynayan oyuncuların satırları, {oyuncu: ad} ve kart / kendi kalesine gol satırları.
    Kadro yayımlanmamışsa üçü de boştur."""
    rows, names, incidents = [], {}, []
    for side in summary.get("rosters") or []:
        team = registry.add(int(side["team"]["id"]), side["team"]["displayName"])
        for p in side.get("roster") or []:
            if not p.get("athlete", {}).get("id") or not (p["starter"] or p["subbedIn"]):
                continue
            plays = p.get("plays") or []
            subs = [_minute(x) for x in plays if x.get("substitution")]
            reds = [_minute(x) for x in plays if x.get("redCard")]
            start = 0 if p["starter"] else min(subs, default=length - 15)
            end = length
            if p["subbedOut"]:
                end = max(subs, default=length - 20)
            if reds:
                end = min(end, *reds)
            stats = {s["name"]: s.get("value") or 0 for s in p.get("stats") or []}
            pid = int(p["athlete"]["id"])
            names[pid] = p["athlete"]["displayName"]
            rows.append((event_id, team, pid, side.get("formation") or "",
                         int(p.get("formationPlace") or 0) if p["starter"] else 0,
                         min(length, max(1, end - start)),
                         int(stats.get("totalGoals", 0)), int(stats.get("goalAssists", 0))))
            own_goals, yellows = int(stats.get("ownGoals", 0)), int(stats.get("yellowCards", 0))
            if reds or own_goals or yellows:
                incidents.append((event_id, pid, len(reds), own_goals, yellows))
    return rows, names, incidents


def fetch_lineups(competition: str, event_id: int, extra_time: bool,
                  registry: TeamRegistry) -> tuple[list, dict, list]:
    summary = get_json(_url(competition, "/summary"), {"event": event_id})
    try:
        return parse_lineups(summary, event_id, 120 if extra_time else 90, registry)
    except (KeyError, TypeError, ValueError) as e:
        raise SourceError(f"{competition} {event_id}: ESPN maç kadrosu biçimi beklenenden farklı ({e!r})") from e


# --- Takım kadroları ---------------------------------------------------------

def fetch_squad(competition: str, espn_id: int) -> list[tuple]:
    """(oyuncu, ad, doğum tarihi, mevki grubu, uyruk)"""
    data = get_json(_url(competition, f"/teams/{espn_id}/roster"))
    try:
        return [(int(a["id"]), a["displayName"], (a.get("dateOfBirth") or "")[:10] or None,
                 GROUPS.get((a.get("position") or {}).get("abbreviation")), a.get("citizenship"))
                for a in data["athletes"]]
    except (KeyError, TypeError, ValueError) as e:
        raise SourceError(f"{competition} takım {espn_id}: ESPN kadro biçimi beklenenden farklı ({e!r})") from e
