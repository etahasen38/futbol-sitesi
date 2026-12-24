"""Bütün adımları çalıştırır ve web/public/data/ altına JSON dosyalarını yazar.

Kullanım: python pipeline/run_pipeline.py [--skip-fetch] [--calibrate-market]
"""
from __future__ import annotations

import argparse
import logging
import sys
from datetime import datetime, timezone

import pandas as pd

import config
import fetch_daily
import fetch_history
import outputs
from common import setup_logging
from contract import ContractError, check_outputs
from elo_engine import build_teams, month_ends, run_pool, team_history
from player_engine import PlayerModel, market_factors
from simulate import simulate_league
from teams import TeamRegistry

log = logging.getLogger("pipeline.run")


def current_fixtures(matches: pd.DataFrame) -> pd.DataFrame:
    """Güncel sezonun lig maçları; play-off'lar puan durumuna girmez."""
    f = matches[(matches["season"] == config.CURRENT_SEASON) & matches["competition"].isin(config.LEAGUES)
                & (matches["stage"] == "regular")]
    return f.assign(id=outputs.fixture_ids(f))


def build_files(matches: pd.DataFrame, model: PlayerModel, today: pd.Timestamp, stamp: str) -> dict:
    run, name_of = model.run, TeamRegistry().names.__getitem__
    fixtures = current_fixtures(matches)
    teams = build_teams(run, today)
    simulated = [simulate_league(lg, fixtures[fixtures["competition"] == code], teams[teams["league"] == code])
                 for code, lg in config.LEAGUES.items()]
    players = model.build()
    teams = teams.merge(pd.concat(simulated), on="team_id").join(outputs.team_totals(players), on="team_id")
    teams[["total_market_value_eur", "squad_size"]] = teams[["total_market_value_eur", "squad_size"]].fillna(0)

    dates = month_ends(run.games["date"].min(), today)
    team_histories = {t: team_history(run, t, dates) for t in teams["team_id"]}
    histories, recent, stats = model.history(dates), model.recent_matches(name_of), model.season_stats(players)
    files = {"meta": outputs.meta_file(teams, players, len(run.games), stamp),
             "search_index": outputs.search_index(teams, players, name_of),
             "uefa_rankings": outputs.uefa_rankings(teams, players, name_of, stamp)}
    for code, lg in config.LEAGUES.items():
        files[f"leagues/{code}"] = outputs.league_file(
            lg, teams[teams["league"] == code], fixtures[fixtures["competition"] == code],
            players[players["league"] == code], team_histories, histories, recent, stats, name_of, stamp)
    return files | outputs.legacy_files(teams, players, fixtures, name_of, stamp)


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--skip-fetch", action="store_true", help="internete çıkma, pipeline/cache'i kullan")
    parser.add_argument("--calibrate-market", action="store_true",
                        help="config.py'deki market_factor değerlerini hesaplayıp ekrana yazar; JSON üretmez")
    args = parser.parse_args(argv)

    if not args.skip_fetch and not args.calibrate_market:
        if fetch_history.main([]) or fetch_daily.main([]):
            log.error("Gerekli veri eksik; JSON dosyaları değiştirilmedi.")
            return 1
    now = datetime.now(timezone.utc)
    today = pd.Timestamp(now.date())
    try:
        matches = fetch_history.load_matches()
        squads, registry = pd.read_csv(config.SQUADS_CSV), pd.read_csv(config.PLAYERS_CSV)
        model = PlayerModel(run_pool(matches), fetch_daily.load_lineups(), squads, registry, today)
    except FileNotFoundError as e:
        log.error("%s yok; önce --skip-fetch olmadan çalıştır.", e.filename)
        return 1
    if args.calibrate_market:
        for code, factor in market_factors(model).items():
            print(f"{code}: {factor}")
        return 0

    files = build_files(matches, model, today, now.strftime("%Y-%m-%dT%H:%M:%SZ"))
    try:
        check_outputs(files)
    except ContractError as e:
        log.error("Çıktı kontrata uymuyor, JSON dosyaları değiştirilmedi: %s", e)
        return 1
    outputs.write_files(files)
    return 0


if __name__ == "__main__":
    setup_logging()
    sys.exit(main())
