"""Çıktıları docs/DATA_CONTRACT.md'ye göre denetler. Şemalar doğrudan o belgeden okunur."""
from __future__ import annotations

import json
import re

from jsonschema import Draft202012Validator

import config

SCHEMAS = {"meta", "search_index", "explore", "uefa_rankings", "uefa_tournaments", "national_teams", "league", "weekly", "season_movers", "match_players", "teams", "players", "fixtures"}


class ContractError(Exception):
    pass


def load_schemas() -> dict[str, dict]:
    text = config.CONTRACT_MD.read_text(encoding="utf-8")
    schemas = {name: json.loads(body) for name, body in re.findall(r"```json schema=(\w+)\n(.*?)```", text, re.S)}
    if set(schemas) != SCHEMAS:
        raise ContractError(f"DATA_CONTRACT.md içinde beklenen şemalar yok: {sorted(schemas)}")
    return schemas


def _duplicates(name: str, rows: list[dict]) -> list[str]:
    return [f"{name}: yinelenen id"] if len({r["id"] for r in rows}) != len(rows) else []


def _check_table(name: str, league: config.League, table: list[dict], fixtures: list[dict], ids: set[str]) -> list[str]:
    """Puan durumu, fikstür ve olasılıkların tutarlılığı. `table`: played ve olasılık alanları, id anahtarı."""
    errors = _duplicates(f"{name} fikstür", fixtures)
    played = dict.fromkeys(ids, 0)
    for f in fixtures:
        home, away = f["home_team_id"], f["away_team_id"]
        if home == away or home not in ids or away not in ids:
            errors.append(f"{name} maç {f['id']}: takım tutarsız")
        elif f["status"] == "FINISHED":
            played[home] += 1
            played[away] += 1
    errors += [f"{name} {k}: played {t['played']}, fikstürde {played[k]}"
               for t in table if t["played"] != played.get(k := t.get("team_id") or t["id"])]
    errors += [f"{name}: title_prob > top4_prob" for t in table if t["title_prob"] > t["top4_prob"]]
    for field, total in (("title_prob", 1), ("top4_prob", 4), ("relegation_prob", league.relegation_slots)):
        if abs(sum(t[field] for t in table) - min(total, len(table))) > 0.01:
            errors.append(f"{name}: {field} toplamı {total} değil")
    return errors


def _check_weekly(name: str, league: dict, weekly: dict, ids: set[str]) -> list[str]:
    """Haftalar fikstürle, son hafta da puan durumuyla aynı olmalı."""
    errors = []
    current, rounds = league["current_round"], weekly["rounds"]
    numbers = {f["round"] for f in league["fixtures"]}
    if current not in numbers and numbers:
        errors.append(f"{name}: güncel hafta {current} fikstürde yok")
    if [r["round"] for r in rounds] != list(range(1, current + 1))[:len(rounds)] or rounds and rounds[-1]["round"] != current:
        errors.append(f"{name}: haftalık özetler 1-{current} arası değil")
    errors += [f"{name} hafta {r['round']}: takımlar farklı" for r in rounds if {t["team_id"] for t in r["teams"]} != ids]
    if rounds:
        now = {t["team_id"]: t for t in rounds[-1]["teams"]}
        errors += [f"{name} {s['team_id']}: son hafta {k} puan durumundan farklı" for s in league["standings"]
                   for k in ("position", "played", "points", "goals_for", "goals_against", "title_prob") if s["team_id"] in now and now[s["team_id"]][k] != s[k]]
    return errors


def _check_cups(cups: list[dict]) -> list[str]:
    errors = []
    for cup in cups:
        name, table = cup["id"], cup["standings"]
        ids = {t["id"] for t in cup["teams"]}
        errors += _duplicates(f"{name} takım", cup["teams"]) + _duplicates(f"{name} fikstür", cup["fixtures"])
        if len(ids) != config.UEFA_TEAMS or {t["team_id"] for t in table} != ids:
            errors.append(f"{name}: puan durumu ile takım listesi farklı")
        played = dict.fromkeys(ids, 0)
        for f in cup["fixtures"]:
            sides = {f["home_team_id"], f["away_team_id"]}
            if len(sides) != 2 or not sides <= ids:
                errors.append(f"{name} maç {f['id']}: takım tutarsız")
            elif f["status"] == "FINISHED" and f["stage"] == config.UEFA_LEAGUE_STAGE:
                for t in sides:
                    played[t] += 1
        errors += [f"{name} {t['team_id']}: played {t['played']}" for t in table if t["played"] != played.get(t["team_id"])]
        for field, total in (("top8_prob", config.UEFA_TOP8), ("playoff_prob", config.UEFA_PLAYOFF - config.UEFA_TOP8),
                             ("eliminated_prob", config.UEFA_TEAMS - config.UEFA_PLAYOFF), ("final_prob", 2), ("title_prob", 1)):
            if abs(sum(t[field] for t in table) - total) > 0.01:
                errors.append(f"{name}: {field} toplamı {total} değil")
    return errors


def check_outputs(files: dict[str, list | dict]) -> None:
    """Şemalar ile kontratın 9. bölümündeki dosyalar arası kurallar."""
    schemas = {k: Draft202012Validator(v) for k, v in load_schemas().items()}
    errors = []
    for name, data in files.items():
        schema = schemas[{"leagues": "league", "matches": "match_players", "weekly": "weekly"}.get(name.split("/")[0], name)]
        errors += [f"{name}.json {e.json_path}: {e.message[:200]}" for e in list(schema.iter_errors(data))[:5]]
    if errors:
        raise ContractError("; ".join(errors[:10]))

    index = files["search_index"]
    errors += _duplicates("search_index", index)
    seen: set[str] = set()
    for code, league in config.LEAGUES.items():
        data = files[f"leagues/{code}"]
        ids = {t["id"] for t in data["teams"]}
        errors += _duplicates(code, data["teams"]) + _duplicates(code, data["players"])
        errors += _check_table(code, league, data["standings"], data["fixtures"], ids)
        if {s["team_id"] for s in data["standings"]} != ids:
            errors.append(f"{code}: puan durumu ile takım listesi farklı")
        errors += [f"{code} oyuncu {p['id']}: bilinmeyen takım {p['team_id']}"
                   for p in data["players"] if p["team_id"] not in ids]
        errors += [f"{code} oyuncu {p['id']}: hücum + savunma etkisi impact_elo değil" for p in data["players"]
                   if abs(p["attack_impact_elo"] + p["defense_impact_elo"] - p["impact_elo"]) > 0.051]
        errors += [f"{code} oyuncu {p['id']}: asıl mevki yan mevkilerde de var" for p in data["players"]
                   if p["primary_position"] in p["secondary_positions"]]
        errors += _check_weekly(code, data, files[f"weekly/{code}"], ids)
        seen |= ids | {p["id"] for p in data["players"]}
    movers = [("season_movers", files["season_movers"]["players"])]
    for code in config.LEAGUES:
        weekly = files[f"weekly/{code}"]
        movers += [(f"weekly/{code}", lists) for lists in (weekly["season"], *(r["players"] for r in weekly["rounds"]))]
    errors += [f"{name}: search_index'te olmayan oyuncu {p['id']}" for name, lists in movers
               for rows in lists.values() for p in rows if p["id"] not in seen]
    if {r["id"] for r in index} != seen:
        errors.append("search_index lig dosyalarıyla aynı kayıtları içermiyor")
    listed = [r["id"] for k in ("teams", "players") for r in files["explore"][k]]
    if len(listed) != len(seen) or set(listed) != seen:
        errors.append("explore ile search_index aynı kayıtları içermiyor")
    meta = files["meta"]
    counts = {k: sum(r["type"] == k for r in index) for k in ("team", "player")}
    if (meta["total_teams"], meta["total_players"]) != (counts["team"], counts["player"]):
        errors.append("meta sayıları search_index ile farklı")

    known = {f["id"] for code in config.LEAGUES for f in files[f"leagues/{code}"]["fixtures"]}
    cups = files["uefa_tournaments"]
    known |= {f["id"] for games in (*(c["fixtures"] for c in cups["tournaments"]), cups["qualifiers"]) for f in games}
    for name, data in files.items():
        if name.startswith("matches/"):
            errors += _duplicates(name, data["matches"])
            errors += [f"{name}: bilinmeyen maç {m['id']}" for m in data["matches"] if m["id"] not in known]
    errors += _duplicates("uefa_tournaments elemeler", cups["qualifiers"])
    errors += _check_cups(files["uefa_tournaments"]["tournaments"])
    listed = {p["id"] for t in files["national_teams"]["teams"] for p in t["squad"]}
    listed |= {p["id"] for code in config.LEAGUES for t in files[f"leagues/{code}"]["teams"]
               for c in t["depth_chart"]["positions"].values() for p in c["starters"] + c["reserves"]}
    if unknown := listed - {r["id"] for r in index if r["type"] == "player"}:
        errors.append(f"search_index'te olmayan oyuncular: {sorted(unknown)[:5]}")
    errors += _duplicates("national_teams", files["national_teams"]["teams"])

    league_of = {t["id"]: t["league"] for t in files["teams"]}
    errors += _duplicates("teams", files["teams"]) + _duplicates("players", files["players"])
    errors += [f"players {p['id']}: bilinmeyen takım" for p in files["players"] if p["team_id"] not in league_of]
    for code in set(league_of.values()):
        own = [t for t in files["teams"] if t["league"] == code]
        errors += _check_table(f"teams.json {code}", config.LEAGUES[code], own,
                               [f for f in files["fixtures"] if f["league"] == code], {t["id"] for t in own})
    if errors:
        raise ContractError("; ".join(errors[:10]))
