import { msg } from '../i18n'
import { PITCH_SPOTS } from '../leagues'
import { POSITIONS, type Player } from '../types'
import { PitchField } from './PitchField'

export type PitchPlayer = Pick<Player, 'primary_position' | 'secondary_positions' | 'position_estimated'>

/** Yan mevkiler soluk, asıl mevki parlak; tahmini mevki kesik çizgiyle çizilir. */
export function Pitch({ player, color = 'var(--color-ink)' }: { player: PitchPlayer; color?: string }) {
  const { primary_position: primary, secondary_positions: secondary, position_estimated: estimated } = player
  const label = `${estimated ? msg.common.estimatedPosition : msg.common.position}: ${msg.positions[primary]}${
    secondary.length ? `. ${msg.common.otherPositions}: ${secondary.map((p) => msg.positions[p]).join(', ')}` : ''}`
  return (
    <PitchField label={label} className="mx-auto max-w-52">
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
    </PitchField>
  )
}
