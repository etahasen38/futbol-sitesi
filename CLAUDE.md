# TransferLab

Avrupa'nın 10 ligi, UEFA kupaları ve 80 milli takım için güç indeksi (Elo tabanlı), mevki güçleri, tahmini piyasa değeri ve What-If simülatörü. Python pipeline'ı maç verisini çeker, modeli çalıştırır ve statik JSON yazar. React sitesi bu JSON'ları okur, sunucu ya da veritabanı yoktur. Kod yorumları, arayüz ve commit mesajları Türkçedir. Depo herkese açıktır.

## Yapı

```text
pipeline/            Python 3.13, pandas, numpy, scipy, pytest, jsonschema
  run_pipeline.py    giriş noktası: çek → modelle → kontrata göre denetle → yaz
  config.py          bütün ligler, kupalar ve model sabitleri
  espn.py, fetch_*.py  kaynaklar: ESPN (maç, kadro, kart), football-data.co.uk (skor denetimi)
  elo_engine.py      tek havuzda global takım Elo'su
  strength.py        mevki derinliği (depth_chart) ve 10 mevki + 4 hat gücü
  uefa.py            UCL/UEL/UECL puan durumu ve şampiyona kadar Monte Carlo
  fetch_national.py, national_engine.py  milli maçlar, milli Elo, 26 kişilik kadrolar
  player_engine.py   oyuncu Elo'su, etki, piyasa değeri, sezon istatistikleri
  performance.py     mevki bazlı maç skoru (z-skoru)
  simulate.py        sezon sonu Monte Carlo (10.000)
  rounds.py          hafta numaraları (kaynakta yok, takvimden çıkarılır) ve güncel hafta
  weekly.py          haftalık takım özeti, haftanın ve sezonun yükselen/düşen oyuncuları
  outputs.py, contract.py  JSON üretimi ve şema denetimi
  sitemap.py         sitemap.xml ve robots.txt
  cache/             çekilen ham veri ve hafta sonu şampiyonluk ihtimalleri (snapshots/); depoya girer
  tests/, test_sanity.py   birim testleri; üretilmiş gerçek veride akıl sağlığı testleri
web/                 Vite 8, React 19, TypeScript 7, Tailwind 4 (tema: src/index.css)
  public/data/       pipeline çıktısı; elle düzenlenmez
  src/pages, src/components
                     WhatIf.tsx lig ve UEFA simülatörünün ortak ekranı; Strength.tsx Kadro Güç Haritası ve skor kutuları;
                     Sheet.tsx telefonda alttan açılan panel; PlayerCards.tsx mobil oyuncu kartları
  src/explore.ts     Keşfet sayfasının filtre ve sıralamaları; strength.ts skor renkleri; outcomes.ts simülasyon sütunları
  src/matchPredictor.ts  maçın beklenen golleri, zorluk, hat eşleşmeleri, içgörüler ve takım fikstürü
  src/builder.ts     Kadro Kur: dizilişler, adresteki kadro, 11'den takım gücü, maç ve lig girdileri
  src/sim/           What-If motoru, Web Worker içinde (varsayılan 5.000 simülasyon);
                     strength.ts mevki güçleri, tournament.ts UEFA turnuvaları;
                     match.ts tek maçın 10.000 kez oynatılması, gol ve asist adayları (Worker'sız, yaklaşık 15 ms)
  src/i18n/          tr.ts ve en.ts metinleri, dil seçimi (React Context)
  src/countries.ts   ülke adlarının Türkçesi; İngilizcede kaynaktaki ad yazılır
  src/card/          Canvas ile 2x PNG kartları: Story 9:16, dikey 4:5, kare 1:1
  src/router.ts      sayfa adresleri (History API); senaryo ve kıyaslama adreste durur, eski #/ bağlantıları çevrilir
  src/seo.ts         sayfaların başlığı, açıklaması ve Open Graph etiketleri
  prerender.ts       derlemede her sayfanın kendi HTML'i (önizleme botları JavaScript çalıştırmaz)
  site.json, site.ts sitenin adresi; boşsa Cloudflare'in *.pages.dev adresi
  wrangler.jsonc     Cloudflare Workers yayın ayarı; dosyası olmayan adreste index.html açılır
  public/sitemap.xml, robots.txt  pipeline yazar
docs/DATA_CONTRACT.md  JSON şemaları ve model formülleri
.github/workflows/   daily_update.yml, deploy.yml
```

## Durum (2 Ocak 2027)

- v3.0 veri, simülasyon motoru ve arayüz tamam. Site Türkçe ve İngilizce; telefon görünümü 375-430 px'te denendi (Chrome'un telefon öykünmesiyle).

| Adres | Sayfa |
|---|---|
| `/league/{lig}` | Haftalık fikstür, puan durumu, güç tablosu; `?view=week` haftanın takımları, `?view=players` haftanın oyuncuları, `?view=season` sezon geneli; `?week=5` hafta seçer |
| `/uefa/{UCL,UEL,UECL}` | Lig aşaması ve olasılıklar; `?view=whatif` UEFA simülatörü |
| `/national-teams`, `/national-team/{id}` | Milli takım sıralaması ve profili |
| `/players/{lig?}`, `/teams/{lig?}` | Keşfet: filtreler adreste durur (`q, pos, age, value, nat, sort, dir`; takımlarda ayrıca `cup, pmin, pmax`); iki listede de Top 10 PNG kartı |
| `/team/{id}` | Takım profili; `?view=fixtures` oynanan ve gelecek maçlar. On lig dışından kupaya katılan takımda yalnızca kupa durumu ve maçlar |
| `/match/{id}` | Gelecek maçta 10.000 maçlık simülasyon, hat eşleşmeleri, gol ve asist adayları, kıyaslama, mini What-If (`?out=`) ve PNG kartı; oynanmış maçta özet, oyuncuların Güç ve değer değişimi |
| `/player/{id}`, `/compare` | Profiller, kıyaslama |
| `/simulator/{lig}` | Lig simülatörü; `?replay=today` ya da `season` sezonu ilk haftadan oynatır, `fill=average` ayrılanın yerine ortalama oyuncu ekler (UEFA simülatöründe de) |
| `/match-simulator` | Maç Simülatörü: `?home=&away=&out=` ile on ligden istenen iki takım |
| `/builder` | Kadro Kur: `?f=4-3-3&xi=` (11 kimlik, virgülle) `&name=`; tek maç `vs=&side=away`, lig `view=league&as=` (yerine geçilen takım); PNG kartı |

- **Veri:** `daily_update.yml` her gün 01:00 UTC'de (04:00 TR) ve elle çalışır; pipeline'ı çalıştırıp `web/public/data` ile `pipeline/cache`'i `main`'e commit eder. GitHub'da çalıştığı bot commit'lerinden görüldü.
- **Yayın:** Site Cloudflare Workers'ta (Pages değil; GitHub'daki denetimin adı "Workers Builds: futbol-sitesi"), alan adının kökünde (`base: '/'`). Dal `main`, kök dizin `web`, komut `npm run build`; çıktı ve yönlendirme `web/wrangler.jsonc`'dedir. `_redirects`'e `/* /index.html 200` yazılmaz: Workers bunu sonsuz döngü sayar, 2 Ocak 2027'de bu satır geldiğinden beri yayınlar başarısız oldu. Push'tan sonra yayının sonucu commit'in denetimlerinden (check runs) görülür.

### Doğrulanmadı

- Canlı sitede `/team/...` adreslerinin doğrudan açıldığı ve WhatsApp / X önizlemesi; `wrangler pages dev` ile yerelde denendi.
- PNG paylaşma menüsü ve Story kartı gerçek iPhone / Android cihazda denenmedi; tarayıcı testinde paylaşma çağrısı taklit edildi.
- Botun gece commit'inin Cloudflare yayınını tetiklediği. Cloudflare panelindeki yayın listesinden bakılmalı.

### Açık kararlar (kullanıcı henüz yanıtlamadı; sormadan uygulama)

- `deploy.yml` (GitHub Pages) kapatılsın mı? `base: '/'` yüzünden alt klasördeki Pages adresi düzgün açılmaz. Kapatılırsa `daily_update.yml`'deki "Siteyi yayınla" adımı da kalkmalı.
- Eski `teams.json`, `players.json`, `fixtures.json` ve artık okunmayan `uefa_rankings.json` kaldırılsın mı? Pipeline hâlâ üretiyor.
- Gizlilik Politikası'nda iletişim e-postası görünsün mü? Şu an yok.

## Değişmemesi gerekenler

**Kontrat.** `docs/DATA_CONTRACT.md`, `pipeline/` ile `web/` arasındaki tek arayüzdür ve şemalar doğrudan o dosyadan okunur. Alan eklerken sıra: kontrat → `outputs.py` → `web/src/types.ts`. Çıktı şemaya uymazsa hiçbir dosya yazılmaz.

**Veri bölme.** Açılışta yalnızca `meta.json` ve `search_index.json` iner. `explore.json` Keşfet sayfasında, `uefa_tournaments.json` ve `national_teams.json` kendi sayfalarında, `leagues/{lig}.json` o lig açılınca, `matches/{lig ya da kupa}.json` oynanmış bir maçın sayfası açılınca, `weekly/{lig}.json` haftalık sekmelerde, `season_movers.json` yalnızca Sezon geneli'nde "Bütün ligler" seçilince yüklenir. Takım sayfası UEFA maçları, Keşfet'in takım listesi UEFA durumu için `uefa_tournaments.json`'ı da indirir. Hepsi tek dosyada birleştirilmez. İstekler `import.meta.env.BASE_URL` ile yapılır.

**Elo.** Ligler ve UEFA maçları tek havuzda işlenir; ligler arası fark UEFA maçlarından öğrenilir, elle lig katsayısı yoktur. Hükmen maçlar sayılmaz. **Takvim Elo'yu değiştirmez:** sezon başında lig ortalamasına çekme yoktur, takım kendi maçı olmadan 0,1 puan oynamaz.

**Oyuncu Elo'su yalnızca oynadığı resmi maçta değişir.** Transfer, lig değişikliği, sezon başı, kaçırılan maç, hazırlık maçı ve başka takımların sonuçları Elo'yu değiştirmez; yeni takımın ya da ligin ortalamasına çekme yoktur. Takım payı ilk maçta kulüp seviyesinden başlar, oyuncuyla taşınır ve maç sonuçlarıyla değişir (`RESULT_K`); payın takım seviyesinden uzaklığı arttıkça maç başına adım büyür (`RESULT_GAP`), iki yönde de aynı, bu yüzden seviyeye çekme değildir. Tek maçta en çok 30 Elo (`MATCH_ELO_LIMIT`). Bu kuralı `test_elo_changes_only_in_official_matches` korur. Geçmiş de yeniden yazılmaz (`test_later_matches_do_not_rewrite_the_past`): bir maçın skoru yalnızca o güne kadarki bilgilerle hesaplanır, mevki ölçeği ilk kadro sezonunda sabitlenir, `FIRST_SEASON` / `FIRST_LINEUP_SEASON` / `NATIONAL_FIRST_YEAR` ileri alınmaz. Bugünkü dağılımdan ölçülen bir büyüklük Elo'ya girerse oynamayan oyuncu her gece oynar. Milli maçlar (`national_engine.player_games`) turnuva ağırlığıyla girer, `season_stats` toplamlarına girmez. Milli kadro bilgisi `pipeline/cache/national/lineups/` içindedir, silinirse yaklaşık 1.400 maç yeniden indirilir.

**Piyasa değeri ataleti** (`config.py`, `VALUE_*`; `player_engine.py`, `match_step`):
- Formül bir *hedef değer* verir; yayımlanan değer her maçta aradaki farkın %12'sini kapatır.
- Maç başı sınır: lig +%3,5 / −%2,5, UEFA +%5 / −%3; ayrıca en çok +2,5 M€ / −2 M€.
- Gol (+%0,8) ve asist (+%0,5) takım sonucundan bağımsız eklenir. Gol ya da asist yapanın değeri o maçta düşmez; kırmızı kart ve kendi kalesine gol istisnadır.
- Kayıttaki ilk 15 maçta sınırlar uygulanmaz, `value_delta` `null` olur. Hazırlık maçında değer değişmez.
- **Kaçırılan maç:** kulübü resmi maç oynarken 0 dakika alan oyuncunun `consecutive_missed_team_matches` sayacı artar. İlk 3 maç etkisizdir, sonraki her maçta değer %2 düşer, toplam kayıp en çok %35'tir (`VALUE_MISSED_*`). Oynayınca sayaç sıfırlanır, değer olağan adımlarla geri gelir. Elo bundan etkilenmez.
- Yaş çarpanı (`AGE_CURVES`, mevkiye göre) sıkıştırmadan sonra uygulanır; önce uygulanırsa yıldızlarda etkisi kaybolur.
- Elo-değer eğrisi 1550'nin üstünde yumuşar (`VALUE_BEND_ELO`). 30 yaşından sonra, ligin büyüklüğüne bağlı yumuşak tavan vardır (`VALUE_AGE_CAPS`); yaş çarpanından sonra uygulanır.
- Bugünkü değer, `value_delta`, `value_delta_7d` ve `history` aynı yoldan (`_walk`) gelir; ayrı hesaplanmaz.
- Değer formülü değişirse lig çarpanları ve `VALUE_TAIL_ELO` eşikleri `--calibrate-market` ile yeniden hesaplanıp `config.py`'ye yazılır.

**Haftalar ve değişimler** (`rounds.py`, `weekly.py`):
- Kaynak hafta numarası vermez. `assign_rounds` her takımı haftada bir kez oynatır ve maçları tarihine en yakın haftaya koyar; ertelenen maç kendi haftasında kalır. Premier League'de resmi haftalarla 380/380 aynı çıktı. Güncel hafta, başlamış son haftadır.
- Haftanın değişimi, hafta sonu ile önceki hafta sonu arasındaki farktır; haftaların toplamı sezonun değişimini verir. Oyuncunun Elo değişimi `season_changes` satırlarının toplamıdır; değer değişimi dönemin iki ucunun farkıdır, çünkü kaçırılan maçların satırı yoktur.
- Hafta sonu şampiyonluk ihtimalleri `pipeline/cache/snapshots/{lig}.json`'da, girdilerinin özetiyle (hash) saklanır. Dosya yoksa ya da geçmiş bir sonuç değiştiyse geriye dönük hesaplanır (hepsi yaklaşık 1 dakika).
- `simulate_league` her maçın rastgele sayılarını maçın kimliğinden türetir. Bu bozulursa haftalık şampiyonluk farkları simülasyon gürültüsüyle dolar.

**Mevki gücü ve What-If.** Skor ölçeği sabittir (50 = 1560 Elo, 8 Elo = 1 puan). `strength.py` ile `sim/strength.ts`, `uefa.py` ile `sim/tournament.ts` aynı hesabı yapar; biri değişirse öteki de değişir (vitest karşılaştırır). Tek oyuncunun çıkışı her zaman yayımlanan `impact_elo` kadardır. İlk 11'i yalnızca `PlayerModel.eleven` seçer: süre payı önce gelir (%20 eşiği, `ELEVEN_MIN_SHARE`), yerler toplamı 11'dir ve oyuncu komşu mevkide oynayabilir (`ELEVEN_NEIGHBOURS`); ilk 11'deki yer `primary_position`'dan farklı olabilir.

**Sezon başından simülasyon.** `runReplay` gerçek sonuçları siler ama gol ortalamasını onlardan alır. Takımlar bugünkü güçleriyle oynar; bu güç gerçek sonuçları zaten içerdiği için sayfada "bugünkü gücüyle" yazılı kalır. Fark her yerde simülasyon eksi gerçektir. `europeanPlaces` (`leagues.ts`) yalnızca lig sırasıyla Avrupa'ya giden yerlerdir, kupa galibi ve play-off sayılmaz; her sezon UEFA kontenjanına göre güncellenir. Telafi modunda kayıp, telafisiz moddakinden büyük olamaz (`engine.test.ts`).

**Mevki performansı.** Oyuncu Elo'su = takım sonuçlarının payı + süre + mevki içi z-skoru × `PERFORMANCE_ELO`. Sinyaller ve ağırlıkları `config.SCORE_WEIGHTS`'tedir; `adjusted_plus_minus` (oyuncu sahadayken gol farkının rakip Elo'suna göre beklentiden farkı) her mevkide vardır. Maç, oyuncunun o günkü asıl mevkisiyle ölçülür. Ek istatistikler maç kadrosuyla aynı `/summary` yanıtından okunur, `pipeline/cache/stats/` içindedir; silinirse yaklaşık 6.700 maç yeniden indirilir (8 dakika). Boş hücre "kaynakta yok" demektir, sıfır sayılmaz. `interventions` (top kapma, pas arası, uzaklaştırma) ayrı bir ESPN adresinden (`ESPN_LEADERS_URL`) takım-maç başına bir istekle gelir, `pipeline/cache/interventions/` içindedir, 2026/27'de başlar ve ölçeği `INTERVENTION_FIT_DAYS` ile sabittir. Silinirse yaklaşık 10.500 istek gerekir. Adres kapanırsa model onsuz çalışır. Pas ve çalım modele girmez; takım toplamını oyunculara bölüştürme. Savunmacının ve kalecinin skoru büyük ölçüde takımıyla paylaşılan yenen gole dayanır, bu yüzden hücumcununkinden daha az güvenilirdir.

**Etki Puanı.** `impact_elo` = bu sezonki süre payı × katkı; katkının yarısı takım ortalamasına, yarısı yedeğe göredir ve güçlü görünen yedek puanı eksiye çekmez. Etki, mevki gücü ve What-If `player_elo` yerine `effective_elo` kullanır: az oynayanın Elo'su yedek seviyesine çekilir. `player_elo` ve piyasa değeri bundan etkilenmez.

**Maç tahminleri.** Dosyada tutulmaz, `matchPredictor.ts` hesaplar. Gelecek lig maçı sezon simülasyonuyla aynı beklenen gol formülünü kullanır; oynanmış maçın öncesi yalnızca o günkü Elo'lardan gelir. Hat skorları ihtimallere eklenmez: 1.072 lig maçında denendi, katsayısı −0,0017 ± 0,0013 çıktı ve tahmini iyileştirmedi. Zorluk etiketi ekranda yazan kazanma yüzdesine göredir (%65, 50, 35, 20). İhtimaller 90 dakika içindir; uzatmaya giden maçın skoruyla karşılaştırılmaz. Sayfada ihtimallerin tahmin olduğu ve bahis tavsiyesi olmadığı yazılı kalır.

**Sayfa adresleri.** Her takım, oyuncu ve maçın kendi adresi vardır; `link` dışında adres yazılmaz. Yeni sayfa türü eklenince `routeMeta`, `prerender.ts` ve `pipeline/sitemap.py` birlikte güncellenir (`seo.test.ts` sayfa listelerini karşılaştırır). Köke `404.html` eklenmez, Cloudflare'in uygulamaya düşmesini kapatır. Derleme yaklaşık 9.900 dosya üretir; Cloudflare'in ücretsiz planında sınır 20.000'dir. Alan adı değişirse `web/site.json`'a yazılır.

**Maç simülasyonu.** Beklenen gol sezon simülasyonuyla aynıdır; maç sayfasındaki 10.000 maç ve listelerdeki kısa hesap aynı skor dağılımından (`scoreTable`) gelir, biri değişirse öteki de değişir. Ekrandaki "gol beklentisi (xG)" şut verisinden hesaplanmaz, bu sayfada yazılı kalır.

**Kadro Kur.** Takım gücü, ilk 11'in ortalama `effective_elo`'sundan doğrusal bulunur (`TEAM_ELO`; 180 takımda R² 0,963, sapma 35). Lig içi katsayılar Elo farkından gelir (`LEAGUE_RATING`). İkisi de 2 Ocak 2027 verisiyle ölçüldü; `builder.test.ts` güncel veriyle hâlâ tuttuğunu denetler, tutmazsa yeniden ölçülür. Mevki dışı kayıplardan yalnızca yan mevkininki (`SECONDARY_WEIGHT`) modeldendir, öbürleri varsayımdır ve ekranda öyle yazar. Kurulan takımın yedeği yoktur: skorlar yalnızca ilk 11'dendir, rakibinki de aynı ölçüyle gösterilir.

**Milli takımlar.** Milli Elo, kulüp Elo'sundan ayrı bir ölçektir. Kadrolar yalnızca on ligdeki oyunculardan kurulur; `call_ups_covered` / `call_ups` oranı düşükse kadro değeri ve mevki gücü eksik gösterir, arayüzde bu belirtilmelidir. Milli kaynak bozulursa kulüp verisi yine de güncellenir.

**Arayüz dili.** Ekranda ve PNG kartlarında ürün adları kullanılır: Elo → **Güç İndeksi**, `positional_strength` → **Mevki Skoru** / hat skoru, `impact_elo` → **Etki Puanı**. İngilizcede bunlar Power Index, Positional Rating ve Impact Score'dur. Ham hücum/savunma katsayısı, `impact_weight`, Baseline ve xPts gösterilmez. Metodoloji metni genel ilkeleri anlatır, formül ve katsayı vermez; ama şunlar her zaman yazılı kalır: değerler model tahminidir, hangi mevki ve yaşların tahmin olduğu, milli kadronun resmi olmadığı, veri kaynakları. Tescilli marka iddiasında bulunulmaz.

**İki dil.** Ekrana ya da karta çıkan her metin `src/i18n/tr.ts` ve `en.ts`'dedir; bileşene metin yazılmaz (test yakalar). Metin `msg.bölüm.anahtar` diye çizim sırasında okunur, modül düzeyinde sabite kopyalanmaz: dil değişince eski dilde kalır. Sayı, yüzde ve tarihler `format.ts`'ten geçer (`%62,5` / `62.5%`). İlk açılışta tarayıcının dili seçilir; `localStorage`'a yalnızca TR | EN'e dokunulunca `transferlab-lang` yazılır. Tarayıcıda başka bir şey saklanırsa gizlilik metni iki dilde de güncellenir.

**Telefon.** 375 px'te sayfa ve tablolar yana kaymaz, dokunma hedefleri en az 44 px yüksektir (metin içi bağlantıda `tapLink`). `md` altında üst menünün yerini alt sekme çubuğu alır; sabit öğeler `--tabbar` yüksekliğini hesaba katar. Oyuncu tabloları ve Keşfet'in takım tablosu `sm` altında karta döner. Arama listesi (`SearchBox`) `onBlur` ile kapatılmaz: telefonda odak, dokunma tamamlanmadan gidebilir ve seçim kaybolur. Story kartında üst 250 ve alt 340 piksel boş kalır, orayı Instagram'ın düğmeleri kapatır.

**Eksik veri gösterimi.** `league: null` UEFA takımında saha haritası ve oyuncu düzenlemesi yoktur, "Genel Güç İndeksi ile simüle edilir" yazar. 26 kişiden az milli kadroda "Avrupa Top 10 liglerinden X oyuncu" etiketi çıkar. Form ve G+A/90 sıralamasında 270 dakikanın altı sona kalır. Haftalık değişim 100'ü aşıyorsa form sayılmaz: oynamadan kulüp değiştirenin indeksi böyle sıçrar (`MAX_FORM`).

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
