import { useRef, type ReactNode } from 'react'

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

export function SiteFooter() {
  return (
    <footer className="mt-6 border-t border-line">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-x-6 gap-y-3 px-4 py-5 text-xs text-soft">
        <p>TransferLab. Değerler model tahminidir; resmi lig ya da kulüp verisi değildir.</p>
        <div className="flex flex-wrap gap-5">
          <InfoDialog title="Metodoloji ve Hakkımızda">
            <section>
              <h3>TransferLab nedir?</h3>
              <p>Süper Lig ve Premier League takımlarının gücünü, oyuncuların takıma etkisini ve tahmini piyasa değerini hesaplayan, transferlerin sezonu nasıl değiştireceğini denemeni sağlayan bağımsız bir sitedir. Hiçbir lig, kulüp ya da veri sağlayıcıyla bağlantısı yoktur.</p>
            </section>
            <section>
              <h3>Takım Elo'su</h3>
              <p>Son beş sezonun ve bu sezonun maçları sırayla işlenir. Her maçtan sonra puan; sonuca, gol farkına, rakibin gücüne ve ev sahibi avantajına göre değişir. Derbilerin ağırlığı biraz fazladır. Her sezon başında takımlar lig ortalamasına %20 yaklaştırılır. Hükmen sonuçlanan maçlar sayılmaz.</p>
            </section>
            <section>
              <h3>Oyuncu Elo'su, takıma etkisi ve piyasa değeri</h3>
              <p>Oyuncu Elo'su takımın gücünden, oynanan süreden, gol ve asistten, savunmacılarda da takımın savunmasından hesaplanır. Takıma etkisi, oyuncunun yerine bir yedek oynasaydı takımın kaybedeceği Elo'nun tahminidir. Piyasa değeri bunlara yaş, mevki ve lig düzeyi eklenerek bulunur; gerçek bonservis bedelinden belirgin biçimde sapabilir. Süper Lig'de oynanan dakikalar ilk 11 ve yedek girişlerinden tahmin edilir.</p>
            </section>
            <section>
              <h3>Lig olasılıkları ve simülatör</h3>
              <p>Kalan maçlar, takımların hücum ve savunma gücüne göre 10.000 kez oynatılır. Simülatörde yaptığın değişiklik takımların Elo'sunu oyuncunun etkisi kadar değiştirir ve kalan maçlar yeniden oynatılır. Sakatlıklar, cezalar ve takım uyumu hesaba katılmaz.</p>
            </section>
            <section>
              <h3>Veri kaynakları</h3>
              <p>Maç sonuçları football-data.co.uk ve ESPN'den, Premier League oyuncu istatistikleri Fantasy Premier League'den, Süper Lig oyuncu istatistikleri ESPN'den alınır. Sonuçlar bilgi ve eğlence amaçlıdır, bahis ya da yatırım tavsiyesi değildir.</p>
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
              <p>Site kendi çerezini kullanmaz ve tarayıcına kalıcı veri kaydetmez. Aramaların ve simülatörde kurduğun senaryolar yalnızca tarayıcında işlenir, bize gönderilmez ve sayfayı kapattığında silinir.</p>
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
