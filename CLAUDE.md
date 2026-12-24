# TransferLab

Avrupa'nın 10 ligi için dinamik takım ve oyuncu Elo'su, tahmini piyasa değeri ve What-If lig simülatörü. Python pipeline'ı maç verisini çeker, modeli çalıştırır ve statik JSON yazar. React sitesi bu JSON'ları okur, sunucu ya da veritabanı yoktur. Kod yorumları, arayüz ve commit mesajları Türkçedir. Depo herkese açıktır.

## Yapı

```text
pipeline/            Python 3.13, pandas, numpy, pytest, jsonschema
  run_pipeline.py    giriş noktası: çek → modelle → kontrata göre denetle → yaz
  config.py          bütün ligler, kupalar ve model sabitleri
  espn.py, fetch_*.py  kaynaklar: ESPN (maç, kadro, kart), football-data.co.uk (skor denetimi)
  elo_engine.py      tek havuzda global takım Elo'su
  strength.py        mevki derinliği (depth_chart) ve 10 mevki + 4 hat gücü
  uefa.py            UCL/UEL/UECL puan durumu ve şampiyona kadar Monte Carlo
  fetch_national.py, national_engine.py  milli maçlar, milli Elo, 26 kişilik kadrolar
  player_engine.py   oyuncu Elo'su, etki, piyasa değeri, sezon istatistikleri
  simulate.py        sezon sonu Monte Carlo (10.000)
  outputs.py, contract.py  JSON üretimi ve şema denetimi
  cache/             çekilen ham veri; depoya girer
  tests/, test_sanity.py   birim testleri; üretilmiş gerçek veride akıl sağlığı testleri
web/                 Vite 8, React 19, TypeScript 7, Tailwind 4 (tema: src/index.css)
  public/data/       pipeline çıktısı; elle düzenlenmez
  src/pages, src/components
  src/sim/           What-If motoru, Web Worker içinde (varsayılan 5.000 simülasyon);
                     strength.ts mevki güçleri, tournament.ts UEFA turnuvaları
  src/card/          Canvas ile 2x PNG kartları
  src/router.ts      hash adresleri; senaryo ve kıyaslama adreste durur
docs/DATA_CONTRACT.md  JSON şemaları ve model formülleri
.github/workflows/   daily_update.yml, deploy.yml
```

## Durum (25 Aralık 2026)

- v2.0 veri ve arayüz tamam: lig sayfası (puan durumu, güç tablosu, haftanın hareketleri), oyuncular, Avrupa sıralaması, oyuncu ve takım profilleri, kıyaslama, simülatör, PNG indirme, oyuncu sezon istatistikleri.
- **Veri:** `daily_update.yml` her gün 01:00 UTC'de (04:00 TR) ve elle çalışır; pipeline'ı çalıştırıp `web/public/data` ile `pipeline/cache`'i `main`'e commit eder. GitHub'da çalıştığı bot commit'lerinden görüldü.
- **Yayın:** Site Cloudflare Pages'te, alan adının kökünde (`base: '/'`). Ayarlar: dal `main`, kök dizin `web`, komut `npm run build`, çıktı `dist`.

- v3.0 veri ve simülasyon motoru tamam, arayüzü yok: `positional_strength` ve `depth_chart` lig dosyalarında, `uefa_tournaments.json`, `national_teams.json`. Lig simülatörü mevki derinliğini kullanır; UEFA What-If (`runCupWhatIf`) hazır ama hiçbir sayfa çağırmaz.

### Doğrulanmadı

- Botun gece commit'inin Cloudflare yayınını tetiklediği. Cloudflare panelindeki yayın listesinden bakılmalı.

### Açık kararlar (kullanıcı henüz yanıtlamadı; sormadan uygulama)

- `deploy.yml` (GitHub Pages) kapatılsın mı? `base: '/'` yüzünden alt klasördeki Pages adresi düzgün açılmaz. Kapatılırsa `daily_update.yml`'deki "Siteyi yayınla" adımı da kalkmalı.
- Eski `teams.json`, `players.json`, `fixtures.json` kaldırılsın mı? Arayüz okumuyor, pipeline hâlâ üretiyor (`legacy_files`).
- Gizlilik Politikası'nda iletişim e-postası görünsün mü? Şu an yok.

## Değişmemesi gerekenler

**Kontrat.** `docs/DATA_CONTRACT.md`, `pipeline/` ile `web/` arasındaki tek arayüzdür ve şemalar doğrudan o dosyadan okunur. Alan eklerken sıra: kontrat → `outputs.py` → `web/src/types.ts`. Çıktı şemaya uymazsa hiçbir dosya yazılmaz.

**Veri bölme.** Açılışta yalnızca `meta.json` ve `search_index.json` iner. `uefa_rankings.json` Avrupa sayfasında, `uefa_tournaments.json` ve `national_teams.json` kendi sayfalarında, `leagues/{lig}.json` o lig açılınca yüklenir. Hepsi tek dosyada birleştirilmez. İstekler `import.meta.env.BASE_URL` ile yapılır.

**Elo.** Ligler ve UEFA maçları tek havuzda işlenir; ligler arası fark UEFA maçlarından öğrenilir, elle lig katsayısı yoktur. Hükmen maçlar sayılmaz. Oyuncu Elo'sundaki takım payı son 10 maçın ortalamasıdır.

**Piyasa değeri ataleti** (`config.py`, `VALUE_*`; `player_engine.py`, `match_step`):
- Formül bir *hedef değer* verir; yayımlanan değer her maçta aradaki farkın %12'sini kapatır.
- Maç başı sınır: lig +%3,5 / −%2,5, UEFA +%5 / −%3; ayrıca en çok +2,5 M€ / −2 M€.
- Gol (+%0,8) ve asist (+%0,5) takım sonucundan bağımsız eklenir. Gol ya da asist yapanın değeri o maçta düşmez; kırmızı kart ve kendi kalesine gol istisnadır.
- Kayıttaki ilk 15 maçta sınırlar uygulanmaz, `value_delta` `null` olur. 14 günden uzun oynamayanın değeri hedefe günde en çok ‰1 yaklaşır.
- Bugünkü değer, `value_delta`, `value_delta_7d` ve `history` aynı yoldan (`_walk`) gelir; ayrı hesaplanmaz.
- Değer formülü değişirse lig çarpanları `--calibrate-market` ile yeniden hesaplanıp `config.py`'ye yazılır.

**Mevki gücü ve What-If.** Skor ölçeği sabittir (50 = 1560 Elo, 8 Elo = 1 puan). `strength.py` ile `sim/strength.ts`, `uefa.py` ile `sim/tournament.ts` aynı hesabı yapar; biri değişirse öteki de değişir (vitest karşılaştırır). Tek oyuncunun çıkışı her zaman yayımlanan `impact_elo` kadardır.

**Milli takımlar.** Milli Elo, kulüp Elo'sundan ayrı bir ölçektir. Kadrolar yalnızca on ligdeki oyunculardan kurulur; `call_ups_covered` / `call_ups` oranı düşükse kadro değeri ve mevki gücü eksik gösterir, arayüzde bu belirtilmelidir. Milli kaynak bozulursa kulüp verisi yine de güncellenir.

**Diğer kurallar**
- Yaşı bilinmeyen oyuncu 25 yaşında sayılır, `age` `null` kalır.
- Dış ligden gelen oyuncu (`is_external_uefa`) ilk 3 maçında sönümlenir; 270 dakikadan önce Avrupa sıralamasına ve haftanın listesine girmez.
- Simülatörün Baseline'ı lig sayfasındaki değerlerle aynıdır; kadro değişikliği bunun üstüne eklenir.
- `web/src/leagues.ts` ile `config.py`'deki `LEAGUES` aynı kuralları taşır (düşme sayısı, eşitlik kuralı). Lig eklerken ikisi de güncellenir.
- Kaynak yanıt vermezse cache'teki son geçerli veri korunur. `pipeline/cache/` ve `web/public/data/` `.gitignore`'a eklenmez.
- Model ya da kural değişince sitedeki Metodoloji metni (`SiteFooter.tsx`) de güncellenir.

## Komutlar

```bash
# Pipeline (depo kökünden)
python3 -m venv .venv && source .venv/bin/activate
pip install -r pipeline/requirements.txt
python pipeline/run_pipeline.py                     # yeni maçları çek, JSON'ları yaz
python pipeline/run_pipeline.py --skip-fetch        # yalnızca cache'ten
python pipeline/run_pipeline.py --calibrate-market  # lig çarpanlarını yazdırır, JSON üretmez
python -m pytest pipeline -q                        # test_sanity.py üretilmiş JSON'ları okur

# Web (Node 22.12+)
cd web
npm install
npm run dev
npm test
npm run build                                       # tsc + vite
```

**Yayına alma:** `main`'e push yeterlidir. Bot da `main`'e yazdığı için önce rebase yapılır:

```bash
git add -A && git commit -m "..." && git pull --rebase && git push
```

- Yalnızca pipeline kodu değiştiyse ve veri commit edilmediyse push'tan sonra GitHub → Actions → "Günlük veri güncellemesi" → **Run workflow**.
- Yeni alan bekleyen bir arayüz değişikliği, üretilmiş JSON'larla aynı push'ta gitmelidir; yoksa site eski veriyle bozulur.
- Üretilmiş veri commit edildiyse gece güncellemesinden önce push'la. `web/public/data` çakışırsa satırları elle birleştirme: `git rebase --abort`, uzaktaki veriyi al, pipeline'ı yeniden çalıştır.
