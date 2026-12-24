"""Bütün adımları çalıştırır ve web/public/data/ altına üç JSON dosyasını yazar.

Kullanım: python pipeline/run_pipeline.py [--skip-fetch]
"""
from __future__ import annotations

import argparse
import json
import logging
import os
import sys
from datetime import datetime, timezone

import pandas as pd

import config
import fetch_daily
import fetch_history
from common import setup_logging, write_csv_atomic
from contract import ContractError, check_outputs
from player_engine import build_players, load_history, updated_history
from simulate import simulate_league
from team_elo import build_team_ratings
from teams import team_name

log = logging.getLogger("pipeline.run")

TEAM_FIELDS = {"elo": 1, "elo_delta_7d": 1, "attack_rating": 3, "defense_rating": 3, "played": None,
               "points": None, "expected_points": 1, "title_prob": 4, "top4_prob": 4, "relegation_prob": 4}
FIXTURE_FIELDS = ["id", "league", "date", "home_team_id", "away_team_id", "status", "home_goals", "away_goals"]


def number(value, digits: int | None = None):
    """JSON sayısı: eksik değer null, digits=None ise tam sayı."""
    if pd.isna(value):
        return None
    return int(value) if digits is None else round(float(value), digits)


def build_outputs(history: pd.DataFrame, fixtures: pd.DataFrame, players: pd.DataFrame,
                  player_history: pd.DataFrame, now: datetime) -> tuple[list, list, list, pd.DataFrame]:
    today = now.date()
    ratings = build_team_ratings(history, fixtures, today)
    simulated = [simulate_league(lg, fixtures[fixtures["league"] == lg.contract_code],
                                 ratings[ratings["league"] == lg.contract_code])
                 for lg in config.LEAGUES.values()]
    teams = ratings.merge(pd.concat(simulated), on="team_id")
    rated = build_players(players, teams, player_history, today)

    stamp = now.strftime("%Y-%m-%dT%H:%M:%SZ")
    team_rows = [{"id": t["team_id"], "name": team_name(t["team_id"]), "league": t["league"],
                  **{k: number(t[k], d) for k, d in TEAM_FIELDS.items()}, "last_updated": stamp}
                 for t in teams.sort_values(["league", "elo"], ascending=[True, False]).to_dict("records")]
    player_rows = [{"id": p["id"], "name": p["name"], "team_id": p["team_id"], "position": p["position"],
                    "age": number(p["age"]), "minutes_season": number(p["minutes_season"]),
                    "player_elo": number(p["player_elo"], 1), "elo_delta_7d": number(p["elo_delta_7d"], 1),
                    "impact_elo": number(p["impact_elo"], 1),
                    "market_value_eur": number(p["market_value_eur"]),
                    "value_delta_7d": number(p["value_delta_7d"])}
                   for p in rated.sort_values(["market_value_eur", "id"], ascending=[False, True]).to_dict("records")]
    fixture_rows = [{**{k: f[k] for k in FIXTURE_FIELDS[:6]},
                     "home_goals": number(f["home_goals"]), "away_goals": number(f["away_goals"])}
                    for f in fixtures.sort_values(["date", "id"]).to_dict("records")]
    return team_rows, player_rows, fixture_rows, rated


def write_outputs(**files: list) -> None:
    """Önce üçünü de geçici dosyaya yazar, sonra yerlerine koyar."""
    config.OUTPUT_DIR.mkdir(parents=True, exist_ok=True)
    for name, rows in files.items():
        (config.OUTPUT_DIR / f"{name}.json.tmp").write_text(
            json.dumps(rows, ensure_ascii=False, allow_nan=False, indent=1) + "\n", encoding="utf-8")
    for name, rows in files.items():
        path = config.OUTPUT_DIR / f"{name}.json"
        os.replace(path.with_name(path.name + ".tmp"), path)
        log.info("%s yazıldı: %d kayıt", path.name, len(rows))


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--skip-fetch", action="store_true", help="internete çıkma, pipeline/data'yı kullan")
    args = parser.parse_args(argv)

    if not args.skip_fetch:
        if fetch_history.main([]) or fetch_daily.main([]):
            log.error("Gerekli veri eksik; JSON dosyaları değiştirilmedi.")
            return 1
    try:
        history = pd.read_csv(config.HISTORY_CSV)
        fixtures = pd.read_csv(config.FIXTURES_CSV)
        players = pd.read_csv(config.PLAYERS_CSV)
    except FileNotFoundError as e:
        log.error("%s yok; önce --skip-fetch olmadan çalıştır.", e.filename)
        return 1

    now = datetime.now(timezone.utc)
    old = load_history()
    teams, player_rows, fixture_rows, rated = build_outputs(history, fixtures, players, old, now)
    try:
        check_outputs(teams, player_rows, fixture_rows)
    except ContractError as e:
        log.error("Çıktı kontrata uymuyor, JSON dosyaları değiştirilmedi: %s", e)
        return 1
    write_outputs(teams=teams, players=player_rows, fixtures=fixture_rows)
    write_csv_atomic(updated_history(old, rated, now.date()), config.PLAYER_HISTORY_CSV)
    return 0


if __name__ == "__main__":
    setup_logging()
    sys.exit(main())
