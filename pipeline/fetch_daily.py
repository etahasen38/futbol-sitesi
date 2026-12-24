"""Güncel sezonun fikstürünü, sonuçlarını, kadrolarını ve oyuncu istatistiklerini çeker.

Kullanım: python pipeline/fetch_daily.py [--write-seed]

Kaynak bozulursa sıra şudur: canlı veri -> son geçerli veri -> (yalnızca kadrolar) seed.
Kadrolarda bu seçim takım takım yapılır; hangi verinin kullanıldığı loga,
players_current.csv'deki `source` sütununa ve daily_status.json'a yazılır.
"""
from __future__ import annotations

import argparse
import json
import logging
import sys
import time
from datetime import date, datetime, timezone

import pandas as pd

import config
from common import RateLimitError, SourceError, get_json, setup_logging, write_csv_atomic
from fetch_history import fetch_results
from teams import team_id

log = logging.getLogger("pipeline.daily")

FIXTURE_COLUMNS = ["id", "season", "league", "date", "home_team_id", "away_team_id",
                   "status", "home_goals", "away_goals"]
PLAYER_COLUMNS = ["id", "name", "season", "league", "team_id", "position", "birth_date", "age",
                  "minutes_season", "minutes_estimated", "goals", "assists", "source", "fetched_at"]
NOT_PLAYED = ("POSTPONED", "CANCELED", "CANCELLED", "ABANDONED", "SUSPENDED")
FPL_POSITIONS = {1: "GK", 2: "DEF", 3: "MID", 4: "FWD"}
ESPN_POSITIONS = {"G": "GK", "D": "DEF", "M": "MID", "F": "FWD"}
# Kaynağın birkaç sonucu iptal etmesi olağandır; daha fazlasının kaybolması bozuk veridir.
MAX_LOST_RESULTS = 2


def now_utc() -> str:
    return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def age_on(birth_date: str | None, today: date) -> int | None:
    if not birth_date or pd.isna(birth_date):
        return None
    born = date.fromisoformat(birth_date)
    return today.year - born.year - ((today.month, today.day) < (born.month, born.day))


def read_last_good(path, columns: list[str]) -> pd.DataFrame:
    """Son geçerli dosyanın güncel sezona ait satırları. Dosya yoksa ya da bozuksa boş tablo."""
    try:
        df = pd.read_csv(path)
        df = df.loc[df["season"] == config.CURRENT_SEASON, columns].copy()
    except FileNotFoundError:
        return pd.DataFrame(columns=columns)
    except (KeyError, ValueError, OSError) as e:
        log.warning("%s okunamadı, yok sayılıyor: %s", path.name, e)
        return pd.DataFrame(columns=columns)
    return df


# --- Fikstür -----------------------------------------------------------------

def parse_espn_events(events: list[dict], league: config.League) -> pd.DataFrame:
    rows = []
    for ev in events:
        if ev["season"]["year"] != config.CURRENT_SEASON:
            continue
        sides = {c["homeAway"]: c for c in ev["competitions"][0]["competitors"]}
        home, away = (team_id(sides[s]["team"]["displayName"]) for s in ("home", "away"))
        status = ev["status"]["type"]
        finished = bool(status["completed"]) and not any(w in status["name"] for w in NOT_PLAYED)
        rows.append({
            # Tarih içermez, böylece ertelenen maçın kimliği değişmez.
            "id": f"{league.contract_code.lower()}-{config.CURRENT_SEASON}-{home}-{away}",
            "season": config.CURRENT_SEASON,
            "league": league.contract_code,
            "date": pd.Timestamp(ev["date"]).strftime("%Y-%m-%dT%H:%M:%SZ"),
            "home_team_id": home,
            "away_team_id": away,
            "status": "FINISHED" if finished else "SCHEDULED",
            "home_goals": int(sides["home"]["score"]) if finished else None,
            "away_goals": int(sides["away"]["score"]) if finished else None,
        })
    return pd.DataFrame(rows, columns=FIXTURE_COLUMNS)


def fetch_fixtures(league: config.League) -> pd.DataFrame:
    # ESPN tarih aralığı kabul etmiyor ama takvim yılı kabul ediyor; bir sezon iki yıla yayılır.
    url = config.ESPN_BASE_URL.format(slug=league.espn_slug) + "/scoreboard"
    events: list[dict] = []
    for year in (config.CURRENT_SEASON, config.CURRENT_SEASON + 1):
        events += get_json(url, {"dates": year, "limit": 1000}).get("events", [])
    try:
        df = parse_espn_events(events, league)
    except (KeyError, IndexError, TypeError, ValueError) as e:
        raise SourceError(f"{league.name}: ESPN fikstür biçimi beklenenden farklı ({e!r})") from e
    # Yeniden oynanan maçta aynı çift iki kez gelebilir: bitmiş olanı, sonra en geç tarihliyi tut.
    return df.sort_values(["status", "date"], ascending=[False, True]).drop_duplicates("id", keep="last")


def check_fixtures(df: pd.DataFrame, last_good: pd.DataFrame, league: config.League) -> None:
    if len(df) != league.matches_per_season:
        raise SourceError(f"{league.name}: {league.matches_per_season} maç beklenirken {len(df)} geldi")
    done, done_before = ((x["status"] == "FINISHED").sum() for x in (df, last_good))
    if done < done_before - MAX_LOST_RESULTS:
        raise SourceError(f"{league.name}: biten maç sayısı {done_before} iken {done} oldu")


def apply_results(fixtures: pd.DataFrame, results: pd.DataFrame, league: config.League) -> int:
    """football-data sonuçlarını, fikstürde henüz bitmemiş görünen maçlara işler."""
    scores = {(r.home_team_id, r.away_team_id): (r.home_goals, r.away_goals)
              for r in results.itertuples()}
    filled = 0
    for row in fixtures.itertuples():
        score = scores.get((row.home_team_id, row.away_team_id))
        if score is None:
            continue
        if row.status == "SCHEDULED":
            fixtures.loc[row.Index, ["status", "home_goals", "away_goals"]] = ["FINISHED", *score]
            filled += 1
        elif (row.home_goals, row.away_goals) != score:
            log.warning("%s: %s skoru kaynaklarda farklı: ESPN %d-%d, football-data %d-%d",
                        league.name, row.id, row.home_goals, row.away_goals, *score)
    return filled


def update_fixtures(league: config.League, last_good: pd.DataFrame) -> tuple[pd.DataFrame, str]:
    try:
        df = fetch_fixtures(league)
        check_fixtures(df, last_good, league)
        source = "live"
    except SourceError as e:
        df, source = last_good.copy(), "last_good" if len(last_good) else "none"
        log.warning("%s fikstürü alınamadı: %s", league.name, e)
        if df.empty:
            log.error("%s için son geçerli fikstür de yok.", league.name)
            return df, source
        log.warning("%s: son geçerli fikstür korunuyor (%d maç).", league.name, len(df))

    df = df.reset_index(drop=True)
    df[["home_goals", "away_goals"]] = df[["home_goals", "away_goals"]].astype("Int64")
    try:
        filled = apply_results(df, fetch_results(league, config.CURRENT_SEASON), league)
        if filled:
            log.info("%s: %d sonuç football-data.co.uk'den tamamlandı.", league.name, filled)
    except SourceError as e:
        log.warning("%s: ikinci sonuç kaynağı kullanılamadı: %s", league.name, e)
    return df, source


# --- Oyuncular ---------------------------------------------------------------

def parse_fpl(data: dict) -> list[dict]:
    teams = {t["id"]: team_id(t["name"]) for t in data["teams"]}
    return [{
        "id": f"fpl-{p['code']}",
        "name": p.get("known_name") or f"{p['first_name']} {p['second_name']}",
        "team_id": teams[p["team"]],
        "position": FPL_POSITIONS[p["element_type"]],
        "birth_date": p.get("birth_date"),
        "minutes_season": int(p["minutes"]),
        "minutes_estimated": False,
        "goals": int(p["goals_scored"]),
        "assists": int(p["assists"]),
    } for p in data["elements"]
        # "u": kulüpten ayrılmış ya da kiralık gitmiş oyuncu
        if p["status"] != "u" and p["element_type"] in FPL_POSITIONS]


def parse_espn_roster(data: dict, tid: str) -> list[dict]:
    if data["season"]["year"] != config.CURRENT_SEASON:
        raise SourceError(f"{tid}: kadro {data['season']['year']} sezonuna ait")
    rows = []
    for a in data["athletes"]:
        position = ESPN_POSITIONS.get((a.get("position") or {}).get("abbreviation"))
        if position is None:
            continue
        splits = (a.get("statistics") or {}).get("splits") or {}
        stats = {s["name"]: s["value"] for c in splits.get("categories", []) for s in c["stats"]}
        subs = stats.get("subIns", 0)
        starts = stats.get("appearances", 0) - subs
        per_start = 90 if position == "GK" else config.MINUTES_PER_START
        rows.append({
            "id": f"espn-{a['id']}",
            "name": a["displayName"],
            "team_id": tid,
            "position": position,
            "birth_date": (a.get("dateOfBirth") or "")[:10] or None,
            "minutes_season": int(starts * per_start + subs * config.MINUTES_PER_SUB),
            "minutes_estimated": True,
            "goals": int(stats.get("totalGoals", 0)),
            "assists": int(stats.get("goalAssists", 0)),
        })
    return rows


def fetch_fpl_players(league: config.League) -> list[dict]:
    return parse_fpl(get_json(config.FPL_BOOTSTRAP_URL))


def fetch_espn_players(league: config.League) -> list[dict]:
    """Takım takım çeker. Bir takım bozuksa diğerleri sürer; rate limit gelirse durur."""
    base = config.ESPN_BASE_URL.format(slug=league.espn_slug) + "/teams"
    teams = [t["team"] for t in get_json(base)["sports"][0]["leagues"][0]["teams"]]
    rows: list[dict] = []
    for t in teams:
        try:
            rows += parse_espn_roster(get_json(f"{base}/{t['id']}/roster"), team_id(t["displayName"]))
        except RateLimitError as e:
            log.warning("%s: oyuncu kaynağı rate limit verdi, kalan takımlar istenmiyor: %s", league.name, e)
            break
        except (SourceError, KeyError, TypeError, ValueError) as e:
            log.warning("%s: %s kadrosu alınamadı: %r", league.name, t["displayName"], e)
        time.sleep(config.REQUEST_PAUSE)
    return rows


PLAYER_SOURCES = {"fpl": fetch_fpl_players, "espn": fetch_espn_players}


def squad_ok(squad: pd.DataFrame, played: int) -> bool:
    if len(squad) < config.MIN_PLAYERS_PER_TEAM:
        return False
    # Takım maç yapmışken herkesin dakikası sıfırsa istatistikler eksik gelmiştir.
    return played == 0 or squad["minutes_season"].sum() > 0


def load_seed() -> pd.DataFrame:
    """Depodaki yedek kadro. Gerçek bir canlı çekimin kopyasıdır (--write-seed ile yenilenir)."""
    try:
        seed = pd.read_csv(config.PLAYERS_SEED_CSV)[PLAYER_COLUMNS]
    except (OSError, KeyError, ValueError) as e:
        log.error("Seed kadro dosyası okunamadı: %s", e)
        return pd.DataFrame(columns=PLAYER_COLUMNS)
    # Eski sezonun seed'i kadro olarak işe yarar ama istatistikleri bu sezona ait değildir.
    seed.loc[seed["season"] != config.CURRENT_SEASON, ["minutes_season", "goals", "assists"]] = 0
    seed["season"] = config.CURRENT_SEASON
    seed["source"] = "seed"
    return seed


def update_players(league: config.League, fixtures: pd.DataFrame, last_good: pd.DataFrame,
                   seed: pd.DataFrame) -> tuple[pd.DataFrame, dict[str, int]]:
    try:
        rows = PLAYER_SOURCES[league.player_source](league)
    except (SourceError, KeyError, IndexError, TypeError, ValueError) as e:
        log.warning("%s oyuncuları alınamadı: %r", league.name, e)
        rows = []
    live = pd.DataFrame(rows, columns=PLAYER_COLUMNS)
    live = live.assign(season=config.CURRENT_SEASON, league=league.contract_code,
                       source="live", fetched_at=now_utc()).drop_duplicates("id", keep="last")

    finished = fixtures[fixtures["status"] == "FINISHED"]
    played = pd.concat([finished["home_team_id"], finished["away_team_id"]]).value_counts()
    teams = sorted(set(fixtures["home_team_id"])) or sorted(set(live["team_id"]) | set(seed["team_id"]))

    squads, used = [], {"live": [], "last_good": [], "seed": [], "none": []}
    for tid in teams:
        for source, table in (("live", live), ("last_good", last_good), ("seed", seed)):
            squad = table[table["team_id"] == tid]
            if squad_ok(squad, played.get(tid, 0) if source == "live" else 0):
                squads.append(squad)
                used[squad["source"].iloc[0]].append(tid)
                break
        else:
            used["none"].append(tid)

    if used["last_good"]:
        log.warning("%s: SON GEÇERLİ KADRO kullanılıyor: %s", league.name, ", ".join(used["last_good"]))
    if used["seed"]:
        dates = pd.concat([s["fetched_at"] for s in squads if s["source"].iloc[0] == "seed"])
        log.warning("%s: SEED (YEDEK) KADRO KULLANILIYOR, canlı veri değil. Seed tarihi %s. Takımlar: %s",
                    league.name, dates.min(), ", ".join(used["seed"]))
    if used["none"]:
        log.error("%s: kadrosu hiçbir kaynakta bulunamayan takımlar: %s", league.name, ", ".join(used["none"]))

    # Takımlar farklı kaynaktan geldiyse transfer olan oyuncu iki kadroda görünebilir; canlı olan kalır.
    df = pd.concat(squads) if squads else pd.DataFrame(columns=PLAYER_COLUMNS)
    priority = df["source"].map({"live": 0, "last_good": 1, "seed": 2})
    df = df.assign(_p=priority).sort_values("_p", kind="stable")
    df = df.drop_duplicates("id")
    today = date.today()
    df["age"] = pd.array([age_on(b, today) for b in df["birth_date"]], dtype="Int64")
    return df[PLAYER_COLUMNS], {k: len(v) for k, v in used.items()}


# --- Ana akış ----------------------------------------------------------------

def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--write-seed", action="store_true",
                        help="bütün kadrolar canlı geldiyse seed dosyasını yenile")
    args = parser.parse_args(argv)

    old_fixtures = read_last_good(config.FIXTURES_CSV, FIXTURE_COLUMNS)
    old_players = read_last_good(config.PLAYERS_CSV, PLAYER_COLUMNS)
    # Önceki çalıştırma seed yazdıysa etiketi seed kalır, "son geçerli veri" gibi görünmez.
    old_players["source"] = old_players["source"].replace("live", "last_good")
    all_seed = load_seed() if not args.write_seed else pd.DataFrame(columns=PLAYER_COLUMNS)

    fixtures, players, status = [], [], {}
    for lg in config.LEAGUES.values():
        def own(df: pd.DataFrame) -> pd.DataFrame:
            return df[df["league"] == lg.contract_code]

        fx, fx_source = update_fixtures(lg, own(old_fixtures))
        pl, pl_sources = update_players(lg, fx, own(old_players), own(all_seed))
        finished = int((fx["status"] == "FINISHED").sum())
        log.info("%s: %d maç (%d bitti, %d kaldı), fikstür kaynağı: %s", lg.name, len(fx),
                 finished, len(fx) - finished, fx_source)
        log.info("%s: %d oyuncu (%d doğum tarihi eksik), takım sayısına göre kaynak: %s", lg.name,
                 len(pl), pl["age"].isna().sum(), pl_sources)
        fixtures.append(fx)
        players.append(pl)
        status[lg.contract_code] = {"fixtures_source": fx_source, "fixtures": len(fx), "finished": finished,
                                    "players": len(pl), "player_teams_by_source": pl_sources}

    all_fixtures = pd.concat([f for f in fixtures if len(f)] or fixtures)
    all_players = pd.concat([p for p in players if len(p)] or players)
    if len(all_fixtures):
        write_csv_atomic(all_fixtures.sort_values(["date", "id"]), config.FIXTURES_CSV)
    if len(all_players):
        write_csv_atomic(all_players.sort_values(["league", "team_id", "id"]), config.PLAYERS_CSV)

    complete = all(s["fixtures_source"] != "none" and not s["player_teams_by_source"]["none"]
                   for s in status.values())
    all_live = complete and all(s["fixtures_source"] == "live" and
                                s["player_teams_by_source"]["live"] == lg.team_count
                                for s, lg in zip(status.values(), config.LEAGUES.values()))
    if args.write_seed:
        if all_live:
            write_csv_atomic(all_players.sort_values(["league", "team_id", "id"]), config.PLAYERS_SEED_CSV)
            log.info("Seed kadro yenilendi: %d oyuncu", len(all_players))
        else:
            log.warning("Bütün veriler canlı gelmedi, seed dosyası değiştirilmedi.")

    config.DATA_DIR.mkdir(parents=True, exist_ok=True)
    config.STATUS_JSON.write_text(json.dumps(
        {"run_at": now_utc(), "season": config.CURRENT_SEASON, "all_live": all_live, "leagues": status},
        ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    log.info("Bitti: %d maç, %d oyuncu. %s", len(all_fixtures), len(all_players),
             "Tüm veriler canlı." if all_live else "DİKKAT: yedek veri kullanıldı, yukarıdaki uyarılara bak.")
    # Yedek veriyle de olsa tablo tamamsa 0; hiçbir yerden bulunamayan veri varsa 1.
    return 0 if complete else 1


if __name__ == "__main__":
    setup_logging()
    sys.exit(main())
