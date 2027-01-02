# Veri Kontratı

Sürüm: 3.4

`pipeline/` bu dosyaları üretir, `web/` yalnızca okur. İkisi arasındaki tek arayüz bu belgedir. Şema değişecekse önce bu belge güncellenir.

| Dosya (`web/public/data/` altında) | İçerik | Ne zaman yüklenir |
|---|---|---|
| `meta.json` | Güncelleme zamanı, lig listesi, toplamlar | Açılışta |
| `search_index.json` | Bütün takım ve oyuncular, arama için en az alan | Açılışta |
| `explore.json` | Liste filtrelerinin arama dosyasında olmayan alanları: yaş, uyruk, etki, mevki güçleri | Oyuncular ve takımlar listesinde |
| `uefa_rankings.json` | Avrupa geneli ilk 100 takım ve ilk 100 oyuncu | Arayüz artık okumaz; aynı sıralama Keşfet sayfasında `explore.json` ile yapılır |
| `uefa_tournaments.json` | UCL, UEL ve UECL: puan durumu, olasılıklar, takımlar, maçlar | UEFA sayfasında |
| `national_teams.json` | En güçlü 80 milli takım: Elo, geçmiş, 26 kişilik kadro | Milli takım sayfalarında |
| `matches/{yarışma}.json` | Oynanmış maçlarda süre alan oyuncular; on lig ve `UCL`, `UEL`, `UECL` | Oynanmış maçın sayfasında |
| `leagues/{lig}.json` | Bir ligin puan durumu, takımları, fikstürü, oyuncuları | O lig açılınca |
| `weekly/{lig}.json` | Haftalık özet: takımların Elo ve şampiyonluk ihtimali değişimi, haftanın ve sezonun yükselen/düşen oyuncuları | Lig sayfasının özet, oyuncular ve sezon sekmelerinde |
| `season_movers.json` | Sezonun yükselen/düşen oyuncuları, bütün ligler bir arada | Sezon sekmesinde "Tüm ligler" seçilince |
| `teams.json`, `players.json`, `fixtures.json` | **Eski dosyalar**, yalnızca `ENG-1` ve `TUR-1` | Arayüz artık okumaz; kaldırılabilir |

## 1. Genel kurallar

- Dosyalar UTF-8 kodlu geçerli JSON'dur. `NaN` ve `Infinity` yazılamaz.
- Listelenen alanların hepsi her kayıtta bulunur. Listede olmayan alan eklenemez.
- `null` yalnızca tabloda "null olabilir" yazan alanlarda kullanılır.
- `id` değerleri benzersizdir ve çalıştırmalar arasında değişmez. Biçim: küçük harf ASCII, rakam ve tire. Oyuncu kimliği `espn-` ile başlar ve transferde aynı kalır.
- Lig kodları: `ENG-1`, `ESP-1`, `GER-1`, `ITA-1`, `FRA-1`, `TUR-1`, `NED-1`, `POR-1`, `BEL-1`, `SCO-1`. UEFA kodları: `UCL`, `UEL`, `UECL`; elemeler `UCL-Q`, `UEL-Q`, `UECL-Q`.
- `season` başlangıç yılıdır: `2026`, 2026/27 sezonudur.
- Zamanlar UTC ve ISO 8601 biçimindedir (`2026-12-24T18:00:00Z`), günler `2026-12-24`.
- Maç kimliği `{yarışma}-{sezon}-{ev}-{deplasman}` biçimindedir (`tur-1-2026-galatasaray-besiktas`, `ucl-q-2026-…`), tarih içermez; web, maçın hangi dosyada olduğunu kimlikten bulur. Aynı sahadaki ikinci maç `-2` alır.
- Olasılıklar 0 ile 1 arasındadır. Para birimi eurodur ve tam sayıdır.
- `*_delta_7d` = bugünkü değer eksi 7 gün önceki değer. Karşılaştırılacak kayıt yoksa `null` olur; `0` "değişmedi" demektir.
- Bütün Elo'lar tek ölçektedir ve ligler arasında karşılaştırılabilir. `attack_rating` ve `defense_rating` ise lig içidir (lig ortalaması 1.0).

### Hangi alan ölçüm, hangi alan tahmin?

| Alan | Kaynağı |
|---|---|
| Maçlar, skorlar, dakika, gol, asist | ESPN; lig skorları football-data.co.uk ile karşılaştırılır |
| `primary_position`, `secondary_positions` | Son iki sezonun ilk 11'lerindeki dizilişten hesaplanır. Hiç ilk 11'de başlamamış oyuncuda `position_estimated` = `true` olur: mevki, kadro listesindeki kaleci/defans/orta saha/forvet grubundan tahmin edilir |
| `market_value_eur` | **Modelin tahmini.** Lig toplamları Transfermarkt'ın Eylül 2026 toplamlarına göre ölçeklenmiştir (küçük liglerle makas biraz daraltılır), tek tek oyuncu değerleri oradan alınmaz |
| Oyuncu `history` | **Geriye dönük hesap.** Bugünkü model o güne kadarki maçlarla çalıştırılır; o tarihte yayımlanmış bir piyasa değeri değildir. Eylül 2025'te başlar |
| `nationality` | Oyuncu açıklanmış son milli kadrolardan birindeyse o ülke, değilse ESPN'deki vatandaşlığı. Yazım `national_teams.json`'daki `name` ile aynıdır; bilinmiyorsa `null` |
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
    "schema_version": {"const": "3.4"},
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

### explore.json

`search_index.json` ile aynı takım ve oyuncular, `id` ile eşlenir. `minutes` ve `ga_per_90`, bu sezonun lig ve UEFA maçlarıdır (`season_stats` ile aynı). Takımlarda `positions`, `positional_strength` skorlarıdır; takımın kullanmadığı mevki `null` olur.

```json schema=explore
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
        "required": ["id", "elo_delta_7d", "avg_age", "lines", "positions"],
        "properties": {
          "id": {"type": "string", "pattern": "^[a-z0-9]+(-[a-z0-9]+)*$"},
          "elo_delta_7d": {"type": ["number", "null"]},
          "avg_age": {"type": ["number", "null"]},
          "lines": {
            "type": "object",
            "additionalProperties": false,
            "required": ["GK", "DEF", "MID", "ATT"],
            "properties": {"GK": {"type": "number", "minimum": 0, "maximum": 100}, "DEF": {"type": "number", "minimum": 0, "maximum": 100}, "MID": {"type": "number", "minimum": 0, "maximum": 100}, "ATT": {"type": "number", "minimum": 0, "maximum": 100}}
          },
          "positions": {
            "type": "object",
            "required": ["GK", "CB", "LB", "RB", "DM", "CM", "AM", "LW", "RW", "ST"],
            "propertyNames": {"enum": ["GK", "CB", "LB", "RB", "DM", "CM", "AM", "LW", "RW", "ST"]},
            "additionalProperties": {"type": ["number", "null"], "minimum": 0, "maximum": 100}
          }
        }
      }
    },
    "players": {
      "type": "array",
      "items": {
        "type": "object",
        "additionalProperties": false,
        "required": ["id", "secondary_positions", "position_estimated", "nationality", "age", "elo_delta_7d", "impact_elo", "minutes", "ga_per_90"],
        "properties": {
          "id": {"type": "string", "pattern": "^espn-[0-9]+$"},
          "secondary_positions": {"type": "array", "maxItems": 2, "items": {"enum": ["GK", "CB", "LB", "RB", "DM", "CM", "AM", "LW", "RW", "ST"]}},
          "position_estimated": {"type": "boolean"},
          "nationality": {"type": ["string", "null"], "minLength": 1},
          "age": {"type": ["integer", "null"]},
          "elo_delta_7d": {"type": ["number", "null"]},
          "impact_elo": {"type": "number"},
          "minutes": {"type": "integer", "minimum": 0},
          "ga_per_90": {"type": ["number", "null"], "minimum": 0}
        }
      }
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

## 5. uefa_tournaments.json

Üç turnuvanın lig aşaması ve 10.000 simülasyonla bulunan olasılıkları. Kurası çekilmemiş turnuva listede yoktur (sezon başı).

**standings**: UEFA'nın eşitlik sırasıyla: puan, averaj, atılan gol, deplasman golü, galibiyet, deplasman galibiyeti, rakiplerin toplam puanı. Disiplin puanı ve kulüp katsayısı veride olmadığı için hesaba katılmaz; bunlara kalan eşitlik kurayla, lig aşaması bittiyse tablodaki sırayla bozulur. `top8_prob` + `playoff_prob` (9-24) + `eliminated_prob` (25-36) = 1. `final_prob` finale çıkma, `title_prob` şampiyonluk olasılığıdır.

**Eleme turları**: play-off ve son 16 eşleşmeleri UEFA'nın sıraya bağlı ikililerinden kurayla çekilir (9/10 ile 23/24, …, 15/16 ile 17/18; sonra 1/2 ile 15-18'in galibi, …, 7/8 ile 9/10/23/24'ün galibi). Üst sıradaki takım rövanşı evinde oynar; onu eleyen yerini devralır. Beraberlikte uzatma, sonra yazı tura (penaltılar). Kurası çekilmiş turda gerçek eşleşmeler ve oynanmış maçlar kullanılır.

**teams**: `attack_rating` ve `defense_rating` yalnızca Elo'dan gelir ve turnuva içidir: `hücum = exp(0.0019 × (elo − turnuva ortalaması))`, `savunma = 1 / hücum`. Beklenen gol, 7. bölümdeki formülün `goal_averages` ile aynısıdır; finalde iki tarafın ortalaması kullanılır. On lig dışındaki takımlarda oyuncu verisi yoktur: `league` ve `positional_strength` `null` olur. What-If için takımın oyuncuları ve `depth_chart`'ı `leagues/{league}.json` dosyasından alınır.

**fixtures**: lig aşaması ve takımları belli olan eleme maçları. `extra_time` = uzatmaya gitti; `advances` = penaltılarla turu geçen taraf, diğer maçlarda `null`. Elo alanları 7. bölümdekiyle aynıdır.

**qualifiers**: bu sezonun elemelerinden (`UCL-Q`, `UEL-Q`, `UECL-Q`) on ligden en az bir takımın oynadıkları. Öteki takım turnuva listesinde olmayabileceği için adlar kayıttadır. Oynanmamış elemede `home_elo` ve `away_elo` takımların bugünkü Elo'larıdır.

```json schema=uefa_tournaments
{
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "$defs": {
    "positional_strength": {
      "type": "object",
      "additionalProperties": false,
      "required": ["lines", "positions"],
      "properties": {
        "lines": {
          "type": "object",
          "additionalProperties": false,
          "required": ["GK", "DEF", "MID", "ATT"],
          "properties": {"GK": {"$ref": "#/$defs/score"}, "DEF": {"$ref": "#/$defs/score"}, "MID": {"$ref": "#/$defs/score"}, "ATT": {"$ref": "#/$defs/score"}}
        },
        "positions": {
          "type": "object",
          "additionalProperties": false,
          "required": ["GK", "CB", "LB", "RB", "DM", "CM", "AM", "LW", "RW", "ST"],
          "properties": {
            "GK": {"$ref": "#/$defs/position"},
            "CB": {"$ref": "#/$defs/position"},
            "LB": {"$ref": "#/$defs/position"},
            "RB": {"$ref": "#/$defs/position"},
            "DM": {"$ref": "#/$defs/position"},
            "CM": {"$ref": "#/$defs/position"},
            "AM": {"$ref": "#/$defs/position"},
            "LW": {"$ref": "#/$defs/position"},
            "RW": {"$ref": "#/$defs/position"},
            "ST": {"$ref": "#/$defs/position"}
          }
        }
      }
    },
    "position": {
      "type": "object",
      "additionalProperties": false,
      "required": ["score", "starters", "depth", "slots"],
      "properties": {
        "score": {"$ref": "#/$defs/score"},
        "starters": {"$ref": "#/$defs/score"},
        "depth": {"$ref": "#/$defs/score"},
        "slots": {"type": "integer", "minimum": 0}
      }
    },
    "score": {"type": ["number", "null"], "minimum": 0, "maximum": 100}
  },
  "type": "object",
  "additionalProperties": false,
  "required": ["last_updated", "season", "tournaments", "qualifiers"],
  "properties": {
    "last_updated": {"type": "string", "pattern": "^\\d{4}-\\d{2}-\\d{2}T\\d{2}:\\d{2}:\\d{2}Z$"},
    "season": {"type": "integer"},
    "qualifiers": {
      "type": "array",
      "items": {
        "type": "object",
        "additionalProperties": false,
        "required": ["id", "competition", "date", "home_team_id", "away_team_id", "home_name", "away_name", "status", "home_goals", "away_goals", "home_elo", "away_elo", "elo_change", "extra_time", "advances"],
        "properties": {
          "id": {"type": "string", "pattern": "^[a-z0-9]+(-[a-z0-9]+)*$"},
          "competition": {"enum": ["UCL-Q", "UEL-Q", "UECL-Q"]},
          "date": {"type": "string", "pattern": "^\\d{4}-\\d{2}-\\d{2}T\\d{2}:\\d{2}:\\d{2}Z$"},
          "home_team_id": {"type": "string", "pattern": "^[a-z0-9]+(-[a-z0-9]+)*$"},
          "away_team_id": {"type": "string", "pattern": "^[a-z0-9]+(-[a-z0-9]+)*$"},
          "home_name": {"type": "string", "minLength": 1},
          "away_name": {"type": "string", "minLength": 1},
          "status": {"enum": ["FINISHED", "SCHEDULED"]},
          "home_goals": {"type": ["integer", "null"], "minimum": 0},
          "away_goals": {"type": ["integer", "null"], "minimum": 0},
          "home_elo": {"type": ["number", "null"], "exclusiveMinimum": 0},
          "away_elo": {"type": ["number", "null"], "exclusiveMinimum": 0},
          "elo_change": {"type": ["number", "null"]},
          "extra_time": {"type": "boolean"},
          "advances": {"enum": ["home", "away", null]}
        },
        "if": {"properties": {"status": {"const": "FINISHED"}}},
        "then": {"properties": {"home_goals": {"type": "integer"}, "away_goals": {"type": "integer"}}},
        "else": {"properties": {"home_goals": {"type": "null"}, "away_goals": {"type": "null"}}}
      }
    },
    "tournaments": {
      "type": "array",
      "maxItems": 3,
      "items": {
        "type": "object",
        "additionalProperties": false,
        "required": ["id", "name", "goal_averages", "league_phase_complete", "standings", "teams", "fixtures"],
        "properties": {
          "id": {"enum": ["UCL", "UEL", "UECL"]},
          "name": {"type": "string", "minLength": 1},
          "goal_averages": {
            "type": "object",
            "additionalProperties": false,
            "required": ["home", "away"],
            "properties": {"home": {"type": "number", "exclusiveMinimum": 0}, "away": {"type": "number", "exclusiveMinimum": 0}}
          },
          "league_phase_complete": {"type": "boolean"},
          "standings": {
            "type": "array",
            "items": {
              "type": "object",
              "additionalProperties": false,
              "required": ["position", "team_id", "played", "won", "drawn", "lost", "goals_for", "goals_against", "goal_difference", "points", "expected_points", "top8_prob", "playoff_prob", "eliminated_prob", "final_prob", "title_prob"],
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
                "points": {"type": "integer", "minimum": 0},
                "expected_points": {"type": "number", "minimum": 0},
                "top8_prob": {"type": "number", "minimum": 0, "maximum": 1},
                "playoff_prob": {"type": "number", "minimum": 0, "maximum": 1},
                "eliminated_prob": {"type": "number", "minimum": 0, "maximum": 1},
                "final_prob": {"type": "number", "minimum": 0, "maximum": 1},
                "title_prob": {"type": "number", "minimum": 0, "maximum": 1}
              }
            }
          },
          "teams": {
            "type": "array",
            "items": {
              "type": "object",
              "additionalProperties": false,
              "required": ["id", "name", "league", "elo", "attack_rating", "defense_rating", "positional_strength"],
              "properties": {
                "id": {"type": "string", "pattern": "^[a-z0-9]+(-[a-z0-9]+)*$"},
                "name": {"type": "string", "minLength": 1},
                "league": {"type": ["string", "null"], "pattern": "^[A-Z]{3}-[1-9]$"},
                "elo": {"type": "number", "exclusiveMinimum": 0},
                "attack_rating": {"type": "number", "exclusiveMinimum": 0},
                "defense_rating": {"type": "number", "exclusiveMinimum": 0},
                "positional_strength": {"anyOf": [{"$ref": "#/$defs/positional_strength"}, {"type": "null"}]}
              }
            }
          },
          "fixtures": {
            "type": "array",
            "items": {
              "type": "object",
              "additionalProperties": false,
              "required": ["id", "stage", "date", "home_team_id", "away_team_id", "status", "home_goals", "away_goals", "home_elo", "away_elo", "elo_change", "extra_time", "advances"],
              "properties": {
                "id": {"type": "string", "pattern": "^[a-z0-9]+(-[a-z0-9]+)*$"},
                "stage": {"enum": ["league-phase", "knockout-round-playoffs", "round-of-16", "quarterfinals", "semifinals", "final"]},
                "date": {"type": "string", "pattern": "^\\d{4}-\\d{2}-\\d{2}T\\d{2}:\\d{2}:\\d{2}Z$"},
                "home_team_id": {"type": "string", "pattern": "^[a-z0-9]+(-[a-z0-9]+)*$"},
                "away_team_id": {"type": "string", "pattern": "^[a-z0-9]+(-[a-z0-9]+)*$"},
                "status": {"enum": ["FINISHED", "SCHEDULED"]},
                "home_goals": {"type": ["integer", "null"], "minimum": 0},
                "away_goals": {"type": ["integer", "null"], "minimum": 0},
                "home_elo": {"type": ["number", "null"], "exclusiveMinimum": 0},
                "away_elo": {"type": ["number", "null"], "exclusiveMinimum": 0},
                "elo_change": {"type": ["number", "null"]},
                "extra_time": {"type": "boolean"},
                "advances": {"enum": ["home", "away", null]}
              },
              "if": {"properties": {"status": {"const": "FINISHED"}}},
              "then": {"properties": {"home_goals": {"type": "integer"}, "away_goals": {"type": "integer"}}},
              "else": {"properties": {"home_goals": {"type": "null"}, "away_goals": {"type": "null"}}}
            }
          }
        }
      }
    }
  }
}
```

## 6. national_teams.json

En yüksek Elo'lu 80 milli takım. Elo, son beş takvim yılının ve bu yılın ESPN'deki A milli maçlarından hesaplanır. **Kulüp Elo'suyla aynı ölçekte değildir**; UEFA ülkelerinin ilk iki yıldaki ortalaması 1600 alınır. Maç ağırlığı: Dünya Kupası 3, kıta şampiyonaları 2,5, elemeler ve Uluslar Ligi 2, hazırlık maçları 1. Son iki yılda oynamamış ya da 15'ten az maçı olan ülke sıralanmaz.

| Alan | Açıklama |
|---|---|
| `squad` | **Modelin seçimi, gerçek aday kadro değildir.** Uyruğu uyan oyuncuların Elo'ya göre en iyi 26'sı: en az 3 GK, 4 CB, diğer mevkilerde 2'şer, kalanı en iyiler. Yalnızca kapsamdaki on ligde oynayanlar bulunur; oyuncu azsa 26'dan kısa olur |
| Uyruk | ESPN'deki vatandaşlık. Oyuncu bir milli takımın ESPN'deki son kadrosundaysa o takım geçerlidir |
| `called_up` | Oyuncu, milli takımın ESPN'deki son kadrosunda var |
| `call_ups`, `call_ups_covered` | Son kadrodaki oyuncu sayısı ve bunların kaçının bizim verimizde olduğu. Oran düşükse `squad`, `squad_value_eur` ve `positional_strength` takımı olduğundan zayıf gösterir. Kadro yayımlanmamışsa ikisi de 0 |
| `player_pool` | Verimizde o ülkeyi seçebilecek oyuncu sayısı |
| `squad_value_eur` | `squad` içindekilerin toplamı |
| `positional_strength` | Kulüplerle aynı ölçek, 4-2-3-1'e göre. Uygun oyuncusu olmayan mevki ve hat `null` olur |
| `elo_history` | Maç oynanan her ayın son maçından sonraki Elo |

```json schema=national_teams
{
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "$defs": {
    "positional_strength": {
      "type": "object",
      "additionalProperties": false,
      "required": ["lines", "positions"],
      "properties": {
        "lines": {
          "type": "object",
          "additionalProperties": false,
          "required": ["GK", "DEF", "MID", "ATT"],
          "properties": {"GK": {"$ref": "#/$defs/score"}, "DEF": {"$ref": "#/$defs/score"}, "MID": {"$ref": "#/$defs/score"}, "ATT": {"$ref": "#/$defs/score"}}
        },
        "positions": {
          "type": "object",
          "additionalProperties": false,
          "required": ["GK", "CB", "LB", "RB", "DM", "CM", "AM", "LW", "RW", "ST"],
          "properties": {
            "GK": {"$ref": "#/$defs/position"},
            "CB": {"$ref": "#/$defs/position"},
            "LB": {"$ref": "#/$defs/position"},
            "RB": {"$ref": "#/$defs/position"},
            "DM": {"$ref": "#/$defs/position"},
            "CM": {"$ref": "#/$defs/position"},
            "AM": {"$ref": "#/$defs/position"},
            "LW": {"$ref": "#/$defs/position"},
            "RW": {"$ref": "#/$defs/position"},
            "ST": {"$ref": "#/$defs/position"}
          }
        }
      }
    },
    "position": {
      "type": "object",
      "additionalProperties": false,
      "required": ["score", "starters", "depth", "slots"],
      "properties": {
        "score": {"$ref": "#/$defs/score"},
        "starters": {"$ref": "#/$defs/score"},
        "depth": {"$ref": "#/$defs/score"},
        "slots": {"type": "integer", "minimum": 0}
      }
    },
    "score": {"type": ["number", "null"], "minimum": 0, "maximum": 100}
  },
  "type": "object",
  "additionalProperties": false,
  "required": ["last_updated", "teams"],
  "properties": {
    "last_updated": {"type": "string", "pattern": "^\\d{4}-\\d{2}-\\d{2}T\\d{2}:\\d{2}:\\d{2}Z$"},
    "teams": {
      "type": "array",
      "maxItems": 80,
      "items": {
        "type": "object",
        "additionalProperties": false,
        "required": ["rank", "id", "name", "confederation", "elo", "matches", "squad_value_eur", "player_pool", "call_ups", "call_ups_covered", "positional_strength", "elo_history", "squad"],
        "properties": {
          "rank": {"type": "integer", "minimum": 1},
          "id": {"type": "string", "pattern": "^[a-z0-9]+(-[a-z0-9]+)*$"},
          "name": {"type": "string", "minLength": 1},
          "confederation": {"enum": ["UEFA", "CONMEBOL", "CAF", "AFC", "CONCACAF", "OFC"]},
          "elo": {"type": "number", "exclusiveMinimum": 0},
          "matches": {"type": "integer", "minimum": 0},
          "squad_value_eur": {"type": "integer", "minimum": 0},
          "player_pool": {"type": "integer", "minimum": 0},
          "call_ups": {"type": "integer", "minimum": 0},
          "call_ups_covered": {"type": "integer", "minimum": 0},
          "positional_strength": {"$ref": "#/$defs/positional_strength"},
          "elo_history": {
            "type": "array",
            "items": {
              "type": "object",
              "additionalProperties": false,
              "required": ["date", "elo"],
              "properties": {"date": {"type": "string", "pattern": "^\\d{4}-\\d{2}-\\d{2}$"}, "elo": {"type": "number", "exclusiveMinimum": 0}}
            }
          },
          "squad": {
            "type": "array",
            "maxItems": 26,
            "items": {
              "type": "object",
              "additionalProperties": false,
              "required": ["id", "name", "team_id", "league", "position", "player_elo", "market_value_eur", "called_up"],
              "properties": {
                "id": {"type": "string", "pattern": "^[a-z0-9]+(-[a-z0-9]+)*$"},
                "name": {"type": "string", "minLength": 1},
                "team_id": {"type": "string", "pattern": "^[a-z0-9]+(-[a-z0-9]+)*$"},
                "league": {"type": "string", "pattern": "^[A-Z]{3}-[1-9]$"},
                "position": {"enum": ["GK", "CB", "LB", "RB", "DM", "CM", "AM", "LW", "RW", "ST"]},
                "player_elo": {"type": "number", "exclusiveMinimum": 0},
                "market_value_eur": {"type": "integer", "minimum": 0},
                "called_up": {"type": "boolean"}
              }
            }
          }
        }
      }
    }
  }
}
```

## 7. leagues/{lig}.json

**standings**: bugünkü sıra ve sezon sonu simülasyonu (10.000 sezon). `expected_points` sezon sonu ortalama puandır. `relegation_prob` yalnızca doğrudan düşme sıralarını kapsar, play-off sırasını kapsamaz. İskoçya'da 33. haftadan sonraki bölünme de simüle edilir.

**teams**: `elo_history` ay sonu Elo'larıdır; takımın bu on ligden birinde olmadığı sezonlar atlanır. `total_market_value_eur` ve `avg_age` güncel kadrodan hesaplanır. `attack_rating` yüksekse, `defense_rating` düşükse iyidir. Beklenen gol:

```text
ev_golü        = ligin maç başı ev golü ortalaması        × ev.attack_rating        × deplasman.defense_rating
deplasman_golü = ligin maç başı deplasman golü ortalaması × deplasman.attack_rating × ev.defense_rating
```

What-If simülatörü kadro değişikliğini bunun üstüne ekler. `Δh` takımın hücum, `Δs` savunma değişimidir (Elo):

- `ev_golü × exp(0.0035 × (Δh_ev − Δs_deplasman))`
- `deplasman_golü × exp(0.0035 × (Δh_deplasman − Δs_ev))`

`Δh` ve `Δs`, `depth_chart` üzerinden mevki mevki hesaplanır ve oyuncunun mevkisine göre hücum ile savunmaya bölünür:

- **Tek oyuncu çıkınca** değişim, eksi `attack_impact_elo` ve `defense_impact_elo`'dur.
- **Aynı mevkiden birkaç oyuncu çıkınca** her asıl oyuncunun yerini sıradaki yedek alır; bir yedek yalnızca bir boşluğu doldurur, yedek kalmayınca `emergency_elo` kullanılır. Bu yüzden etkilerin toplamından fazlası kaybedilir.
- **Gelen oyuncunun** katkısı, yeni takımında yerini aldığı oyuncuya göre hesaplanır: `impact_weight` × `level` × (`effective_elo` farkı). İlk 11'e giremiyorsa yalnızca yedeği iyileştirdiği kadar (bunun %20'si) sayılır.
- **Telafi modu** (`fill=average`): ayrılanın mevkisine, takımın kalan ilk 11'inin ortalama `effective_elo`'sunda (en az `average_elo`) sentetik bir oyuncu eklenir ve ayrılanın dakikalarını oynar. Değişim = −`impact_weight` × `level` × (ayrılan − ortalama), aynı yumuşak sınırla. Kadrodaki yedek ortalamadan iyiyse yedek oynar ve sonuç telafisizle aynıdır. Kulübeden ayrılanın yerine gelen ondan iyi sayılmaz.

**Sezon başından simülasyon** (`runReplay`, `web/src/sim/engine.ts`): oynanmış sonuçlar silinir, bütün fikstür aynı beklenen gol formülüyle yeniden oynatılır. Takımların bugünkü `attack_rating` ve `defense_rating`'i ile gerçek maçların gol ortalaması kullanılır, silinen puanlar geçerli kalır. "Bugüne kadar" yalnızca `FINISHED` maçları oynatır ve puan durumuyla karşılaştırır; fark = simülasyon − gerçek. Sıra, ortalama puana göre dizilmiş tablodaki yerdir. Avrupa ihtimali `leagues.ts`'deki `europeanPlaces` sırasına göredir.

**positional_strength**: 10 mevkinin ve 4 hattın 0-100 skoru.

```text
ham    = 0.80 × ilk 11'dekilerin ortalama Elo'su + 0.20 × sıradaki yedeğin Elo'su
score  = 50 + (ham − 1560) / 8        (0-100 arasında; 8 Elo = 1 puan)
hat    = hattaki mevkilerin `slots` ağırlıklı ortalaması; DEF = CB, LB, RB · MID = DM, CM, AM · ATT = LW, RW, ST
```

Ölçek bütün mevkilerde ve liglerde aynıdır: 50, on ligin ortalama ilk 11 oyuncusudur. `starters` ve `depth`, ilk 11'in ve sıradaki yedeğin aynı ölçekteki skorudur. `slots`, takımın bu sezon o mevkide genelde kaç kişi oynattığıdır ve on mevkinin toplamı her takımda 11'dir; 0 ise takım o mevkiyi kullanmıyordur, skor yine de oraya en uygun oyuncuyla hesaplanır (bu oyuncu başka bir mevkide ilk 11'de olabilir) ama hatta katılmaz.

**İlk 11'in seçimi:** 11 yer birlikte doldurulur ve ölçü bu sezonki süre payıdır (`minutes_share`). Takımının dakikalarının %20'sinden fazlasında oynayan, daha az oynayanın önüne geçer; Elo yalnızca süreler birbirine yakınsa belirleyicidir. Oyuncu asıl mevkisinde tam, yan mevkisinde %85, komşu mevkide %75 uygun sayılır (`ELEVEN_NEIGHBOURS`: `DM` yerine `CM`; `CM` yerine `DM`, `AM`; `AM` yerine `CM`, `LW`, `RW`; kanatlar birbirinin ve `AM`'nin yerine). Bu yüzden ilk 11'deki yer `primary_position`'dan farklı olabilir; o durumda oyuncunun sıradan yedeğin üstündeki Elo'su uygunluğu kadar sayılır.

**depth_chart**: bu skorların ve What-If'in girdisi. `starters` ve `reserves` oyuncuların o mevkideki `effective_elo`'larıdır, en iyisi başta (en çok 6 yedek; bu sezon ve geçen sezon hiç oynamamış oyuncu yedek sayılmaz). `level`, aynı Elo farkının güçlü takımda daha çok iş görmesini sağlayan çarpandır.

**fixtures**: ligin bilinen bütün maçları. Ertelenen maç `SCHEDULED` kalır ve kimliği değişmez. `FINISHED` maçta iki gol alanı da doludur, `SCHEDULED` maçta ikisi de `null` olur. `home_elo` ve `away_elo` iki takımın maç öncesi Elo'su, `elo_change` maçın ev sahibine getirdiği değişimdir (deplasmanınki eksisi). Oynanmamış ve hükmen maçta üçü de `null` olur.

`round` maçın haftasıdır. **Kaynak hafta numarası vermez, `rounds.py` takvimden hesaplar**: her takım haftada bir maç oynar ve maçlar bu kurala uyarak tarihi en yakın haftaya yerleşir; ertelenen maç, iki takımının da boş kaldığı kendi haftasında kalır. Premier League'de 380 maçın hepsi resmi hafta numarasıyla aynı çıktı (Aralık 2026). Haftalar asıl maçlarının ilk gününe göre sıralanır. `current_round` son başlayan haftadır; sezon başlamadıysa 1'dir.

Maç tahminleri dosyada tutulmaz, web'de (`matchPredictor.ts`) hesaplanır:

- **Gelecek maç:** yukarıdaki beklenen gol formülü; finalde iki tarafa da gol ortalamalarının ortası uygulanır. Skorlar çift değişkenli Poisson dağılımından gelir: `ev = X + Z`, `deplasman = Y + Z`, ortak bileşen `Z`'nin ortalaması 0,02'dir. Bu değer on ligin 2021-2026 arası 17.911 maçında olabilirliği en yüksek yapandır (0,05 ve üstü bağımsız dağılımdan kötüdür); ortalama goller değişmez, bu yüzden sezon simülasyonuyla çelişmez. Hat skorları formüle ayrıca eklenmez: bu sezonun 1.072 lig maçında maçtan önceki veriyle denendi, katsayısı sıfırdan ayırt edilemedi (−0,0017 ± 0,0013). Kadro değişikliği `Δh` ve `Δs` ile girer.
- **Maç sayfası ve Maç Simülatörü** (`web/src/sim/match.ts`): maç 10.000 kez oynatılır. Skorlar tabakalı çekilir, yani 10.000 eşit olasılık diliminin her birinden bir maç gelir; ihtimaller listelerdeki kısa hesaptan en çok binde bir sapar. Aynı maç her açılışta aynı sonucu verir.
- **Gol ve asist adayları:** takımın golleri oyunculara `beklenen süre payı × 90 dakikalık ortalama` ile dağıtılır. Ortalama, oyuncunun bu sezonki sayısına mevkisinin ortalaması gol için 15, asist için 25 maçlık eklenerek bulunur. Gollerin %70'i asistlidir, %3'ü kendi kalesinedir. Çıkarılan oyuncunun süresi aynı hattakilere geçer. Sezonun önceki maçlarıyla kurulup sonraki maçlarda denendiğinde, her takımın ilk üç adayına verilen ortalama ihtimal golde %20,7 (gerçekleşen %19,7), asistte %12,3 (gerçekleşen %11,3) çıktı.
- **Maç Simülatörü:** aynı ligden iki takımda lig maçının formülü; farklı liglerde `exp(±0.0019 × Elo farkı)` ve Şampiyonlar Ligi gol ortalamaları.
- **Oynanmış maçın öncesi:** yalnızca o günkü Elo'lardan. `ev_golü = ev ortalaması × exp(0.0019 × (home_elo − away_elo))`, `deplasman_golü = deplasman ortalaması × exp(−0.0019 × (home_elo − away_elo))`.

**players**:

| Alan | Açıklama |
|---|---|
| `primary_position` | `GK`, `CB`, `LB`, `RB`, `DM`, `CM`, `AM`, `LW`, `RW`, `ST`. Üçlü savunmanın kanat beki `LB`/`RB` sayılır |
| `secondary_positions` | En çok iki yan mevki: ilk 11 süresinin en az %12'si ve en az 150 dakika |
| `is_external_uefa` | Oyuncu ilk kez on ligin dışındaki bir takımın UEFA maçında göründü, sonra kapsamdaki bir takıma geldi. İlk 3 maçında Elo'su sönümlenir (1. maçta farkın %25'i, 2.'de %50'si, 3.'de %75'i sayılır). Bu sezon lig ve UEFA'da toplam 270 dakikaya ulaşmadan `uefa_rankings.json`'a ve haftanın kazananları/kaybedenleri listesine girmez |
| `minutes_season`, `goals_season`, `assists_season` | Bu sezon ligde |
| `minutes_uefa` | Bu sezon UEFA maçlarında, elemeler dahil |
| `impact_elo` | Oyuncu çıkınca takımın kaybedeceği Elo. Takım ortalamasına ve aynı mevkideki en iyi yedeğe göre hesaplanır, süre payıyla çarpılır (aşağıda) |
| `effective_elo` | Yalnızca etki ve mevki gücünde kullanılan Elo. Bu sezon takımının dakikalarının en az yarısında oynayanda `player_elo`'ya eşittir; daha az oynayanda, payı azaldıkça takımın sıradan yedeğinin seviyesine çekilir |
| `attack_impact_elo`, `defense_impact_elo` | `impact_elo`'nun mevkiye göre bölünmüş hali; toplamları `impact_elo`'dur |
| `impact_weight` | Süre payı × dakika/(dakika + 600) × 0.5. What-If, kadro değişince etkiyi bununla yeniden hesaplar |
| `season_stats` | Bu sezonun lig ve UEFA maçları birlikte (elemeler dahil). `ga` = gol + asist; `*_per_90` ve `avg_minutes` hiç oynamayanda `null`. `clean_sheets` yalnızca `GK`, `CB`, `LB`, `RB` için doludur: takımının gol yemediği ve oyuncunun en az 60 dakika oynadığı maçlar. `by_competition` aynı sayıları `league` ve `uefa` olarak ayırır; `international` bu sezonun (1 Ağustos'tan sonraki) milli maçlarıdır ve toplamlara girmez |
| `season_stats.percentiles` | On ligde aynı asıl mevkideki, bu sezon en az 270 dakika oynamış oyuncular arasındaki yer: en düşük 0, en yüksek 99. Oyuncunun kendisi 270 dakikanın altındaysa `null` |
| `history` | Ay sonu ve bugünkü `elo` ile `market_value_eur`. Hiç oynamamış oyuncuda yalnızca bugün vardır |
| `recent_matches` | Bu sezon oynadığı son 6 maç, milli maçlar dahil, en yenisi başta. Milli maçta `competition` `INT-WC`, `INT-CONT`, `INT-Q` ya da `INT-F`, `opponent_elo` ise `null` olur (milli Elo ayrı bir ölçektir). `elo_delta` ve `value_delta` o gün sonu ile bir önceki günün farkıdır; ilk maçında `null`. `value_delta` ilk değerleme döneminde de `null` olur |

`impact_elo` = süre payı × katkı × dakika/(dakika + 600) × takım seviyesi × 0.5, [-15, +45] aralığında yumuşakça sınırlanır.

- **Süre payı:** bu sezon takımının lig ve UEFA dakikalarının ne kadarında sahadaydı. Sezon içinde gelenin payı gelişinden sonra sayılır; geçen sezonki payı 3 maç gibi katılır.
- **Katkı** = 0.5 × (`effective_elo` − takım seviyesi (`average_elo`)) + 0.5 × max(0, `effective_elo` − yedeğin `effective_elo`'su). Yedeğin oyuncudan güçlü görünmesi puanı eksiye çekmez; puan ancak oyuncu takım ortalamasının altındaysa eksi olur.
- **Yedek**, takımın hiçbir mevkisinde asıl olmayan oyuncular arasından seçilir; asıllar yukarıdaki ilk 11 kuralıyla belirlenir ve yedek, oyuncunun ilk 11'deki yerine göre aranır. Yalnızca yan mevkisi uyuyorsa, sıradan yedek seviyesinin üstündeki Elo'su %85 sayılır. Uygun yedek yoksa ya da daha kötüyse yerine sıradan yedekten 15 Elo zayıf biri oynar (`emergency_elo`).

Değer iki adımda hesaplanır. Önce oyuncunun o günkü **hedef değeri** bulunur: Elo × üst kuyruk × mevki × süre × çok yönlülük primi (bir yan mevkide %3, ikide %5) × UEFA primi (son bir yıldaki dakikaya göre UCL en çok %10, UEL %5, UECL %2) × hücum/yaş primi × ligin piyasa çarpanı; sıkıştırmadan sonra yaş çarpanıyla çarpılır. `market_value_eur` bu hedefi yavaşça izler.

- **Elo:** değer Elo ile üstel artar; 1550'nin üstünde artış belirgin biçimde yavaşlar (`VALUE_BEND_ELO`, `VALUE_ELO_SCALE`, `VALUE_ELO_SCALE_TOP`). Performansın piyasaya yansıyan payı mevkiye göredir: hücumcuda tamamı, orta sahada %80-90'ı, bekte %70'i, stoperde %45'i, kalecide %40'ı (`VALUE_PERFORMANCE_SHARE`). Mevkisinin ortalamasından belirgin biçimde iyi oynayan oyuncuda ("parlak"), liginin en güçlü ligden zayıflığının %10'u, düzenli UEFA maçı oynuyorsa %20'ye kadarı geri verilir; az süre almasının Elo'suna etkisi de kısmen geri eklenir. Bu düzeltmeler yalnızca değerlemededir, `player_elo` değişmez.
- **Üst kuyruk:** mevkisinin ilk %5'ine ve ilk %1'ine giren oyuncuda artış her eşikte dikleşir. 27 yaşından sonra azalır, 31'de biter.
- **Hücum/yaş primi:** 20-27 yaşındaki parlak `ST`, `LW`, `RW` ve `AM` oyuncusunda en çok %20.
- **Yaş çarpanı** yeniden satış değerini yansıtır ve mevkiye göre değişir: 17-22 yaşta 1,25'ten 1,05'e, 23-26'da 1,00, 27-28'de 0,95-0,88, 29-30'da 0,80-0,70, 31-33'te 0,58-0,40 (hücumda daha sert, stoperde daha yumuşak), 34'te yaklaşık 0,22, 35'te 0,14, 36 ve sonrasında 0,10-0,08 (stoperde biraz daha yumuşak). Kalecide düşüş 32 yaşından sonra ve daha yavaştır. Yaşların arası kesintisizdir (`config.py`, `AGE_CURVES`).
- **Yaş tavanı:** 30 yaşından sonra değerin yumuşak bir tavanı vardır ve yaşla hızla iner; tavan, ligin piyasa büyüklüğüyle küçülür (`VALUE_AGE_CAPS`, `VALUE_CAP_LEAGUE_POWER`). En büyük ligde 31,5 yaşta 100, 32,5'te 80, 34,5'te 40, 36,5'te 12 milyon euro; kalecide iki yıl geriden gelir. Yaşı bilinmeyende tavan yoktur.
- 60 milyon euronun üstü sıkıştırılır, lig toplamları Transfermarkt'ın Eylül 2026 toplamlarından türetilen hedeflere ayarlanır: Premier League aynı kalır, öteki liglerin onunla makası biraz daraltılır (Süper Lig hedefi yaklaşık %23 yükselir).
- **Atalet:** her maçta değer, hedefle arasındaki farkın %12'sini kapatır. Gol +%0,8, asist +%0,5 ekler; bu pay takım sonucuna bağlı değildir. Bir maçtaki toplam değişim lig maçında en çok +%3,5 / −%2,5, UEFA maçında +%5 / −%3 olur ve hiçbir maçta +2,5 / −2 milyon euroyu geçmez.
- **Gol/asist koruması:** gol ya da asist yapan oyuncunun değeri o maçta düşmez. Kırmızı kart gören ya da kendi kalesine atan bu korumadan yararlanmaz.
- **İlk değerleme:** kayıtlardaki ilk 15 maçında değer, hedeflerin son maçlara ağırlık veren ortalamasıdır ve yukarıdaki sınırlar uygulanmaz. Bu dönemde `value_delta` ve `value_delta_7d` `null` olur.
- **Kaçırılan maç:** oyuncunun kulübü resmi maç oynarken 0 dakika aldığı art arda maçlar sayılır (`consecutive_missed_team_matches`, dosyaya yazılmaz). İlk 3 maçta değer değişmez; 4. maçtan başlayarak her maçta %2 düşer, geri kazanılmamış toplam kayıp en çok %35'tir. Oyuncu süre alınca sayaç sıfırlanır ve değer, oynadıkça olağan sınırlarla hedefine döner. Kulüp değişince sayaç baştan başlar; sezon içinde gelen oyuncunun yeni kulübündeki ilk maçından öncesi sayılmaz. Bu düşüş `market_value_eur`, `value_delta_7d`, `history` ve dönem toplamlarında vardır, `recent_matches` ve maç dosyalarında satırı yoktur.
- **Milli maç:** fark, gol ve asist payları maçın ağırlığıyla çarpılır, fark payı oynanan dakikayla da orantılıdır; ağırlığı 1,1 ve üstü olan maçta UEFA sınırları geçerlidir.

`player_elo` **yalnızca oyuncunun oynadığı resmi maçta değişir**: lig, UEFA, Dünya Kupası, kıta kupaları, elemeler ve Uluslar Ligi. Transfer, lig değişikliği, sezon başı, kaçırılan maç, hazırlık maçı ve öteki takımların sonuçları onu değiştirmez. Sonradan oynanan maçlar geçmiş bir günün Elo'sunu da değiştirmez. Takım Elo'su da yalnızca takımın kendi maçında değişir; sezon başında lig ortalamasına çekilmez.

- **Üç payı vardır:** takım sonuçları, süre ve mevki performansı. Takım sonuçlarının payı oyuncunun kayıtlardaki ilk maçında kulübünün seviyesinden başlar, sonra oyuncuyla birlikte taşınır. Her kulüp maçında, oynadığı dakikayla orantılı olarak, takımının sonucu ile oyuncunun kendi seviyesine ve rakibin gücüne göre beklenen sonuç arasındaki fark `RESULT_K` ile eklenir.
- **Yeni takıma uyum:** bu payın takımın seviyesinden uzaklığı büyüdükçe maç başına adım da büyür (`RESULT_GAP`, en çok 6 kat). Üst ligden gelen oyuncu Elo'sunu ilk gün aynen taşır; yeni liginde kendi seviyesine göre beklenen sonuçlar gelmezse hızla iner, gelirse yerinde kalır ya da yükselir. Oynamayanda ya da transfer gününde bir değişiklik olmaz.
- **Tek maç tavanı:** bir maç Elo'yu en çok 30 değiştirir (`MATCH_ELO_LIMIT`); artan fark sonraki maçlara kalır.
- **Mevki performansı** (`performance.py`): her maçın skoru oyuncunun mevkisine göre hesaplanır ve o mevkinin dağılımıyla ölçeklenir; bir standart sapma her mevkide 60 Elo'dur, bu yüzden forvetle stoper aynı ölçektedir. Az oynayanınki ortalamaya çekilir, toplam ±220'de yumuşakça sınırlanır. Kaynakta olmayan istatistiğin ağırlığı o maçtakilere dağılır; hiçbiri yoksa sahadayken atılan ve yenen goller ile gol ve asist kalır.

| Mevki | Ölçülenler (ağırlıklar `SCORE_WEIGHTS`) |
|---|---|
| `GK` | isabetli şutta beklenenden fazla kurtarış, sahadayken yenen gol, gol yememe, ayarlı gol farkı, kurtarış sayısı, faul ve kart |
| `CB` | sahadayken yenen gol, ayarlı gol farkı, savunma müdahalesi, faul ve kart, gol yememe, gol, asist |
| `LB`, `RB` | sahadayken yenen gol, ayarlı gol farkı, savunma müdahalesi, asist, kilit pas, faul ve kart, gol yememe, gol |
| `DM`, `CM`, `AM` | ayarlı gol farkı, kilit pas, gol, asist, kazanılan faul; `DM` ve `CM`'de savunma müdahalesi, sahadayken yenen gol ile faul ve kart, `AM`'de isabetli şut |
| `LW`, `RW`, `ST` | gol, asist, isabetli şut, şut, kilit pas, ayarlı gol farkı, kazanılan faul |

  Ayarlı gol farkı (`adjusted_plus_minus`): oyuncu sahadayken takımının attığı ve yediği gollerin farkı ile rakibin Elo'suna göre beklenen fark arasındaki fark. Yenen gol de beklenenle karşılaştırılır. Kilit pas `TUR-1`, `BEL-1` ve `SCO-1` maçlarında, şut ve kurtarış bazı UEFA eleme ve milli maçlarda yoktur. Savunma müdahalesi (top kapma, pas arası, uzaklaştırma) kaynakta tek sayıdır ve 2026/27'de başlar; yarışmanın o mevkideki ortalamasına ve takımın üstünlüğüne göre ölçülür. Milli maçlarda yoktur. Pas yüzdesi ve çalım kullanılmaz.
- **Zaman maçla ölçülür.** Süre ve performans payları takvimle eskimez; yaz arası, devre arası ve milli ara Elo'yu değiştirmez.
- **Transfer:** oyuncu daha güçlü ya da daha zayıf takıma Elo'suyla aynen gelir. Takımından zayıf görünen oyuncu kazandıkça yükselir, güçlü görünen beklenenin altında kaldıkça düşer. Daha zayıf takıma geçenin değerinde eski ligin ölçeği, getirdiği fark durdukça geçerli kalır.
- **Hiç oynamamış oyuncu** takımının sezon başındaki seviyesinde bir yedek sayılır.
- **Milli maçlar** performansa ağırlıklarıyla girer: Dünya Kupası 1,50, EURO ve öteki kıta kupaları 1,35, Uluslar Ligi ve elemeler 1,10. Hazırlık maçı sayılmaz, listede `elo_delta` 0 görünür. Zayıf rakibe atılan gol daha az sayılır. Süre payını etkilemezler.

```json schema=league
{
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "$defs": {
    "positional_strength": {
      "type": "object",
      "additionalProperties": false,
      "required": ["lines", "positions"],
      "properties": {
        "lines": {
          "type": "object",
          "additionalProperties": false,
          "required": ["GK", "DEF", "MID", "ATT"],
          "properties": {"GK": {"$ref": "#/$defs/score"}, "DEF": {"$ref": "#/$defs/score"}, "MID": {"$ref": "#/$defs/score"}, "ATT": {"$ref": "#/$defs/score"}}
        },
        "positions": {
          "type": "object",
          "additionalProperties": false,
          "required": ["GK", "CB", "LB", "RB", "DM", "CM", "AM", "LW", "RW", "ST"],
          "properties": {
            "GK": {"$ref": "#/$defs/position"},
            "CB": {"$ref": "#/$defs/position"},
            "LB": {"$ref": "#/$defs/position"},
            "RB": {"$ref": "#/$defs/position"},
            "DM": {"$ref": "#/$defs/position"},
            "CM": {"$ref": "#/$defs/position"},
            "AM": {"$ref": "#/$defs/position"},
            "LW": {"$ref": "#/$defs/position"},
            "RW": {"$ref": "#/$defs/position"},
            "ST": {"$ref": "#/$defs/position"}
          }
        }
      }
    },
    "position": {
      "type": "object",
      "additionalProperties": false,
      "required": ["score", "starters", "depth", "slots"],
      "properties": {
        "score": {"$ref": "#/$defs/score"},
        "starters": {"$ref": "#/$defs/score"},
        "depth": {"$ref": "#/$defs/score"},
        "slots": {"type": "integer", "minimum": 0}
      }
    },
    "score": {"type": ["number", "null"], "minimum": 0, "maximum": 100},
    "depth_chart": {
      "type": "object",
      "additionalProperties": false,
      "required": ["emergency_elo", "average_elo", "level", "positions"],
      "properties": {
        "emergency_elo": {"type": "number", "exclusiveMinimum": 0},
        "average_elo": {"type": "number", "exclusiveMinimum": 0},
        "level": {"type": "number", "exclusiveMinimum": 0},
        "positions": {
          "type": "object",
          "additionalProperties": false,
          "required": ["GK", "CB", "LB", "RB", "DM", "CM", "AM", "LW", "RW", "ST"],
          "properties": {
            "GK": {"$ref": "#/$defs/depth_position"},
            "CB": {"$ref": "#/$defs/depth_position"},
            "LB": {"$ref": "#/$defs/depth_position"},
            "RB": {"$ref": "#/$defs/depth_position"},
            "DM": {"$ref": "#/$defs/depth_position"},
            "CM": {"$ref": "#/$defs/depth_position"},
            "AM": {"$ref": "#/$defs/depth_position"},
            "LW": {"$ref": "#/$defs/depth_position"},
            "RW": {"$ref": "#/$defs/depth_position"},
            "ST": {"$ref": "#/$defs/depth_position"}
          }
        }
      }
    },
    "depth_position": {
      "type": "object",
      "additionalProperties": false,
      "required": ["slots", "starters", "reserves"],
      "properties": {
        "slots": {"type": "integer", "minimum": 0},
        "starters": {"type": "array", "items": {"$ref": "#/$defs/depth_player"}},
        "reserves": {"type": "array", "items": {"$ref": "#/$defs/depth_player"}, "maxItems": 6}
      }
    },
    "depth_player": {
      "type": "object",
      "additionalProperties": false,
      "required": ["id", "elo"],
      "properties": {"id": {"type": "string", "pattern": "^[a-z0-9]+(-[a-z0-9]+)*$"}, "elo": {"type": "number", "exclusiveMinimum": 0}}
    }
  },
  "type": "object",
  "additionalProperties": false,
  "required": ["id", "name", "country", "season", "last_updated", "current_round", "standings", "teams", "fixtures", "players"],
  "properties": {
    "id": {"type": "string", "pattern": "^[A-Z]{3}-[1-9]$"},
    "name": {"type": "string", "minLength": 1},
    "country": {"type": "string", "minLength": 1},
    "season": {"type": "integer"},
    "last_updated": {"type": "string", "pattern": "^\\d{4}-\\d{2}-\\d{2}T\\d{2}:\\d{2}:\\d{2}Z$"},
    "current_round": {"type": "integer", "minimum": 1},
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
        "required": ["id", "name", "elo", "elo_delta_7d", "attack_rating", "defense_rating", "total_market_value_eur", "avg_age", "squad_size", "positional_strength", "depth_chart", "elo_history"],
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
          "positional_strength": {"$ref": "#/$defs/positional_strength"},
          "depth_chart": {"$ref": "#/$defs/depth_chart"},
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
        "required": ["id", "date", "home_team_id", "away_team_id", "status", "home_goals", "away_goals", "home_elo", "away_elo", "elo_change", "round"],
        "properties": {
          "id": {"type": "string", "pattern": "^[a-z0-9]+(-[a-z0-9]+)*$"},
          "date": {"type": "string", "pattern": "^\\d{4}-\\d{2}-\\d{2}T\\d{2}:\\d{2}:\\d{2}Z$"},
          "home_team_id": {"type": "string", "pattern": "^[a-z0-9]+(-[a-z0-9]+)*$"},
          "away_team_id": {"type": "string", "pattern": "^[a-z0-9]+(-[a-z0-9]+)*$"},
          "status": {"enum": ["FINISHED", "SCHEDULED"]},
          "home_goals": {"type": ["integer", "null"], "minimum": 0},
          "away_goals": {"type": ["integer", "null"], "minimum": 0},
          "home_elo": {"type": ["number", "null"], "exclusiveMinimum": 0},
          "away_elo": {"type": ["number", "null"], "exclusiveMinimum": 0},
          "elo_change": {"type": ["number", "null"]},
          "round": {"type": "integer", "minimum": 1}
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
          "nationality",
          "is_external_uefa",
          "age",
          "minutes_season",
          "goals_season",
          "assists_season",
          "minutes_uefa",
          "player_elo",
          "effective_elo",
          "elo_delta_7d",
          "impact_elo",
          "attack_impact_elo",
          "defense_impact_elo",
          "impact_weight",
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
          "nationality": {"type": ["string", "null"], "minLength": 1},
          "is_external_uefa": {"type": "boolean"},
          "age": {"type": ["integer", "null"], "minimum": 14, "maximum": 60},
          "minutes_season": {"type": "integer", "minimum": 0},
          "goals_season": {"type": "integer", "minimum": 0},
          "assists_season": {"type": "integer", "minimum": 0},
          "minutes_uefa": {"type": "integer", "minimum": 0},
          "player_elo": {"type": "number", "exclusiveMinimum": 0},
          "effective_elo": {"type": "number", "exclusiveMinimum": 0},
          "elo_delta_7d": {"type": ["number", "null"]},
          "impact_elo": {"type": "number", "minimum": -15, "maximum": 45},
          "attack_impact_elo": {"type": "number", "minimum": -15, "maximum": 45},
          "defense_impact_elo": {"type": "number", "minimum": -15, "maximum": 45},
          "impact_weight": {"type": "number", "minimum": 0, "maximum": 0.5},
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
                "required": ["league", "uefa", "international"],
                "patternProperties": {
                  "^(league|uefa|international)$": {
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
                "opponent_elo": {"type": ["integer", "null"]},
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

### matches/{yarışma}.json

Oynanmış maçlarda süre alan oyuncular; on lig ile `UCL`, `UEL`, `UECL` (elemeler ana turnuvanın dosyasındadır). `id`, fikstürdeki maçın kimliğidir. Kaynakta maç kadrosu yoksa maç listede bulunmaz; UEFA'da yalnızca on ligden bir takımın oynadığı maçların kadrosu çekilir. Bir tarafın kadrosu yayımlanmamışsa o taraf boş dizidir.

Satırlar yer kazanmak için dizidir: `[oyuncu id, ad, mevki, dakika, gol, asist, kendi kalesine gol, sarı kart, kırmızı kart, elo_delta, value_delta_m]`. `elo_delta` ve `value_delta_m` (milyon euro) maçtan önceki güne göre değişimdir ve `recent_matches` ile aynı hesaptan gelir. Oyuncu artık on ligin kadrolarında değilse ikisi de, kayıtlardaki ilk maçında `elo_delta`, ilk değerleme döneminde (ilk 15 maç) `value_delta_m` `null` olur. Mevki o maçın dizilişinden gelir; sonradan girende `null` olur. Önce ilk 11, sonra girenler. Oyuncu artık on ligde olmayabilir, yani `search_index.json`'da bulunmayabilir.

```json schema=match_players
{
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "$defs": {
    "side": {
      "type": "array",
      "items": {
        "type": "array",
        "minItems": 11,
        "maxItems": 11,
        "prefixItems": [
          {"type": "string", "pattern": "^espn-[0-9]+$"},
          {"type": "string", "minLength": 1},
          {"enum": ["GK", "CB", "LB", "RB", "DM", "CM", "AM", "LW", "RW", "ST", null]},
          {"type": "integer", "minimum": 1, "maximum": 120},
          {"type": "integer", "minimum": 0},
          {"type": "integer", "minimum": 0},
          {"type": "integer", "minimum": 0},
          {"type": "integer", "minimum": 0},
          {"type": "integer", "minimum": 0},
          {"type": ["number", "null"], "minimum": -30, "maximum": 30},
          {"type": ["number", "null"]}
        ]
      }
    }
  },
  "type": "object",
  "additionalProperties": false,
  "required": ["last_updated", "matches"],
  "properties": {
    "last_updated": {"type": "string", "pattern": "^\\d{4}-\\d{2}-\\d{2}T\\d{2}:\\d{2}:\\d{2}Z$"},
    "matches": {
      "type": "array",
      "items": {
        "type": "object",
        "additionalProperties": false,
        "required": ["id", "home", "away"],
        "properties": {
          "id": {"type": "string", "pattern": "^[a-z0-9]+(-[a-z0-9]+)*$"},
          "home": {"$ref": "#/$defs/side"},
          "away": {"$ref": "#/$defs/side"}
        }
      }
    }
  }
}
```

### weekly/{lig}.json

Sezonun başlamış her haftası için bir kayıt; sonuncusu `current_round`'dur ve sezon başlamadıysa liste boştur. Bir hafta, asıl maçlarının ilk gününden (`first_day`) sonraki haftanın ilk gününden önceki güne (`last_day`, güncel haftada bugün) kadar sürer. Aradaki ertelenmiş maçlar, UEFA maçları ve milli maçlar da o haftanın değişimine girer; böylece haftalar toplanınca sezon çıkar. `complete`, haftanın bütün maçları oynandıysa `true` olur (ertelenen maç oynanana kadar `false`).

**teams**: haftanın **sonundaki** durum. `played`, goller, `points`, `position` ve `form` (son 5 lig maçı, en yenisi sonda: `G` galibiyet, `B` beraberlik, `M` mağlubiyet) sezon başından o güne kadardır. `elo_delta` ve `title_prob_delta`, hafta başındaki duruma göre farktır (`0.042` = 4,2 yüzde puanı). Son haftanın değerleri `leagues/{lig}.json` ile aynıdır. Hat güçleri burada tekrarlanmaz, lig dosyasındaki `positional_strength`'ten okunur.

**Hafta başındaki durum** geriye dönük hesaplanır: Elo ve güçler yalnızca o güne kadarki maçlardan, ihtimal aynı sezon simülasyonundan gelir. Sonuç `pipeline/cache/snapshots/{lig}.json`'da girdilerinin özetiyle saklanır; geçmiş bir sonuç ya da model değişince kendiliğinden yeniden hesaplanır, dosya silinirse yeniden üretilir. Simülasyonda her maçın rastgele sayıları maç kimliğinden türetilir, bu yüzden iki hafta arasındaki fark simülasyon gürültüsü değildir.

**players** ve **season**: yön başına en çok 10 (hafta) ve 15 (sezon) oyuncu. `minutes`, `goals` ve `assists` dönemin toplamı, milli maçlar dahil; `elo` ve `market_value_eur` dönemin sonundaki değerdir.

- **Hafta:** o hafta bu ligin bir takımıyla lig ya da UEFA maçına çıkanlar. `team_id` o haftaki takımdır. Dış ligden yeni gelen (`is_external_uefa`), 270 dakikadan önce girmez.
- **Sezon:** bu sezonki bütün resmi maçların toplamı, oyuncunun bugünkü takımıyla. Bu sezon lig ve UEFA'da en az 270 dakika oynayanlar girer; `minutes` bu listede yalnızca lig ve UEFA'dır.
- Dönemdeki bir maçında değişimi `null` olan oyuncunun toplamı da `null`'dır ve o listeye girmez: kayıtlara bu sezon giren oyuncunun `elo_delta`'sı, sezon başında ilk değerleme dönemini (15 maç) bitirmemiş oyuncunun `value_delta`'sı yoktur. `value_delta`, dönemin sonu ile başının farkıdır; kaçırılan maçlardaki düşüş de içindedir.

```json schema=weekly
{
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "$defs": {
    "player": {
      "type": "object",
      "additionalProperties": false,
      "required": ["id", "team_id", "minutes", "goals", "assists", "elo", "elo_delta", "market_value_eur", "value_delta"],
      "properties": {
        "id": {"type": "string", "pattern": "^espn-[0-9]+$"},
        "team_id": {"type": "string", "pattern": "^[a-z0-9]+(-[a-z0-9]+)*$"},
        "minutes": {"type": "integer", "minimum": 0},
        "goals": {"type": "integer", "minimum": 0},
        "assists": {"type": "integer", "minimum": 0},
        "elo": {"type": "number", "exclusiveMinimum": 0},
        "elo_delta": {"type": ["number", "null"]},
        "market_value_eur": {"type": "integer", "minimum": 0},
        "value_delta": {"type": ["integer", "null"]}
      }
    },
    "lists": {
      "type": "object",
      "additionalProperties": false,
      "required": ["elo_up", "elo_down", "value_up", "value_down"],
      "properties": {
        "elo_up": {"type": "array", "items": {"$ref": "#/$defs/player"}},
        "elo_down": {"type": "array", "items": {"$ref": "#/$defs/player"}},
        "value_up": {"type": "array", "items": {"$ref": "#/$defs/player"}},
        "value_down": {"type": "array", "items": {"$ref": "#/$defs/player"}}
      }
    }
  },
  "type": "object",
  "additionalProperties": false,
  "required": ["last_updated", "current_round", "rounds", "season"],
  "properties": {
    "last_updated": {"type": "string", "pattern": "^\\d{4}-\\d{2}-\\d{2}T\\d{2}:\\d{2}:\\d{2}Z$"},
    "current_round": {"type": "integer", "minimum": 1},
    "rounds": {
      "type": "array",
      "items": {
        "type": "object",
        "additionalProperties": false,
        "required": ["round", "first_day", "last_day", "complete", "teams", "players"],
        "properties": {
          "round": {"type": "integer", "minimum": 1},
          "first_day": {"type": "string", "pattern": "^\\d{4}-\\d{2}-\\d{2}$"},
          "last_day": {"type": "string", "pattern": "^\\d{4}-\\d{2}-\\d{2}$"},
          "complete": {"type": "boolean"},
          "teams": {
            "type": "array",
            "items": {
              "type": "object",
              "additionalProperties": false,
              "required": ["team_id", "position", "played", "goals_for", "goals_against", "goal_difference", "points", "form", "elo", "elo_delta", "title_prob", "title_prob_delta"],
              "properties": {
                "team_id": {"type": "string", "pattern": "^[a-z0-9]+(-[a-z0-9]+)*$"},
                "position": {"type": "integer", "minimum": 1},
                "played": {"type": "integer", "minimum": 0},
                "goals_for": {"type": "integer", "minimum": 0},
                "goals_against": {"type": "integer", "minimum": 0},
                "goal_difference": {"type": "integer"},
                "points": {"type": "integer"},
                "form": {"type": "string", "pattern": "^[GBM]{0,5}$"},
                "elo": {"type": "number", "exclusiveMinimum": 0},
                "elo_delta": {"type": "number"},
                "title_prob": {"type": "number", "minimum": 0, "maximum": 1},
                "title_prob_delta": {"type": "number", "minimum": -1, "maximum": 1}
              }
            }
          },
          "players": {"$ref": "#/$defs/lists"}
        }
      }
    },
    "season": {"$ref": "#/$defs/lists"}
  }
}
```

### season_movers.json

`weekly/{lig}.json`'daki `season` ile aynı kurallar, on ligin hepsi bir arada, yön başına en çok 25 oyuncu.

```json schema=season_movers
{
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "$defs": {
    "player": {
      "type": "object",
      "additionalProperties": false,
      "required": ["id", "team_id", "minutes", "goals", "assists", "elo", "elo_delta", "market_value_eur", "value_delta"],
      "properties": {
        "id": {"type": "string", "pattern": "^espn-[0-9]+$"},
        "team_id": {"type": "string", "pattern": "^[a-z0-9]+(-[a-z0-9]+)*$"},
        "minutes": {"type": "integer", "minimum": 0},
        "goals": {"type": "integer", "minimum": 0},
        "assists": {"type": "integer", "minimum": 0},
        "elo": {"type": "number", "exclusiveMinimum": 0},
        "elo_delta": {"type": ["number", "null"]},
        "market_value_eur": {"type": "integer", "minimum": 0},
        "value_delta": {"type": ["integer", "null"]}
      }
    },
    "lists": {
      "type": "object",
      "additionalProperties": false,
      "required": ["elo_up", "elo_down", "value_up", "value_down"],
      "properties": {
        "elo_up": {"type": "array", "items": {"$ref": "#/$defs/player"}},
        "elo_down": {"type": "array", "items": {"$ref": "#/$defs/player"}},
        "value_up": {"type": "array", "items": {"$ref": "#/$defs/player"}},
        "value_down": {"type": "array", "items": {"$ref": "#/$defs/player"}}
      }
    }
  },
  "type": "object",
  "additionalProperties": false,
  "required": ["last_updated", "players"],
  "properties": {
    "last_updated": {"type": "string", "pattern": "^\\d{4}-\\d{2}-\\d{2}T\\d{2}:\\d{2}:\\d{2}Z$"},
    "players": {"$ref": "#/$defs/lists"}
  }
}
```

### sitemap.xml ve robots.txt

`web/public/` altındadır, JSON değildir. `pipeline/sitemap.py` her çalışmada sitedeki bütün sayfaların adresini yazar. `lastmod` takım ve oyuncuda son oynadığı maçın, oynanmış maçta maçın günüdür; bilinmiyorsa yazılmaz. Alan adı `web/site.json`'dan gelir. Boşsa `https://site-adresi.invalid` yazılır ve web derlemesi yerine Cloudflare'in verdiği `*.pages.dev` adresini koyar.

## 8. Eski dosyalar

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

## 9. Dosyalar arası kurallar

JSON Schema bunları denetleyemez; pipeline yazmadan önce kontrol eder ve biri bozulursa dosyaların hiçbirini güncellemez.

1. Her takım kimliği, aynı ligin takım listesinde vardır. Bir maçın iki takımı farklıdır.
2. `played`, takımın `FINISHED` maç sayısına eşittir.
3. Her ligde `title_prob` toplamı 1, `top4_prob` toplamı 4, `relegation_prob` toplamı doğrudan düşen takım sayısıdır (±0.01). Her takımda `title_prob` ≤ `top4_prob`.
4. `attack_impact_elo` + `defense_impact_elo` = `impact_elo`. Asıl mevki yan mevkilerde yer almaz.
5. `search_index.json`, `explore.json` ve lig dosyaları aynı takım ve oyuncuları içerir; `meta.json` toplamları bunlarla aynıdır.
6. UEFA turnuvalarında 36 takım vardır; `top8_prob` toplamı 8, `playoff_prob` 16, `eliminated_prob` 12, `final_prob` 2, `title_prob` 1'dir (±0.01). `played`, biten lig aşaması maçlarına eşittir.
7. Takımların `depth_chart` oyuncuları ile milli kadrolardaki oyuncular `search_index.json`'da vardır.
8. `matches/` altındaki her maç, lig fikstürlerinde, turnuva maçlarında ya da elemelerde vardır.
9. `weekly/{lig}.json`'ın haftaları 1'den `current_round`'a kadar eksiksizdir, her haftada ligin bütün takımları vardır ve son haftanın sırası, puanı, golleri ve `title_prob`'u `standings` ile aynıdır. Listelerdeki oyuncular `search_index.json`'da vardır.
