"""Pipeline ayarları. Yeni lig eklemek için LEAGUES sözlüğüne bir kayıt eklemek yeterlidir."""
from __future__ import annotations

import os
from dataclasses import dataclass
from datetime import date
from pathlib import Path

PIPELINE_DIR = Path(__file__).resolve().parent
CACHE_DIR = PIPELINE_DIR / "cache"
MATCHES_DIR = CACHE_DIR / "matches"    # {yarışma}/{sezon}.csv
LINEUPS_DIR = CACHE_DIR / "lineups"    # {yarışma}/{yıl-ay}.csv
TEAMS_CSV = CACHE_DIR / "teams.csv"
PLAYERS_CSV = CACHE_DIR / "players.csv"
SQUADS_CSV = CACHE_DIR / "squads.csv"
NATIONAL_DIR = CACHE_DIR / "national"  # matches/{takvim yılı}.csv, teams.csv, squads.csv
STATS_DIR = CACHE_DIR / "stats"
INTERVENTIONS_DIR = CACHE_DIR / "interventions"
SNAPSHOTS_DIR = CACHE_DIR / "snapshots"  # {lig}.json: her hafta başındaki şampiyonluk ihtimalleri
INCIDENTS_CSV = CACHE_DIR / "incidents.csv"  # kartlar ve kendi kalesine goller
CONTRACT_MD = PIPELINE_DIR.parent / "docs" / "DATA_CONTRACT.md"
OUTPUT_DIR = PIPELINE_DIR.parent / "web" / "public" / "data"


@dataclass(frozen=True)
class League:
    code: str              # football-data.co.uk kodu
    contract_code: str     # DATA_CONTRACT.md içindeki lig kodu
    name: str
    country: str
    espn_slug: str
    team_count: int        # güncel sezondaki takım sayısı
    relegation_slots: int  # doğrudan düşenler; play-off oynayan sıra sayılmaz
    tiebreak: str          # puan eşitliği: "goal_difference", "head_to_head" ya da "wins"
    market_target_eur: int # ligin Transfermarkt'taki toplam kadro değeri
    market_factor: float   # toplamı hedefe getiren çarpan; run_pipeline.py --calibrate-market ile hesaplanır
    split_after: int = 0   # 0 değilse lig bu haftadan sonra üst ve alt yarı olarak ayrılır

    @property
    def expected_fixtures(self) -> int:
        """Sezon başında bilinen maç sayısı (İskoçya'da bölünme öncesi 33 hafta)."""
        return self.team_count * (self.split_after or 2 * (self.team_count - 1)) // 2


# Piyasa toplamları: Transfermarkt verisi, SportingPedia derlemesi, 21 Eylül 2026.
LEAGUES: dict[str, League] = {lg.contract_code: lg for lg in [
    League("E0", "ENG-1", "Premier League", "England", "eng.1", 20, 3, "goal_difference", 13_160_000_000, 0.734),
    League("SP1", "ESP-1", "La Liga", "Spain", "esp.1", 20, 3, "head_to_head", 5_880_000_000, 0.587),
    League("D1", "GER-1", "Bundesliga", "Germany", "ger.1", 18, 2, "goal_difference", 4_930_000_000, 0.618),
    League("I1", "ITA-1", "Serie A", "Italy", "ita.1", 20, 3, "head_to_head", 5_860_000_000, 0.67),
    League("F1", "FRA-1", "Ligue 1", "France", "fra.1", 18, 2, "goal_difference", 3_940_000_000, 0.581),
    League("T1", "TUR-1", "Süper Lig", "Türkiye", "tur.1", 18, 3, "head_to_head", 1_700_000_000, 0.834),
    League("N1", "NED-1", "Eredivisie", "Netherlands", "ned.1", 18, 2, "goal_difference", 1_300_000_000, 0.414),
    League("P1", "POR-1", "Liga Portugal", "Portugal", "por.1", 18, 2, "head_to_head", 1_830_000_000, 0.565),
    League("B1", "BEL-1", "Belgian Pro League", "Belgium", "bel.1", 18, 2, "wins", 980_780_000, 0.495),
    League("SC0", "SCO-1", "Scottish Premiership", "Scotland", "sco.1", 12, 1, "goal_difference",
           386_480_000, 0.926, split_after=33),
]}
# Mevcut web arayüzünün okuduğu teams/players/fixtures.json yalnızca bu ligleri içerir.
LEGACY_LEAGUES = ("ENG-1", "TUR-1")


@dataclass(frozen=True)
class Cup:
    code: str
    name: str
    espn_slug: str
    k_factor: float     # Elo K çarpanı
    value_factor: float # turnuvada düzenli oynayan oyuncunun değer çarpanı
    qualifier: bool = False


CUPS: dict[str, Cup] = {c.code: c for c in [
    Cup("UCL", "UEFA Champions League", "uefa.champions", 1.25, 1.10),
    Cup("UEL", "UEFA Europa League", "uefa.europa", 1.10, 1.05),
    Cup("UECL", "UEFA Conference League", "uefa.europa.conf", 1.05, 1.02),
    # Elemeler Elo'ya normal K ile girer, oyuncu değerine prim getirmez.
    Cup("UCL-Q", "UEFA Champions League Qualifying", "uefa.champions_qual", 1.0, 1.0, True),
    Cup("UEL-Q", "UEFA Europa League Qualifying", "uefa.europa_qual", 1.0, 1.0, True),
    Cup("UECL-Q", "UEFA Conference League Qualifying", "uefa.europa.conf_qual", 1.0, 1.0, True),
]}
COMPETITIONS: dict[str, League | Cup] = {**LEAGUES, **CUPS}


def season_start_year(today: date | None = None) -> int:
    """Sezon 1 Temmuz'da döner. FUTBOL_SEASON=2026 ile elle sabitlenebilir."""
    if os.environ.get("FUTBOL_SEASON"):
        return int(os.environ["FUTBOL_SEASON"])
    today = today or date.today()
    return today.year if today.month >= 7 else today.year - 1


def season_code(start_year: int) -> str:
    """2026 -> '2627' (football-data.co.uk biçimi)."""
    return f"{start_year % 100:02d}{(start_year + 1) % 100:02d}"


# Başlangıçlar sabittir. "Son 5 sezon" gibi kayan bir pencere, yeni sezon açılınca herkesin Elo'sunu maçsız değiştirirdi.
FIRST_SEASON = 2021
FIRST_LINEUP_SEASON = 2025  # maç kadroları bu sezondan başlar; mevki ölçeği de bu sezonun tamamından ölçülür
CURRENT_SEASON = season_start_year()
HISTORY_SEASONS = list(range(FIRST_SEASON, CURRENT_SEASON))
LINEUP_SEASONS = list(range(FIRST_LINEUP_SEASON, CURRENT_SEASON + 1))

FOOTBALL_DATA_URL = "https://football-data.co.uk/mmz4281/{season}/{league}.csv"
ESPN_BASE_URL = "https://site.api.espn.com/apis/site/v2/sports/soccer/{slug}"
# Savunma müdahalesi yalnızca bu adreste vardır; takım × maç başına bir istek.
ESPN_LEADERS_URL = "https://sports.core.api.espn.com/v2/sports/soccer/leagues/{slug}/events/{event}/competitions/{event}/competitors/{team}/leaders"
INTERVENTION_REQUESTS = 2500   # bir çalıştırmada en çok; kalanı sonraki gün

HTTP_TIMEOUT = 30
HTTP_RETRIES = 3
HTTP_BACKOFF = 2.0      # saniye; her denemede ikiye katlanır
MAX_RETRY_AFTER = 60    # sunucu daha uzun beklememizi isterse çekim bırakılır, cache kullanılır
HTTP_WORKERS = 6        # aynı anda en çok bu kadar istek

MIN_PLAYERS_PER_TEAM = 15

# --- Takım Elo'su: 10 lig ve UEFA maçları tek havuzda ---
# Delta = K_BASE * yarışma çarpanı * derbi * G * (S - E). K, 2023-2026 maçlarındaki tahmin hatasına göre seçildi.
K_BASE = 20.0
DERBY_FACTOR = 1.15
HOME_ADVANTAGE = 65.0
ANCHOR_LEAGUE, ANCHOR_ELO = "ENG-1", 1700.0  # başlangıçta bu ligin ortalaması; diğerleri buna göre öğrenilir
# Başlangıç Elo'ları ilk iki sezonun lig + UEFA sonuçlarından tek seferde kestirilir (Bradley-Terry).
CALIBRATION_SEASONS = 2
TEAM_PRIOR_SD = 150.0      # takımın lig ortalamasından sapması için beklenen genişlik
OUTSIDE_PRIOR_SD = 180.0   # kapsam dışı liglerden gelen UEFA rakipleri için

DERBIES = {frozenset(p) for p in [
    ("galatasaray", "fenerbahce"), ("galatasaray", "besiktas"), ("fenerbahce", "besiktas"),
    ("galatasaray", "trabzonspor"), ("fenerbahce", "trabzonspor"), ("besiktas", "trabzonspor"),
    ("arsenal", "tottenham"), ("arsenal", "chelsea"), ("chelsea", "tottenham"),
    ("liverpool", "everton"), ("man-city", "man-united"), ("liverpool", "man-united"),
    ("newcastle", "sunderland"), ("leeds", "man-united"), ("brighton", "crystal-palace"),
    ("real-madrid", "barcelona"), ("real-madrid", "atletico-madrid"), ("sevilla", "real-betis"),
    ("athletic-club", "real-sociedad"), ("barcelona", "espanyol"),
    ("bayern-munich", "borussia-dortmund"), ("borussia-dortmund", "schalke-04"),
    ("hamburg-sv", "st-pauli"), ("hamburg-sv", "werder-bremen"), ("fc-cologne", "borussia-monchengladbach"),
    ("ac-milan", "internazionale"), ("internazionale", "juventus"), ("as-roma", "lazio"), ("juventus", "torino"),
    ("paris-saint-germain", "marseille"), ("lyon", "saint-etienne"), ("nice", "as-monaco"), ("lens", "lille"),
    ("ajax-amsterdam", "feyenoord-rotterdam"), ("ajax-amsterdam", "psv-eindhoven"),
    ("feyenoord-rotterdam", "psv-eindhoven"), ("feyenoord-rotterdam", "sparta-rotterdam"),
    ("benfica", "sporting-cp"), ("benfica", "fc-porto"), ("fc-porto", "sporting-cp"),
    ("braga", "vitoria-de-guimaraes"),
    ("club-brugge", "anderlecht"), ("club-brugge", "cercle-brugge-ksv"), ("anderlecht", "standard-liege"),
    ("anderlecht", "union-st-gilloise"), ("celtic", "rangers"), ("hibernian", "heart-of-midlothian"),
    ("dundee", "dundee-united"),
]}

# --- Hücum / savunma çarpanları (lig içi, ortalama 1.0) ---
RATING_HALF_LIFE_DAYS = 180
RATING_PRIOR_GOALS = 12.0  # Elo'dan beklenen değer bu kadar gollük veri ağırlığında sayılır
ELO_TO_LOG_RATING = 0.002  # 100 Elo fark, iki takımın gol oranını yaklaşık 1.5 katına çıkarır

# --- Simülasyon ---
SIMULATIONS = 10_000
SIMULATION_SEED = 2026
# Federasyonun sildiği puanlar elle girilir: {"takim-kimligi": 3}
POINT_DEDUCTIONS: dict[str, int] = {}

# --- UEFA turnuvaları ---
# On lig dışındaki takımların lig verisi olmadığı için goller yalnızca Elo'dan bulunur:
# hücum = exp(UEFA_ELO_TO_GOALS * (Elo - turnuva ortalaması)), savunma = 1 / hücum. Katsayı ve eşit güçteki iki
# takımın ev ve deplasman golü, 2024/25'ten beri oynanan 1.355 UEFA maçından Poisson regresyonuyla kestirildi.
UEFA_ELO_TO_GOALS = 0.0019
UEFA_GOALS = {"UCL": (1.85, 1.40), "UEL": (1.55, 1.21), "UECL": (1.53, 1.05)}
UEFA_TEAMS, UEFA_TOP8, UEFA_PLAYOFF = 36, 8, 24   # ilk 8 son 16'ya, 9-24 play-off'a kalır
UEFA_LEAGUE_STAGE = "league-phase"
UEFA_KNOCKOUTS = ("knockout-round-playoffs", "round-of-16", "quarterfinals", "semifinals", "final")
EXTRA_TIME_SHARE = 1 / 3         # uzatmada beklenen gol, 90 dakikanınkinin bu kadarı

# --- Milli takımlar ---
# Kulüp Elo'sundan ayrı bir ölçektir: ilk yılların sonuçlarından kestirilir, UEFA ülkelerinin ortalaması sabitlenir.
NATIONAL_FIRST_YEAR = 2021       # 1 Ocak'tan bugüne; sabittir, yılbaşında milli Elo değişmez
NATIONAL_CALIBRATION_YEARS = 2
NATIONAL_ANCHOR = ("UEFA", 1600.0)
NATIONAL_PRIOR_SD = 300.0        # ülkelerin kendi konfederasyonlarının ortalamasından sapması
NATIONAL_K_BASE = 16.0           # 2024-2026 milli maçlarındaki tahmin hatasına göre seçildi
# ESPN kodu: (K çarpanı, konfederasyon; belirsizse None, final turnuvası mı)
NATIONAL_COMPETITIONS: dict[str, tuple[float, str | None, bool]] = {
    "fifa.world": (3.0, None, True), "fifa.wcq.ply": (2.0, None, True), "global.finalissima": (2.0, None, True),
    "uefa.euro": (2.5, None, True), "conmebol.america": (2.5, None, True), "caf.nations": (2.5, None, True),
    "afc.asian.cup": (2.5, None, True), "concacaf.gold": (2.5, None, True),
    "uefa.nations": (2.0, "UEFA", False), "uefa.euroq": (2.0, "UEFA", False), "fifa.worldq.uefa": (2.0, "UEFA", False),
    "fifa.worldq.conmebol": (2.0, "CONMEBOL", False),
    "caf.nations_qual": (2.0, "CAF", False), "fifa.worldq.caf": (2.0, "CAF", False),
    "fifa.worldq.afc": (2.0, "AFC", False), "afc.cupq": (2.0, "AFC", False),
    "concacaf.nations.league": (2.0, "CONCACAF", False), "fifa.worldq.concacaf": (2.0, "CONCACAF", False),
    "fifa.worldq.ofc": (2.0, "OFC", False), "fifa.friendly": (1.0, None, False)}
# Milli maçların oyuncu Elo'sundaki ve değerindeki ağırlığı; lig maçı 1.0'dır, hazırlık maçı sayılmaz. Türler ESPN koduyla eşleşir.
INTERNATIONAL_WEIGHTS = {"INT-WC": 1.50, "INT-CONT": 1.35, "INT-Q": 1.10, "INT-F": 0.0}
INTERNATIONAL_KIND = {
    "fifa.world": "INT-WC", "fifa.friendly": "INT-F",
    **dict.fromkeys(("uefa.euro", "conmebol.america", "caf.nations", "afc.asian.cup", "concacaf.gold", "global.finalissima"), "INT-CONT")}
# Milli maçlar bu günden sonra yeni sezona yazılır; böylece Dünya Kupası ve EURO biten sezonda kalır.
INTERNATIONAL_SEASON_START = "08-01"
# Zayıf rakibe atılan gol daha az sayılır: exp(ELO_TO_LOG_RATING * (rakibin milli Elo'su - 1600)), bu aralıkta
INTERNATIONAL_OPPONENT_RANGE = (0.3, 1.3)
NATIONAL_TOP = 80
# Son kadro sırayla buralarda aranır; ilk dolu olan kullanılır.
NATIONAL_ROSTERS = ("fifa.friendly", "uefa.nations", "concacaf.nations.league", "fifa.world")
NATIONAL_SQUAD_SIZE = 26
NATIONAL_SQUAD_MIN = {"GK": 3, "CB": 4, **dict.fromkeys(("LB", "RB", "DM", "CM", "AM", "LW", "RW", "ST"), 2)}
NATIONAL_SLOTS = {"CB": 2}       # 4-2-3-1; yazılmayan mevkilerde bir kişi
NATIONAL_SECONDARY_PENALTY = 25.0  # yan mevkisinde oynayan milli oyuncunun Elo kaybı

# --- Mevkiler ---
POSITIONS = ("GK", "CB", "LB", "RB", "DM", "CM", "AM", "LW", "RW", "ST")
# ESPN'in dizilişteki 1-11 yer numarası -> mevki. Aynı dizilişte aynı numara hep aynı yerdir.
FORMATION_SLOTS = {k: v.split() for k, v in {
    "4-2-3-1": "GK RB LB DM CB CB RW CM ST AM LW",
    "4-3-3": "GK RB LB DM CB CB CM CM ST RW LW",
    "4-4-2": "GK RB LB CM CB CB RW CM ST ST LW",
    "4-1-4-1": "GK RB LB DM CB CB RW CM ST CM LW",
    "4-4-1-1": "GK RB LB CM CB CB RW CM ST AM LW",
    "4-5-1": "GK RB LB CM CB CB RW CM ST AM LW",
    "4-1-3-2": "GK RB LB DM CB CB RW AM ST ST LW",
    "4-1-2-1-2": "GK RB LB DM CB CB CM AM ST ST CM",
    "4-3-1-2": "GK RB LB DM CB CB CM AM ST ST CM",
    "4-3-2-1": "GK RB LB DM CB CB CM CM ST AM AM",
    "4-2-2-2": "GK RB LB CM CB CB RW CM ST ST LW",
    "3-4-2-1": "GK RB LB CB CB CB CM CM ST AM AM",
    "3-4-3": "GK RB LB CB CB CB CM CM ST RW LW",
    "3-4-1-2": "GK RB LB CB CB CB CM CM AM ST ST",
    "3-5-2": "GK RB LB CB CB CB CM CM ST ST CM",
    "3-5-1-1": "GK RB LB CB CB CB CM CM ST AM CM",
    "3-1-4-2": "GK RB LB CB CB CB CM DM ST ST CM",
    "3-2-4-1": "GK CM CM CB CB CB AM AM ST RW LW",
    "3-3-3-1": "GK CM CM CB CB CB AM CM ST RW LW",
    "3-4-3-d": "GK RB LB CB CB DM AM CM ST RW LW",
    "5-3-2": "GK RB LB CB CB CB CM CM ST ST CM",
    "5-4-1": "GK RB LB CB CB CB RW CM ST CM LW",
}.items()}
# Hiç ilk 11'de başlamamış oyuncunun mevkisi kadro listesindeki gruptan tahmin edilir.
GROUP_POSITION = {"GK": "GK", "DEF": "CB", "MID": "CM", "FWD": "ST"}
POSITION_GROUP = {"GK": "GK", "CB": "DEF", "LB": "DEF", "RB": "DEF", "DM": "MID", "CM": "MID", "AM": "MID",
                  "LW": "FWD", "RW": "FWD", "ST": "FWD"}
SECONDARY_MIN_SHARE = 0.12    # yan mevki: ilk 11 dakikalarının en az bu kadarı...
SECONDARY_MIN_MINUTES = 150   # ...ve en az bu kadar dakika

# --- Oyuncu Elo'su ---
# player_elo = takım sonuçlarının payı + süre + mevki performansı. İlk pay, oyuncunun ilk maçında takım seviyesinden başlar:
# lig ortalaması + TEAM_WEIGHT * (takım Elo'su - lig ortalaması)
# Bütün istatistikler üstel ağırlıklıdır: FORM_HALF_LIFE_MATCHES önceki maç yarım sayılır.
# Zaman takvimle değil maçla ölçülür: kulübün maçı yokken (yaz arası, devre arası, milli ara) hiçbir pay eskimez.
FORM_HALF_LIFE_MATCHES = 25  # süre payında kulübün, performansta oyuncunun oynadığı maç sayısı
POSITION_HALF_LIFE_MATCHES = 25  # asıl mevki: oyuncunun bu kadar maç önceki ilk 11 dakikaları yarım sayılır
TEAM_FORM_MATCHES = 10    # takımın payı son bu kadar maçtaki Elo'sunun ortalamasıdır; tek sonuç oyuncuyu cezalandırmaz
TEAM_WEIGHT = 0.50        # 1.0 olsaydı güçlü takımın her oyuncusu şişerdi
ROLE_WEIGHT = 100.0       # takımının her dakikasını oynayan +50, hiç oynamayan -50
ROLE_PRIOR_MATCHES = 3.0  # yeni oyuncunun süre payı bu kadar maçlık RESERVE_SHARE ile harmanlanır
RESERVE_SHARE = 0.20
PERFORMANCE_ELO = 60.0    # mevkisindeki düzenli oyunculardan bir standart sapma iyi olmanın karşılığı (performance.py)
STATS_PRIOR_MINUTES = 900 # az oynayanın skoru mevki ortalamasına bu ağırlıkla çekilir
# Mevki skorunun sinyalleri ve ağırlıkları.
# adjusted_plus_minus: oyuncu sahadayken atılan ve yenen gollerin, rakibin Elo'suna göre beklenen gol farkından farkı;
# defending: bunun yalnızca yenen gol kısmı; shot_stopping: isabetli şutlarda ortalama kaleciden fazla kurtarış;
# discipline: faul ve kartlar (eksi)
# interventions: savunma müdahaleleri (top kapma, pas arası, uzaklaştırma...), yarışma ve mevki ortalamasına göre. Kaynakta
# 2026/27'de başlar. Oyuncunun kalıcı bir özelliğidir (iki yarı arası korelasyon 0,4-0,55) ama takımının sonraki sonuçlarını
# öngörmez; bu yüzden ağırlığı sınırlıdır.
_FULL_BACK = {"defending": 0.18, "adjusted_plus_minus": 0.18, "interventions": 0.15, "clean_sheet": 0.05, "assists": 0.16,
              "key_passes": 0.16, "goals": 0.04, "discipline": 0.08}
_WINGER = {"goals": 0.27, "assists": 0.19, "shots_on_target": 0.11, "shots": 0.08, "key_passes": 0.19, "fouled": 0.06,
           "adjusted_plus_minus": 0.10}
SCORE_WEIGHTS = {
    "GK": {"shot_stopping": 0.32, "defending": 0.25, "clean_sheet": 0.18, "adjusted_plus_minus": 0.10, "saves": 0.10, "discipline": 0.05},
    "CB": {"defending": 0.28, "adjusted_plus_minus": 0.22, "interventions": 0.20, "clean_sheet": 0.08, "goals": 0.06, "assists": 0.06, "discipline": 0.10},
    "LB": _FULL_BACK, "RB": _FULL_BACK,
    "DM": {"adjusted_plus_minus": 0.30, "interventions": 0.18, "defending": 0.12, "key_passes": 0.15, "goals": 0.07, "assists": 0.08, "fouled": 0.04, "discipline": 0.06},
    "CM": {"adjusted_plus_minus": 0.28, "interventions": 0.07, "defending": 0.05, "key_passes": 0.19, "goals": 0.19, "assists": 0.14, "fouled": 0.04, "discipline": 0.04},
    "AM": {"goals": 0.30, "assists": 0.20, "key_passes": 0.20, "adjusted_plus_minus": 0.15, "shots_on_target": 0.10, "fouled": 0.05},
    "LW": _WINGER, "RW": _WINGER,
    "ST": {"goals": 0.42, "assists": 0.13, "shots_on_target": 0.14, "shots": 0.09, "key_passes": 0.08, "fouled": 0.04, "adjusted_plus_minus": 0.10},
}
# Müdahale ölçeği bu günlerden bir kez öğrenilir ve sabittir; kayarsa oynamayanların Elo'su değişir.
INTERVENTION_FIT_DAYS = ("2026-07-01", "2026-12-31")
INTERVENTION_MIN_MATCHES = 20   # yarışma × mevki ortalaması için en az bu kadar 90 dakika
INTERVENTION_EDGE = 0.04        # takımın her 100 Elo üstünlüğünde beklenen müdahale bu oranda azalır
FOUL_CARD_SHARE, RED_CARD_WEIGHT = 0.15, 3.0   # sarı kart = 1
SCORE_MIN_MATCHES = 8                          # yayılım, en az bu kadar 90 dakika oynayanlardan ölçülür
SCORE_MIN_SPREAD, SCORE_MIN_TOTAL = 0.02, 0.2  # az veride skorun sıçramasını önleyen alt sınırlar
PERFORMANCE_CAP = 220.0   # mevki performansının yumuşak sınırı
MISSED_COUNTED = 2        # süre payı, oynanan maçta ondan önce kaçırılan en çok bu kadar maçı da hesaba katar
# Elo yalnızca oynanan resmi maçta değişir. Takım sonucunun payı: oynadığı dakika kadar, takımının sonucu ile oyuncunun kendi
# seviyesine göre beklenen sonuç arasındaki fark bu katsayıyla eklenir. TEAM_WEIGHT gibi takım K'sinin yarısıdır.
RESULT_K = 10.0
RESULT_GAP, RESULT_GAP_LIMIT = 60.0, 300.0  # oyuncunun payı takımının düzeyinden her 60 Elo uzakta hız bir kat daha artar
MATCH_ELO_LIMIT = 30.0    # tek maçta en çok değişim

# --- impact_elo ---
# impact = süre payı * katkı * dakika/(dakika + 600) * seviye * IMPACT_WEIGHT, sonra sınır
# katkı  = IMPACT_TEAM_PART * (Elo - takım seviyesi) + kalanı * max(0, Elo - yedeğin Elo'su)
# Süre payı bu sezon takımının dakikalarındaki paydır. Elo'lar "effective"tir: payı USAGE_FULL_SHARE'in altında olanınki
# sıradan yedeğin seviyesine çekilir; oynamayan oyuncunun eski kulübünden gelen Elo'su kimsenin yedeği sayılmaz.
IMPACT_TEAM_PART = 0.5
USAGE_FULL_SHARE = 0.5
USAGE_PRIOR_MATCHES = 3
# Asıl 11: bu sezon takımının dakikalarının bu payından fazlasında oynayan önceliklidir
ELEVEN_MIN_SHARE = 0.20
ELEVEN_ELO_WEIGHT = 0.0005       # süreler yakınsa güçlü olan oynar: 100 Elo, süre payının %5'i kadar sayılır
# Yan mevkisi kayıtlı olmasa da o slota doğal olarak geçebilen asıl mevkiler
ELEVEN_NEIGHBOURS = {"DM": ("CM",), "CM": ("DM", "AM"), "AM": ("CM", "LW", "RW"), "LW": ("RW", "AM"), "RW": ("LW", "AM")}
NEIGHBOUR_WEIGHT = 0.75
SECONDARY_BACKUP_WEIGHT = 0.85   # yan mevkisi uyan yedeğin, yedek tabanının üstündeki Elo'su bu oranda sayılır
NO_BACKUP_PENALTY = 15.0         # mevkide yedek yoksa (ya da daha kötüyse) yerine sıradan yedekten bu kadar zayıf biri oynar
IMPACT_PRIOR_MINUTES = 600
IMPACT_WEIGHT = 0.5
IMPACT_LEVEL_SCALE = 400.0       # seviye = exp((takım Elo'su - 1700) / 400)
IMPACT_LEVEL_RANGE = (0.4, 1.4)
IMPACT_MIN, IMPACT_MAX = -15.0, 45.0
# impact_elo'nun hücuma giden payı; kalanı savunmaya gider.
ATTACK_SPLIT = {"GK": 0.0, "CB": 0.10, "LB": 0.30, "RB": 0.30, "DM": 0.30, "CM": 0.50, "AM": 0.80,
                "LW": 0.85, "RW": 0.85, "ST": 0.95}

# --- Mevki gücü (positional_strength) ---
# ham = STARTER_WEIGHT * ilk 11'dekilerin ortalama Elo'su + kalanı * sıradaki yedeğin Elo'su
# skor = 50 + (ham - POSITION_SCORE_ELO) / POSITION_SCORE_STEP, 0-100 arasında. Ölçek sabittir: on ligde bir mevkinin
# asıl oyuncuları ortalama 1555, en iyileri 1950 Elo'dadır. web/src/sim/strength.ts aynı sayıları kullanır.
STARTER_WEIGHT = 0.80
POSITION_SCORE_ELO, POSITION_SCORE_STEP = 1560.0, 8.0
POSITION_LINES = {"GK": ("GK",), "DEF": ("CB", "LB", "RB"), "MID": ("DM", "CM", "AM"), "ATT": ("LW", "RW", "ST")}
DEPTH_RESERVES = 6               # What-If için mevki başına yazılan en çok yedek

# --- Dış ligden gelen oyuncular (is_external_uefa) ---
# Cache'te ilk kez kapsam dışı bir takımın UEFA maçında görünen oyuncunun lig geçmişi bilinmez. Kapsamdaki
# ilk maçlarında Elo'su takımının sıradan yedeğinden başlar ve bu kadar maç sönümlenerek açılır.
EXTERNAL_DAMPED_MATCHES = 3
EXTERNAL_MIN_MINUTES = 270   # Avrupa ilk 100'üne ve haftanın listesine girmek için bu sezon (lig + UEFA)

# --- Piyasa değeri ---
# değer = VALUE_BEND_EUR * exp((değer Elo'su - VALUE_BEND_ELO) / VALUE_ELO_SCALE) * üst kuyruk * yaş * mevki * süre
#         * çok yönlülük * UEFA * hücum/yaş primi * ligin market_factor'ı; eşiğin üstü sıkıştırılır.
# Değer Elo'su, player_elo'ya parlak oyuncunun lig ve süre kaybının bir kısmını geri ekler. Katsayılar,
# Aralık 2026 Transfermarkt değerlerine (dünya ilk 100, Süper Lig ilk 10, Süper Lig kadroları) göre seçildi.
VALUE_ELO_SCALE = 110.0
# Bu Elo'daki değer; üstünde eğri yumuşar, aynı Elo farkı değeri daha az artırır
VALUE_BEND_ELO, VALUE_BEND_EUR = 1550.0, 11_000_000
VALUE_ELO_SCALE_TOP = 170.0
VALUE_KNEE_EUR = 60_000_000
VALUE_KNEE_POWER = 0.40
# 31 yaşından sonra değerin yumuşak tavanı (milyon euro, en büyük lig): yeniden satış pazarı daralır. Öteki liglerde tavan, lig
# toplamının en büyüğe oranının bu üssü kadar düşüktür. Kaleciler iki yaş genç sayılır.
VALUE_AGE_CAPS = ((29.5, 400.0), (30.5, 180.0), (31.5, 100.0), (32.5, 80.0), (33.5, 72.0), (34.5, 40.0), (35.5, 22.0), (36.5, 12.0), (38.5, 6.0))
VALUE_CAP_LEAGUE_POWER, VALUE_CAP_SHARPNESS = 0.45, 4
VALUE_CAP_KEEPER_YEARS = 2
# Parlaklık (0-1): mevki ortalamasının üstündeki performans / bu kadar Elo
VALUE_TALENT_ELO = 120.0
# Performans her mevkide aynı ölçekte Elo'dur, ama piyasa iyi kaleciye ve savunmacıya iyi hücumcu kadar ödemez:
# değer hesabında performansın bu kadarı sayılır.
VALUE_PERFORMANCE_SHARE = {"GK": 0.40, "CB": 0.45, "LB": 0.70, "RB": 0.70, "DM": 0.80, "CM": 0.90, "AM": 1.0,
                           "LW": 1.0, "RW": 1.0, "ST": 1.0}
# Lig toplamlarının en büyük ligle makası bu üsle daralır: 0 olsa Transfermarkt toplamlarının aynısı, 1 olsa bütün ligler eşit
VALUE_LEAGUE_SOFTENING = 0.10
# En güçlü ligle ortalama Elo farkının parlak oyuncuya geri verilen payı; ikincisi düzenli UEFA oynayana eklenir
VALUE_LEAGUE_RELIEF, VALUE_LEAGUE_RELIEF_UEFA = 0.10, 0.10
# Parlak oyuncunun eksik süresinden kaybettiği Elo'nun geri verilen payı; süre payı buradan yüksekse kayıp yoktur
VALUE_ABSENCE_RELIEF, VALUE_ABSENCE_SHARE = 0.35, 0.75
# Mevkisinin ilk %5'ine ve %1'ine giren oyuncuda her 100 Elo için ek üstel artış; 27 yaştan sonra azalır
VALUE_TAIL = ((0.95, 0.25), (0.99, 0.25))
# Eşikler, mevki başına değer Elo'su; `--calibrate-market` bugünkü dağılımdan hesaplar
VALUE_TAIL_ELO = {
    "GK": (1821, 1899), "CB": (1797, 1888), "LB": (1832, 1908), "RB": (1811, 1912), "DM": (1871, 1953),
    "CM": (1799, 1944), "AM": (1831, 1977), "LW": (1851, 1928), "RW": (1842, 2005), "ST": (1801, 1941),
}
VALUE_TAIL_AGES = (27, 31)                    # ilk yaşa kadar tam, ikincide sıfır
VALUE_ATTACK_POSITIONS = ("ST", "LW", "RW", "AM")
VALUE_ATTACK_PREMIUM = 0.20                   # parlaklığı tam olan genç hücumcuya
VALUE_ATTACK_AGES = (17, 20, 27, 30)          # 20-27 arasında tam, iki yanda sıfıra iner
VALUE_POSITION = {"GK": 0.65, "CB": 0.95, "LB": 0.85, "RB": 0.85, "DM": 1.0, "CM": 1.05, "AM": 1.1,
                  "LW": 1.15, "RW": 1.15, "ST": 1.15}
VALUE_MIN_MINUTES_FACTOR = 0.10
VALUE_FULL_SHARE = 0.50                       # süre çarpanı bu payda 1.0'a ulaşır
VERSATILITY_PREMIUM = (0.0, 0.03, 0.05)  # 0, 1 ve 2 yan mevki
UEFA_FULL_MINUTES = 540                  # son 365 günde bu kadar UEFA dakikası primin tamamını getirir
NEUTRAL_AGE = 25                         # doğum tarihi bilinmeyen oyuncu
VALUE_MIN_EUR = 50_000

# --- Değerin ataleti ---
# Yukarıdaki formül "hedef değer"i verir. Yayımlanan değer her maçta hedefle arasındaki log farkın VALUE_PULL kadarını
# kapatır; gol ve asist takım sonucundan bağımsız olarak eklenir; toplam değişim sınırlanır.
# İlk maçlarda oyuncu henüz tanınmaz: değer, son maçlara daha çok ağırlık veren bir ortalamadır ve maç başı değişim yazılmaz.
VALUE_START_MATCHES, VALUE_START_GAIN = 15, 4
VALUE_PULL = 0.12
VALUE_GOAL_BONUS, VALUE_ASSIST_BONUS = 0.008, 0.005
VALUE_SCORER_FLOOR = 0.001                      # gol ya da asist yapanın maçtaki en az artışı (kırmızı kart ve kendi kalesine gol hariç)
VALUE_LEAGUE_LIMITS = (0.025, 0.035)            # lig maçında en çok düşüş ve artış oranı
VALUE_UEFA_LIMITS = (0.03, 0.05)
VALUE_MATCH_LIMIT_EUR = (2_000_000, 2_500_000)  # tek maçta en çok düşüş ve artış, oran ne olursa olsun
# Kulübü resmi maç oynarken art arda 0 dakika alan oyuncunun değeri: ilk VALUE_MISSED_FREE maçta değişmez, sonraki her maçta
# VALUE_MISSED_LOSS düşer, toplam kayıp VALUE_MISSED_LOSS_CAP'i geçmez. Oynadıkça değer, hedefine doğru olağan adımlarla döner.
VALUE_MISSED_FREE = 3
VALUE_MISSED_LOSS, VALUE_MISSED_LOSS_CAP = 0.02, 0.35
VALUE_INTERNATIONAL_CUP_WEIGHT = 1.1            # ağırlığı en az bu olan milli maçta UEFA sınırları geçerlidir

# Yaş çarpanı: yeniden satış değeri. Noktalar yaş ortalarıdır (27.5 = 27 yaşındaki oyuncu), aradakiler doğrusal bulunur.
# 17-22 potansiyel primi, 23-26 zirve; hücumda düşüş 31'den sonra daha sert, stoperde daha yumuşaktır, kalecide 32'den sonra başlar.
_YOUNG = ((17.5, 1.25), (22.5, 1.05), (23.5, 1.0))
_AGE_BASE = (*_YOUNG, (26.5, 1.0), (27.5, 0.95), (28.5, 0.88), (29.5, 0.80), (30.5, 0.70))
_AGE_NORMAL = (*_AGE_BASE, (31.5, 0.55), (32.5, 0.47), (33.5, 0.41), (34.5, 0.22), (35.5, 0.14), (36.5, 0.10), (38.5, 0.08))
_AGE_ATTACK = (*_YOUNG, (26.5, 1.0), (27.5, 0.94), (28.5, 0.88), (29.5, 0.77), (30.5, 0.70),
               (31.5, 0.50), (32.5, 0.44), (33.5, 0.40), (34.5, 0.21), (35.5, 0.13), (36.5, 0.09), (38.5, 0.08))
_AGE_CENTRE_BACK = (*_AGE_BASE, (31.5, 0.58), (32.5, 0.53), (33.5, 0.47), (34.5, 0.24), (35.5, 0.16), (36.5, 0.10), (38.5, 0.08))
_AGE_KEEPER = (*_YOUNG, (32.5, 1.0), (33.5, 0.80), (34.5, 0.50), (35.5, 0.32), (36.5, 0.20), (38.5, 0.13), (40.5, 0.08))
AGE_CURVES = {"GK": _AGE_KEEPER, "CB": _AGE_CENTRE_BACK, **dict.fromkeys(("LB", "RB", "DM", "CM"), _AGE_NORMAL),
              **dict.fromkeys(("AM", "LW", "RW", "ST"), _AGE_ATTACK)}

# --- Çıktılar ---
WEEKLY_MOVERS = 10          # haftanın listelerinde yön başına oyuncu
SEASON_MOVERS = 15          # lig dosyasındaki sezon listelerinde
SEASON_MOVERS_ALL = 25      # bütün ligler bir arada
MOVER_MIN_MINUTES = 270     # sezon listesine girmek için bu sezonki en az süre (lig + UEFA)
RECENT_MATCHES = 6
PERCENTILE_MIN_MINUTES = 270   # mevki kıyasına bu sezon (lig + UEFA) en az bu kadar oynayan girer
CLEAN_SHEET_POSITIONS = ("GK", "CB", "LB", "RB")
CLEAN_SHEET_MIN_MINUTES = 60
PLAYER_HISTORY_WARMUP_DAYS = 45  # ilk maç kadrosundan bu kadar gün sonrasına kadar geçmiş yazılmaz
UEFA_TOP = 100
