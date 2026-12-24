"""Takım kimlikleri.

Bütün maç ve kadro verisi ESPN'in değişmeyen takım numarasıyla gelir. Kimlik, takım adının sade
halidir ("real-madrid"). TEAMS yalnızca kimliği ya da görünen adı ESPN'inkinden farklı olması
istenen takımlar içindir; yeni bir lig için buraya bir şey yazmak gerekmez.
"""
from __future__ import annotations

import logging

import pandas as pd

import config
from common import slugify, write_csv_atomic

log = logging.getLogger("pipeline.teams")

# kimlik: (görünen ad, kaynaklardaki diğer adlar)
TEAMS: dict[str, tuple[str, list[str]]] = {
    # Premier League
    "arsenal": ("Arsenal", []),
    "aston-villa": ("Aston Villa", []),
    "bournemouth": ("Bournemouth", ["AFC Bournemouth"]),
    "brentford": ("Brentford", []),
    "brighton": ("Brighton", ["Brighton & Hove Albion"]),
    "burnley": ("Burnley", []),
    "chelsea": ("Chelsea", []),
    "coventry": ("Coventry City", []),
    "crystal-palace": ("Crystal Palace", []),
    "everton": ("Everton", []),
    "fulham": ("Fulham", []),
    "hull": ("Hull City", []),
    "ipswich": ("Ipswich Town", []),
    "leeds": ("Leeds United", []),
    "leicester": ("Leicester City", []),
    "liverpool": ("Liverpool", []),
    "luton": ("Luton Town", []),
    "man-city": ("Manchester City", []),
    "man-united": ("Manchester United", ["Man Utd"]),
    "newcastle": ("Newcastle United", []),
    "norwich": ("Norwich City", []),
    "nottingham-forest": ("Nottingham Forest", ["Nott'm Forest"]),
    "sheffield-united": ("Sheffield United", []),
    "southampton": ("Southampton", []),
    "sunderland": ("Sunderland", []),
    "tottenham": ("Tottenham Hotspur", ["Spurs"]),
    "watford": ("Watford", []),
    "west-ham": ("West Ham United", []),
    "wolves": ("Wolverhampton Wanderers", []),
    # Süper Lig
    "adana-demirspor": ("Adana Demirspor", ["Ad. Demirspor"]),
    "alanyaspor": ("Alanyaspor", []),
    "altay": ("Altay", []),
    "amedspor": ("Amedspor", ["Amed SFK"]),
    "ankaragucu": ("Ankaragücü", []),
    "antalyaspor": ("Antalyaspor", []),
    "basaksehir": ("Başakşehir", ["Buyuksehyr", "Istanbul Basaksehir"]),
    "besiktas": ("Beşiktaş", []),
    "bodrum": ("Bodrum FK", ["Bodrumspor"]),
    "corum": ("Çorum FK", []),
    "erzurumspor": ("Erzurumspor", ["Erzurum BB"]),
    "eyupspor": ("Eyüpspor", []),
    "fenerbahce": ("Fenerbahçe", []),
    "galatasaray": ("Galatasaray", []),
    "gaziantep": ("Gaziantep FK", []),
    "genclerbirligi": ("Gençlerbirliği", []),
    "giresunspor": ("Giresunspor", []),
    "goztepe": ("Göztepe", ["Goztep"]),
    "hatayspor": ("Hatayspor", []),
    "istanbulspor": ("İstanbulspor", []),
    "karagumruk": ("Fatih Karagümrük", []),
    "kasimpasa": ("Kasımpaşa", []),
    "kayserispor": ("Kayserispor", []),
    "kocaelispor": ("Kocaelispor", []),
    "konyaspor": ("Konyaspor", []),
    "malatyaspor": ("Yeni Malatyaspor", []),
    "pendikspor": ("Pendikspor", []),
    "rizespor": ("Çaykur Rizespor", []),
    "samsunspor": ("Samsunspor", []),
    "sivasspor": ("Sivasspor", []),
    "trabzonspor": ("Trabzonspor", []),
    "umraniyespor": ("Ümraniyespor", []),
}

_LOOKUP = {slugify(alias): tid
           for tid, (name, aliases) in TEAMS.items()
           for alias in (tid, name, *aliases)}

REGISTRY_COLUMNS = ["espn_id", "team_id", "name"]


def team_id(source_name: str) -> str:
    slug = slugify(source_name)
    return _LOOKUP.get(slug, slug)


class TeamRegistry:
    """ESPN takım numarası -> kimlik ve ad. Kimlik bir kez verilir, ad sonradan değişse de aynı kalır."""

    def __init__(self) -> None:
        try:
            rows = pd.read_csv(config.TEAMS_CSV)[REGISTRY_COLUMNS]
        except FileNotFoundError:
            rows = pd.DataFrame(columns=REGISTRY_COLUMNS)
        self.ids = {int(e): t for e, t in zip(rows["espn_id"], rows["team_id"])}
        self.names = dict(zip(rows["team_id"], rows["name"]))

    def add(self, espn_id: int, source_name: str) -> str:
        if espn_id not in self.ids:
            tid = team_id(source_name)
            if tid in self.names:  # aynı adı taşıyan başka bir kulüp
                log.warning("%r adı iki ayrı kulüpte geçiyor; ikincinin kimliği %s-%d", source_name, tid, espn_id)
                tid = f"{tid}-{espn_id}"
            self.ids[espn_id] = tid
            self.names[tid] = TEAMS[tid][0] if tid in TEAMS else source_name
        return self.ids[espn_id]

    def save(self) -> None:
        rows = [(e, t, self.names[t]) for e, t in sorted(self.ids.items())]
        write_csv_atomic(pd.DataFrame(rows, columns=REGISTRY_COLUMNS), config.TEAMS_CSV)
