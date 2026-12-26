import { useEffect, useState } from 'react'
import { FORMATS, type CardFormat } from '../card/canvas'
import { msg } from '../i18n'
import { Sheet } from './Sheet'
import { button, primaryButton, Toggle } from './ui'

type Draw = (format: CardFormat) => HTMLCanvasElement

const touch = () => matchMedia('(pointer: coarse)').matches

function save(file: File, url: string) {
  const a = document.createElement('a')
  a.href = url
  a.download = file.name
  // Bazı mobil tarayıcılar sayfada olmayan bağlantıya tıklamayı yok sayar.
  document.body.append(a)
  a.click()
  a.remove()
}

/** Görsel düğmelerden önce hazırlanır: telefon tarayıcısı paylaşma menüsünü yalnızca dokunuşun hemen ardından açar. */
function DownloadSheet({ draw, fileName, onClose }: { draw: Draw; fileName: string; onClose: () => void }) {
  const [format, setFormat] = useState<CardFormat>(() => (touch() ? 'story' : 'portrait'))
  const [image, setImage] = useState<{ file: File; url: string } | null>(null)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    let current = true
    let url = ''
    setImage(null)
    setFailed(false)
    try {
      draw(format).toBlob((blob) => {
        if (!current) return
        if (!blob) return setFailed(true)
        url = URL.createObjectURL(blob)
        setImage({ url, file: new File([blob], `transferlab-${fileName}-${format}.png`, { type: 'image/png' }) })
      }, 'image/png')
    } catch {
      setFailed(true)
    }
    return () => {
      current = false
      // İndirme sürerken adres geçersiz kalmasın.
      setTimeout(() => URL.revokeObjectURL(url), 10_000)
    }
    // Kart, panel açıldığındaki veriyle çizilir.
  }, [format])

  const canShare = !!image && touch() && !!navigator.canShare?.({ files: [image.file] })
  const share = () => navigator.share({ files: [image!.file] }).catch((e: Error) => {
    if (e.name !== 'AbortError') save(image!.file, image!.url)
  })
  const { width, height } = FORMATS[format]
  return (
    <Sheet title={msg.download.title} onClose={onClose} footer={<>
      {canShare && <button type="button" onClick={share} className={`${primaryButton} min-h-11`}>{msg.download.share}</button>}
      <button type="button" disabled={!image} onClick={() => save(image!.file, image!.url)} className={`${canShare ? button : primaryButton} min-h-11`}>
        {msg.download.save}
      </button>
    </>}>
      <div className="flex justify-center">
        <Toggle label={msg.download.format} value={format} onChange={setFormat}
          options={{ story: msg.download.story, portrait: msg.download.portrait, square: msg.download.square }} />
      </div>
      <p className="mt-2 text-center text-xs text-soft">{msg.download.hints[format]}</p>
      <div className="mt-3 flex h-[46dvh] items-center justify-center">
        {failed
          ? <p role="alert" className="text-sm text-down">{msg.download.failed}</p>
          : image
            ? <img src={image.url} alt={msg.download.preview} width={width} height={height} className="max-h-full w-auto max-w-full rounded-lg border border-line" />
            : <p role="status" className="text-sm text-soft">{msg.download.preparing}</p>}
      </div>
      {image && touch() && <p className="mt-2 text-center text-xs text-soft">{msg.download.hold}</p>}
    </Sheet>
  )
}

/** `draw` kartı seçilen ölçüde çizer; görsel panelde önizlenir, PNG olarak indirilir ya da paylaşılır. */
export function DownloadButton({ draw, fileName, disabled, label = msg.download.button }: { draw: Draw; fileName: string; disabled?: boolean; label?: string }) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} disabled={disabled} className={button}>
        <svg viewBox="0 0 16 16" aria-hidden="true" className="size-4 shrink-0 fill-none stroke-current" strokeWidth="1.5">
          <path d="M8 2v8M4.5 7 8 10.5 11.5 7M2.5 13.5h11" />
        </svg>
        {label}
      </button>
      {open && <DownloadSheet draw={draw} fileName={fileName} onClose={() => setOpen(false)} />}
    </>
  )
}
