# Veri Kontratı

Sürüm: 2.0

`pipeline/` bu dosyaları üretir, `web/` yalnızca okur. İkisi arasındaki tek arayüz bu belgedir. Şema değişecekse önce bu belge güncellenir.

| Dosya (`web/public/data/` altında) | İçerik | Ne zaman yüklenir |
|---|---|---|
| `meta.json` | Güncelleme zamanı, lig listesi, toplamlar | Açılışta |
| `search_index.json` | Bütün takım ve oyuncular, arama için en az alan | Açılışta |
| `uefa_rankings.json` | Avrupa geneli ilk 100 takım ve ilk 100 oyuncu | Avrupa sayfasında |
| `leagues/{lig}.json` | Bir ligin puan durumu, takımları, fikstürü, oyuncuları | O lig açılınca |
| `teams.json`, `players.json`, `fixtures.json` | **Eski dosyalar**, yalnızca `ENG-1` ve `TUR-1` | Arayüz artık okumaz; kaldırılabilir |

## 1. Genel kurallar

- Dosyalar UTF-8 kodlu geçerli JSON'dur. `NaN` ve `Infinity` yazılamaz.
- Listelenen alanların hepsi her kayıtta bulunur. Listede olmayan alan eklenemez.
- `null` yalnızca tabloda "null olabilir" yazan alanlarda kullanılır.
- `id` değerleri benzersizdir ve çalıştırmalar arasında değişmez. Biçim: küçük harf ASCII, rakam ve tire. Oyuncu kimliği `espn-` ile başlar ve transferde aynı kalır.
- Lig kodları: `ENG-1`, `ESP-1`, `GER-1`, `ITA-1`, `FRA-1`, `TUR-1`, `NED-1`, `POR-1`, `BEL-1`, `SCO-1`. UEFA kodları: `UCL`, `UEL`, `UECL`; elemeler `UCL-Q`, `UEL-Q`, `UECL-Q`.
- `season` başlangıç yılıdır: `2026`, 2026/27 sezonudur.
- Zamanlar UTC ve ISO 8601 biçimindedir (`2026-12-24T18:00:00Z`), günler `2026-12-24`.
- Olasılıklar 0 ile 1 arasındadır. Para birimi eurodur ve tam sayıdır.
- `*_delta_7d` = bugünkü değer eksi 7 gün önceki değer. Karşılaştırılacak kayıt yoksa `null` olur; `0` "değişmedi" demektir.
- Bütün Elo'lar tek ölçektedir ve ligler arasında karşılaştırılabilir. `attack_rating` ve `defense_rating` ise lig içidir (lig ortalaması 1.0).

### Hangi alan ölçüm, hangi alan tahmin?

| Alan | Kaynağı |
|---|---|
| Maçlar, skorlar, dakika, gol, asist | ESPN; lig skorları football-data.co.uk ile karşılaştırılır |
| `primary_position`, `secondary_positions` | Son iki sezonun ilk 11'lerindeki dizilişten hesaplanır. Hiç ilk 11'de başlamamış oyuncuda `position_estimated` = `true` olur: mevki, kadro listesindeki kaleci/defans/orta saha/forvet grubundan tahmin edilir |
| `market_value_eur` | **Modelin tahmini.** Lig toplamları Transfermarkt'ın Eylül 2026 toplamlarına ölçeklenmiştir, tek tek oyuncu değerleri oradan alınmaz |
| Oyuncu `history` | **Geriye dönük hesap.** Bugünkü model o güne kadarki maçlarla çalıştırılır; o tarihte yayımlanmış bir piyasa değeri değildir. Eylül 2025'te başlar |
| `age` | ESPN doğum tarihi. Yoksa `null`; değerleme bu oyuncuyu 25 yaşında sayar |

## 2. meta.json

`leagues`, ortalama Elo'ya göre güçlüden zayıfa sıralıdır. `total_matches`, Elo hesabına giren maç sayısıdır (`first_season` sezonundan bugüne).

```json schema=meta
{
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "type": "object",
  "additionalProperties": false,
  "required": ["schema_version", "last_updated", "season", "first_season", "leagues", "uefa_competitions", "total_teams", "total_players", "total_matches"],
  "properties": {
    "schema_version": {"const": "2.0"},
    "last_updated": {"type": "string", "pattern": "^\\d{4}-\\d{2}-\\d{2}T\\d{2}:\\d{2}:\\d{2}Z$"},
    "season": {"type": "integer"},
    "first_season": {"type": "integer"},
    "leagues": {
      "type": "array",
      "items": {
        "type": "object",
        "additionalProperties": false,
        "required": ["id", "name", "country", "file", "team_count", "player_count", "avg_elo", "total_market_value_eur"],
        "properties": {
          "id": {"type": "string", "pattern": "^[A-Z]{3}-[1-9]$"},
          "name": {"type": "string", "minLength": 1},
          "country": {"type": "string", "minLength": 1},
          "file": {"type": "string", "minLength": 1},
          "team_count": {"type": "integer", "minimum": 0},
          "player_count": {"type": "integer", "minimum": 0},
          "avg_elo": {"type": "number", "exclusiveMinimum": 0},
          "total_market_value_eur": {"type": "integer", "minimum": 0}
        }
      }
    },
    "uefa_competitions": {
      "type": "array",
      "items": {
        "type": "object",
        "additionalProperties": false,
        "required": ["id", "name", "k_factor"],
        "properties": {"id": {"enum": ["UCL", "UEL", "UECL"]}, "name": {"type": "string", "minLength": 1}, "k_factor": {"type": "number", "exclusiveMinimum": 0}}
      }
    },
    "total_teams": {"type": "integer", "minimum": 0},
    "total_players": {"type": "integer", "minimum": 0},
    "total_matches": {"type": "integer", "minimum": 0}
  }
}
```

## 3. search_index.json

Takımlarda `team` ve `position` `null` olur. Oyuncularda `team`, takımın `id`'sidir; adı aynı dosyadaki takım kaydındadır.

```json schema=search_index
{
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "type": "array",
  "items": {
    "type": "object",
    "additionalProperties": false,
    "required": ["id", "name", "type", "team", "league", "position", "elo", "market_value_eur"],
    "properties": {
      "id": {"type": "string", "pattern": "^[a-z0-9]+(-[a-z0-9]+)*$"},
      "name": {"type": "string", "minLength": 1},
      "type": {"enum": ["team", "player"]},
      "team": {"type": ["string", "null"]},
      "league": {"type": "string", "pattern": "^[A-Z]{3}-[1-9]$"},
      "position": {"enum": ["GK", "CB", "LB", "RB", "DM", "CM", "AM", "LW", "RW", "ST", null]},
      "elo": {"type": "integer"},
      "market_value_eur": {"type": "integer", "minimum": 0}
    }
  }
}
```

## 4. uefa_rankings.json

Yalnızca kapsamdaki on ligin takım ve oyuncuları sıralanır. Takımlar `elo`, oyuncular `player_elo` değerine göredir.

```json schema=uefa_rankings
{
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "type": "object",
  "additionalProperties": false,
  "required": ["last_updated", "teams", "players"],
  "properties": {
    "last_updated": {"type": "string", "pattern": "^\\d{4}-\\d{2}-\\d{2}T\\d{2}:\\d{2}:\\d{2}Z$"},
    "teams": {
      "type": "array",
      "items": {
        "type": "object",
        "additionalProperties": false,
        "required": ["rank", "id", "name", "league", "elo", "elo_delta_7d", "attack_rating", "defense_rating", "total_market_value_eur", "avg_age", "squad_size"],
        "properties": {
          "rank": {"type": "integer", "minimum": 0},
          "id": {"type": "string", "pattern": "^[a-z0-9]+(-[a-z0-9]+)*$"},
          "name": {"type": "string", "minLength": 1},
          "league": {"type": "string", "pattern": "^[A-Z]{3}-[1-9]$"},
          "elo": {"type": "number", "exclusiveMinimum": 0},
          "elo_delta_7d": {"type": ["number", "null"]},
          "attack_rating": {"type": "number", "exclusiveMinimum": 0},
          "defense_rating": {"type": "number", "exclusiveMinimum": 0},
          "total_market_value_eur": {"type": "integer", "minimum": 0},
          "avg_age": {"type": ["number", "null"]},
          "squad_size": {"type": "integer", "minimum": 0}
        }
      },
      "maxItems": 100
    },
    "players": {
      "type": "array",
      "items": {
        "type": "object",
        "additionalProperties": false,
        "required": ["rank", "id", "name", "team_id", "team", "league", "primary_position", "age", "player_elo", "elo_delta_7d", "impact_elo", "market_value_eur"],
        "properties": {
          "rank": {"type": "integer", "minimum": 0},
          "id": {"type": "string", "pattern": "^[a-z0-9]+(-[a-z0-9]+)*$"},
          "name": {"type": "string", "minLength": 1},
          "team_id": {"type": "string", "pattern": "^[a-z0-9]+(-[a-z0-9]+)*$"},
          "team": {"type": "string", "minLength": 1},
          "league": {"type": "string", "pattern": "^[A-Z]{3}-[1-9]$"},
          "primary_position": {"enum": ["GK", "CB", "LB", "RB", "DM", "CM", "AM", "LW", "RW", "ST"]},
          "age": {"type": ["integer", "null"], "minimum": 14, "maximum": 60},
          "player_elo": {"type": "number", "exclusiveMinimum": 0},
          "elo_delta_7d": {"type": ["number", "null"]},
          "impact_elo": {"type": "number", "minimum": -15, "maximum": 45},
          "market_value_eur": {"type": "integer", "minimum": 0}
        }
      },
      "maxItems": 100
    }
  }
}
```

## 5. leagues/{lig}.json

**standings**: bugünkü sıra ve sezon sonu simülasyonu (10.000 sezon). `expected_points` sezon sonu ortalama puandır. `relegation_prob` yalnızca doğrudan düşme sıralarını kapsar, play-off sırasını kapsamaz. İskoçya'da 33. haftadan sonraki bölünme de simüle edilir.

**teams**: `elo_history` ay sonu Elo'larıdır; takımın bu on ligden birinde olmadığı sezonlar atlanır. `total_market_value_eur` ve `avg_age` güncel kadrodan hesaplanır. `attack_rating` yüksekse, `defense_rating` düşükse iyidir. Beklenen gol:

```text
ev_golü        = ligin maç başı ev golü ortalaması        × ev.attack_rating        × deplasman.defense_rating
deplasman_golü = ligin maç başı deplasman golü ortalaması × deplasman.attack_rating × ev.defense_rating
```

What-If simülatörü kadro değişikliğini bunun üstüne ekler. Takımın hücum değişimi `Δh`, çıkan ve gelen oyuncuların `attack_impact_elo` toplamıdır (çıkan eksi, gelen artı); savunma değişimi `Δs` aynı biçimde `defense_impact_elo`'dan gelir:

- `ev_golü × exp(0.0035 × (Δh_ev − Δs_deplasman))`
- `deplasman_golü × exp(0.0035 × (Δh_deplasman − Δs_ev))`

**fixtures**: ligin bilinen bütün maçları. Ertelenen maç `SCHEDULED` kalır ve kimliği değişmez. `FINISHED` maçta iki gol alanı da doludur, `SCHEDULED` maçta ikisi de `null` olur.

**players**:

| Alan | Açıklama |
|---|---|
| `primary_position` | `GK`, `CB`, `LB`, `RB`, `DM`, `CM`, `AM`, `LW`, `RW`, `ST`. Üçlü savunmanın kanat beki `LB`/`RB` sayılır |
| `secondary_positions` | En çok iki yan mevki: ilk 11 süresinin en az %12'si ve en az 150 dakika |
| `is_external_uefa` | Oyuncu ilk kez on ligin dışındaki bir takımın UEFA maçında göründü, sonra kapsamdaki bir takıma geldi. İlk 3 maçında Elo'su sönümlenir (1. maçta farkın %25'i, 2.'de %50'si, 3.'de %75'i sayılır). Bu sezon lig ve UEFA'da toplam 270 dakikaya ulaşmadan `uefa_rankings.json`'a ve haftanın kazananları/kaybedenleri listesine girmez |
| `minutes_season`, `goals_season`, `assists_season` | Bu sezon ligde |
| `minutes_uefa` | Bu sezon UEFA maçlarında, elemeler dahil |
| `impact_elo` | Oyuncu çıkınca takımın kaybedeceği Elo. Kıyas, aynı mevkideki en iyi yedekledir (aşağıda) |
| `attack_impact_elo`, `defense_impact_elo` | `impact_elo`'nun mevkiye göre bölünmüş hali; toplamları `impact_elo`'dur |
| `season_stats` | Bu sezonun lig ve UEFA maçları birlikte (elemeler dahil). `ga` = gol + asist; `*_per_90` ve `avg_minutes` hiç oynamayanda `null`. `clean_sheets` yalnızca `GK`, `CB`, `LB`, `RB` için doludur: takımının gol yemediği ve oyuncunun en az 60 dakika oynadığı maçlar. `by_competition` aynı sayıları `league` ve `uefa` olarak ayırır |
| `season_stats.percentiles` | On ligde aynı asıl mevkideki, bu sezon en az 270 dakika oynamış oyuncular arasındaki yer: en düşük 0, en yüksek 99. Oyuncunun kendisi 270 dakikanın altındaysa `null` |
| `history` | Ay sonu ve bugünkü `elo` ile `market_value_eur`. Hiç oynamamış oyuncuda yalnızca bugün vardır |
| `recent_matches` | Bu sezon oynadığı son 6 maç, en yenisi başta. `elo_delta` ve `value_delta` o gün sonu ile bir önceki günün farkıdır; ilk maçında `null`. `value_delta` ilk değerleme döneminde de `null` olur |

`impact_elo` = süre payı × (`player_elo` − yedeğin Elo'su) × dakika/(dakika + 600) × takım seviyesi × 0.5, [-15, +45] aralığında yumuşakça sınırlanır. Yedek, takımın hiçbir mevkisinde asıl olmayan oyuncular arasından seçilir. Yedeğin yalnızca yan mevkisi uyuyorsa, sıradan yedek seviyesinin üstündeki Elo'su %85 sayılır. Değer eksi olabilir: yedeği o an daha formdadır.

Değer iki adımda hesaplanır. Önce oyuncunun o günkü **hedef değeri** bulunur: Elo × üst kuyruk × yaş × mevki × süre × çok yönlülük primi (bir yan mevkide %3, ikide %5) × UEFA primi (son bir yıldaki dakikaya göre UCL en çok %10, UEL %5, UECL %2) × hücum/yaş primi × ligin piyasa çarpanı. `market_value_eur` bu hedefi yavaşça izler.

- **Elo:** değer Elo ile üstel artar. Mevkisinin ortalamasından belirgin biçimde iyi üreten oyuncuda ("parlak"), liginin en güçlü ligden zayıflığının %5'i, düzenli UEFA maçı oynuyorsa %15'e kadarı geri verilir; az süre almasının Elo'suna etkisi de kısmen geri eklenir. Bu düzeltmeler yalnızca değerlemededir, `player_elo` değişmez.
- **Üst kuyruk:** mevkisinin ilk %5'ine ve ilk %1'ine giren oyuncuda artış her eşikte dikleşir. 27 yaşından sonra azalır, 31'de biter.
- **Hücum/yaş primi:** 20-27 yaşındaki parlak `ST`, `LW`, `RW` ve `AM` oyuncusunda en çok %20.
- 60 milyon euronun üstü sıkıştırılır, lig toplamları Transfermarkt'ın Eylül 2026 toplamlarına ayarlanır.
- **Atalet:** her maçta değer, hedefle arasındaki farkın %12'sini kapatır. Gol +%0,8, asist +%0,5 ekler; bu pay takım sonucuna bağlı değildir. Bir maçtaki toplam değişim lig maçında en çok +%3,5 / −%2,5, UEFA maçında +%5 / −%3 olur ve hiçbir maçta +2,5 / −2 milyon euroyu geçmez.
- **Gol/asist koruması:** gol ya da asist yapan oyuncunun değeri o maçta düşmez. Kırmızı kart gören ya da kendi kalesine atan bu korumadan yararlanmaz.
- **İlk değerleme:** kayıtlardaki ilk 15 maçında değer, hedeflerin son maçlara ağırlık veren ortalamasıdır ve yukarıdaki sınırlar uygulanmaz. Bu dönemde `value_delta` ve `value_delta_7d` `null` olur.
- 14 günden uzun süre oynamayan oyuncunun değeri hedefe günde en çok binde 1 yaklaşır.

`player_elo` içindeki takım payı takımın son 10 maçtaki ortalama Elo'sundan gelir; tek bir sonuç oyuncunun Elo'sunu sert değiştirmez.

```json schema=league
{
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "type": "object",
  "additionalProperties": false,
  "required": ["id", "name", "country", "season", "last_updated", "standings", "teams", "fixtures", "players"],
  "properties": {
    "id": {"type": "string", "pattern": "^[A-Z]{3}-[1-9]$"},
    "name": {"type": "string", "minLength": 1},
    "country": {"type": "string", "minLength": 1},
    "season": {"type": "integer"},
    "last_updated": {"type": "string", "pattern": "^\\d{4}-\\d{2}-\\d{2}T\\d{2}:\\d{2}:\\d{2}Z$"},
    "standings": {
      "type": "array",
      "items": {
        "type": "object",
        "additionalProperties": false,
        "required": [
          "position",
          "team_id",
          "played",
          "won",
          "drawn",
          "lost",
          "goals_for",
          "goals_against",
          "goal_difference",
          "points",
          "expected_points",
          "title_prob",
          "top4_prob",
          "relegation_prob"
        ],
        "properties": {
          "position": {"type": "integer", "minimum": 1},
          "team_id": {"type": "string", "pattern": "^[a-z0-9]+(-[a-z0-9]+)*$"},
          "played": {"type": "integer", "minimum": 0},
          "won": {"type": "integer", "minimum": 0},
          "drawn": {"type": "integer", "minimum": 0},
          "lost": {"type": "integer", "minimum": 0},
          "goals_for": {"type": "integer", "minimum": 0},
          "goals_against": {"type": "integer", "minimum": 0},
          "goal_difference": {"type": "integer"},
          "points": {"type": "integer"},
          "expected_points": {"type": "number"},
          "title_prob": {"type": "number", "minimum": 0, "maximum": 1},
          "top4_prob": {"type": "number", "minimum": 0, "maximum": 1},
          "relegation_prob": {"type": "number", "minimum": 0, "maximum": 1}
        }
      }
    },
    "teams": {
      "type": "array",
      "items": {
        "type": "object",
        "additionalProperties": false,
        "required": ["id", "name", "elo", "elo_delta_7d", "attack_rating", "defense_rating", "total_market_value_eur", "avg_age", "squad_size", "elo_history"],
        "properties": {
          "id": {"type": "string", "pattern": "^[a-z0-9]+(-[a-z0-9]+)*$"},
          "name": {"type": "string", "minLength": 1},
          "elo": {"type": "number", "exclusiveMinimum": 0},
          "elo_delta_7d": {"type": ["number", "null"]},
          "attack_rating": {"type": "number", "exclusiveMinimum": 0},
          "defense_rating": {"type": "number", "exclusiveMinimum": 0},
          "total_market_value_eur": {"type": "integer", "minimum": 0},
          "avg_age": {"type": ["number", "null"]},
          "squad_size": {"type": "integer", "minimum": 0},
          "elo_history": {
            "type": "array",
            "items": {
              "type": "object",
              "additionalProperties": false,
              "required": ["date", "elo"],
              "properties": {"date": {"type": "string", "pattern": "^\\d{4}-\\d{2}-\\d{2}$"}, "elo": {"type": "number", "exclusiveMinimum": 0}}
            }
          }
        }
      }
    },
    "fixtures": {
      "type": "array",
      "items": {
        "type": "object",
        "additionalProperties": false,
        "required": ["id", "date", "home_team_id", "away_team_id", "status", "home_goals", "away_goals"],
        "properties": {
          "id": {"type": "string", "pattern": "^[a-z0-9]+(-[a-z0-9]+)*$"},
          "date": {"type": "string", "pattern": "^\\d{4}-\\d{2}-\\d{2}T\\d{2}:\\d{2}:\\d{2}Z$"},
          "home_team_id": {"type": "string", "pattern": "^[a-z0-9]+(-[a-z0-9]+)*$"},
          "away_team_id": {"type": "string", "pattern": "^[a-z0-9]+(-[a-z0-9]+)*$"},
          "status": {"enum": ["FINISHED", "SCHEDULED"]},
          "home_goals": {"type": ["integer", "null"], "minimum": 0},
          "away_goals": {"type": ["integer", "null"], "minimum": 0}
        },
        "if": {"properties": {"status": {"const": "FINISHED"}}},
        "then": {"properties": {"home_goals": {"type": "integer"}, "away_goals": {"type": "integer"}}},
        "else": {"properties": {"home_goals": {"type": "null"}, "away_goals": {"type": "null"}}}
      }
    },
    "players": {
      "type": "array",
      "items": {
        "type": "object",
        "additionalProperties": false,
        "required": [
          "id",
          "name",
          "team_id",
          "primary_position",
          "secondary_positions",
          "position_estimated",
          "is_external_uefa",
          "age",
          "minutes_season",
          "goals_season",
          "assists_season",
          "minutes_uefa",
          "player_elo",
          "elo_delta_7d",
          "impact_elo",
          "attack_impact_elo",
          "defense_impact_elo",
          "market_value_eur",
          "value_delta_7d",
          "season_stats",
          "history",
          "recent_matches"
        ],
        "properties": {
          "id": {"type": "string", "pattern": "^[a-z0-9]+(-[a-z0-9]+)*$"},
          "name": {"type": "string", "minLength": 1},
          "team_id": {"type": "string", "pattern": "^[a-z0-9]+(-[a-z0-9]+)*$"},
          "primary_position": {"enum": ["GK", "CB", "LB", "RB", "DM", "CM", "AM", "LW", "RW", "ST"]},
          "secondary_positions": {"type": "array", "items": {"enum": ["GK", "CB", "LB", "RB", "DM", "CM", "AM", "LW", "RW", "ST"]}, "maxItems": 2, "uniqueItems": true},
          "position_estimated": {"type": "boolean"},
          "is_external_uefa": {"type": "boolean"},
          "age": {"type": ["integer", "null"], "minimum": 14, "maximum": 60},
          "minutes_season": {"type": "integer", "minimum": 0},
          "goals_season": {"type": "integer", "minimum": 0},
          "assists_season": {"type": "integer", "minimum": 0},
          "minutes_uefa": {"type": "integer", "minimum": 0},
          "player_elo": {"type": "number", "exclusiveMinimum": 0},
          "elo_delta_7d": {"type": ["number", "null"]},
          "impact_elo": {"type": "number", "minimum": -15, "maximum": 45},
          "attack_impact_elo": {"type": "number", "minimum": -15, "maximum": 45},
          "defense_impact_elo": {"type": "number", "minimum": -15, "maximum": 45},
          "market_value_eur": {"type": "integer", "minimum": 0},
          "value_delta_7d": {"type": ["integer", "null"]},
          "season_stats": {
            "type": "object",
            "additionalProperties": false,
            "required": ["matches", "minutes", "goals", "assists", "ga", "goals_per_90", "assists_per_90", "ga_per_90", "avg_minutes", "yellow_cards", "red_cards", "clean_sheets", "by_competition", "percentiles"],
            "properties": {
              "matches": {"type": "integer", "minimum": 0},
              "minutes": {"type": "integer", "minimum": 0},
              "goals": {"type": "integer", "minimum": 0},
              "assists": {"type": "integer", "minimum": 0},
              "ga": {"type": "integer", "minimum": 0},
              "goals_per_90": {"type": ["number", "null"], "minimum": 0},
              "assists_per_90": {"type": ["number", "null"], "minimum": 0},
              "ga_per_90": {"type": ["number", "null"], "minimum": 0},
              "avg_minutes": {"type": ["number", "null"], "minimum": 0},
              "yellow_cards": {"type": "integer", "minimum": 0},
              "red_cards": {"type": "integer", "minimum": 0},
              "clean_sheets": {"type": ["integer", "null"], "minimum": 0},
              "by_competition": {
                "type": "object",
                "additionalProperties": false,
                "required": ["league", "uefa"],
                "patternProperties": {
                  "^(league|uefa)$": {
                    "type": "object",
                    "additionalProperties": false,
                    "required": ["matches", "minutes", "goals", "assists"],
                    "properties": {
                      "matches": {"type": "integer", "minimum": 0},
                      "minutes": {"type": "integer", "minimum": 0},
                      "goals": {"type": "integer", "minimum": 0},
                      "assists": {"type": "integer", "minimum": 0}
                    }
                  }
                }
              },
              "percentiles": {
                "type": ["object", "null"],
                "additionalProperties": false,
                "required": ["elo_pct", "attack_impact_pct", "defense_impact_pct", "ga_per_90_pct", "minutes_pct"],
                "patternProperties": {"_pct$": {"type": "integer", "minimum": 0, "maximum": 99}}
              }
            }
          },
          "history": {
            "type": "array",
            "items": {
              "type": "object",
              "additionalProperties": false,
              "required": ["date", "elo", "market_value_eur"],
              "properties": {
                "date": {"type": "string", "pattern": "^\\d{4}-\\d{2}-\\d{2}$"},
                "elo": {"type": "number", "exclusiveMinimum": 0},
                "market_value_eur": {"type": "integer", "minimum": 0}
              }
            }
          },
          "recent_matches": {
            "type": "array",
            "items": {
              "type": "object",
              "additionalProperties": false,
              "required": ["date", "competition", "opponent", "opponent_elo", "minutes", "goals", "assists", "elo_delta", "value_delta"],
              "properties": {
                "date": {"type": "string", "pattern": "^\\d{4}-\\d{2}-\\d{2}$"},
                "competition": {"type": "string", "minLength": 1},
                "opponent": {"type": "string", "minLength": 1},
                "opponent_elo": {"type": "integer"},
                "minutes": {"type": "integer", "minimum": 0},
                "goals": {"type": "integer", "minimum": 0},
                "assists": {"type": "integer", "minimum": 0},
                "elo_delta": {"type": ["number", "null"]},
                "value_delta": {"type": ["integer", "null"]}
              }
            },
            "maxItems": 8
          }
        }
      }
    }
  }
}
```

## 6. Eski dosyalar

Arayüz v2.0'dan beri bunları okumaz; pipeline kaldırılana kadar üretmeyi sürdürür. Şemaları 1.3 sürümüyle aynıdır, değerleri yeni modelden gelir. `position` on mevkinin gruplanmış halidir: `GK`; `DEF` = `CB`, `LB`, `RB`; `MID` = `DM`, `CM`, `AM`; `FWD` = `LW`, `RW`, `ST`. Dosyalar kaldırılınca bu bölüm de silinir.

```json schema=teams
{
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "type": "array",
  "items": {
    "type": "object",
    "additionalProperties": false,
    "required": ["id", "name", "league", "elo", "elo_delta_7d", "attack_rating", "defense_rating", "played", "points", "expected_points", "title_prob", "top4_prob", "relegation_prob", "last_updated"],
    "properties": {
      "id": { "type": "string", "pattern": "^[a-z0-9]+(-[a-z0-9]+)*$" },
      "name": { "type": "string", "minLength": 1 },
      "league": { "type": "string", "pattern": "^[A-Z]{3}-[1-9]$" },
      "elo": { "type": "number", "exclusiveMinimum": 0 },
      "elo_delta_7d": { "type": ["number", "null"] },
      "attack_rating": { "type": "number", "exclusiveMinimum": 0 },
      "defense_rating": { "type": "number", "exclusiveMinimum": 0 },
      "played": { "type": "integer", "minimum": 0 },
      "points": { "type": "integer" },
      "expected_points": { "type": "number" },
      "title_prob": { "type": "number", "minimum": 0, "maximum": 1 },
      "top4_prob": { "type": "number", "minimum": 0, "maximum": 1 },
      "relegation_prob": { "type": "number", "minimum": 0, "maximum": 1 },
      "last_updated": { "type": "string", "pattern": "^\\d{4}-\\d{2}-\\d{2}T\\d{2}:\\d{2}:\\d{2}Z$" }
    }
  }
}
```

```json schema=players
{
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "type": "array",
  "items": {
    "type": "object",
    "additionalProperties": false,
    "required": ["id", "name", "team_id", "position", "age", "minutes_season", "player_elo", "elo_delta_7d", "impact_elo", "market_value_eur", "value_delta_7d"],
    "properties": {
      "id": { "type": "string", "pattern": "^[a-z0-9]+(-[a-z0-9]+)*$" },
      "name": { "type": "string", "minLength": 1 },
      "team_id": { "type": "string", "pattern": "^[a-z0-9]+(-[a-z0-9]+)*$" },
      "position": { "enum": ["GK", "DEF", "MID", "FWD"] },
      "age": { "type": ["integer", "null"], "minimum": 14, "maximum": 60 },
      "minutes_season": { "type": "integer", "minimum": 0 },
      "player_elo": { "type": "number", "exclusiveMinimum": 0 },
      "elo_delta_7d": { "type": ["number", "null"] },
      "impact_elo": { "type": "number", "minimum": -15, "maximum": 45 },
      "market_value_eur": { "type": "integer", "minimum": 0 },
      "value_delta_7d": { "type": ["integer", "null"] }
    }
  }
}
```

```json schema=fixtures
{
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "type": "array",
  "items": {
    "type": "object",
    "additionalProperties": false,
    "required": ["id", "league", "date", "home_team_id", "away_team_id", "status", "home_goals", "away_goals"],
    "properties": {
      "id": { "type": "string", "pattern": "^[a-z0-9]+(-[a-z0-9]+)*$" },
      "league": { "type": "string", "pattern": "^[A-Z]{3}-[1-9]$" },
      "date": { "type": "string", "pattern": "^\\d{4}-\\d{2}-\\d{2}T\\d{2}:\\d{2}:\\d{2}Z$" },
      "home_team_id": { "type": "string", "pattern": "^[a-z0-9]+(-[a-z0-9]+)*$" },
      "away_team_id": { "type": "string", "pattern": "^[a-z0-9]+(-[a-z0-9]+)*$" },
      "status": { "enum": ["FINISHED", "SCHEDULED"] },
      "home_goals": { "type": ["integer", "null"], "minimum": 0 },
      "away_goals": { "type": ["integer", "null"], "minimum": 0 }
    },
    "if": { "properties": { "status": { "const": "FINISHED" } } },
    "then": { "properties": { "home_goals": { "type": "integer" }, "away_goals": { "type": "integer" } } },
    "else": { "properties": { "home_goals": { "type": "null" }, "away_goals": { "type": "null" } } }
  }
}
```

## 7. Dosyalar arası kurallar

JSON Schema bunları denetleyemez; pipeline yazmadan önce kontrol eder ve biri bozulursa dosyaların hiçbirini güncellemez.

1. Her takım kimliği, aynı ligin takım listesinde vardır. Bir maçın iki takımı farklıdır.
2. `played`, takımın `FINISHED` maç sayısına eşittir.
3. Her ligde `title_prob` toplamı 1, `top4_prob` toplamı 4, `relegation_prob` toplamı doğrudan düşen takım sayısıdır (±0.01). Her takımda `title_prob` ≤ `top4_prob`.
4. `attack_impact_elo` + `defense_impact_elo` = `impact_elo`. Asıl mevki yan mevkilerde yer almaz.
5. `search_index.json` ile lig dosyaları aynı takım ve oyuncuları içerir; `meta.json` toplamları bunlarla aynıdır.
