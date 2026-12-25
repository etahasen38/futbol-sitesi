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
      <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-x-6 gap-y-3 px-4 py-5 text-xs text-soft">
        <p>
          Değerler model tahminidir; resmi lig ya da kulüp verisi değildir.
          {lastUpdated && ` Son güncelleme: ${shortDate(lastUpdated, true)}, ${time}.`}
        </p>
        <div className="flex flex-wrap gap-5">
          <InfoDialog title="Metodoloji ve hakkımızda">
            <section>
              <h3>TransferLab nedir?</h3>
              <p>Avrupa futbolunda takımların gücünü, oyuncuların takımlarına etkisini ve tahmini piyasa değerini ölçen, bir transferin sezonu nasıl değiştireceğini denemeni sağlayan bağımsız bir analiz sitesidir. Hiçbir lig, kulüp, federasyon ya da veri sağlayıcıyla bağlantısı yoktur.</p>
            </section>
            <section>
              <h3>Kapsam</h3>
              <p>Süper Lig, Premier League, La Liga, Bundesliga, Serie A, Ligue 1, Eredivisie, Liga Portugal, Belgian Pro League ve Scottish Premiership; bunların yanında Şampiyonlar Ligi, Avrupa Ligi, Konferans Ligi ve dünyanın en güçlü 80 milli takımı. Takım sonuçları birkaç sezon geriye gider, oyuncu verisi 2025/26 sezonunda başlar.</p>
            </section>
            <section>
              <h3>TransferLab Güç İndeksi</h3>
              <p>Takımların ve oyuncuların güncel gücünü tek sayıda toplar. Takım indeksi, Elo ailesinden bir derecelendirmedir: her maçtan sonra sonuca, skora, rakibin gücüne ve sahaya göre güncellenir. Ligler birbirine Avrupa kupası maçlarıyla bağlandığı için farklı liglerin takımları aynı ölçekte karşılaştırılabilir. Oyuncu indeksi; takımın düzeyini, oynanan süreyi ve oyuncunun katkısını birlikte değerlendirir. Milli takımların ölçeği kulüplerinkinden ayrıdır.</p>
            </section>
            <section>
              <h3>Mevki Skoru ve Kadro Güç Haritası</h3>
              <p>On mevkinin ve dört hattın 0 ile 100 arasındaki notudur; 50, on ligin ortalama ilk 11 düzeyidir. Hem ilk 11'i hem yedekleri hesaba katar, bu yüzden yedeği zayıf olan mevkinin skoru da düşer. Oyuncunun mevkisi ilk 11'deki görev yerinden bulunur. Hiç ilk 11'de başlamamış oyuncunun mevkisi kadro listesindeki grubundan tahmin edilir ve soru işareti ya da "tahmini" notuyla gösterilir.</p>
            </section>
            <section>
              <h3>Etki Puanı</h3>
              <p>Oyuncu kadrodan çıkınca takımının ne kadar zayıflayacağını gösterir. Yedeği güçlü olan oyuncunun puanı küçük, yeri doldurulamayanınki büyüktür. Yedeği o sırada daha formdaysa puan eksiye düşebilir.</p>
            </section>
            <section>
              <h3>Piyasa değeri</h3>
              <p>Bütün değerler model tahminidir; gerçekleşmiş bonservis bedeli ya da kulüp açıklaması değildir ve bunlardan belirgin biçimde sapabilir. Tahmin; performans, yaş, mevki, oynanan süre ve ligin düzeyine dayanır, tek bir maçla sert biçimde değişmez. Genel ölçek, herkese açık piyasa toplamlarına (Transfermarkt, 2026) bakılarak ayarlanmıştır; tek tek oyuncu değerleri oradan alınmaz. Yaşı bilinmeyen oyuncu 25 yaşında sayılır. Grafiklerdeki geçmiş, bugünkü yöntemle geriye dönük hesaplanır.</p>
            </section>
            <section>
              <h3>Olasılıklar ve What-If simülatörü</h3>
              <p>Ligin ya da kupanın kalan maçları binlerce kez oynatılır ve sonuçların sıklığı olasılık olarak yazılır. Simülatörde kadroyu değiştirdiğinde ilgili mevkinin gücü, ona bağlı hat ve takımın kalan maçları yeniden hesaplanır. On lig dışından gelen takımların kadro verisi yoktur; bu takımlar yalnızca genel Güç İndeksi ile simüle edilir. Sakatlıklar, cezalar ve takım uyumu hesaba katılmaz.</p>
            </section>
            <section>
              <h3>Milli takım kadroları</h3>
              <p>Avrupa'nın on ligindeki oyuncular arasından en güçlü 26 kişi seçilir; resmi aday kadro değildir. Oyuncularının çoğu başka liglerde oynayan ülkelerde kadro değeri ve hat skorları gerçekte olduğundan düşük görünür, bu ülkelerde kaç oyuncunun sayıldığı yazılır. Uyruk, açıklanan son milli kadrodan, yoksa kaynaktaki vatandaşlıktan alınır; çifte vatandaşlarda yanılabilir.</p>
            </section>
            <section>
              <h3>Veri kaynakları</h3>
              <p>Maç sonuçları football-data.co.uk ve ESPN'den alınıp birbiriyle karşılaştırılır. Kadrolar, ilk 11'ler, oyuncu istatistikleri ve milli maçlar ESPN'den gelir. Veriler her gün güncellenir. Sonuçlar bilgi ve eğlence amaçlıdır, bahis ya da yatırım tavsiyesi değildir.</p>
            </section>
          </InfoDialog>
          <InfoDialog title="Gizlilik politikası">
            <p>Son güncelleme: 24 Aralık 2026</p>
            <section>
              <h3>Topladığımız veriler</h3>
              <p>TransferLab üyelik istemez, form içermez ve ziyaretçilerinden kişisel bilgi toplamaz. Sitede reklam, analiz ya da izleme aracı yoktur.</p>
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
              <p>Sitede futbolcuların adı, yaşı, uyruğu, takımı ve maç istatistikleri gibi herkese açık sportif veriler ile bunlardan hesaplanan tahminler yer alır.</p>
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
