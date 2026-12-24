"""Çıktıları docs/DATA_CONTRACT.md'ye göre denetler. Şemalar doğrudan o belgeden okunur."""
from __future__ import annotations

import json
import re

from jsonschema import Draft202012Validator

import config

SCHEMAS = {"meta", "search_index", "uefa_rankings", "league", "teams", "players", "fixtures"}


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


def check_outputs(files: dict[str, list | dict]) -> None:
    """Şemalar ile kontratın 7. bölümündeki dosyalar arası kurallar."""
    schemas = {k: Draft202012Validator(v) for k, v in load_schemas().items()}
    errors = []
    for name, data in files.items():
        schema = schemas["league" if name.startswith("leagues/") else name]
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
        seen |= ids | {p["id"] for p in data["players"]}
    if {r["id"] for r in index} != seen:
        errors.append("search_index lig dosyalarıyla aynı kayıtları içermiyor")
    meta = files["meta"]
    counts = {k: sum(r["type"] == k for r in index) for k in ("team", "player")}
    if (meta["total_teams"], meta["total_players"]) != (counts["team"], counts["player"]):
        errors.append("meta sayıları search_index ile farklı")

    league_of = {t["id"]: t["league"] for t in files["teams"]}
    errors += _duplicates("teams", files["teams"]) + _duplicates("players", files["players"])
    errors += [f"players {p['id']}: bilinmeyen takım" for p in files["players"] if p["team_id"] not in league_of]
    for code in set(league_of.values()):
        own = [t for t in files["teams"] if t["league"] == code]
        errors += _check_table(f"teams.json {code}", config.LEAGUES[code], own,
                               [f for f in files["fixtures"] if f["league"] == code], {t["id"] for t in own})
    if errors:
        raise ContractError("; ".join(errors[:10]))
