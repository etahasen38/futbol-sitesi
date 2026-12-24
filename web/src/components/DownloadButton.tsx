import { useState } from 'react'
import { button } from './ui'

/** `draw` kartı çizer; PNG olarak indirilir. */
export function DownloadButton({ draw, fileName, disabled }: { draw: () => HTMLCanvasElement; fileName: string; disabled?: boolean }) {
  const [failed, setFailed] = useState(false)
  const save = () => {
    setFailed(false)
    try {
      draw().toBlob((blob) => {
        if (!blob) return setFailed(true)
        const url = URL.createObjectURL(blob)
        const a = document.createElement('a')
        a.href = url
        a.download = `transferlab-${fileName}.png`
        a.click()
        setTimeout(() => URL.revokeObjectURL(url), 10_000)
      }, 'image/png')
    } catch {
      setFailed(true)
    }
  }
  return (
    <span className="inline-flex items-center gap-2">
      <button type="button" onClick={save} disabled={disabled} className={button}>
        <svg viewBox="0 0 16 16" aria-hidden="true" className="size-4 fill-none stroke-current" strokeWidth="1.5">
          <path d="M8 2v8M4.5 7 8 10.5 11.5 7M2.5 13.5h11" />
        </svg>
        Görsel indir (PNG)
      </button>
      {failed && <span role="alert" className="text-xs text-down">Görsel oluşturulamadı.</span>}
    </span>
  )
}
