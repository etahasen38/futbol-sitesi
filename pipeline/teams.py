"""Takım kimlikleri. Kaynakların farklı yazdığı adları tek kimlikte toplar.

Yeni lig eklerken takımları buraya yaz. Listede olmayan ad kendi slug'ını alır ve
uyarı loglanır; kaynaklar o takımı farklı yazıyorsa maçları eşleşmez.
"""
from __future__ import annotations

import logging
from functools import lru_cache

from common import slugify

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


@lru_cache(maxsize=None)
def team_id(source_name: str) -> str:
    slug = slugify(source_name)
    if slug not in _LOOKUP:
        log.warning("Tanınmayan takım adı: %r, kimlik olarak %r kullanılıyor (teams.py'ye ekle)",
                    source_name, slug)
    return _LOOKUP.get(slug, slug)


def team_name(tid: str) -> str:
    return TEAMS[tid][0] if tid in TEAMS else tid
