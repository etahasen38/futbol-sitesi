import { msg } from '../i18n'
import type { Position } from '../types'

interface Props {
  primary_position: Position
  secondary_positions: Position[]
  position_estimated: boolean
}

/** Mevki; tahminiyse soru işaretiyle, yan mevkiler soluk. */
export function PositionText({ player }: { player: Props }) {
  return (
    <>
      <span title={player.position_estimated ? msg.common.estimatedPosition : undefined}>
        {player.primary_position}{player.position_estimated && '?'}
      </span>
      {player.secondary_positions.length > 0 && <span className="text-soft"> {player.secondary_positions.join(', ')}</span>}
    </>
  )
}
