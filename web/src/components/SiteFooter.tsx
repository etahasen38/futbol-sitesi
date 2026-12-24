import { useRef, type ReactNode } from 'react'
import { shortDate } from '../format'

function InfoDialog({ title, children }: { title: string; children: ReactNode }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const close = () => dialog.current?.close()
  return (
    <>
      <button type="button" onClick={() => dialog.current?.showModal()} className="cursor-pointer hover:text-ink hover:underline">
        {title}
      </button>
      <dialog ref={dialog} aria-label={title} onClick={(e) => e.target === e.currentTarget && close()}
        className="m-auto max-h-[85vh] w-[min(42rem,calc(100vw-2rem))] overflow-y-auto rounded-lg border border-line bg-panel text-ink backdrop:bg-black/60">
        <div className="p-6">
          <div className="mb-4 flex items-start justify-between gap-4">
            <h2 className="text-lg font-semibold">{title}</h2>
            <button type="button" onClick={close}
              className="cursor-pointer rounded-md border border-line px-3 py-1 text-sm hover:bg-raised">Kapat</button>
          </div>
          <div className="space-y-4 text-sm leading-relaxed text-soft [&_h3]:mb-1 [&_h3]:font-semibold [&_h3]:text-ink">
            {children}
          </div>
        </div>
      </dialog>
    </>
  )
}

export function SiteFooter({ lastUpdated }: { lastUpdated?: string }) {
  const time = lastUpdated && new Date(lastUpdated).toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' })
  return (
    <footer className="mt-6 border-t border-line">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-x-6 gap-y-3 px-4 py-5 text-xs text-soft">
        <p>
          Değerler model tahminidir; resmi lig ya da kulüp verisi değildir.
          {lastUpdated && ` Son güncelleme: ${shortDate(lastUpdated, true)}, ${time}.`}
        </p>
        <div className="flex flex-wrap gap-5">
          <InfoDialog title="Metodoloji ve Hakkımızda">
            <section>
              <h3>TransferLab nedir?</h3>
              <p>Avrupa'nın on ligindeki takımların gücünü, oyuncuların takıma etkisini ve tahmini piyasa değerini hesaplayan, transferlerin sezonu nasıl değiştireceğini denemeni sağlayan bağımsız bir sitedir. Hiçbir lig, kulüp ya da veri sağlayıcıyla bağlantısı yoktur.</p>
            </section>
            <section>
              <h3>Kapsam</h3>
              <p>Ligler: Süper Lig, Premier League, La Liga, Bundesliga, Serie A, Ligue 1, Eredivisie, Liga Portugal, Belgian Pro League ve Scottish Premiership. Bunlara Şampiyonlar Ligi, Avrupa Ligi ve Konferans Ligi maçları eklenir.</p>
              <p className="mt-2">Takım gücü, tamamlanmış son beş sezonun ve bu sezonun maçlarından hesaplanır. Oyuncu verisi daha kısadır: ilk 11 ve değişiklik bilgisi 2025/26 sezonundan başlar.</p>
            </section>
            <section>
              <h3>Takım Elo'su</h3>
              <p>Bütün maçlar tarih sırasıyla işlenir. Her maçtan sonra puan; sonuca, gol farkına, rakibin gücüne ve ev sahibi avantajına göre değişir. UEFA maçlarının ağırlığı lig maçlarından biraz fazladır. Farklı liglerin takımları bu maçlarda karşılaştığı için bütün takımlar aynı ölçekte sıralanabilir. Hükmen sonuçlanan maçlar sayılmaz.</p>
            </section>
            <section>
              <h3>On mevki</h3>
              <p>Her oyuncunun mevkisi, ilk 11'deki görev yerinden bulunur: kaleci (GK), stoper (CB), sol ve sağ bek (LB, RB), ön libero (DM), merkez (CM) ve ofansif orta saha (AM), sol ve sağ kanat (LW, RW), santrfor (ST). Başka mevkilerde de yeterince oynadıysa en çok iki yan mevki yazılır. Hiç ilk 11'de başlamamış oyuncunun mevkisi kadro listesindeki grubundan tahmin edilir ve "tahmini" diye işaretlenir.</p>
            </section>
            <section>
              <h3>Oyuncu Elo'su ve takıma etkisi</h3>
              <p>Oyuncu Elo'su takımın gücünden, oynanan süreden, gol ve asistten, savunma oyuncularında takımın az gol yemesinden hesaplanır. Takıma etkisi (impact_elo), oyuncu kadrodan çıkınca takımın kaybedeceği Elo'dur ve aynı mevkideki en iyi yedekle kıyaslanarak bulunur: yedeği güçlü olan oyuncunun etkisi küçük, yeri doldurulamayanınki büyüktür. Yedeği o sırada daha formdaysa etki eksi çıkabilir. Bu etki mevkiye göre hücum ve savunma olarak ikiye ayrılır.</p>
            </section>
            <section>
              <h3>Piyasa değeri</h3>
              <p>Oyuncu Elo'su, yaş, mevki, oynanan süre ve ligin düzeyinden tahmin edilir. Mevkisinin en iyilerinde değer giderek hızlanarak artar; 20-27 yaşındaki üretken hücumculara prim eklenir; zayıf ligde parlayan oyuncu liginin düzeyinden daha az etkilenir. Değer bu tahmini yavaşça izler: bir lig maçında en çok %3,5 artar ya da %2,5 düşer, UEFA maçında bu sınırlar %5 ve %3'tür; tek maçtaki artış 2,5, düşüş 2 milyon euroyu geçmez. Gol ya da asist yapan oyuncunun değeri, kırmızı kart görmediyse ve kendi kalesine atmadıysa o maçta düşmez. Kayıtlardaki ilk 15 maçında oyuncunun değeri henüz oturmadığı için bu sınırlar uygulanmaz ve maç başı değişim gösterilmez. Ölçek, Transfermarkt'ın 2026'daki lig, kadro ve oyuncu değerlerine bakılarak ayarlanmıştır; tek tek oyuncu değerleri oradan alınmaz ve gerçek bonservis bedelinden belirgin biçimde sapabilir. Yaşı bilinmeyen oyuncu 25 yaşında sayılır. Grafiklerdeki geçmiş, bugünkü modelle geriye dönük hesaplanır; o gün yayımlanmış değerler değildir.</p>
            </section>
            <section>
              <h3>Lig olasılıkları ve simülatör</h3>
              <p>Kalan maçlar, takımların hücum ve savunma gücüne göre 10.000 kez oynatılır. Simülatörde yaptığın değişiklikte oyuncunun hücum etkisi takımın attığı golü, savunma etkisi yediği golü değiştirir ve kalan maçlar yeniden oynatılır. Yani santrfor çıkınca en çok hücum, stoper ya da kaleci çıkınca en çok savunma zayıflar. Sakatlıklar, cezalar ve takım uyumu hesaba katılmaz.</p>
            </section>
            <section>
              <h3>Veri kaynakları</h3>
              <p>Maç sonuçları football-data.co.uk ve ESPN'den alınıp birbiriyle karşılaştırılır. Kadrolar, ilk 11'ler ve oyuncu istatistikleri ESPN'den gelir. Veriler her gün güncellenir. Sonuçlar bilgi ve eğlence amaçlıdır, bahis ya da yatırım tavsiyesi değildir.</p>
            </section>
          </InfoDialog>
          <InfoDialog title="Gizlilik Politikası">
            <p>Son güncelleme: 24 Aralık 2026</p>
            <section>
              <h3>Topladığımız veriler</h3>
              <p>TransferLab üyelik istemez, form içermez ve senden kişisel bilgi toplamaz. Sitede reklam, analiz ya da izleme aracı yoktur.</p>
            </section>
            <section>
              <h3>Çerezler ve tarayıcı depolaması</h3>
              <p>Site kendi çerezini kullanmaz ve tarayıcına kalıcı veri kaydetmez. Aramaların, simülatörde kurduğun senaryolar ve indirdiğin görseller yalnızca tarayıcında işlenir, bize gönderilmez. Kurduğun senaryo sayfanın adresinde durur; bu adres tarayıcı geçmişinde kalabilir ve paylaştığın kişiler aynı senaryoyu görür.</p>
            </section>
            <section>
              <h3>Barındırma</h3>
              <p>Site Cloudflare üzerinden sunulur. Cloudflare, siteyi ulaştırmak ve korumak için IP adresi ve tarayıcı bilgisi gibi teknik bağlantı verilerini işleyebilir, güvenlik için zorunlu çerez kullanabilir. Ayrıntılar{' '}
                <a href="https://www.cloudflare.com/privacypolicy/" target="_blank" rel="noreferrer" className="text-accent underline">Cloudflare'in gizlilik politikasındadır</a>.</p>
            </section>
            <section>
              <h3>Sporcu verileri</h3>
              <p>Sitede futbolcuların adı, yaşı, takımı ve maç istatistikleri gibi herkese açık sportif veriler ile bunlardan hesaplanan tahminler yer alır.</p>
            </section>
            <section>
              <h3>Değişiklikler</h3>
              <p>Siteye reklam, analiz ya da üyelik eklenirse bu metin önceden güncellenir.</p>
            </section>
          </InfoDialog>
        </div>
      </div>
    </footer>
  )
}
