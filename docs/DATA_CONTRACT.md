# Veri Kontratı

Sürüm: 1.3

`pipeline/` bu dosyaları üretir, `web/` yalnızca okur. İkisi arasındaki tek arayüz bu belgedir. Şema değişecekse önce bu belge güncellenir.

| Dosya | İçerik | Birincil anahtar |
|---|---|---|
| `web/public/data/teams.json` | Takım gücü, puan durumu, sezon sonu olasılıkları | `id` |
| `web/public/data/players.json` | Oyuncu Elo'su, takıma etkisi, piyasa değeri | `id` |
| `web/public/data/fixtures.json` | Oynanmış ve oynanacak maçlar | `id` |

## 1. Genel kurallar

- Her dosya UTF-8 kodlu, kök öğesi dizi (`[...]`) olan geçerli bir JSON'dur. `NaN` ve `Infinity` yazılamaz.
- Listelenen alanların hepsi her kayıtta bulunur. Listede olmayan alan eklenemez.
- `null` yalnızca tabloda "null olabilir" yazan alanlarda kullanılır.
- `id` değerleri metindir, dosya içinde benzersizdir ve çalıştırmalar arasında değişmez. Biçim: küçük harf ASCII, rakam ve tire (`^[a-z0-9]+(-[a-z0-9]+)*$`).
- `league` biçimi: ISO 3166-1 alpha-3 ülke kodu (İngiltere, İskoçya, Galler ve Kuzey İrlanda için FIFA kodu), tire, lig kademesi. Örnek: `TUR-1`, `ENG-1`.
- Zamanlar UTC ve ISO 8601 biçimindedir: `2026-12-24T18:00:00Z`.
- Olasılıklar 0 ile 1 arasındadır. Yüzdeye çevirmek arayüzün işidir.
- Para birimi eurodur ve tam sayıdır (`12500000`).
- `*_delta_7d` = bugünkü değer eksi 7 gün önceki değer. 7 gün öncesine ait kayıt yoksa `null` olur; `0` "değişmedi" demektir.
- Üç dosya aynı pipeline çalıştırmasında üretilir ve aynı sezonu kapsar.

## 2. teams.json

| Alan | Tip | Kısıt | Açıklama |
|---|---|---|---|
| `id` | string | benzersiz | Takım kimliği |
| `name` | string | boş olamaz | Görünen ad |
| `league` | string | lig kodu | Takımın ligi |
| `elo` | number | > 0 | Güncel takım Elo'su |
| `elo_delta_7d` | number | null olabilir | 7 günlük Elo değişimi |
| `attack_rating` | number | > 0 | Gol atma çarpanı. Lig ortalaması 1.0, **yüksek olan iyidir** |
| `defense_rating` | number | > 0 | Gol yeme çarpanı. Lig ortalaması 1.0, **düşük olan iyidir** |
| `played` | integer | ≥ 0 | Oynanan lig maçı |
| `points` | integer | negatif olabilir | Resmi güncel puan (silinen puanlar dahil) |
| `expected_points` | number | | Simülasyona göre **sezon sonu** ortalama toplam puan |
| `title_prob` | number | 0–1 | Şampiyonluk olasılığı |
| `top4_prob` | number | 0–1 | İlk 4'te bitirme olasılığı |
| `relegation_prob` | number | 0–1 | Küme düşme olasılığı |
| `last_updated` | string | UTC zaman | Çalıştırma zamanı, tüm kayıtlarda aynıdır |

Beklenen gol, iki çarpanla hesaplanır:

```text
ev_golü       = ligin maç başı ev golü ortalaması       × ev.attack_rating       × deplasman.defense_rating
deplasman_golü = ligin maç başı deplasman golü ortalaması × deplasman.attack_rating × ev.defense_rating
```

Lig ortalamaları `fixtures.json` içindeki `FINISHED` maçlardan hesaplanır.

What-If simülatörü kadro değişikliğini bunun üstüne ekler: `d` = ev sahibinin Elo değişimi − deplasmanın Elo değişimi olmak üzere `ev_golü × exp(0.00175 × d)` ve `deplasman_golü ÷ exp(0.00175 × d)`.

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

Örnek (değerler temsilidir):

```json example=teams
[
  {
    "id": "ornek-sk",
    "name": "Örnek SK",
    "league": "TUR-1",
    "elo": 1684.2,
    "elo_delta_7d": 12.4,
    "attack_rating": 1.38,
    "defense_rating": 0.74,
    "played": 17,
    "points": 41,
    "expected_points": 80.6,
    "title_prob": 0.57,
    "top4_prob": 0.98,
    "relegation_prob": 0,
    "last_updated": "2026-12-24T18:00:00Z"
  }
]
```

## 3. players.json

| Alan | Tip | Kısıt | Açıklama |
|---|---|---|---|
| `id` | string | benzersiz | Oyuncu kimliği. Transferde değişmez |
| `name` | string | boş olamaz | Görünen ad |
| `team_id` | string | `teams.json` → `id` | Güncel takımı |
| `position` | string | `GK`, `DEF`, `MID`, `FWD` | Ana mevki |
| `age` | integer | 14–60, null olabilir | Çalıştırma günündeki yaş. Kaynakta doğum tarihi yoksa `null`; değerleme bu oyuncuyu 25 yaşında sayar |
| `minutes_season` | integer | ≥ 0 | Bu sezon ligde oynadığı dakika. Süper Lig'de ilk 11 ve yedek girişlerinden tahmin edilir |
| `player_elo` | number | > 0 | Bireysel Elo |
| `elo_delta_7d` | number | null olabilir | `player_elo` için 7 günlük değişim |
| `impact_elo` | number | -15 ile 45 arası | Takıma net Elo katkısı |
| `market_value_eur` | integer | ≥ 0 | Modelin tahmin ettiği piyasa değeri |
| `value_delta_7d` | integer | null olabilir | Piyasa değerinin 7 günlük değişimi (euro) |

`impact_elo` = süre payı × (`player_elo` − yedek seviyesi Elo'su) × dakika/(dakika + 600) × lig ve takım seviyesi × 0.5, [-15, +45] aralığında yumuşakça sınırlanır. What-If tarafında bir oyuncu takımdan çıkarılınca takım Elo'su bu değer kadar düşer, eklendiği takımınki aynı kadar artar.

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

Örnek:

```json example=players
[
  {
    "id": "ornek-oyuncu-1001",
    "name": "Örnek Oyuncu",
    "team_id": "ornek-sk",
    "position": "FWD",
    "age": 24,
    "minutes_season": 1312,
    "player_elo": 1721.5,
    "elo_delta_7d": 8.1,
    "impact_elo": 23.7,
    "market_value_eur": 18500000,
    "value_delta_7d": 400000
  }
]
```

## 4. fixtures.json

Her ligin **tüm sezon fikstürünü** içerir. Simülasyon kalan maçları buradan okur.

| Alan | Tip | Kısıt | Açıklama |
|---|---|---|---|
| `id` | string | benzersiz | Maç kimliği. Maç ertelense de değişmez |
| `league` | string | lig kodu | Maçın ligi |
| `date` | string | UTC zaman | Başlama zamanı |
| `home_team_id` | string | `teams.json` → `id` | Ev sahibi |
| `away_team_id` | string | `teams.json` → `id` | Deplasman, ev sahibinden farklı |
| `status` | string | `FINISHED`, `SCHEDULED` | Maç durumu |
| `home_goals` | integer | ≥ 0, null olabilir | Ev sahibinin golü |
| `away_goals` | integer | ≥ 0, null olabilir | Deplasmanın golü |

- `FINISHED` ise iki gol alanı da tam sayıdır. `SCHEDULED` ise ikisi de `null` olur.
- Oynanmakta olan ve ertelenen maçlar `SCHEDULED` yazılır. Ertelenen maçın yeni tarihi belli değilse eski tarihi kalır.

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

Örnek:

```json example=fixtures
[
  {
    "id": "tur-1-2026-ornek-sk-deneme-fk",
    "league": "TUR-1",
    "date": "2026-12-20T17:00:00Z",
    "home_team_id": "ornek-sk",
    "away_team_id": "deneme-fk",
    "status": "FINISHED",
    "home_goals": 2,
    "away_goals": 1
  },
  {
    "id": "tur-1-2026-deneme-fk-ornek-sk",
    "league": "TUR-1",
    "date": "2027-05-09T16:00:00Z",
    "home_team_id": "deneme-fk",
    "away_team_id": "ornek-sk",
    "status": "SCHEDULED",
    "home_goals": null,
    "away_goals": null
  }
]
```

## 5. Dosyalar arası kurallar

JSON Schema bunları denetleyemez; pipeline yazmadan önce kontrol eder ve biri bozulursa dosyaların hiçbirini güncellemez.

1. Her `team_id`, `home_team_id` ve `away_team_id`, `teams.json` içinde vardır.
2. Bir maçın iki takımı farklıdır ve ikisinin `league` değeri maçınkiyle aynıdır.
3. `played`, takımın `FINISHED` maç sayısına eşittir.
4. Her ligde `title_prob` toplamı 1, `top4_prob` toplamı 4, `relegation_prob` toplamı ligin küme düşen takım sayısıdır (±0.01).
5. Her takımda `title_prob` ≤ `top4_prob`.
6. `last_updated` tüm takımlarda aynıdır.
