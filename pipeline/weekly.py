"""Haftalık lig özeti: takımların Elo ve şampiyonluk ihtimali değişimi, haftanın ve sezonun yükselen ve düşen oyuncuları.

Bir hafta, asıl maçlarının ilk gününden sonraki haftanın ilk gününe kadar sürer. Aradaki erteleme, UEFA ve milli maçlar da
o haftanın içindedir; böylece haftaların değişimleri toplanınca sezonun değişimi çıkar.

Hafta başındaki durum, o güne kadarki maçlardan geriye dönük hesaplanır. Pahalı olan simülasyonun sonucu
pipeline/cache/snapshots/ altında saklanır ve girdileri (sonuçlar, güçler, kurallar) değişmedikçe yeniden hesaplanmaz.
"""
from __future__ import annotations

import hashlib
import json
import logging
import os

import numpy as np
import pandas as pd

import config
from elo_engine import EloRun, goal_ratings
from outputs import number, player_id
from player_engine import PlayerModel, round_change, round_value
from rounds import current_round, round_table
from simulate import current_position, simulate_league, standings

log = logging.getLogger("pipeline.weekly")

LISTS = {"elo_up": ("elo_delta", False), "elo_down": ("elo_delta", True),
         "value_up": ("value_delta", False), "value_down": ("value_delta", True)}


def day_text(day: int) -> str:
    return str(np.datetime64(int(day), "D"))


def as_of(fixtures: pd.DataFrame, day: int) -> pd.DataFrame:
    """Fikstürün `day` günü sonundaki hali: sonraki maçlar oynanmamış sayılır."""
    late = fixtures["date"].str[:10] > day_text(day)
    return fixtures.assign(status=fixtures["status"].mask(late, "SCHEDULED"), home_goals=fixtures["home_goals"].mask(late),
                           away_goals=fixtures["away_goals"].mask(late))


def elo_at(run: EloRun, teams: list[str], day: int) -> dict[str, float]:
    """Takımların `day` günü sonundaki Elo'su. İlk maçından önceki günler için o maçtaki başlangıç Elo'su."""
    moment = day_text(day) + "T23:59:59Z"
    return {t: elo if (elo := run.at(t, moment)) is not None else run.log[t][1][0] for t in teams}


class Snapshots:
    """Hafta başlarındaki şampiyonluk ihtimalleri; diskte `girdilerin özeti -> {takım: ihtimal}`."""

    def __init__(self, code: str) -> None:
        self.path = config.SNAPSHOTS_DIR / f"{code}.json"
        try:
            self.saved = json.loads(self.path.read_text(encoding="utf-8"))
        except (OSError, ValueError):
            self.saved = {}
        self.used: dict[str, dict] = {}
        self.computed = 0

    def title_probs(self, league: config.League, fixtures: pd.DataFrame, ratings: pd.DataFrame) -> dict[str, float]:
        ratings = ratings.sort_values("team_id").round({"attack_rating": 4, "defense_rating": 4})
        games = fixtures.sort_values("id")
        inputs = [config.SIMULATIONS, config.SIMULATION_SEED, league.tiebreak, league.split_after, league.relegation_slots,
                  config.POINT_DEDUCTIONS, ratings[["team_id", "attack_rating", "defense_rating"]].values.tolist(),
                  [[g.id, *((int(g.home_goals), int(g.away_goals)) if g.status == "FINISHED" else ())] for g in games.itertuples()]]
        key = hashlib.sha1(json.dumps(inputs, sort_keys=True, default=str).encode()).hexdigest()[:16]
        if key not in self.saved:
            result = simulate_league(league, fixtures, ratings)
            self.saved[key] = {t: round(float(p), 4) for t, p in zip(result["team_id"], result["title_prob"])}
            self.computed += 1
        self.used[key] = self.saved[key]
        return self.used[key]

    def write(self) -> None:
        """Yalnızca bu sezon kullanılanlar kalır."""
        self.path.parent.mkdir(parents=True, exist_ok=True)
        tmp = self.path.with_name(self.path.name + ".tmp")
        rows = ",\n".join(f"{json.dumps(k)}:{json.dumps(v, separators=(',', ':'))}" for k, v in self.used.items())
        tmp.write_text("{\n" + rows + "\n}\n", encoding="utf-8")
        os.replace(tmp, self.path)


def recent_results(done: pd.DataFrame, count: int = 5) -> dict[str, str]:
    """Son maçların sonuçları, en yenisi sonda: "GGBMG" (galibiyet, beraberlik, mağlubiyet)."""
    out: dict[str, str] = {}
    for g in done.sort_values(["date", "id"]).itertuples():
        gap = int(g.home_goals) - int(g.away_goals)
        for team, x in ((g.home_team_id, gap), (g.away_team_id, -gap)):
            out[team] = (out.get(team, "") + ("G" if x > 0 else "M" if x < 0 else "B"))[-count:]
    return out


def movers(rows: pd.DataFrame, count: int) -> dict[str, list[dict]]:
    """`rows`: player_id, team_id, minutes, goals, assists, elo, value, elo_delta, value_delta (yuvarlanmış)."""
    out = {}
    for name, (column, ascending) in LISTS.items():
        side = rows[rows[column] < 0] if ascending else rows[rows[column] > 0]
        side = side.sort_values([column, "player_id"], ascending=[ascending, True]).head(count)
        out[name] = [{"id": player_id(p.player_id), "team_id": p.team_id, "minutes": int(p.minutes), "goals": int(p.goals),
                      "assists": int(p.assists), "elo": number(p.elo, 1), "elo_delta": number(p.elo_delta, 1),
                      "market_value_eur": int(p.value), "value_delta": number(p.value_delta)} for p in side.itertuples()]
    return out


def total_changes(model: PlayerModel, changes: pd.DataFrame, first_day: int, last_day: int) -> pd.DataFrame:
    """Dönem satırlarını oyuncu başına toplar. Bir maçında bile değişimi bilinmeyen oyuncunun toplamı da bilinmez.

    Değer, kaçırılan maçlarda da düşebildiği için satırlardan toplanmaz; dönemin sonu ile başının farkıdır."""
    g = changes.groupby("player_id")
    out = g[["minutes", "goals", "assists"]].sum()
    out["elo_delta"] = g["elo_delta"].sum().where(g["elo_delta"].count() == g.size()).round(1)
    (elo, value, _), (_, before, settled) = model.day_state(last_day), model.day_state(first_day - 1)
    i = np.searchsorted(model.pid, out.index)
    out["value_delta"] = np.where(settled[i], round_change(value[i] - before[i]), np.nan)
    return out.assign(elo=elo[i], value=round_value(value[i])).reset_index()


def unproven(model: PlayerModel, players: pd.Series) -> pd.Series:
    """Dış ligden yeni gelen, bu sezon henüz yeterince oynamamış oyuncular (kontrat, `is_external_uefa`)."""
    external = model.players.set_index("player_id")["is_external_uefa"]
    changes = model.season_changes()
    minutes = changes[changes["event_id"] >= 0].groupby("player_id")["minutes"].sum()
    return players.map(external) & (players.map(minutes).fillna(0) < config.EXTERNAL_MIN_MINUTES)


def week_movers(model: PlayerModel, league: str, first_day: int, last_day: int) -> dict[str, list[dict]]:
    """O hafta ligin bir takımıyla lig ya da UEFA maçına çıkanlar. Değişime aynı haftadaki milli maçlar da girer."""
    changes = model.season_changes()
    changes = changes[changes["day"].between(first_day, last_day)]
    team = changes[changes["league"] == league].groupby("player_id")["team_id"].last()
    rows = total_changes(model, changes[changes["player_id"].isin(team.index)], first_day, last_day)
    rows["team_id"] = rows["player_id"].map(team)
    return movers(rows[~unproven(model, rows["player_id"]).astype(bool)], config.WEEKLY_MOVERS)


def season_movers(model: PlayerModel, count: int, league: str | None = None) -> dict[str, list[dict]]:
    """Sezonun bütün maçlarının toplamı; oyuncular bugünkü takımlarıyla. Sezon içinde kayda giren oyuncunun
    karşılaştırılacak bir sezon başı yoktur, listeye girmez."""
    changes = model.season_changes()
    rows = total_changes(model, changes, int(changes["day"].min()), model.today)
    club = changes[changes["event_id"] >= 0].groupby("player_id")["minutes"].sum()
    rows = rows.merge(model.players[["player_id", "team_id", "league"]], on="player_id")
    rows["minutes"] = rows["player_id"].map(club).fillna(0)
    rows = rows[(rows["minutes"] >= config.MOVER_MIN_MINUTES) & (league is None or rows["league"] == league)]
    return movers(rows, count)


def weekly_file(league: config.League, fixtures: pd.DataFrame, teams: pd.DataFrame, model: PlayerModel,
                today: pd.Timestamp, stamp: str) -> dict:
    """`teams`: güncel Elo, güç, puan durumu ve ihtimaller (son haftanın bitiş durumu, lig dosyasıyla aynıdır)."""
    code, run, ids = league.contract_code, model.run, sorted(teams["team_id"])
    table = round_table(fixtures)
    current = current_round(table, model.today)
    started = [r for r in table if r.first_day <= model.today]
    snapshots = Snapshots(code)
    games = run.games[run.games["competition"] == code]

    def state(day: int) -> pd.DataFrame:
        """`day` günü sonundaki Elo ve şampiyonluk ihtimali."""
        elo = elo_at(run, ids, day)
        goals = goal_ratings(games[games["date"].str[:10] <= day_text(day)], elo, pd.Timestamp(day_text(day)))
        ratings = pd.DataFrame([(t, *goals[t]) for t in ids], columns=["team_id", "attack_rating", "defense_rating"])
        title = snapshots.title_probs(league, as_of(fixtures, day), ratings)
        return pd.DataFrame({"elo": elo, "title_prob": title})

    now = teams.set_index("team_id")[["elo", "title_prob"]]
    starts = [state(r.first_day - 1) for r in started]
    rounds = []
    for k, r in enumerate(started):
        before, after = starts[k], starts[k + 1] if k + 1 < len(started) else now
        last_day = started[k + 1].first_day - 1 if k + 1 < len(started) else model.today
        then = as_of(fixtures, last_day)
        done = then[then["status"] == "FINISHED"]
        form = recent_results(done)
        own = fixtures[fixtures["round"] == r.number]
        rows = standings(then, ids).assign(position=current_position(league, done.sort_values(["date", "id"], kind="stable"), ids))
        rounds.append({
            "round": r.number, "first_day": day_text(r.first_day), "last_day": day_text(last_day),
            "complete": bool((own["status"] == "FINISHED").all()),
            "teams": [{"team_id": t.team_id, "position": int(t.position), "played": int(t.played), "goals_for": int(t.goals_for),
                       "goals_against": int(t.goals_against), "goal_difference": int(t.goal_difference), "points": int(t.points),
                       "form": form.get(t.team_id, ""), "elo": number(after.at[t.team_id, "elo"], 1),
                       "elo_delta": number(after.at[t.team_id, "elo"] - before.at[t.team_id, "elo"], 1),
                       "title_prob": number(after.at[t.team_id, "title_prob"], 4),
                       "title_prob_delta": number(after.at[t.team_id, "title_prob"] - before.at[t.team_id, "title_prob"], 4)}
                      for t in rows.sort_values("position").itertuples()],
            "players": week_movers(model, code, r.first_day, last_day)})
    snapshots.write()
    log.info("%s: %d hafta, %d hafta başı yeniden simüle edildi.", code, len(rounds), snapshots.computed)
    return {"last_updated": stamp, "current_round": current, "rounds": rounds,
            "season": season_movers(model, config.SEASON_MOVERS, code)}
