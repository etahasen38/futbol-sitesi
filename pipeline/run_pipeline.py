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
import fetch_national
import outputs
import sitemap
from common import setup_logging
from contract import ContractError, check_outputs
from elo_engine import build_teams, month_ends, run_pool, team_history
from national_engine import build_national, country_names, player_games
from player_engine import PlayerModel, market_factors, tail_thresholds
from simulate import simulate_league
from strength import team_charts
from teams import TeamRegistry
from uefa import simulate_cup
from rounds import assign_rounds
from weekly import season_movers, weekly_file

log = logging.getLogger("pipeline.run")


def current_fixtures(matches: pd.DataFrame) -> pd.DataFrame:
    """Güncel sezonun lig maçları; play-off'lar puan durumuna girmez."""
    f = matches[(matches["season"] == config.CURRENT_SEASON) & matches["competition"].isin(config.LEAGUES)
                & (matches["stage"] == "regular")]
    f = f.assign(id=outputs.fixture_ids(f))
    rounds = [assign_rounds(g) for _, g in f.groupby("competition")]
    return f.assign(round=pd.concat(rounds) if rounds else 0)


def uefa_fixtures(matches: pd.DataFrame) -> pd.DataFrame:
    """Güncel sezonun bütün UEFA maçları, elemeler dahil."""
    f = matches[(matches["season"] == config.CURRENT_SEASON) & matches["competition"].isin(config.CUPS)]
    return f.assign(id=outputs.fixture_ids(f))


def with_stats(lineups: pd.DataFrame) -> pd.DataFrame:
    """Kadro satırlarına maçın ek istatistiklerini ekler; olmayan alan NaN kalır."""
    extra = fetch_daily.load_interventions().dropna(subset=["player_id"])[["event_id", "player_id", "interventions"]]
    return lineups.merge(fetch_daily.load_stats(), on=["event_id", "player_id"], how="left").merge(
        extra.drop_duplicates(["event_id", "player_id"]), on=["event_id", "player_id"], how="left")


def international_games() -> pd.DataFrame | None:
    """Oyuncuların milli maçları; cache'te yoksa model yalnızca kulüp maçlarıyla çalışır."""
    matches, lineups = fetch_national.load_national_matches(), fetch_national.load_national_lineups()
    if matches.empty or lineups.empty:
        return None
    return player_games(matches, with_stats(lineups), fetch_national.load_national_teams())


def build_files(matches: pd.DataFrame, model: PlayerModel, lineups: pd.DataFrame, today: pd.Timestamp, stamp: str) -> dict:
    run, name_of = model.run, TeamRegistry().names.__getitem__
    fixtures = outputs.with_elo(current_fixtures(matches), run.games)
    uefa = outputs.with_elo(uefa_fixtures(matches), run.games)
    teams = build_teams(run, today)
    simulated = [simulate_league(lg, fixtures[fixtures["competition"] == code], teams[teams["league"] == code])
                 for code, lg in config.LEAGUES.items()]
    players = model.build()
    call_ups = fetch_national.load_call_ups()
    players["country"] = country_names(players, pd.read_csv(config.PLAYERS_CSV), call_ups, fetch_national.load_national_teams())
    teams = teams.merge(pd.concat(simulated), on="team_id").join(outputs.team_totals(players), on="team_id")
    teams[["total_market_value_eur", "squad_size"]] = teams[["total_market_value_eur", "squad_size"]].fillna(0)

    dates = month_ends(run.games["date"].min(), today)
    team_histories = {t: team_history(run, t, dates) for t in teams["team_id"]}
    histories, recent, stats = model.history(dates), model.recent_matches(name_of), model.season_stats(players)
    files = {"meta": outputs.meta_file(teams, players, len(run.games), stamp),
             "search_index": outputs.search_index(teams, players, name_of),
             "uefa_rankings": outputs.uefa_rankings(teams, players, name_of, stamp)}
    charts = team_charts(model, model.snapshot(model.today))
    files["explore"] = outputs.explore(teams, players, charts, stats, stamp)
    league_of = dict(zip(teams["team_id"], teams["league"]))
    cups = [outputs.uefa_tournament(cup, *result, run.final, league_of, charts, name_of) for code, cup in config.CUPS.items()
            if not cup.qualifier and (result := simulate_cup(code, uefa, run.final))]
    qualifying = uefa[uefa["competition"].map(lambda c: config.CUPS[c].qualifier).astype(bool)]
    files["uefa_tournaments"] = {"last_updated": stamp, "season": config.CURRENT_SEASON, "tournaments": cups,
                                 "qualifiers": outputs.uefa_qualifiers(qualifying, run.final, league_of, name_of)}
    files["national_teams"] = {"last_updated": stamp, "teams": build_national(
        fetch_national.load_national_matches(), fetch_national.load_national_teams(), call_ups,
        players, outputs.player_id)}
    changes = model.season_changes()
    for code, lg in config.LEAGUES.items():
        weekly = weekly_file(lg, fixtures[fixtures["competition"] == code], teams[teams["league"] == code], model, today, stamp)
        files[f"weekly/{code}"] = weekly
        files[f"leagues/{code}"] = outputs.league_file(
            lg, teams[teams["league"] == code], fixtures[fixtures["competition"] == code],
            players[players["league"] == code], charts, team_histories, histories, recent, stats, name_of,
            weekly["current_round"], stamp)
    files["season_movers"] = {"last_updated": stamp, "players": season_movers(model, config.SEASON_MOVERS_ALL)}
    # Lig aşaması kurası çekilmemiş turnuvanın maçları dosyada yoktur; kadroları da yazılmaz.
    listed = {f["id"] for games in (*(c["fixtures"] for c in cups), files["uefa_tournaments"]["qualifiers"]) for f in games}
    uefa = uefa[uefa["id"].isin(listed)]
    names = pd.read_csv(config.PLAYERS_CSV).set_index("player_id")["name"].to_dict()
    deltas = outputs.match_changes(changes)
    for code in config.LEAGUES:
        files[f"matches/{code}"] = outputs.match_players(fixtures[fixtures["competition"] == code], lineups, names, deltas, stamp)
    for code, cup in config.CUPS.items():
        if not cup.qualifier:
            files[f"matches/{code}"] = outputs.match_players(uefa[uefa["competition"].isin([code, f"{code}-Q"])], lineups, names, deltas, stamp)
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
        if fetch_national.main([]):  # milli takım kaynağı bozuksa kulüp verisi yine de güncellenir
            log.warning("Milli maç verisi yok; national_teams.json boş yazılacak.")
    now = datetime.now(timezone.utc)
    today = pd.Timestamp(now.date())
    try:
        matches = fetch_history.load_matches()
        squads, registry = pd.read_csv(config.SQUADS_CSV), pd.read_csv(config.PLAYERS_CSV)
        lineups = fetch_daily.load_lineups()
        model = PlayerModel(run_pool(matches), with_stats(lineups), squads, registry, today, international_games())
    except FileNotFoundError as e:
        log.error("%s yok; önce --skip-fetch olmadan çalıştır.", e.filename)
        return 1
    if args.calibrate_market:
        print("VALUE_TAIL_ELO:", thresholds := tail_thresholds(model))
        model.set_tail(thresholds)
        for code, factor in market_factors(model).items():
            print(f"{code}: {factor}")
        return 0

    files = build_files(matches, model, lineups, today, now.strftime("%Y-%m-%dT%H:%M:%SZ"))
    try:
        check_outputs(files)
    except ContractError as e:
        log.error("Çıktı kontrata uymuyor, JSON dosyaları değiştirilmedi: %s", e)
        return 1
    outputs.write_files(files)
    sitemap.write(files)
    return 0


if __name__ == "__main__":
    setup_logging()
    sys.exit(main())
