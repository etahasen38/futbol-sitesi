import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react'
import { scale, segments, type Point } from '../chart'
import { monthYear, shortDate } from '../format'
import { msg } from '../i18n'

export interface Series {
  name: string
  color: string
  points: Point[]
}

interface Props {
  label: string
  series: Series[]
  format: (value: number) => string
  /** Eksen etiketleri için daha kısa biçim */
  axisFormat?: (value: number) => string
}

const HEIGHT = 220
const PAD = { left: 52, right: 14, top: 12, bottom: 26 }

export function LineChart({ label, series, format, axisFormat = format }: Props) {
  const frame = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(560)
  const [active, setActive] = useState<string | null>(null)
  useEffect(() => {
    const observer = new ResizeObserver(([entry]) => setWidth(Math.max(240, entry!.contentRect.width)))
    observer.observe(frame.current!)
    return () => observer.disconnect()
  }, [])

  const all = series.flatMap((s) => s.points)
  const dates = [...new Set(all.map((p) => p.date))].sort()
  if (dates.length < 2) return <div ref={frame} className="py-10 text-center text-sm text-soft">{msg.common.noHistory}</div>

  const { values, x, y } = scale(all, { left: PAD.left, right: width - PAD.right, top: PAD.top, bottom: HEIGHT - PAD.bottom })
  const every = Math.ceil(dates.length / Math.max(2, Math.floor((width - PAD.left) / 90)))
  const labels = dates.filter((_, i) => i % every === 0 && x(dates[i]!) < width - 40)
  const at = active !== null && dates.includes(active) ? active : null

  const onMove = (e: PointerEvent<SVGSVGElement>) => {
    const px = e.clientX - e.currentTarget.getBoundingClientRect().left
    setActive(dates.reduce((a, b) => (Math.abs(x(b) - px) < Math.abs(x(a) - px) ? b : a)))
  }
  const onKey = (e: KeyboardEvent) => {
    const step = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0
    if (!step) return
    e.preventDefault()
    const i = at ? dates.indexOf(at) + step : dates.length - 1
    setActive(dates[Math.min(dates.length - 1, Math.max(0, i))]!)
  }

  return (
    <div ref={frame} className="relative">
      {series.length > 1 && (
        <ul className="mb-2 flex flex-wrap gap-4 text-xs text-soft">
          {series.map((s) => (
            <li key={s.name} className="flex items-center gap-1.5">
              <span aria-hidden="true" className="h-0.5 w-4" style={{ background: s.color }} />{s.name}
            </li>
          ))}
        </ul>
      )}
      <svg width={width} height={HEIGHT} role="img" aria-label={label} tabIndex={0} onKeyDown={onKey}
        onPointerMove={onMove} onPointerDown={onMove} onPointerLeave={(e) => e.pointerType === 'mouse' && setActive(null)} onBlur={() => setActive(null)}
        className="block touch-pan-y">
        {values.map((v) => (
          <g key={v}>
            <line x1={PAD.left} x2={width - PAD.right} y1={y(v)} y2={y(v)} className="stroke-line" />
            <text x={PAD.left - 8} y={y(v) + 4} textAnchor="end" fontSize="11" className="fill-soft">{axisFormat(v)}</text>
          </g>
        ))}
        {labels.map((d) => (
          <text key={d} x={x(d)} y={HEIGHT - 8} textAnchor={d === dates[0] ? 'start' : 'middle'} fontSize="11" className="fill-soft">{monthYear(d)}</text>
        ))}
        {at && <line x1={x(at)} x2={x(at)} y1={PAD.top} y2={HEIGHT - PAD.bottom} className="stroke-soft" />}
        {series.map((s) => (
          <g key={s.name}>
            {segments(s.points).map((part) => (
              <path key={part[0]!.date} fill="none" stroke={s.color} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round"
                d={part.map((p, i) => `${i ? 'L' : 'M'}${x(p.date)} ${y(p.value)}`).join('')} />
            ))}
            {s.points.filter((p) => p.date === (at ?? s.points.at(-1)!.date)).map((p) => (
              <circle key={p.date} cx={x(p.date)} cy={y(p.value)} r="4.5" fill={s.color} strokeWidth="2" className="stroke-panel" />
            ))}
          </g>
        ))}
      </svg>
      {at && (
        <div className="pointer-events-none absolute top-8 z-10 rounded-md border border-line bg-raised px-3 py-2 text-xs shadow-lg shadow-black/30"
          style={x(at) > width / 2 ? { right: width - x(at) + 12 } : { left: x(at) + 12 }}>
          <p className="mb-1 text-soft">{shortDate(at, true)}</p>
          {series.map((s) => {
            const p = s.points.find((q) => q.date === at)
            return p && (
              <p key={s.name} className="flex items-center gap-2 whitespace-nowrap tabular-nums">
                <span aria-hidden="true" className="h-0.5 w-3" style={{ background: s.color }} />
                <span className="font-semibold">{format(p.value)}</span>
                {series.length > 1 && <span className="text-soft">{s.name}</span>}
              </p>
            )
          })}
        </div>
      )}
      <details className="mt-1 text-xs text-soft">
        <summary className="w-fit cursor-pointer hover:text-ink max-md:py-3.5">{msg.common.showTable}</summary>
        <div className="mt-2 max-h-56 overflow-y-auto">
          <table className="w-full max-w-md tabular-nums">
            <thead><tr>
              <th scope="col" className="py-1 text-left font-medium">{msg.common.date}</th>
              {series.map((s) => <th key={s.name} scope="col" className="py-1 text-right font-medium">{s.name}</th>)}
            </tr></thead>
            <tbody>
              {[...dates].reverse().map((d) => (
                <tr key={d} className="border-t border-line">
                  <td className="py-1">{shortDate(d, true)}</td>
                  {series.map((s) => {
                    const p = s.points.find((q) => q.date === d)
                    return <td key={s.name} className="py-1 text-right text-ink">{p ? format(p.value) : '—'}</td>
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </div>
  )
}
