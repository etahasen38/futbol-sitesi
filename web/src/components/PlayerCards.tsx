import type { ReactNode } from 'react'
import { msg } from '../i18n'
import { link } from '../router'
import type { Position } from '../types'
import { field } from './ui'

export interface PlayerCard {
  id: string
  name: string
  /** Oyuncuda mevki; takım kartında yoktur */
  position?: Position
  /** Verilmezse oyuncunun profili */
  href?: string
  estimated?: boolean
  /** Takım, yaş gibi ikinci satır */
  note: string
  /** Adın yanındaki işaretin anlamı */
  badge?: string
  /** En çok dört değer */
  stats: [label: string, value: string][]
  /** Sırası gösterilecekse */
  rank?: number
  /** Sıralama ölçütü; kartın sağında büyük yazılır */
  main?: [label: string, value: ReactNode]
}

/** Dar ekranda oyuncu tablosunun yerini alan kartlar. Kartın tamamı profile gider. Keşfet'te takımlar da bu kartlarla listelenir. */
export function PlayerCards({ players, sort }: {
  players: PlayerCard[]; sort?: { value: string; onChange: (key: string) => void; options: [key: string, label: string][] }
}) {
  return (
    <div className="sm:hidden">
      {sort && (
        <label className="mb-3 flex items-center gap-3 text-xs text-soft">
          {msg.common.sort}
          <select value={sort.value} onChange={(e) => sort.onChange(e.target.value)} className={`${field} min-w-0 flex-1`}>
            {sort.options.map(([key, label]) => <option key={key} value={key}>{label}</option>)}
          </select>
        </label>
      )}
      <ul className="space-y-2">
        {players.map((p) => (
          <li key={p.id}>
            <a href={p.href ?? link.player(p.id)} className="block rounded-xl border border-line bg-panel px-3 py-2.5 active:bg-raised">
              <span className="flex items-center gap-3">
                {p.rank && <span className="w-6 text-right text-sm text-soft tabular-nums">{p.rank}</span>}
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium">{p.name}
                    {p.badge && <span title={p.badge} className="ml-1.5 text-xs text-accent">✓<span className="sr-only"> {p.badge}</span></span>}
                  </span>
                  <span className="block truncate text-xs text-soft">{p.note}</span>
                </span>
                {p.position && <span title={p.estimated ? msg.common.estimatedPosition : msg.positions[p.position]}
                  className="rounded-md bg-raised px-2 py-1 text-xs font-semibold">{p.position}{p.estimated && '?'}</span>}
                {p.main && (
                  <span className="shrink-0 rounded-lg bg-accent/15 px-2.5 py-1 text-right">
                    <span className="block text-[0.6875rem] text-accent">{p.main[0]}</span>
                    <span className="block text-lg leading-tight font-bold tabular-nums">{p.main[1]}</span>
                  </span>
                )}
              </span>
              <span className="mt-2 flex justify-between gap-2 border-t border-line pt-2">
                {p.stats.map(([label, value]) => (
                  <span key={label} className="min-w-0">
                    <span className="block truncate text-[0.6875rem] text-soft">{label}</span>
                    <span className="block text-sm font-semibold tabular-nums">{value}</span>
                  </span>
                ))}
              </span>
            </a>
          </li>
        ))}
      </ul>
    </div>
  )
}
