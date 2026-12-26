"""Oyuncu Elo'su, mevkileri, takıma net etkisi (impact_elo) ve piyasa değeri.

Bütün istatistikler maç kadrolarından gelir ve herhangi bir gün için yeniden hesaplanabilir:
`PlayerModel.snapshot(gün)` yalnızca o güne kadarki maçları kullanır. Geçmiş grafiği, 7 günlük
değişim ve maç başına değişim aynı fonksiyonun farklı günlerdeki sonuçlarıdır.
"""
from __future__ import annotations

import logging
from itertools import repeat

import numpy as np
import pandas as pd

import config
import performance
from elo_engine import EloRun

log = logging.getLogger("pipeline.players")

DAY_BASE = 100_000  # (kod, gün) çiftini tek sıralı sayıya çevirir


def soft_cap(x, limit: float):
    """Sıfır civarında değiştirmez, büyüdükçe `limit`e yaklaşır ama geçmez."""
    return limit * np.tanh(np.asarray(x, dtype=float) / limit)


def soft_limit(x, low: float, high: float):
    x = np.asarray(x, dtype=float)
    return np.where(x >= 0, soft_cap(x, high), soft_cap(x, -low))


def day_number(dates) -> np.ndarray:
    """ISO tarih -> 1970'ten beri gün."""
    text = pd.Series(dates).astype(str).str[:10].to_numpy(dtype="datetime64[D]")
    return text.astype("int64")


def age_factor(age, position) -> np.ndarray:
    """Yaşın değere etkisi, mevkinin eğrisinden (config.AGE_CURVES). Yaşı bilinmeyen NEUTRAL_AGE sayılır."""
    age = np.where(np.isnan(age), config.NEUTRAL_AGE, age).astype(float)
    position = np.broadcast_to(position, age.shape)
    out = np.ones(age.shape)
    for p, curve in config.AGE_CURVES.items():
        out = np.where(position == p, np.interp(age, *zip(*curve)), out)
    return out


def ramp(age, *points: float, values: tuple[float, ...]) -> np.ndarray:
    return np.interp(np.where(np.isnan(age), config.NEUTRAL_AGE, age), points, values)


def slot_position(formation: str, place: int) -> str | None:
    """Dizilişteki yer -> mevki; yedekten giren (place=0) için None."""
    slots = config.FORMATION_SLOTS.get(formation)
    return slots[place - 1] if slots and 1 <= place <= 11 else None


def positions_of(rows: pd.DataFrame) -> pd.DataFrame:
    """Oyuncu başına asıl mevki ve en çok iki yan mevki. `rows`: player_id, position, weighted, minutes."""
    known = rows.dropna(subset=["position"])
    table = known.groupby(["player_id", "position"], as_index=False)[["weighted", "minutes"]].sum()
    table["share"] = table["weighted"] / table.groupby("player_id")["weighted"].transform("sum")
    table = table.sort_values(["player_id", "share", "position"], ascending=[True, False, True])
    primary = table.drop_duplicates("player_id").set_index("player_id")["position"]
    rest = table[table.duplicated("player_id") & (table["share"] >= config.SECONDARY_MIN_SHARE)
                 & (table["minutes"] >= config.SECONDARY_MIN_MINUTES)]
    secondary = rest.groupby("player_id")["position"].agg(lambda s: tuple(s[:2]))
    return pd.DataFrame({"primary": primary, "secondary": secondary.reindex(primary.index)})


PERCENTILES = {"elo_pct": "player_elo", "attack_impact_pct": "attack_impact_elo",
               "defense_impact_pct": "defense_impact_elo", "ga_per_90_pct": "ga_per_90", "minutes_pct": "minutes"}


def percentile(groups) -> pd.Series:
    """Gruptaki yer: en düşük 0, en yüksek 99; eşitler ortalama sırayı alır. Tek kişilik grupta NaN."""
    others = groups.transform("size") - 1
    return ((groups.rank() - 1) / others.where(others > 0) * 99).round()


class PlayerModel:
    def __init__(self, run: EloRun, lineups: pd.DataFrame, squads: pd.DataFrame, registry: pd.DataFrame,
                 today: pd.Timestamp, international: pd.DataFrame | None = None) -> None:
        self.run = run
        self.today = int(day_number([today.strftime("%Y-%m-%d")])[0])
        members = run.members[config.CURRENT_SEASON]
        self.league_of = {t: lg for lg, teams in members.items() for t in teams}
        self.rows = self._join(lineups)
        self.rows = self.rows[self.rows["day"] <= self.today].reset_index(drop=True)
        self.players = self._roster(squads, registry)
        self.international = self._international(international)
        self.position_fit: performance.Fit | None = None
        self._index()

    # --- Hazırlık ---

    def _join(self, lineups: pd.DataFrame) -> pd.DataFrame:
        """Kadro satırlarına maçın bilgilerini ekler; yalnızca kapsamdaki liglerin oyuncuları kalır."""
        games = self.run.games.set_index("event_id")
        rows = lineups[lineups["event_id"].isin(games.index)].join(
            games[["season", "competition", "date", "home_team_id", "away_team_id", "home_goals", "away_goals",
                   "home_elo", "away_elo", "neutral"]], on="event_id")
        home = (rows["team_id"] == rows["home_team_id"]).to_numpy()
        rows["opponent"] = np.where(home, rows["away_team_id"], rows["home_team_id"])
        rows["opponent_elo"] = np.where(home, rows["away_elo"], rows["home_elo"])
        # Takımın maç öncesi Elo üstünlüğü (saha avantajıyla) ve sonucu: 1 galibiyet, 0,5 beraberlik, 0 mağlubiyet
        rows["edge"] = np.where(home, 1, -1) * (rows["home_elo"] - rows["away_elo"] + np.where(rows["neutral"], 0, config.HOME_ADVANTAGE))
        rows["result"] = (np.where(home, 1, -1) * np.sign((rows["home_goals"] - rows["away_goals"]).astype(float)) + 1) / 2
        rows["conceded"] = np.where(home, rows["away_goals"], rows["home_goals"]).astype(float)
        rows["scored"] = np.where(home, rows["home_goals"], rows["away_goals"]).astype(float)
        rows["day"] = day_number(rows["date"])
        for column in ("red_cards", "own_goals", "yellow_cards"):
            rows[column] = rows[column] if column in rows else 0
        rows["punished"] = rows["red_cards"] + rows["own_goals"] > 0
        season_league = {(s, t): lg for s, leagues in self.run.members.items()
                         for lg, teams in leagues.items() for t in teams}
        rows["league"] = [season_league.get(k) for k in zip(rows["season"], rows["team_id"])]
        # Kapsam dışı takımların oyuncuları yalnızca UEFA maçlarında görünür. Çıktıya girmezler; ama sonradan
        # kapsamdaki bir takıma gelenleri tanımak için ilk göründükleri gün saklanır.
        self.external_day = rows[rows["league"].isna()].groupby("player_id")["day"].min()
        rows = rows.dropna(subset=["league"])
        # Rakibin gücüne göre, ortalama bir lig takımının yemesi ve atması beklenen gol
        strength = rows["league"].map(self.run.league_means(config.CURRENT_SEASON))
        goals = self.run.games[["home_goals", "away_goals"]].astype(float).mean()
        home = (rows["team_id"] == rows["home_team_id"]).to_numpy()
        gap = np.exp(config.ELO_TO_LOG_RATING * (rows["opponent_elo"] - strength))
        rows["expected_conceded"] = np.where(home, goals["away_goals"], goals["home_goals"]) * gap
        rows["expected_scored"] = np.where(home, goals["home_goals"], goals["away_goals"]) / gap
        rows["position"] = [slot_position(f, p) for f, p in zip(rows["formation"], rows["place"])]
        return rows.sort_values(["player_id", "day", "event_id"]).drop_duplicates(["player_id", "event_id"])

    def _roster(self, squads: pd.DataFrame, registry: pd.DataFrame) -> pd.DataFrame:
        """Güncel kadro. İki takımda görünen oyuncu son oynadığı takıma yazılır; kadro listesinde olmayan
        ama son 45 günde oynamış oyuncu da alınır."""
        last = self.rows.groupby("player_id").agg(team_id=("team_id", "last"), day=("day", "last"))
        squads = squads[squads["team_id"].isin(self.league_of)]
        played = squads["player_id"].map(last["team_id"]) == squads["team_id"]
        squads = squads.assign(played=played).sort_values(["player_id", "played"], ascending=[True, False])
        listed = squads.drop_duplicates("player_id").set_index("player_id")["team_id"]
        recent = last[(last["day"] >= self.today - 45) & ~last.index.isin(listed.index)
                      & last["team_id"].isin(self.league_of)]["team_id"]
        p = pd.concat([listed, recent]).rename("team_id").rename_axis("player_id").reset_index()
        p = p.merge(registry, on="player_id", how="left").sort_values("player_id").reset_index(drop=True)
        p["league"] = p["team_id"].map(self.league_of)
        first = p["player_id"].map(self.rows.groupby("player_id")["day"].min())
        p["is_external_uefa"] = p["player_id"].map(self.external_day) < first.fillna(np.inf)

        weight = 0.5 ** ((self.today - self.rows["day"]) / config.POSITION_HALF_LIFE_DAYS)
        spots = positions_of(self.rows.assign(weighted=self.rows["minutes"] * weight))
        p = p.join(spots, on="player_id")
        p["position_estimated"] = p["primary"].isna()
        p["primary"] = p["primary"].fillna(p["group"].map(config.GROUP_POSITION)).fillna("CM")
        p["secondary"] = [s if isinstance(s, tuple) else () for s in p["secondary"]]
        return p

    def _international(self, games: pd.DataFrame | None) -> pd.DataFrame:
        """Kadrodaki oyuncuların milli maçları; kulüp maçlarıyla aynı güne düşen satır alınmaz."""
        if games is None:
            return pd.DataFrame(columns=["player_id", "day", "season", "competition", "date", "opponent", "minutes", "goals",
                                         "assists", "conceded", "expected_conceded", "scored", "expected_scored", "credit", "weight", "punished"])
        rows = games[games["player_id"].isin(self.players["player_id"])]
        rows = rows.assign(day=day_number(rows["date"])).sort_values(["player_id", "day"]).drop_duplicates(["player_id", "day"])
        club = set(zip(self.rows["player_id"], self.rows["day"]))
        return rows[(rows["day"] <= self.today) & np.array([k not in club for k in zip(rows["player_id"], rows["day"])], dtype=bool)]

    def _index(self) -> None:
        """Günlük durumu hızlı okumak için hazırlık: takım seviyeleri ve her oyuncunun maç maç durumu."""
        r, p = self.rows, self.players
        self.day0 = int(r["day"].min())
        self.row_key = r["player_id"].to_numpy() * DAY_BASE + r["day"].to_numpy()
        self.pid = p["player_id"].to_numpy()
        self.team_code = {t: i for i, t in enumerate(sorted(set(r["team_id"]) | set(p["team_id"])))}
        self.current_team = p["team_id"].map(self.team_code).to_numpy()

        minutes = r["minutes"].to_numpy(float)
        cup = r["competition"].map({c.code: c.value_factor - 1 for c in config.CUPS.values()}).fillna(0).to_numpy()
        self.cum = {k: np.concatenate([[0], np.cumsum(v)])
                    for k, v in {"uefa": cup * minutes, "uefa_minutes": (cup > 0) * minutes}.items()}
        self.first = np.searchsorted(self.row_key, self.pid * DAY_BASE)

        # Mevki ortalamaları ve yayılımları bütün veriden bir kez ölçülür; geçmiş günler de aynı ölçekle okunur.
        primary = pd.Series(p["primary"].to_numpy(), index=self.pid)
        own = r["player_id"].map(primary)
        rated = own.notna()
        if self.position_fit is None:
            self.position_fit = performance.fit(r[rated], own[rated])
        self.rows["score"] = 0.0
        self.rows.loc[rated, "score"] = performance.match_scores(r[rated], own[rated], self.position_fit)
        abroad = self.international
        self.international = abroad.assign(score=performance.match_scores(abroad, abroad["player_id"].map(primary), self.position_fit) if len(abroad) else 0.0)

        elo_rows = [(self.team_code[t], d[:10], v) for t in self.team_code
                    for d, v in zip(*self.run.log.get(t, ([], [])))]
        elo = pd.DataFrame(elo_rows, columns=["code", "date", "elo"])
        self.elo_key = elo["code"].to_numpy() * DAY_BASE + day_number(elo["date"])
        self.elo_value = elo["elo"].to_numpy()
        self.elo_form = (elo.groupby("code")["elo"].rolling(config.TEAM_FORM_MATCHES, min_periods=1).mean()
                         .droplevel(0).reindex(elo.index).to_numpy())

        born = pd.to_datetime(p["birth_date"], errors="coerce").to_numpy(dtype="datetime64[D]")
        self.birth_day = np.where(np.isnat(born), np.nan, born.astype("int64").astype(float))

        # Takımın sahaya sürdüğü mevki sayısı (ör. 2 stoper): kimin asıl, kimin yedek olduğunu belirler.
        usual = r[r["season"] == config.CURRENT_SEASON].dropna(subset=["position"])
        count = usual.groupby(["team_id", "position"]).size() / usual.groupby("team_id")["event_id"].nunique()
        self.slots = {k: max(1, round(v)) for k, v in count.items()}
        self._tail: pd.DataFrame | None = None
        self._targets = self._path = self._usage = None

        played = r.drop_duplicates(["team_id", "event_id"]).sort_values(["day", "event_id"])
        self.team_games = {self.team_code[t]: list(zip(g["day"], g["event_id"], g["season"])) for t, g in played.groupby("team_id")}
        self._levels()
        self._states()

    def _levels(self) -> None:
        """Takım seviyesi (takım × gün): lig ortalaması + TEAM_WEIGHT * (takımın son maçlardaki Elo'su - lig ortalaması).

        Yalnızca takımın kendi maç günlerinde yenilenir; öteki takımların maçları ve sezon başı ayarı, kulübü
        oynamayan oyuncunun Elo'sunu değiştirmez."""
        days = np.arange(self.day0 - 1, self.today + 1)
        form = np.array([self._team_elo(np.full(len(days), c), days, self.elo_form) for c in range(len(self.team_code))])
        names = list(self.team_code)
        codes: dict[str, list[int]] = {}
        for team, league in self.league_of.items():
            codes.setdefault(league, []).append(self.team_code[team])
        # Küme düşen takım son oynadığı ligin ortalamasına göre değerlendirilir.
        self.last_league = {t: lg for _, leagues in sorted(self.run.members.items()) for lg, teams in leagues.items() for t in teams}
        self.league_base = {lg: form[c].mean(axis=0) for lg, c in codes.items()}
        self.level = np.empty_like(form)
        for c, name in enumerate(names):
            base = self.league_base[self.last_league[name]]
            raw = base + config.TEAM_WEIGHT * (form[c] - base)
            own = np.array([d for d, *_ in self.team_games.get(c, [])], dtype=int) - days[0]
            last = np.searchsorted(own, days - days[0], side="right") - 1
            self.level[c] = np.where(last >= 0, raw[own[np.maximum(last, 0)]] if len(own) else raw, raw)

    def _team_level(self, code, day):
        return self.level[code, np.clip(day - self.day0 + 1, 0, self.level.shape[1] - 1)]

    def _states(self) -> None:
        """Her oyuncuyu kendi maçlarında yürütür ve her maçtan sonraki durumunu saklar. Durum yalnızca kulübünün oynadığı
        ya da oyuncunun milli maça çıktığı gün değişir; ilk kulüp maçından öncesi yazılmaz.

        Kulüp değiştirenin eski kulübündeki son maçı ile yenisindeki ilk maçı arasında ne zaman ayrıldığı bilinmez;
        bu aradaki maçlar kaçırılmış sayılmaz."""
        role_decay, form_decay = (0.5 ** (1 / n) for n in (
            config.FORM_HALF_LIFE_MATCHES, config.FORM_HALF_LIFE_MATCHES))
        league_code = [self.last_league[name] for name in self.team_code]
        club = {pid: g for pid, g in self.rows.groupby("player_id")}
        abroad = {pid: g for pid, g in self.international.groupby("player_id")}
        keys, states, missed_days, missed_players = [], [], [], []
        for index, (pid, home) in enumerate(zip(self.pid, self.current_team)):
            g = club.get(pid)
            if g is None:
                continue
            events: list[tuple] = []  # (gün, tür, takım, sezon, dakika, skor, ağırlık, üstünlük, sonuç)
            team = g["team_id"].map(self.team_code).to_numpy()
            events += zip(g["day"], repeat("play"), team, g["season"], g["minutes"], g["score"], repeat(1.0), g["edge"], g["result"])
            on = set(g["event_id"])
            starts = np.flatnonzero(np.r_[True, team[1:] != team[:-1]])
            ends = np.r_[starts[1:] - 1, len(team) - 1]
            day = g["day"].to_numpy()
            spans = [(team[a], day[a], day[b]) for a, b in zip(starts, ends)]
            if team[-1] == home:
                spans[-1] = (home, spans[-1][1], self.today)
            elif g["season"].iat[-1] < config.CURRENT_SEASON:  # yaz arasında geldi, yeni kulübünde henüz oynamadı
                opening = next((d for d, _, s in self.team_games.get(home, ()) if s == config.CURRENT_SEASON), self.today + 1)
                spans.append((home, opening, self.today))
            events += [(d, "miss", t, s, 0, 0.0, 1.0, 0.0, 0.0) for t, a, b in spans for d, e, s in self.team_games.get(t, ())
                       if a <= d <= b and e not in on]
            if (n := abroad.get(pid)) is not None:
                events += zip(n["day"], repeat("abroad"), repeat(-1), n["season"], n["minutes"], n["score"], n["weight"], repeat(0.0), repeat(0.0))
            events.sort(key=lambda x: x[0])

            role, matches = config.RESERVE_SHARE, float(config.ROLE_PRIOR_MATCHES)
            left = 0  # eski kulübündeki son maçının günü
            at, before, brought, carry, apps, missed, series, season, lost = -1, -1, 0.0, 0.0, 0, 0, 0.0, None, 0.0
            minutes = score = 0.0
            for d, kind, t, s, m, z, w, edge, result in events:
                if kind == "miss":
                    if s != season:
                        season, lost = s, 0.0
                    missed += 1
                    loss = min(config.MISSED_LOSS, config.ROLE_WEIGHT * role * (1 - role_decay),
                               config.MISSED_LOSS_CAP - lost, config.MISSED_LOSS_CAP - series)
                    if missed > config.MISSED_FREE and loss > 0:
                        role, lost, series = role - loss / config.ROLE_WEIGHT, lost + loss, series + loss
                        missed_days.append(d)
                        missed_players.append(index)
                else:
                    fade = form_decay ** w
                    minutes, score = minutes * fade + w * m, score * fade + w * z
                if kind == "play":
                    if s != season:
                        season, lost = s, 0.0
                    if at not in (-1, t):  # yeni kulüp: Elo'su olduğu gibi gelir, güçlü takıma geçen yeni seviyeden başlar
                        kept_share = carry / brought if brought else 0.0
                        carry = max(0.0, carry + float(self._team_level(at, left) - self._team_level(t, d - 1)))
                        if not (kept_share and league_code[at] == league_code[t]):
                            before, kept_share = at, 1.0
                        brought = carry / kept_share
                    if carry:  # getirdiği fazlalık yalnızca maç sonuçlarıyla, rakibin gücüne göre güncellenir
                        expected_result = 1 / (1 + 10 ** (-(edge + carry) / 400))
                        carry = max(0.0, carry + config.TRANSFER_K * min(m / 90, 1.0) * (result - expected_result))
                    # Boş geçen en çok iki maç da ortalamaya girer; rotasyon oyuncusunun payı böylece şişmez. Ama her zamanki
                    # kadar süre alanın payı düşmez: sakatlıktan dönen, kaçırdığı ilk iki maçın cezasını sonradan ödemez.
                    weight = 1 + min(missed, config.MISSED_FREE)
                    kept = matches * role_decay ** weight
                    played = min(m / 90, 1.0)
                    new = (role * kept + played) / (kept + weight)
                    role, matches = max(role, new) if played >= role else new, kept + weight
                    at, left, apps, missed, series = t, d, apps + 1, 0, 0.0
                if apps:
                    keys.append(pid * DAY_BASE + d)
                    states.append((at, role, carry, apps, minutes, score, before,
                                   min(carry / brought, 1.0) if brought else 0.0, left))
        self.state_key = np.array(keys, dtype="int64")
        self.state = np.array(states, dtype=float).reshape(-1, 9)
        self.state_first = np.searchsorted(self.state_key, self.pid * DAY_BASE)
        self.missed = pd.DataFrame({"day": missed_days, "index": missed_players}, dtype=int)

    def _team_elo(self, code, day, values=None):
        i = np.searchsorted(self.elo_key, code * DAY_BASE + day, side="right") - 1
        return (self.elo_value if values is None else values)[np.maximum(i, 0)]

    # --- Belirli bir gündeki durum ---

    def snapshot(self, day: int) -> pd.DataFrame:
        """O gün sonundaki Elo ve değerin hedefi (`raw_value`); `players` ile aynı sırada. O güne dek hiç oynamamış olan `seen=False`."""
        p = self.players
        end = np.searchsorted(self.state_key, self.pid * DAY_BASE + day, side="right")
        seen = end > self.state_first
        state = np.where(seen[:, None], self.state[np.maximum(end - 1, 0)], 0.0)
        played_for = state[:, 0].astype(int)
        share, carry, apps, minutes, score, before, old, left = state[:, 1:].T

        # Geçmişte oyuncunun o günkü takımı, bugün ise güncel kadrosu. Kulüp değiştirenin Elo'su olduğu gibi gelir.
        team = np.where(seen & (day < self.today), played_for, self.current_team)
        now = self._team_level(team, day)
        moved = seen & (team != played_for)
        # Kulüpten ayrılanın seviyesi oradaki son maçının gününde donar; eski kulübünün sonraki maçları onu etkilemez.
        following = np.minimum(end, len(self.state) - 1)
        same = (end < len(self.state)) & (self.state_key[following] // DAY_BASE == self.pid)
        leaving = seen & (np.where(same, self.state[following, 0], self.current_team) != played_for)
        old_level = self._team_level(played_for, np.where(leaving, left.astype(int), day))
        now = np.where(leaving & ~moved, old_level, now)
        extra = np.where(moved, np.maximum(old_level + carry - now, 0.0), np.where(seen, carry, 0.0))
        level = now + extra
        elo = self._team_elo(team, day)
        names = list(self.team_code)
        league = np.array([self.league_of.get(names[c]) or home for c, home in zip(team, p["league"])])
        base = {lg: values[day - self.day0 + 1] for lg, values in self.league_base.items()}
        # Eski liginden getirdiği Elo'nun kalan payı kadar eski ligin değer ölçeği geçerlidir; transfer tek başına değeri değiştirmez.
        last_league = np.array([self.last_league[n] for n in names])
        fresh = moved & ((old == 0) | (last_league[played_for] != league))
        before, old = np.where(fresh, played_for, before).astype(int), np.where(fresh, 1.0, old) * (extra > 0)
        old_league = np.where(old > 0, last_league[before], league)
        gap = lambda codes: max(base.values()) - np.array([base[lg] for lg in codes])
        league_gap = (1 - old) * gap(league) + old * gap(old_league)

        # Mevki içi z-skoru; az oynayanınki ortalamaya çekilir.
        z = score / ((minutes + config.STATS_PRIOR_MINUTES) / 90)
        performed = soft_cap(config.PERFORMANCE_ELO * z, config.PERFORMANCE_CAP)
        # Dış ligden gelenin ilk maçları tek başına Elo'yu sıçratmaz
        known = np.where(p["is_external_uefa"], np.clip(apps / (config.EXTERNAL_DAMPED_MATCHES + 1), 0, 1), 1)
        performed = performed * known
        role = config.RESERVE_SHARE + known * (share - config.RESERVE_SHARE)
        player_elo = level + config.ROLE_WEIGHT * (role - 0.5) + performed

        last = np.searchsorted(self.row_key, self.pid * DAY_BASE + day, side="right")
        year_ago = np.maximum(np.searchsorted(self.row_key, self.pid * DAY_BASE + day - 365, side="right"), self.first)
        uefa = np.where(last > year_ago, self.cum["uefa"][last] - self.cum["uefa"][year_ago], 0)
        uefa_minutes = np.where(last > year_ago, self.cum["uefa_minutes"][last] - self.cum["uefa_minutes"][year_ago], 0)
        out = pd.DataFrame({
            "seen": seen, "share": share, "minutes": minutes, "team_elo": elo, "level": level, "team_level": now,
            "league": league, "old_league": old_league, "old_share": old, "league_gap": league_gap, "performance": performed, "player_elo": player_elo,
            "uefa_factor": 1 + uefa / np.maximum(uefa_minutes, config.UEFA_FULL_MINUTES)}, index=p.index)
        out["age_factor"] = age_factor((day - self.birth_day) / 365.25, p["primary"].to_numpy())
        out["raw_value"] = self._raw_value(out, day)
        return out

    def _performance_share(self) -> pd.Series:
        return self.players["primary"].map(config.VALUE_PERFORMANCE_SHARE)

    def _talent(self, s: pd.DataFrame) -> pd.Series:
        return (s["performance"] * self._performance_share() / config.VALUE_TALENT_ELO).clip(0, 1)

    def _value_elo(self, s: pd.DataFrame) -> pd.Series:
        """Değerlemede kullanılan Elo: parlak oyuncuyu zayıf lig ve kaçan maçlar tam olarak aşağı çekmez."""
        cup_share = (s["uefa_factor"] - 1) / max(c.value_factor - 1 for c in config.CUPS.values())
        league = s["league_gap"] * (config.VALUE_LEAGUE_RELIEF + config.VALUE_LEAGUE_RELIEF_UEFA * cup_share)
        absence = config.ROLE_WEIGHT * (config.VALUE_ABSENCE_SHARE - s["share"]).clip(lower=0)
        unpaid = (1 - self._performance_share()) * s["performance"]
        return s["player_elo"] - unpaid + self._talent(s) * (league + config.VALUE_ABSENCE_RELIEF * absence)

    def _tail_factor(self, value_elo: pd.Series, s: pd.DataFrame, age: np.ndarray, day: int) -> pd.Series:
        """Mevkisinin en iyilerinde değeri üstel olarak açar. Eşikler bugünkü dağılımdan gelir ve bütün geçmişte
        aynıdır; yoksa grafikler dağılımla birlikte oynardı."""
        primary = self.players["primary"]
        if self._tail is None:
            if day != self.today:
                self.snapshot(self.today)
            else:
                groups = value_elo[s["seen"]].groupby(primary[s["seen"]])
                self._tail = pd.DataFrame({q: groups.quantile(q) for q, _ in config.VALUE_TAIL})
        extra = sum(slope * (value_elo - primary.map(self._tail[q])).clip(lower=0) / 100
                    for q, slope in config.VALUE_TAIL)
        return np.exp(extra.fillna(0) * ramp(age, *config.VALUE_TAIL_AGES, values=(1, 0)))

    def _raw_value(self, s: pd.DataFrame, day: int) -> pd.Series:
        p, low = self.players, config.VALUE_MIN_MINUTES_FACTOR
        age, value_elo = (day - self.birth_day) / 365.25, self._value_elo(s)
        attacker = p["primary"].isin(config.VALUE_ATTACK_POSITIONS)
        premium = 1 + (config.VALUE_ATTACK_PREMIUM * attacker * self._talent(s)
                       * ramp(age, *config.VALUE_ATTACK_AGES, values=(0, 1, 1, 0)))
        versatility = 1 + p["secondary"].map(len).map(dict(enumerate(config.VERSATILITY_PREMIUM)))
        return (config.VALUE_BASE_EUR * np.exp((value_elo - config.VALUE_BASE_ELO) / config.VALUE_ELO_SCALE)
                * self._tail_factor(value_elo, s, age, day) * premium
                * p["primary"].map(config.VALUE_POSITION)
                * (low + (1 - low) * (s["share"] / config.VALUE_FULL_SHARE).clip(upper=1)) * versatility * s["uefa_factor"])

    # --- Mevki bazlı yedek ve impact_elo ---

    def usage(self) -> np.ndarray:
        """Bu sezon takımının lig ve UEFA dakikalarının ne kadarında sahadaydı (0-1).

        Sezon içinde gelenin payı eski kulübündeki son maçından sonra sayılır. Sezon başındaki birkaç maç payı
        sıçratmasın diye geçen sezon aynı takımdaki payı (yoksa RESERVE_SHARE) USAGE_PRIOR_MATCHES maç gibi katılır."""
        if self._usage is None:
            played: dict[tuple[int, int], list[tuple[int, int, float]]] = {}
            for pid, season, team, day, minutes in zip(*(self.rows[c] for c in ("player_id", "season", "team_id", "day", "minutes"))):
                played.setdefault((pid, season), []).append((self.team_code[team], day, minutes))
            days = {}
            for team, games in self.team_games.items():
                for day, _, season in games:
                    days.setdefault((team, season), []).append(day)

            def counts(pid, team, season):
                """(oynadığı maç karşılığı, takımın maçı)"""
                rows = played.get((pid, season), ())
                joined = max((d for t, d, _ in rows if t != team), default=-1)
                return (sum(m for t, d, m in rows if t == team and d > joined) / 90,
                        sum(d > joined for d in days.get((team, season), ())))

            out = []
            for pid, team in zip(self.pid, self.current_team):
                before, games = counts(pid, team, config.CURRENT_SEASON - 1)
                prior = before / games if before else config.RESERVE_SHARE
                now, games = counts(pid, team, config.CURRENT_SEASON)
                out.append((now + prior * config.USAGE_PRIOR_MATCHES) / (games + config.USAGE_PRIOR_MATCHES))
            self._usage = np.clip(out, 0, 1)
        return self._usage

    def effective_elo(self, s: pd.DataFrame) -> pd.Series:
        """Etki ve mevki gücünde kullanılan Elo. Düzenli oynayanda player_elo'dur; az oynayanınki, süre payı
        USAGE_FULL_SHARE'in altında kaldığı oranda takımın sıradan yedeğinin seviyesine çekilir."""
        floor = self.reserve_floor(s)
        return floor + np.minimum(self.usage() / config.USAGE_FULL_SHARE, 1) * (s["player_elo"] - floor)

    @staticmethod
    def reserve_floor(s: pd.DataFrame) -> pd.Series:
        """Takımın sıradan yedeğinin seviyesi."""
        return s["team_level"] + config.ROLE_WEIGHT * (config.RESERVE_SHARE - 0.5)

    def replacement_elo(self, s: pd.DataFrame) -> pd.Series:
        """Oyuncu olmasa yerine geçecek en iyi yedeğin (effective) Elo'su.

        Takım o mevkide n kişi oynatıyorsa en çok süre alan n oyuncu asıldır; yedek, takımın hiçbir
        mevkisinde asıl olmayanlardan seçilir (başka mevkinin aslı oraya kayarsa kendi yeri boş kalır).
        Yan mevkisi uyan yedeğin tabanın (takımın sıradan yedeğinin seviyesi) üstündeki farkı 0.85 ile
        sayılır. Uygun yedek yoksa yerine tabandan NO_BACKUP_PENALTY kadar zayıf biri oynar.
        """
        bench = self.bench(s)[2]
        out = self.reserve_floor(s) - config.NO_BACKUP_PENALTY
        for i, key in zip(out.index, zip(self.players["team_id"], self.players["primary"])):
            out[i] = max([out[i], *(elo for elo, j in bench.get(key, ()) if j != i)])
        return out

    def bench(self, s: pd.DataFrame) -> tuple[pd.Series, pd.Series, dict[tuple[str, str], list[tuple[float, int]]]]:
        """(asıl mı, effective Elo, {(takım, mevki): [(o mevkideki Elo, satır)]}). Hiç oynamamış oyuncu yedek sayılmaz."""
        p, floor, elo = self.players, self.reserve_floor(s), self.effective_elo(s)
        order = pd.Series(self.usage(), index=p.index).groupby([p["team_id"], p["primary"]]).rank(method="first", ascending=False)
        slots = np.array([self.slots.get(k, 1) for k in zip(p["team_id"], p["primary"])])
        reserve = (order > slots) & s["seen"]

        bench: dict[tuple[str, str], list[tuple[float, int]]] = {}
        for i in p.index[reserve]:
            team = p.at[i, "team_id"]
            bench.setdefault((team, p.at[i, "primary"]), []).append((elo[i], i))
            for position in p.at[i, "secondary"]:
                part = floor[i] + config.SECONDARY_BACKUP_WEIGHT * (elo[i] - floor[i])
                bench.setdefault((team, position), []).append((part, i))
        return (order <= slots) & s["seen"], elo, bench

    @staticmethod
    def team_level(team_elo):
        """Aynı Elo farkı güçlü takımda daha çok iş görür."""
        return np.exp((team_elo - config.ANCHOR_ELO) / config.IMPACT_LEVEL_SCALE).clip(*config.IMPACT_LEVEL_RANGE)

    def impact(self, s: pd.DataFrame) -> pd.DataFrame:
        """Süre payı * katkı. Katkının yarısı takım ortalamasına, yarısı yedeğe göredir; yedek yalnızca oyuncudan zayıf
        olduğu kadar sayılır, bu yüzden kâğıt üstünde güçlü bir yedek kimsenin puanını eksiye çekmez."""
        elo, replacement = self.effective_elo(s), self.replacement_elo(s)
        shrink = s["minutes"] / (s["minutes"] + config.IMPACT_PRIOR_MINUTES)
        weight = self.usage() * shrink * config.IMPACT_WEIGHT
        gain = (config.IMPACT_TEAM_PART * (elo - s["team_level"])
                + (1 - config.IMPACT_TEAM_PART) * (elo - replacement).clip(lower=0))
        impact = soft_limit(weight * self.team_level(s["team_elo"]) * gain,
                            config.IMPACT_MIN, config.IMPACT_MAX).round(1) + 0.0  # -0.0 yazılmasın
        attack = (impact * self.players["primary"].map(config.ATTACK_SPLIT)).round(1) + 0.0
        return pd.DataFrame({"effective_elo": elo, "minutes_share": self.usage(), "replacement_elo": replacement, "impact_weight": weight, "impact_elo": impact,
                             "attack_impact_elo": attack, "defense_impact_elo": (impact - attack).round(1)})

    # --- Sonuç tablosu ---

    def season_totals(self) -> pd.DataFrame:
        r = self.rows[self.rows["season"] == config.CURRENT_SEASON]
        domestic = r["competition"].isin(config.LEAGUES)
        league, cups = (r[m].groupby("player_id") for m in (domestic, ~domestic))
        out = pd.DataFrame(index=self.pid)
        for column in ("minutes", "goals", "assists"):
            out[f"{column}_season"] = league[column].sum()
        out["minutes_uefa"] = cups["minutes"].sum()
        return out.fillna(0).astype(int).reset_index(drop=True)

    def season_stats(self, players: pd.DataFrame) -> dict[int, dict]:
        """Bu sezonun lig ve UEFA istatistikleri; milli maçlar toplamlara girmez, yalnızca kendi satırındadır. `players`, build() çıktısıdır."""
        r = self.rows[self.rows["season"] == config.CURRENT_SEASON]
        r = r.assign(matches=1, clean_sheets=(r["conceded"] == 0) & (r["minutes"] >= config.CLEAN_SHEET_MIN_MINUTES))
        sums = ["matches", "minutes", "goals", "assists"]
        domestic = r["competition"].isin(config.LEAGUES)
        league, uefa, total = (
            r[m].groupby("player_id")[[*sums, "yellow_cards", "red_cards", "clean_sheets"]].sum()
            .reindex(self.pid, fill_value=0).astype(int) for m in (domestic, ~domestic, domestic | ~domestic))
        total["ga"] = total["goals"] + total["assists"]
        nineties = (total["minutes"] / 90).where(total["minutes"] > 0)
        rates = pd.DataFrame({f"{c}_per_90": total[c] / nineties for c in ("goals", "assists", "ga")})
        rates["avg_minutes"] = total["minutes"] / total["matches"].where(total["matches"] > 0)

        compared = players.set_index("player_id").assign(ga_per_90=rates["ga_per_90"], minutes=total["minutes"])
        pool = compared[compared["minutes"] >= config.PERCENTILE_MIN_MINUTES].groupby("primary")
        percentiles = pd.DataFrame({name: percentile(pool[column]) for name, column in PERCENTILES.items()}).dropna()

        n = self.international[self.international["season"] == config.CURRENT_SEASON]
        national = (n.assign(matches=1).groupby("player_id")[sums].sum().reindex(self.pid, fill_value=0).astype(int))

        out = {}
        for pid, primary in zip(self.pid, self.players["primary"]):
            t = total.loc[pid]
            out[pid] = {
                **{k: int(t[k]) for k in (*sums, "ga")},
                **{k: None if pd.isna(v) else round(float(v), 1 if k == "avg_minutes" else 2)
                   for k, v in rates.loc[pid].items()},
                "yellow_cards": int(t["yellow_cards"]), "red_cards": int(t["red_cards"]),
                "clean_sheets": int(t["clean_sheets"]) if primary in config.CLEAN_SHEET_POSITIONS else None,
                "by_competition": {k: {c: int(x.at[pid, c]) for c in sums} for k, x in (
                    ("league", league), ("uefa", uefa), ("international", national))},
                "percentiles": {k: int(v) for k, v in percentiles.loc[pid].items()} if pid in percentiles.index else None}
        return out

    # --- Yayımlanan değer ---

    def _target_path(self) -> tuple[np.ndarray, ...]:
        """(yaştan önceki ham değer, yaş çarpanı, oynadı mı, lig, eski lig ve payı): ısınma döneminin sonundan bugüne, her gün için bir satır."""
        if self._targets is None:
            self.value_day0 = min(self.day0 + config.PLAYER_HISTORY_WARMUP_DAYS, self.today)
            days = [self.snapshot(d) for d in range(self.value_day0, self.today + 1)]
            self._targets = tuple(np.array([s[c].to_numpy() for s in days]) for c in (
                "raw_value", "age_factor", "seen", "league", "old_league", "old_share"))
        return self._targets

    def _walk(self, factors: dict[str, float]) -> tuple[np.ndarray, np.ndarray]:
        """Hedefi maç maç izleyen değer ve ilk değerleme dönemini bitirmiş oyuncular; ikisi de gün × oyuncu."""
        raw, ages, seen, league, old_league, old = self._target_path()
        scale = lambda codes: np.log(np.select([codes == c for c in factors], list(factors.values())))
        # Yaş çarpanı sıkıştırmadan sonra uygulanır; yoksa yıldızlarda yaşın etkisi de sıkışırdı.
        value = squeeze(raw * np.exp((1 - old) * scale(league) + old * scale(old_league))) * ages
        target = np.log(np.maximum(value, config.VALUE_MIN_EUR))
        r = self.rows[(self.rows["day"] > self.value_day0) & self.rows["player_id"].isin(self.pid)]
        columns = ["day", "player_id", "goals", "assists", "punished"]
        n = self.international[self.international["day"] > self.value_day0]
        r = pd.concat([r[columns].assign(cup=~r["competition"].isin(config.LEAGUES), weight=1.0, pull=1.0, club=True),
                       n[columns].assign(cup=n["weight"] >= config.VALUE_INTERNATIONAL_CUP_WEIGHT, weight=n["weight"],
                                         pull=n["weight"] * (n["minutes"] / 90).clip(upper=1), club=False)][:1 + (len(n) > 0)])
        r = r.groupby(["day", "player_id"], as_index=False).agg(
            goals=("goals", "sum"), assists=("assists", "sum"), cup=("cup", "max"), punished=("punished", "max"),
            weight=("weight", "max"), pull=("pull", "max"), club=("club", "max"))
        by_day = dict(list(r.groupby("day")))
        missed = {day: g["index"].to_numpy() for day, g in self.missed.groupby("day")}

        value, settled = target.copy(), np.zeros(seen.shape, bool)
        count = seen[0].astype(int)  # değere giren maç sayısı
        for t in range(1, len(target)):
            day, goal = self.value_day0 + t, target[t]
            now = np.where(count > 0, value[t - 1], goal)
            if len(out := missed.get(day, ())):  # kaçırılan maçta değer yalnızca düşebilir
                now[out] += np.where(count[out] > 0, np.clip(goal[out] - now[out], -config.VALUE_MISSED_LIMIT, 0), 0)
            m = by_day.get(day, r.iloc[:0])
            i = np.searchsorted(self.pid, m["player_id"])
            m, i = m[known := m["club"].to_numpy(bool) | (count[i] > 0)], i[known]
            learn = config.VALUE_START_GAIN / (count[i] + config.VALUE_START_GAIN)
            club = m["club"].to_numpy(bool)
            now[i] += np.where(club & (count[i] < config.VALUE_START_MATCHES), learn * (goal[i] - now[i]),
                               match_step(now[i], goal[i], m))
            i = i[club]  # ilk değerleme dönemi kulüp maçlarıyla sayılır
            count[i] += 1
            settled[t:, i[count[i] >= config.VALUE_START_MATCHES]] = True
            value[t] = now
        return np.exp(value), settled

    def values(self, day: int) -> tuple[np.ndarray, np.ndarray]:
        """O gün sonundaki yuvarlanmamış değer ve oyuncunun ilk değerleme dönemini bitirip bitirmediği."""
        if self._path is None:
            self._path = self._walk({c: lg.market_factor for c, lg in config.LEAGUES.items()})
        t = max(day - self.value_day0, 0)
        return self._path[0][t], self._path[1][t]

    def build(self) -> pd.DataFrame:
        now, week = self.snapshot(self.today), self.snapshot(self.today - 7)
        p = pd.concat([self.players, now.drop(columns="league"), self.impact(now), self.season_totals()], axis=1)
        age = (self.today - self.birth_day) / 365.25
        p["age"] = np.floor(age)
        p["elo_delta_7d"] = (now["player_elo"].round(1) - week["player_elo"].round(1)).where(week["seen"])
        value, (before, settled) = self.values(self.today)[0], self.values(self.today - 7)
        p["market_value_eur"] = round_value(value)
        p["value_delta_7d"] = pd.Series(round_change(value - before), index=p.index).where(settled)
        log.info("%d oyuncu değerlendi; %d oyuncunun yaşı bilinmiyor, %d oyuncunun mevkisi tahmini.",
                 len(p), p["age"].isna().sum(), p["position_estimated"].sum())
        return p

    def history(self, dates: list[str]) -> dict[int, list[dict]]:
        """Ay sonlarındaki Elo ve değer. Aynı modelle geriye dönük hesaplanır, o günün piyasa kaydı değildir."""
        out: dict[int, list[dict]] = {}
        for date, day in zip(dates, day_number(dates)):
            if day < self.day0 + config.PLAYER_HISTORY_WARMUP_DAYS:
                continue
            s = self.snapshot(int(day))
            for pid, seen, elo, value in zip(self.pid, s["seen"], s["player_elo"], round_value(self.values(int(day))[0])):
                if seen or day == self.today:
                    out.setdefault(pid, []).append(
                        {"date": date, "elo": round(float(elo), 1), "market_value_eur": int(value)})
        return out

    def recent_matches(self, team_name) -> dict[int, list[dict]]:
        """Bu sezonun son maçları, en yenisi başta. Değişimler o günün sonu ile bir önceki günün farkıdır.
        İlk değerleme dönemindeki maçlarda değer değişimi yazılmaz."""
        r = self.rows[(self.rows["season"] == config.CURRENT_SEASON) & self.rows["player_id"].isin(self.pid)]
        first = self.rows.groupby("player_id")["day"].min()
        n = self.international[self.international["season"] == config.CURRENT_SEASON]
        n = n[n["day"] > n["player_id"].map(first).fillna(np.inf)].assign(opponent_elo=np.nan)
        columns = ["player_id", "day", "date", "competition", "opponent", "opponent_elo", "minutes", "goals", "assists"]
        r = pd.concat([r[columns], n[columns]][:1 + (len(n) > 0)]).sort_values(["player_id", "day"]).groupby("player_id").tail(config.RECENT_MATCHES)
        place = {pid: i for i, pid in enumerate(self.pid)}
        out: dict[int, list[dict]] = {}
        cache: dict[int, tuple[np.ndarray, ...]] = {}

        def state(day: int) -> tuple[np.ndarray, ...]:
            if day not in cache:
                cache[day] = self.snapshot(day)["player_elo"].to_numpy(), *self.values(day)
            return cache[day]

        for m in r.sort_values("day", ascending=False).itertuples():
            i = place[m.player_id]
            after, before = state(m.day), state(m.day - 1)
            fresh = m.day > first[m.player_id]  # ilk maçından önce karşılaştırılacak bir değer yok
            out.setdefault(m.player_id, []).append({
                "date": m.date[:10], "competition": m.competition,
                # Milli takımların ölçeği kulüplerinkinden ayrıdır; rakip gücü yazılmaz.
                "opponent": m.opponent if m.competition in config.INTERNATIONAL_WEIGHTS else team_name(m.opponent),
                "opponent_elo": None if np.isnan(m.opponent_elo) else round(m.opponent_elo), "minutes": m.minutes, "goals": m.goals, "assists": m.assists,
                "elo_delta": round(float(after[0][i] - before[0][i]), 1) if fresh else None,
                "value_delta": int(round_change(after[1][i] - before[1][i])) if before[2][i] else None})
        return out


def match_step(value: np.ndarray, target: np.ndarray, m: pd.DataFrame) -> np.ndarray:
    """Bir maçın log değere etkisi: hedefe doğru küçük bir adım ile gol ve asistin takım sonucundan bağımsız payı.

    Gol ya da asist yapan oyuncu, kırmızı kart görmediyse ve kendi kalesine atmadıysa değer kaybetmez."""
    goals, assists, cup = m["goals"].to_numpy(), m["assists"].to_numpy(), m["cup"].to_numpy(bool)
    # Milli maçta iki pay da maçın ağırlığıyla çarpılır; hedefe yaklaşma ayrıca oynanan dakikayla orantılıdır.
    step = (m["pull"].to_numpy() * config.VALUE_PULL * (target - value)
            + m["weight"].to_numpy() * (config.VALUE_GOAL_BONUS * goals + config.VALUE_ASSIST_BONUS * assists))
    scorer = (goals + assists > 0) & ~m["punished"].to_numpy(bool)
    step = np.where(scorer, np.maximum(step, config.VALUE_SCORER_FLOOR), step)
    (league_down, league_up), (uefa_down, uefa_up) = config.VALUE_LEAGUE_LIMITS, config.VALUE_UEFA_LIMITS
    euro, (max_down, max_up) = np.exp(value), config.VALUE_MATCH_LIMIT_EUR
    down = np.minimum(np.where(cup, uefa_down, league_down), max_down / euro)
    up = np.minimum(np.where(cup, uefa_up, league_up), max_up / euro)
    return np.clip(step, np.log1p(-down), np.log1p(up))


def squeeze(value: np.ndarray) -> np.ndarray:
    """Çok yüksek değerleri sıkıştırır."""
    knee = config.VALUE_KNEE_EUR
    return np.where(value < knee, value, knee * (np.maximum(value, knee) / knee) ** config.VALUE_KNEE_POWER)


def round_value(value: np.ndarray) -> np.ndarray:
    step = np.where(value >= 1_000_000, 100_000, 10_000)
    return np.maximum(np.round(value / step) * step, config.VALUE_MIN_EUR).astype("int64")


def round_change(value):
    """Değişimler değerin kendisinden daha ince yuvarlanır; yoksa küçük artışlar kaybolurdu."""
    return np.round(value / 1_000) * 1_000


def league_targets() -> dict[str, float]:
    """Liglerin hedef toplam değeri: Transfermarkt toplamı, en büyük ligle makası VALUE_LEAGUE_SOFTENING kadar daraltılmış."""
    top = max(lg.market_target_eur for lg in config.LEAGUES.values())
    return {c: lg.market_target_eur * (top / lg.market_target_eur) ** config.VALUE_LEAGUE_SOFTENING for c, lg in config.LEAGUES.items()}


def market_factors(model: PlayerModel) -> dict[str, float]:
    """Her ligin toplam değerini league_targets() toplamına getiren çarpanlar."""
    target = league_targets()
    factors = {c: lg.market_factor for c, lg in config.LEAGUES.items()}
    league = model.players["league"].to_numpy()
    for _ in range(8):
        total = pd.Series(round_value(model._walk(factors)[0][-1])).groupby(league).sum()
        factors = {c: f * target[c] / total[c] for c, f in factors.items()}
    return {c: round(f, 3) for c, f in factors.items()}
