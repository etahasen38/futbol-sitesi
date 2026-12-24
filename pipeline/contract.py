"""Çıktıları docs/DATA_CONTRACT.md'ye göre denetler. Şemalar doğrudan o belgeden okunur."""
from __future__ import annotations

import json
import re

from jsonschema import Draft202012Validator

import config


class ContractError(Exception):
    pass


def load_schemas() -> dict[str, dict]:
    text = config.CONTRACT_MD.read_text(encoding="utf-8")
    blocks = re.findall(r"```json schema=(\w+)\n(.*?)```", text, re.S)
    schemas = {name: json.loads(body) for name, body in blocks}
    if set(schemas) != {"teams", "players", "fixtures"}:
        raise ContractError(f"DATA_CONTRACT.md içinde beklenen şemalar yok: {sorted(schemas)}")
    return schemas


def check_outputs(teams: list[dict], players: list[dict], fixtures: list[dict]) -> None:
    """Kontratın 1. bölümündeki tekillik ve 5. bölümündeki dosyalar arası kurallar dahil."""
    errors = []
    data = {"teams": teams, "players": players, "fixtures": fixtures}
    for name, schema in load_schemas().items():
        for e in list(Draft202012Validator(schema).iter_errors(data[name]))[:5]:
            errors.append(f"{name}.json {e.json_path}: {e.message}")
        if len({r["id"] for r in data[name]}) != len(data[name]):
            errors.append(f"{name}.json: yinelenen id")
    if errors:
        raise ContractError("; ".join(errors))

    league = {t["id"]: t["league"] for t in teams}
    errors += [f"oyuncu {p['id']}: bilinmeyen takım {p['team_id']}" for p in players if p["team_id"] not in league]
    played = dict.fromkeys(league, 0)
    for f in fixtures:
        home, away = f["home_team_id"], f["away_team_id"]
        if home == away or not league.get(home) == league.get(away) == f["league"]:
            errors.append(f"maç {f['id']}: takım ya da lig tutarsız")
        elif f["status"] == "FINISHED":
            played[home] += 1
            played[away] += 1
    errors += [f"{t['id']}: played {t['played']}, fikstürde {played[t['id']]}"
               for t in teams if t["played"] != played[t["id"]]]
    errors += [f"{t['id']}: title_prob > top4_prob" for t in teams if t["title_prob"] > t["top4_prob"]]
    for lg in config.LEAGUES.values():
        own = [t for t in teams if t["league"] == lg.contract_code]
        for field, total in (("title_prob", 1), ("top4_prob", 4), ("relegation_prob", lg.relegation_slots)):
            if abs(sum(t[field] for t in own) - total) > 0.01:
                errors.append(f"{lg.contract_code}: {field} toplamı {total} değil")
    if len({t["last_updated"] for t in teams}) > 1:
        errors.append("last_updated takımlar arasında farklı")
    if errors:
        raise ContractError("; ".join(errors[:10]))
