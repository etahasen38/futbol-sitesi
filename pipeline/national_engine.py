"""Milli takım Elo'su ve oyuncu havuzundan kurulan milli kadrolar.

Elo, kulüp Elo'suyla aynı formülü kullanır (sonuç, gol farkı, rakip, ev sahibi avantajı) ama ayrı bir ölçektir.
İlk yılların sonuçları başlangıç değerlerini verir, sonra maçlar tarih sırasıyla işlenir. Final turnuvaları ve resmi
maçlar hazırlık maçlarından daha ağırdır.
"""
from __future__ import annotations

from collections import Counter

import numpy as np
import pandas as pd

import config
from elo_engine import expected_score, goal_factor, starting_elo
from strength import positional_strength, ranked

# ESPN'in stadyum ülkesi ve vatandaşlık alanlarında milli takım adından farklı yazılanlar
COUNTRY_NAMES = {"USA": "United States", "Bosnia and Herzegovina": "Bosnia-Herzegovina", "Korea Republic": "South Korea",
                 "China PR": "China", "St Kitts and Nevis": "St. Kitts and Nevis", "Comoros Islands": "Comoros",
                 "Cape Verde Islands": "Cape Verde", "Macao": "Macau", "St Lucia": "St. Lucia"}

MIN_MATCHES = 15          # bundan az maçı olan ülke sıralanmaz
ACTIVE_DAYS = 730


def confederations(matches: pd.DataFrame) -> dict[int, str]:
    """Her takımın en çok oynadığı kıta elemesinin konfederasyonu."""
    votes: dict[int, Counter] = {}
    for competition, home, away in zip(matches["competition"], matches["home_id"], matches["away_id"]):
        if confederation := config.NATIONAL_COMPETITIONS[competition][1]:
            for team in (home, away):
                votes.setdefault(int(team), Counter())[confederation] += 1
    return {t: c.most_common(1)[0][0] for t, c in votes.items()}


def run_elo(matches: pd.DataFrame) -> tuple[pd.DataFrame, dict[int, list[tuple[str, float]]]]:
    """(maç öncesi Elo'larla maçlar, {takım: [(gün, maç sonrası Elo)]})."""
    m = matches.sort_values(["date", "event_id"]).reset_index(drop=True)
    # starting_elo ev sahibi avantajını yalnızca ilk takıma verir; ev sahibi "deplasman" takımıysa yer değiştirilir.
    swap = (m["venue"] == "away").to_numpy()
    m = m.assign(home_team_id=np.where(swap, m["away_id"], m["home_id"]), away_team_id=np.where(swap, m["home_id"], m["away_id"]),
                 home_goals=np.where(swap, m["away_goals"], m["home_goals"]).astype(int),
                 away_goals=np.where(swap, m["home_goals"], m["away_goals"]).astype(int), neutral=m["venue"] == "neutral")
    year = m["date"].str[:4].astype(int)
    first = m[year < year.min() + config.NATIONAL_CALIBRATION_YEARS]
    playing = set(first["home_team_id"]) | set(first["away_team_id"])
    members: dict[str, set] = {}
    for team, confederation in confederations(matches).items():
        if team in playing:
            members.setdefault(confederation, set()).add(team)
    ratings, means = starting_elo(first, members, config.NATIONAL_ANCHOR, config.NATIONAL_PRIOR_SD)
    log: dict[int, list[tuple[str, float]]] = {}
    before = []
    for competition, day, home, away, hg, ag, neutral in zip(
            m["competition"], m["date"], m["home_team_id"], m["away_team_id"], m["home_goals"], m["away_goals"], m["neutral"]):
        h, a = (ratings.setdefault(t, min(means.values())) for t in (home, away))
        before.append((h, a))
        score = 0.5 + 0.5 * np.sign(hg - ag)
        k = config.NATIONAL_K_BASE * config.NATIONAL_COMPETITIONS[competition][0]
        delta = float(k * goal_factor(hg - ag) * (score - expected_score(h, a, neutral)))
        ratings[home], ratings[away] = h + delta, a - delta
        for t in (home, away):
            log.setdefault(int(t), []).append((day[:10], ratings[t]))
    m[["home_elo", "away_elo"]] = before
    return m, log


def player_games(matches: pd.DataFrame, lineups: pd.DataFrame, teams: pd.DataFrame) -> pd.DataFrame:
    """Oyuncu başına milli maç satırları: süre, katkı ve maçın ağırlığı. PlayerModel kulüp maçlarının arasına katar."""
    games, _ = run_elo(matches)
    rows = lineups[lineups["player_id"] > 0].drop_duplicates(["player_id", "event_id"]).merge(games[[
        "event_id", "competition", "date", "home_team_id", "away_team_id", "home_goals", "away_goals", "neutral",
        "home_elo", "away_elo"]], on="event_id")
    home = (rows["team_id"] == rows["home_team_id"]).to_numpy()
    opponent = np.where(home, rows["away_team_id"], rows["home_team_id"])
    relative = np.where(home, rows["away_elo"], rows["home_elo"]) - config.NATIONAL_ANCHOR[1]
    average = games[["home_goals", "away_goals"]].mean()
    base = np.where(rows["neutral"], average.mean(), np.where(home, average["away_goals"], average["home_goals"]))
    kind = rows["competition"].map(config.INTERNATIONAL_KIND).fillna("INT-Q")
    season = rows["date"].str[:4].astype(int) - (rows["date"].str[5:10] < config.INTERNATIONAL_SEASON_START)
    strength = np.exp(config.ELO_TO_LOG_RATING * relative)
    return rows.assign(
        competition=kind, season=season, opponent=pd.Series(opponent, index=rows.index).map(teams.set_index("espn_id")["name"]),
        weight=kind.map(config.INTERNATIONAL_WEIGHTS), expected_conceded=base * strength,
        conceded=np.where(home, rows["away_goals"], rows["home_goals"]).astype(float),
        expected_scored=(np.where(rows["neutral"], average.mean(), np.where(home, average["home_goals"], average["away_goals"]))) / strength,
        scored=np.where(home, rows["home_goals"], rows["away_goals"]).astype(float),
        credit=np.clip(strength, *config.INTERNATIONAL_OPPONENT_RANGE),
        punished=rows["red_cards"] + rows["own_goals"] > 0)


def rank_teams(matches: pd.DataFrame) -> pd.DataFrame:
    """Aktif milli takımlar, güçlüden zayıfa: espn_id, elo, confederation, matches, log."""
    _, log = run_elo(matches)
    confederation = confederations(matches)
    since = (pd.Timestamp(matches["date"].max()) - pd.Timedelta(days=ACTIVE_DAYS)).strftime("%Y-%m-%d")
    rows = [(t, games[-1][1], confederation[t], len(games), games) for t, games in log.items()
            if len(games) >= MIN_MATCHES and games[-1][0] >= since and t in confederation]
    return pd.DataFrame(rows, columns=["espn_id", "elo", "confederation", "matches", "log"]).sort_values(
        "elo", ascending=False).reset_index(drop=True)


def elo_history(games: list[tuple[str, float]]) -> list[dict]:
    """Maç oynanan her ayın sonundaki Elo; tarih, o ayın son maçının günüdür."""
    last = {day[:7]: (day, elo) for day, elo in games}
    return [{"date": day, "elo": round(elo, 1)} for day, elo in last.values()]


def nationality(players: pd.DataFrame, call_ups: pd.DataFrame, names: dict[int, str]) -> pd.Series:
    """Oyuncunun milli takımı (ESPN numarası): son açıklanan kadrolardan birindeyse o takım, değilse uyruğu."""
    number = {n: e for e, n in names.items()}
    citizen = players["nationality"].replace(COUNTRY_NAMES).map(number) if "nationality" in players else pd.Series(np.nan, index=players.index)
    called = call_ups.groupby("player_id")["espn_id"].agg(list)
    out = []
    for pid, own in zip(players["player_id"], citizen):
        teams = called.get(pid, [])
        out.append(own if not len(teams) or own in teams else teams[0])
    return pd.Series(out, index=players.index, dtype="float").astype("Int64")


def country_names(players: pd.DataFrame, registry: pd.DataFrame, call_ups: pd.DataFrame, teams: pd.DataFrame) -> pd.Series:
    """Oyuncunun milli takımının adı, national_teams.json'daki yazımla. Uyruğu bilinmeyende None."""
    names = dict(zip(teams["espn_id"], teams["name"]))
    known = registry.set_index("player_id")["nationality"] if "nationality" in registry else pd.Series(dtype=object)
    rows = players[["player_id"]].assign(nationality=players["player_id"].map(known))
    named = nationality(rows, call_ups, names).map(names)
    return named.where(named.notna(), rows["nationality"].replace(COUNTRY_NAMES)).astype(object).where(lambda x: x.notna(), None)


def pick_squad(pool: pd.DataFrame) -> pd.DataFrame:
    """En iyi 26: önce her mevkinin en az sayısı, kalan yerler kaleci olmayan en iyilere."""
    pool = pool.sort_values(["player_elo", "player_id"], ascending=[False, True])
    chosen: list = []
    for position, count in config.NATIONAL_SQUAD_MIN.items():
        chosen += pool.index[pool["primary"] == position][:count].tolist()
    rest = pool.index[(pool["primary"] != "GK") & ~pool.index.isin(chosen)]
    chosen += rest[:max(0, config.NATIONAL_SQUAD_SIZE - len(chosen))].tolist()
    return pool[pool.index.isin(chosen)]


def squad_chart(squad: pd.DataFrame) -> dict:
    """Kadrodan 4-2-3-1 ilk 11'i ve yedekler. Bir oyuncu yalnızca bir mevkide ilk 11'dedir."""
    primary = {k: [(e, i) for e, i in zip(g["player_elo"], g["player_id"])] for k, g in squad.groupby("primary")}
    side: dict[str, list] = {}
    for pid, elo, others in zip(squad["player_id"], squad["player_elo"], squad["secondary"]):
        for position in others:
            side.setdefault(position, []).append((elo - config.NATIONAL_SECONDARY_PENALTY, pid))
    slots = {p: config.NATIONAL_SLOTS.get(p, 1) for p in config.POSITIONS}
    starters = {p: sorted(primary.get(p, []), key=lambda x: (-x[0], x[1]))[:n] for p, n in slots.items()}
    used = {i for rows in starters.values() for _, i in rows}
    for position, n in slots.items():  # asıl oyuncusu eksik mevkiyi yan mevkisi uyan yedek doldurur
        spare = sorted((x for x in side.get(position, []) if x[1] not in used), key=lambda x: (-x[0], x[1]))
        extra = spare[:n - len(starters[position])]
        starters[position] = starters[position] + extra
        used |= {i for _, i in extra}
    return {"positions": {p: {"slots": n, "starters": ranked(starters[p]), "reserves": ranked(
        [x for x in primary.get(p, []) + side.get(p, []) if x[1] not in used])} for p, n in slots.items()}}


def build_national(matches: pd.DataFrame, teams: pd.DataFrame, call_ups: pd.DataFrame, players: pd.DataFrame,
                   player_id) -> list[dict]:
    """national_teams.json içindeki takım kayıtları. `players`, PlayerModel.build() çıktısıdır."""
    if matches.empty:
        return []
    names = dict(zip(teams["espn_id"], teams["name"]))
    ids = dict(zip(teams["espn_id"], teams["id"]))
    team_of = nationality(players, call_ups, names)
    called = {n: set(g["player_id"]) for n, g in call_ups.groupby("espn_id")}
    in_scope = set(players["player_id"])
    out = []
    for rank, t in enumerate(rank_teams(matches).head(config.NATIONAL_TOP).itertuples(), 1):
        pool = players[(team_of == t.espn_id).fillna(False)]
        squad = pick_squad(pool)
        listed = called.get(t.espn_id, set())
        out.append({
            "rank": rank, "id": ids[t.espn_id], "name": names[t.espn_id], "confederation": t.confederation,
            "elo": round(t.elo, 1), "matches": t.matches,
            "squad_value_eur": int(squad["market_value_eur"].sum()), "player_pool": len(pool),
            "call_ups": len(listed), "call_ups_covered": len(listed & in_scope),
            "positional_strength": positional_strength(squad_chart(squad)),
            "elo_history": elo_history(t.log),
            "squad": [{"id": player_id(p.player_id), "name": p.name, "team_id": p.team_id, "league": p.league,
                       "position": p.primary, "player_elo": round(p.player_elo, 1),
                       "market_value_eur": int(p.market_value_eur), "called_up": p.player_id in listed}
                      for p in squad.drop(columns="name").assign(name=squad["name"]).itertuples(index=False)]})
    return out
