import { FORMATIONS, shortName, type Lineup, type Picked } from '../builder'
import type { Index } from '../data'
import { power } from '../format'
import { msg } from '../i18n'
import { PitchField } from './PitchField'

/** Dizilen 11: her yer bir düğmedir, dokununca oyuncu seçilir ya da değiştirilir. */
export function LineupPitch({ lineup, picked, index, onPick }: { lineup: Lineup; picked: (Picked | null)[]; index: Index; onPick: (slot: number) => void }) {
  return (
    <div className="relative mx-auto w-full max-w-md">
      <PitchField />
      <ul>
        {FORMATIONS[lineup.formation].map(({ position, x, y }, i) => {
          const entry = index.byId.get(lineup.players[i] ?? '')
          const misfit = picked[i] && picked[i].fit !== 'natural' ? msg.builder.fit[picked[i].fit] : ''
          return (
            <li key={i} className="absolute w-[19%] -translate-x-1/2 -translate-y-1/2" style={{ left: `${x}%`, top: `${y}%` }}>
              <button type="button" onClick={() => onPick(i)} title={entry?.name}
                aria-label={entry ? [msg.positions[position], entry.name, misfit].filter(Boolean).join(', ') : msg.builder.pick(msg.positions[position])}
                className="group flex min-h-14 w-full cursor-pointer touch-manipulation flex-col items-center justify-center gap-0.5 leading-none">
                <span className={`flex size-10 items-center justify-center rounded-full border-2 text-xs font-bold tabular-nums transition-transform group-hover:scale-110 sm:size-12 sm:text-sm ${
                  !entry ? 'border-dashed border-ink/60 bg-ground/60 text-ink' : misfit ? 'border-mid bg-ground text-ink' : 'border-ink bg-ink text-ground'}`}>
                  {entry ? power(picked[i]?.player.player_elo ?? entry.elo) : '+'}
                </span>
                <span className="max-w-full truncate rounded bg-ground/85 px-1 py-0.5 text-[0.6875rem] font-semibold sm:text-xs">{entry ? shortName(entry.name) : position}</span>
                {entry && <span className={`text-[0.625rem] font-semibold ${misfit ? 'text-mid' : 'text-ink/80'}`}>{position}{misfit && ' !'}</span>}
              </button>
            </li>
          )
        })}
      </ul>
    </div>
  )
}
