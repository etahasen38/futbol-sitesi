"""Hesaplanan tabloları web'in okuduğu JSON yapısına çevirir ve yazar.

Yeni dosyalar: meta.json, search_index.json, uefa_rankings.json, uefa_tournaments.json, national_teams.json,
explore.json, season_movers.json, leagues/{lig}.json, weekly/{lig}.json, matches/{yarışma}.json
Eski dosyalar: teams.json, players.json, fixtures.json (bugünkü web arayüzü için, LEGACY_LEAGUES)
"""
from __future__ import annotations

import json
import logging
import os

import pandas as pd

import config
from player_engine import slot_position
from strength import positional_strength
from uefa import tournament_ratings

log = logging.getLogger("pipeline.outputs")

STANDING_FIELDS = {"position": None, "team_id": "text", "played": None, "won": None, "drawn": None, "lost": None,
                   "goals_for": None, "goals_against": None, "goal_difference": None, "points": None,
                   "expected_points": 1, "title_prob": 4, "top4_prob": 4, "relegation_prob": 4}
TEAM_FIELDS = {"elo": 1, "elo_delta_7d": 1, "attack_rating": 3, "defense_rating": 3,
               "total_market_value_eur": None, "avg_age": 1, "squad_size": None}
PLAYER_FIELDS = {"age": None, "minutes_season": None, "goals_season": None, "assists_season": None,
                 "minutes_uefa": None, "player_elo": 1, "effective_elo": 1, "elo_delta_7d": 1, "impact_elo": 1, "attack_impact_elo": 1,
                 "defense_impact_elo": 1, "impact_weight": 4, "market_value_eur": None, "value_delta_7d": None}
UEFA_FIELDS = {**{k: v for k, v in STANDING_FIELDS.items() if k not in ("title_prob", "top4_prob", "relegation_prob")},
               "top8_prob": 4, "playoff_prob": 4, "eliminated_prob": 4, "final_prob": 4, "title_prob": 4}
FIXTURE_FIELDS = {"id": "text", "date": "text", "home_team_id": "text", "away_team_id": "text", "status": "text",
                  "home_goals": None, "away_goals": None}

# Maç öncesi Elo'lar ve maçın ev sahibine getirdiği değişim (deplasmanınki eksisidir)
ELO_FIELDS = {"home_elo": 1, "away_elo": 1, "elo_change": 1}


def number(value, digits: int | None = None):
    """JSON sayısı: eksik değer null, digits=None ise tam sayı."""
    if pd.isna(value):
        return None
    return int(value) if digits is None else round(float(value), digits) + 0.0  # -0.0 yazılmaz


def pick(row: dict, fields: dict) -> dict:
    return {k: row[k] if d == "text" else number(row[k], d) for k, d in fields.items()}


def player_id(pid: int) -> str:
    return f"espn-{pid}"


def fixture_ids(matches: pd.DataFrame) -> pd.Series:
    """Tarih içermez, böylece ertelenen maçın kimliği değişmez. Aynı sahadaki ikinci maç "-2" alır."""
    order = matches.sort_values("event_id", key=abs)
    nth = order.groupby(["competition", "home_team_id", "away_team_id"]).cumcount()
    base = (order["competition"].str.lower() + "-" + order["season"].astype(str) + "-"
            + order["home_team_id"] + "-" + order["away_team_id"])
    return base.where(nth == 0, base + "-" + (nth + 1).astype(str)).reindex(matches.index)


def with_elo(fixtures: pd.DataFrame, games: pd.DataFrame) -> pd.DataFrame:
    """`games`: EloRun.games. Oynanmamış ve hükmen maçlarda Elo alanları boş kalır."""
    return fixtures.join(games.set_index("event_id")[list(ELO_FIELDS)], on="event_id")


def team_totals(players: pd.DataFrame) -> pd.DataFrame:
    g = players.groupby("team_id")
    return pd.DataFrame({"total_market_value_eur": g["market_value_eur"].sum(), "avg_age": g["age"].mean(),
                         "squad_size": g.size()})


def league_file(league: config.League, teams: pd.DataFrame, fixtures: pd.DataFrame, players: pd.DataFrame,
                charts: dict, team_histories: dict, histories: dict, recent: dict, stats: dict, name_of, current_round: int, stamp: str) -> dict:
    return {
        "id": league.contract_code, "name": league.name, "country": league.country,
        "season": config.CURRENT_SEASON, "last_updated": stamp, "current_round": current_round,
        "standings": [pick(t, STANDING_FIELDS) for t in teams.sort_values("position").to_dict("records")],
        "teams": [{"id": t["team_id"], "name": name_of(t["team_id"]), **pick(t, TEAM_FIELDS),
                   "positional_strength": positional_strength(charts[t["team_id"]]),
                   "depth_chart": depth_chart(charts[t["team_id"]]), "elo_history": team_histories[t["team_id"]]}
                  for t in teams.sort_values("elo", ascending=False).to_dict("records")],
        "fixtures": [pick(f, FIXTURE_FIELDS | ELO_FIELDS | {"round": None}) for f in fixtures.sort_values(["date", "id"]).to_dict("records")],
        "players": [{"id": player_id(p["player_id"]), "name": p["name"], "team_id": p["team_id"],
                     "primary_position": p["primary"], "secondary_positions": list(p["secondary"]),
                     "position_estimated": bool(p["position_estimated"]),
                     "is_external_uefa": bool(p["is_external_uefa"]), "nationality": p["country"], **pick(p, PLAYER_FIELDS),
                     "season_stats": stats[p["player_id"]],
                     "history": histories.get(p["player_id"], []), "recent_matches": recent.get(p["player_id"], [])}
                    for p in players.sort_values(["market_value_eur", "player_id"],
                                                 ascending=[False, True]).to_dict("records")]}


def depth_chart(chart: dict) -> dict:
    def rows(entries):
        return [{"id": player_id(pid), "elo": elo} for pid, elo in entries]
    return {**chart, "positions": {k: {"slots": c["slots"], "starters": rows(c["starters"]), "reserves": rows(c["reserves"])}
                                   for k, c in chart["positions"].items()}}


def uefa_tournament(cup: config.Cup, table: pd.DataFrame, games: pd.DataFrame, elo: dict, league_of: dict, charts: dict,
                    name_of) -> dict:
    """On lig dışındaki takımda `league` ve `positional_strength` null olur: oyuncu verisi yoktur."""
    ratings = tournament_ratings({t: elo[t] for t in table["team_id"]})
    goals = dict(zip(("home", "away"), config.UEFA_GOALS[cup.code]))
    games = games.assign(advances=games["advances"].where(games["advances"].notna(), None))
    return {
        "id": cup.code, "name": cup.name, "goal_averages": goals,
        "league_phase_complete": bool((games.loc[games["stage"] == config.UEFA_LEAGUE_STAGE, "status"] == "FINISHED").all()),
        "standings": [pick(t, UEFA_FIELDS) for t in table.to_dict("records")],
        "teams": [{"id": t, "name": name_of(t), "league": league_of.get(t), "elo": round(elo[t], 1),
                   "attack_rating": round(ratings[t][0], 4), "defense_rating": round(ratings[t][1], 4),
                   "positional_strength": positional_strength(charts[t]) if t in charts else None}
                  for t in sorted(table["team_id"], key=lambda t: -elo[t])],
        "fixtures": [{**pick(f, FIXTURE_FIELDS | ELO_FIELDS), "stage": f["stage"], "extra_time": bool(f["extra_time"]),
                      "advances": f["advances"]} for f in games.to_dict("records")]}


def uefa_qualifiers(games: pd.DataFrame, elo: dict[str, float], league_of: dict, name_of) -> list[dict]:
    """On ligden en az bir takımın oynadığı elemeler. Oynanmamış maçta Elo'lar bugünkü değerlerdir."""
    games = games[games["home_team_id"].isin(league_of) | games["away_team_id"].isin(league_of)]
    out = []
    for f in games.sort_values(["date", "id"]).to_dict("records"):
        if f["status"] == "SCHEDULED":
            f |= {f"{s}_elo": elo.get(f[f"{s}_team_id"]) for s in ("home", "away")}
        out.append({**pick(f, FIXTURE_FIELDS | ELO_FIELDS), "competition": f["competition"],
                    "home_name": name_of(f["home_team_id"]), "away_name": name_of(f["away_team_id"]),
                    "extra_time": bool(f["extra_time"]), "advances": f["advances"] if isinstance(f["advances"], str) else None})
    return out


def match_players(fixtures: pd.DataFrame, lineups: pd.DataFrame, names: dict[int, str], changes: dict, stamp: str) -> dict:
    """Oynanmış maçlarda süre alanlar; önce ilk 11, sonra girenler. Satırlar yer kazanmak için dizidir.

    `changes`: {(maç, oyuncu): (Elo değişimi, değer değişimi)}"""
    rows: dict[tuple[int, str], list[list]] = {}
    lineups = lineups[lineups["event_id"].isin(fixtures["event_id"])]
    order = lineups.assign(sub=lineups["place"] == 0).sort_values(
        ["event_id", "team_id", "sub", "place", "minutes", "player_id"], ascending=[True, True, True, True, False, True])
    for p in order.itertuples():
        rows.setdefault((p.event_id, p.team_id), []).append(
            [player_id(p.player_id), names[p.player_id], slot_position(p.formation, p.place), p.minutes, p.goals, p.assists,
             p.own_goals, p.yellow_cards, p.red_cards, *changes.get((p.event_id, p.player_id), (None, None))])
    done = fixtures[fixtures["event_id"].isin(lineups["event_id"])].sort_values(["date", "id"])
    return {"last_updated": stamp, "matches": [
        {"id": f.id, **{s: rows.get((f.event_id, getattr(f, f"{s}_team_id")), []) for s in ("home", "away")}}
        for f in done.itertuples()]}


def match_changes(changes: pd.DataFrame) -> dict[tuple[int, int], tuple[float | None, float | None]]:
    """PlayerModel.season_changes() satırlarından {(maç, oyuncu): (Elo değişimi, milyon euro değer değişimi)}."""
    club = changes[changes["event_id"] >= 0]
    return {(e, p): (number(elo, 1), number(value / 1e6, 3))
            for e, p, elo, value in zip(club["event_id"], club["player_id"], club["elo_delta"], club["value_delta"])}


def search_index(teams: pd.DataFrame, players: pd.DataFrame, name_of) -> list[dict]:
    rows = [{"id": t["team_id"], "name": name_of(t["team_id"]), "type": "team", "team": None, "league": t["league"],
             "position": None, "elo": round(t["elo"]), "market_value_eur": int(t["total_market_value_eur"])}
            for t in teams.sort_values("elo", ascending=False).to_dict("records")]
    rows += [{"id": player_id(p["player_id"]), "name": p["name"], "type": "player", "team": p["team_id"],
              "league": p["league"], "position": p["primary"], "elo": round(p["player_elo"]),
              "market_value_eur": int(p["market_value_eur"])}
             for p in players.sort_values(["market_value_eur", "player_id"],
                                          ascending=[False, True]).to_dict("records")]
    return rows


def explore(teams: pd.DataFrame, players: pd.DataFrame, charts: dict, stats: dict, stamp: str) -> dict:
    """Liste filtrelerinin search_index.json'da bulunmayan alanları."""
    team_rows = []
    for t in teams.sort_values("elo", ascending=False).to_dict("records"):
        strength = positional_strength(charts[t["team_id"]])
        team_rows.append({"id": t["team_id"], **pick(t, {k: TEAM_FIELDS[k] for k in ("elo_delta_7d", "avg_age")}),
                          "lines": strength["lines"],
                          "positions": {k: p["score"] if p["slots"] else None for k, p in strength["positions"].items()}})
    return {
        "last_updated": stamp, "teams": team_rows,
        "players": [{"id": player_id(p["player_id"]), "secondary_positions": list(p["secondary"]),
                     "position_estimated": bool(p["position_estimated"]), "nationality": p["country"],
                     **pick(p, {k: PLAYER_FIELDS[k] for k in ("age", "elo_delta_7d", "impact_elo")}),
                     "minutes": stats[p["player_id"]]["minutes"], "ga_per_90": stats[p["player_id"]]["ga_per_90"]}
                    for p in players.sort_values(["market_value_eur", "player_id"],
                                                 ascending=[False, True]).to_dict("records")]}


def uefa_rankings(teams: pd.DataFrame, players: pd.DataFrame, name_of, stamp: str) -> dict:
    top_teams = teams.nlargest(config.UEFA_TOP, "elo").to_dict("records")
    unproven = players["is_external_uefa"] & (
        players["minutes_season"] + players["minutes_uefa"] < config.EXTERNAL_MIN_MINUTES)
    top_players = players[~unproven].nlargest(config.UEFA_TOP, "player_elo").to_dict("records")
    return {
        "last_updated": stamp,
        "teams": [{"rank": i, "id": t["team_id"], "name": name_of(t["team_id"]), "league": t["league"],
                   **pick(t, TEAM_FIELDS)} for i, t in enumerate(top_teams, 1)],
        "players": [{"rank": i, "id": player_id(p["player_id"]), "name": p["name"], "team_id": p["team_id"],
                     "team": name_of(p["team_id"]), "league": p["league"], "primary_position": p["primary"],
                     **pick(p, {k: PLAYER_FIELDS[k] for k in ("age", "player_elo", "elo_delta_7d", "impact_elo",
                                                              "market_value_eur")})}
                    for i, p in enumerate(top_players, 1)]}


def meta_file(teams: pd.DataFrame, players: pd.DataFrame, matches: int, stamp: str) -> dict:
    leagues = []
    for code, lg in config.LEAGUES.items():
        t, p = teams[teams["league"] == code], players[players["league"] == code]
        leagues.append({"id": code, "name": lg.name, "country": lg.country, "file": f"leagues/{code}.json",
                        "team_count": len(t), "player_count": len(p), "avg_elo": round(float(t["elo"].mean()), 1),
                        "total_market_value_eur": int(p["market_value_eur"].sum())})
    leagues.sort(key=lambda x: -x["avg_elo"])
    return {"schema_version": "3.4", "last_updated": stamp, "season": config.CURRENT_SEASON,
            "first_season": config.HISTORY_SEASONS[0], "leagues": leagues,
            "uefa_competitions": [{"id": c.code, "name": c.name, "k_factor": c.k_factor}
                                  for c in config.CUPS.values() if not c.qualifier],
            "total_teams": len(teams), "total_players": len(players), "total_matches": matches}


def legacy_files(teams: pd.DataFrame, players: pd.DataFrame, fixtures: pd.DataFrame, name_of,
                 stamp: str) -> dict[str, list]:
    """Bugünkü arayüzün üç dosyası: 1.3 sürümü şema, yalnızca LEGACY_LEAGUES, dört mevki grubu."""
    t, p = (x[x["league"].isin(config.LEGACY_LEAGUES)] for x in (teams, players))
    f = fixtures[fixtures["competition"].isin(config.LEGACY_LEAGUES)].rename(columns={"competition": "league"})
    team_fields = {**{k: TEAM_FIELDS[k] for k in ("elo", "elo_delta_7d", "attack_rating", "defense_rating")},
                   **{k: STANDING_FIELDS[k] for k in ("played", "points", "expected_points", "title_prob",
                                                      "top4_prob", "relegation_prob")}}
    player_fields = {k: PLAYER_FIELDS[k] for k in ("age", "minutes_season", "player_elo", "elo_delta_7d", "impact_elo",
                                                   "market_value_eur", "value_delta_7d")}
    return {
        "teams": [{"id": r["team_id"], "name": name_of(r["team_id"]), "league": r["league"], **pick(r, team_fields),
                   "last_updated": stamp}
                  for r in t.sort_values(["league", "elo"], ascending=[True, False]).to_dict("records")],
        "players": [{"id": player_id(r["player_id"]), "name": r["name"], "team_id": r["team_id"],
                     "position": config.POSITION_GROUP[r["primary"]], **pick(r, player_fields)}
                    for r in p.sort_values(["market_value_eur", "player_id"],
                                           ascending=[False, True]).to_dict("records")],
        "fixtures": [{"id": r["id"], "league": r["league"], **pick(r, FIXTURE_FIELDS)}
                     for r in f.sort_values(["date", "id"]).to_dict("records")]}


def to_text(data) -> str:
    """Boşluksuz ama satırlı: dizilerin her kaydı ayrı satırdadır, git yalnızca değişen kayıtları saklar."""
    def compact(x) -> str:
        return json.dumps(x, ensure_ascii=False, allow_nan=False, separators=(",", ":"))

    def rows(x: list) -> str:
        return "[\n" + ",\n".join(map(compact, x)) + "\n]" if x else "[]"

    if isinstance(data, list):
        return rows(data) + "\n"
    return "{\n" + ",\n".join(f"{compact(k)}:{rows(v) if isinstance(v, list) else compact(v)}"
                              for k, v in data.items()) + "\n}\n"


def write_files(files: dict[str, list | dict]) -> None:
    """Önce hepsini geçici dosyaya yazar, sonra yerlerine koyar: yarım güncelleme kalmaz."""
    paths = {}
    for name, data in files.items():
        path = config.OUTPUT_DIR / f"{name}.json"
        path.parent.mkdir(parents=True, exist_ok=True)
        tmp = path.with_name(path.name + ".tmp")
        tmp.write_text(to_text(data), encoding="utf-8")
        paths[path] = tmp
    for path, tmp in paths.items():
        os.replace(tmp, path)
    log.info("%d JSON dosyası yazıldı, toplam %.1f MB.", len(paths), sum(p.stat().st_size for p in paths) / 1e6)
