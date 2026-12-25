import { percentShort } from '../format'
import { msg } from '../i18n'
import type { Forecast } from '../matchPredictor'

type Chances = Pick<Forecast, 'home' | 'draw' | 'away'>
const KEYS = ['home', 'draw', 'away'] as const
const COLORS = { home: 'bg-first', draw: 'bg-soft/50', away: 'bg-second' }

/** 1 / X / 2 ihtimalleri. `team` verilirse renkler o takıma göredir: kazanması yeşil, kaybetmesi kırmızı. */
export function OutcomeBar({ chances, team, tall }: { chances: Chances; team?: 'home' | 'away'; tall?: boolean }) {
  const color = (key: (typeof KEYS)[number]) =>
    !team || key === 'draw' ? COLORS[key] : key === team ? 'bg-up' : 'bg-down'
  return (
    <span className="block">
      <span aria-hidden="true" className={`flex gap-0.5 overflow-hidden rounded-full ${tall ? 'h-4' : 'h-2'}`}>
        {KEYS.map((k) => <span key={k} className={`transition-[width] duration-300 ${color(k)}`} style={{ width: `${chances[k] * 100}%` }} />)}
      </span>
      {!tall && (
        <span className="mt-1 flex justify-between text-xs text-soft tabular-nums">
          {KEYS.map((k) => (
            <span key={k} title={msg.match[k]}>
              <span aria-hidden="true">{msg.match.sign[k]}</span><span className="sr-only">{msg.match[k]}</span>
              {' '}<span className={k === team ? 'font-semibold text-ink' : ''}>{percentShort(chances[k])}</span>
            </span>
          ))}
        </span>
      )}
    </span>
  )
}
