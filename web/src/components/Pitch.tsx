import { PITCH_SPOTS, POSITION_NAMES } from '../leagues'
import { POSITIONS, type Player } from '../types'

export type PitchPlayer = Pick<Player, 'primary_position' | 'secondary_positions' | 'position_estimated'>

/** Yan mevkiler soluk, asıl mevki parlak; tahmini mevki kesik çizgiyle çizilir. */
export function Pitch({ player, color = 'var(--color-ink)' }: { player: PitchPlayer; color?: string }) {
  const { primary_position: primary, secondary_positions: secondary, position_estimated: estimated } = player
  const label = `${estimated ? 'Tahmini mevki' : 'Mevki'}: ${POSITION_NAMES[primary]}${
    secondary.length ? `. Yan mevki: ${secondary.map((p) => POSITION_NAMES[p]).join(', ')}` : ''}`
  return (
    <svg viewBox="0 0 100 140" role="img" aria-label={label} className="mx-auto block w-full max-w-52">
      <rect width="100" height="140" rx="4" className="fill-pitch" />
      <g fill="none" strokeWidth="0.7" className="stroke-chalk">
        <rect x="4" y="4" width="92" height="132" />
        <path d="M4 70H96M27 4V24H73V4M38 4V11H62V4M27 136V116H73V136M38 136V129H62V136" />
        <circle cx="50" cy="70" r="12" />
        <path d="M41 24A10.5 10.5 0 0 0 59 24M41 116A10.5 10.5 0 0 1 59 116" />
      </g>
      {POSITIONS.map((p) => {
        const x = PITCH_SPOTS[p].x
        const y = PITCH_SPOTS[p].y * 1.4
        const main = p === primary
        const other = secondary.includes(p)
        if (!main && !other) return <circle key={p} cx={x} cy={y} r="1.6" className="fill-chalk" opacity="0.55" />
        const hollow = main && estimated
        return (
          <g key={p} opacity={main ? 1 : 0.55}>
            {main && !hollow && <circle cx={x} cy={y} r="11.5" fill={color} opacity="0.25" />}
            <circle cx={x} cy={y} r="8" fill={hollow ? 'none' : color} stroke={color} strokeWidth="1"
              strokeDasharray={hollow ? '2.5 1.8' : undefined} />
            <text x={x} y={y + 2.2} textAnchor="middle" fontSize="6.2" fontWeight="700"
              className={hollow ? 'fill-ink' : 'fill-ground'}>{p}</text>
          </g>
        )
      })}
    </svg>
  )
}
