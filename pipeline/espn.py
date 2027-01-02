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
# Maç bazlı ek istatistikler; boş hücre "kaynakta yok" demektir, sıfır değildir.
INTERVENTION_COLUMNS = ["event_id", "team_id", "player_id", "interventions"]
STAT_COLUMNS = ["event_id", "player_id", "goals_for", "goals_against", "shots", "shots_on_target", "saves", "fouls", "fouled",
                "key_passes"]
SHOTS = ("shot-off-target", "shot-on-target", "shot-blocked", "shot-hit-woodwork")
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


def _spell(p: dict, length: int) -> tuple[int, int]:
    """Oyuncunun sahaya girdiği ve çıktığı dakika."""
    plays = p.get("plays") or []
    subs = [_minute(x) for x in plays if x.get("substitution")]
    reds = [_minute(x) for x in plays if x.get("redCard")]
    start = 0 if p["starter"] else min(subs, default=length - 15)
    end = max(subs, default=length - 20) if p["subbedOut"] else length
    return start, min(end, *reds) if reds else end


def parse_stats(summary: dict, event_id: int, length: int) -> list[tuple]:
    """Oynayanların STAT_COLUMNS satırları; aynı yanıttan okunur, ek istek gerekmez.

    Sahadayken atılan ve yenen goller, gol ve değişiklik dakikalarından; kilit paslar (golle bitmeyen şutun son pası)
    maç anlatımından gelir. Gol listesi skoru tutmuyorsa ya da maçın anlatımı yoksa o alanlar boş kalır."""
    sides = {int(s["team"]["id"]): [p for p in s.get("roster") or [] if p.get("athlete", {}).get("id") and (p["starter"] or p["subbedIn"])]
             for s in summary.get("rosters") or []}
    goals = [(int(e["team"]["id"]), _minute(e)) for e in summary.get("keyEvents") or []
             if e.get("scoringPlay") and not e.get("shootout") and e.get("team")]
    header = (summary.get("header") or {}).get("competitions") or [{}]
    score = {int(c["team"]["id"]): int(c.get("score") or 0) for c in header[0].get("competitors") or []}
    timed = bool(score) and all(sum(t == team for t, _ in goals) == n for team, n in score.items())

    # Anlatımda oyuncu numarası yok; ad, maçın kadrosundan eşleştirilir.
    passes: dict[str, int] = {}
    told = 0
    for line in summary.get("commentary") or []:
        play = line.get("play") or {}
        if (play.get("type") or {}).get("type") in SHOTS:
            told += 1
            if "Assisted by" in (line.get("text") or "") and len(people := play.get("participants") or []) > 1:
                name = people[1].get("athlete", {}).get("displayName")
                passes[name] = passes.get(name, 0) + 1

    values = {int(p["athlete"]["id"]): {s["name"]: int(s.get("value") or 0) for s in p.get("stats") or []}
              for players in sides.values() for p in players}
    # Kaynak istatistik tutmadığı maçta bütün alanları sıfır yazıyor.
    counted = sum(v.get("totalShots", 0) + v.get("foulsCommitted", 0) for v in values.values()) > 0
    rows = []
    for team, players in sides.items():
        for p in players:
            pid = int(p["athlete"]["id"])
            start, end = _spell(p, length)
            on = [t for t, minute in goals if start < minute <= end]
            v = values[pid]
            rows.append((event_id, pid, *((sum(t == team for t in on), sum(t != team for t in on)) if timed else ("", "")),
                         *((v.get(k, 0) for k in ("totalShots", "shotsOnTarget", "saves", "foulsCommitted", "foulsSuffered")) if counted else [""] * 5),
                         passes.get(p["athlete"]["displayName"], 0) if told else ""))
    return rows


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
            reds = [x for x in plays if x.get("redCard")]
            start, end = _spell(p, length)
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
                  registry: TeamRegistry) -> tuple[list, dict, list, list]:
    """parse_lineups'ın döndürdükleri ve parse_stats satırları"""
    summary = get_json(_url(competition, "/summary"), {"event": event_id})
    try:
        length = 120 if extra_time else 90
        return *parse_lineups(summary, event_id, length, registry), parse_stats(summary, event_id, length)
    except (KeyError, TypeError, ValueError) as e:
        raise SourceError(f"{competition} {event_id}: ESPN maç kadrosu biçimi beklenenden farklı ({e!r})") from e


# --- Savunma müdahaleleri ------------------------------------------------------

def parse_interventions(data: dict, event_id: int, team_id: str) -> list[tuple]:
    """Takımın oyuncu başına savunma müdahalesi (top kapma, pas arası, uzaklaştırma...): INTERVENTION_COLUMNS satırları.
    Kaynak o maçta saymamışsa herkes sıfırdır; o zaman tek bir boş satır döner."""
    rows = [(event_id, team_id, int(re.search(r"/athletes/(\d+)", x["athlete"]["$ref"]).group(1)), int(x["value"]))
            for c in data.get("categories") or [] if c["name"] == "defensiveInterventions" for x in c["leaders"]]
    return rows if any(r[3] for r in rows) else [(event_id, team_id, "", "")]


def fetch_interventions(competition: str, event_id: int, team_id: str, espn_team: int) -> list[tuple]:
    url = config.ESPN_LEADERS_URL.format(slug=config.COMPETITIONS[competition].espn_slug, event=event_id, team=espn_team)
    try:
        return parse_interventions(get_json(url), event_id, team_id)
    except (AttributeError, KeyError, TypeError, ValueError) as e:
        raise SourceError(f"{competition} {event_id}: ESPN müdahale biçimi beklenenden farklı ({e!r})") from e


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
