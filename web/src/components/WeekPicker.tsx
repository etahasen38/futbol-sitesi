import { msg } from '../i18n'
import { button, field } from './ui'

/** "‹ Hafta 16 ›". Ortadaki kutu uzaktaki haftaya tek adımda götürür. */
export function WeekPicker({ week, last, current, onChange }: { week: number; last: number; current: number; onChange: (week: number) => void }) {
  const step = (to: number, sign: string, label: string) => (
    <button type="button" aria-label={label} title={label} disabled={to < 1 || to > last} onClick={() => onChange(to)} className={`${button} max-md:min-w-11`}>
      <span aria-hidden="true">{sign}</span>
    </button>
  )
  return (
    <div role="group" aria-label={msg.league.week} className="flex items-center gap-1.5">
      {step(week - 1, '‹', msg.league.previousWeek)}
      <select aria-label={msg.league.week} value={week} onChange={(e) => onChange(Number(e.target.value))} className={`${field} font-semibold`}>
        {Array.from({ length: last }, (_, i) => i + 1).map((n) => (
          <option key={n} value={n}>{msg.league.weekOf(n)}{n === current && ` (${msg.league.now})`}</option>
        ))}
      </select>
      {step(week + 1, '›', msg.league.nextWeek)}
    </div>
  )
}
