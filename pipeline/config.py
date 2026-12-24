"""Pipeline ayarları. Yeni lig eklemek için LEAGUES sözlüğüne bir kayıt eklemek yeterlidir."""
from __future__ import annotations

import os
from dataclasses import dataclass
from datetime import date
from pathlib import Path

PIPELINE_DIR = Path(__file__).resolve().parent
DATA_DIR = PIPELINE_DIR / "data"
SEED_DIR = PIPELINE_DIR / "seed"

HISTORY_CSV = DATA_DIR / "history_matches.csv"
FIXTURES_CSV = DATA_DIR / "fixtures_current.csv"
PLAYERS_CSV = DATA_DIR / "players_current.csv"
STATUS_JSON = DATA_DIR / "daily_status.json"
PLAYER_HISTORY_CSV = DATA_DIR / "player_history.csv"  # 7 günlük oyuncu değişimleri buradan hesaplanır
CONTRACT_MD = PIPELINE_DIR.parent / "docs" / "DATA_CONTRACT.md"
OUTPUT_DIR = PIPELINE_DIR.parent / "web" / "public" / "data"
PLAYERS_SEED_CSV = SEED_DIR / "players_seed.csv"


@dataclass(frozen=True)
class League:
    code: str           # football-data.co.uk kodu
    contract_code: str  # DATA_CONTRACT.md içindeki lig kodu
    name: str
    k_league: float     # lig zorluk katsayısı; en güçlü lig 1.0
    espn_slug: str      # fikstür (ve player_source="espn" ise kadro) kaynağı
    player_source: str  # "fpl" veya "espn"
    team_count: int     # güncel sezondaki takım sayısı
    base_elo: float     # lig ortalaması Elo'su
    relegation_slots: int
    tiebreak: str       # puan eşitliği: "goal_difference" ya da "head_to_head"

    @property
    def matches_per_season(self) -> int:
        return self.team_count * (self.team_count - 1)


# base_elo farkı (250) lig maçlarından hesaplanamaz, çünkü iki lig birbiriyle oynamıyor. Süper Lig'in
# üst düzey oyuncu değerlerini piyasa seviyesine getirecek şekilde seçildi.
LEAGUES: dict[str, League] = {
    "E0": League("E0", "ENG-1", "Premier League", 1.00, "eng.1", "fpl", 20,
                 1700, 3, "goal_difference"),
    "T1": League("T1", "TUR-1", "Süper Lig", 0.75, "tur.1", "espn", 18,
                 1450, 3, "head_to_head"),
}


def season_start_year(today: date | None = None) -> int:
    """Sezon 1 Temmuz'da döner. FUTBOL_SEASON=2026 ile elle sabitlenebilir."""
    if os.environ.get("FUTBOL_SEASON"):
        return int(os.environ["FUTBOL_SEASON"])
    today = today or date.today()
    return today.year if today.month >= 7 else today.year - 1


def season_code(start_year: int) -> str:
    """2026 -> '2627' (football-data.co.uk biçimi)."""
    return f"{start_year % 100:02d}{(start_year + 1) % 100:02d}"


HISTORY_SEASON_COUNT = 5
CURRENT_SEASON = season_start_year()
# Tamamlanmış son 5 sezon. Güncel sezon fetch_daily.py'nin işidir.
HISTORY_SEASONS = list(range(CURRENT_SEASON - HISTORY_SEASON_COUNT, CURRENT_SEASON))

FOOTBALL_DATA_URL = "https://football-data.co.uk/mmz4281/{season}/{league}.csv"
FPL_BOOTSTRAP_URL = "https://fantasy.premierleague.com/api/bootstrap-static/"
ESPN_BASE_URL = "https://site.api.espn.com/apis/site/v2/sports/soccer/{slug}"

HTTP_TIMEOUT = 30
HTTP_RETRIES = 3
HTTP_BACKOFF = 2.0      # saniye; her denemede ikiye katlanır
MAX_RETRY_AFTER = 60    # sunucu daha uzun beklememizi isterse fallback'e geçilir
REQUEST_PAUSE = 0.3     # art arda kadro istekleri arasında

# Kaynak dakika vermiyorsa (ESPN) ilk 11 ve yedek girişlerinden tahmin edilir.
# 10 * 80 + 5 * 20 = 900: beş değişiklik yapan takımın saha oyuncusu dakikası.
MINUTES_PER_START = 80
MINUTES_PER_SUB = 20

MIN_PLAYERS_PER_TEAM = 15

# --- Takım Elo'su ---
# K_BASE ve HOME_ADVANTAGE 2022-2026 maçlarında denendi: K 15-20, avantaj 50-65 en düşük tahmin hatasını verdi.
K_BASE = 20.0             # maçın K'sı = K_BASE * k_league * (derbi ise DERBY_FACTOR)
DERBY_FACTOR = 1.15
HOME_ADVANTAGE = 65.0
SEASON_REGRESSION = 0.20

DERBIES = {frozenset(p) for p in [
    ("galatasaray", "fenerbahce"), ("galatasaray", "besiktas"), ("fenerbahce", "besiktas"),
    ("galatasaray", "trabzonspor"), ("fenerbahce", "trabzonspor"), ("besiktas", "trabzonspor"),
    ("arsenal", "tottenham"), ("arsenal", "chelsea"), ("chelsea", "tottenham"),
    ("liverpool", "everton"), ("man-city", "man-united"), ("liverpool", "man-united"),
    ("newcastle", "sunderland"), ("leeds", "man-united"), ("brighton", "crystal-palace"),
]}

# --- Hücum / savunma çarpanları ---
RATING_HALF_LIFE_DAYS = 180
RATING_PRIOR_GOALS = 12.0  # Elo'dan beklenen değer bu kadar gollük veri ağırlığında sayılır
ELO_TO_LOG_RATING = 0.002  # 100 Elo fark, iki takımın gol oranını yaklaşık 1.5 katına çıkarır

# --- Simülasyon ---
SIMULATIONS = 10_000
SIMULATION_SEED = 2026
# Federasyonun sildiği puanlar elle girilir: {"takim-kimligi": 3}
POINT_DEDUCTIONS: dict[str, int] = {}

# --- Oyuncu Elo'su ---
# player_elo = lig ortalaması + TEAM_WEIGHT * (takım Elo'su - lig ortalaması) + bireysel katkı
# bireysel katkı = süre + skor katkısı + savunma katkısı
TEAM_WEIGHT = 0.50        # 1.0 olsaydı güçlü takımın her oyuncusu şişerdi
ROLE_WEIGHT = 100.0       # her maç 90 dakika oynayan +50, hiç oynamayan -50
ATTACK_WEIGHT = 400.0     # mevki ortalamasının üstündeki her 1.0 (gol + 0.7 asist)/90 için
DEFENSE_WEIGHT = 90.0     # takımın savunma çarpanı ortalamadan 1.0 iyi ise tam süre oynayana
DEFENSE_SHARE = {"GK": 1.0, "DEF": 1.0, "MID": 0.4, "FWD": 0.0}
ASSIST_WEIGHT = 0.7
PERFORMANCE_CAP = 220.0   # skor + savunma katkısının yumuşak sınırı
STATS_PRIOR_MINUTES = 900 # az oynayanın istatistiği mevki ortalamasına bu ağırlıkla çekilir
RESERVE_SHARE = 0.20      # tipik yedeğin süre payı; yedek seviyesi Elo'yu belirler
ESTIMATED_SHARE_PULL = 0.10  # tahmini dakikalar kadro ortalamasına bu oranda çekilir
MAX_ESTIMATED_SHARE = 0.95

# --- impact_elo ---
# impact = süre payı * (player_elo - yedek seviyesi) * dakika/(dakika + 600) * seviye * IMPACT_WEIGHT,
# sonra yumuşak sınır
IMPACT_PRIOR_MINUTES = 600
IMPACT_WEIGHT = 0.5                # bireysel fark takıma bu oranda yansır; yıldızlar sınıra yığılmaz
IMPACT_LEVEL_SCALE = 400.0         # seviye = k_league * exp((takım Elo'su - lig ortalaması) / 400)
IMPACT_LEVEL_RANGE = (0.6, 1.4)    # üstel kısmın sınırları
IMPACT_MIN, IMPACT_MAX = -15.0, 45.0

# --- Piyasa değeri ---
# değer = VALUE_BASE_EUR * exp((player_elo - VALUE_BASE_ELO) / VALUE_ELO_SCALE)
#         * yaş * mevki * k_league * süre
# VALUE_KNEE_EUR üstündeki kısım (değer / eşik) ** 0.75 ile sıkıştırılır; yalnızca süperstarlar 100 milyonu aşar.
# Hedef bantlar: Premier League süperstarı 140-180, elit ilk 11'i 55-100, Süper Lig yıldızları 20-45 milyon euro.
VALUE_KNEE_EUR = 70_000_000
VALUE_KNEE_POWER = 0.75
VALUE_BASE_ELO = 1700.0
VALUE_BASE_EUR = 42_000_000
VALUE_ELO_SCALE = 160.0
VALUE_POSITION = {"GK": 0.65, "DEF": 0.90, "MID": 1.05, "FWD": 1.15}
VALUE_MIN_MINUTES_FACTOR = 0.20  # hiç oynamayan oyuncu; tam süre oynayan 1.0
NEUTRAL_AGE = 25                 # doğum tarihi bilinmeyen oyuncu
MODEL_VERSION = 2                # formül değişince artır: eski modelin kayıtlarıyla fark alınmaz
