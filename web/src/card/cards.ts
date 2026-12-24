import { compareRows } from '../compare'
import type { League } from '../data'
import { decimal, euroMillions, euroShort, percent, signed } from '../format'
import { leagueName, POSITION_NAMES } from '../leagues'
import type { TeamSummary } from '../scenario'
import type { SimResult } from '../sim/engine'
import type { playerRanks } from '../stats'
import type { Player, Team } from '../types'
import { Card, color, MARGIN, WIDTH } from './canvas'

const INNER = WIDTH - 2 * MARGIN
const RIGHT = WIDTH - MARGIN
const history = (p: Player, key: 'elo' | 'market_value_eur') => p.history.map((h) => ({ date: h.date, value: h[key] }))
const positionText = (p: Player) => `${POSITION_NAMES[p.primary_position]}${p.position_estimated ? ' (tahmini)' : ''}`
const direction = (x: number | null) => color(!x ? 'soft' : x > 0 ? 'up' : 'down')

export function drawPlayerCard({ player, team, league, ranks, updated }: {
  player: Player; team: Team; league: League; ranks: ReturnType<typeof playerRanks>; updated: string
}): HTMLCanvasElement {
  const card = new Card(updated)
  const soft = color('soft')
  card.text(player.name, MARGIN, 128, { size: 76, weight: 700, max: INNER })
  card.text(`${team.name}, ${leagueName(league.id)}`, MARGIN, 180, { size: 34, color: soft, max: INNER })
  card.text(`${positionText(player)}${player.age === null ? '' : `, ${player.age} yaşında`}`, MARGIN, 226, { size: 30, color: soft, max: INNER })

  const left = 560
  const stat = (label: string, value: string, y: number, size: number, sub?: [string, string]) => {
    card.text(label, MARGIN, y, { size: 26, color: soft, max: left })
    const w = card.text(value, MARGIN, y + size + 6, { size, weight: 700, max: left })
    if (sub) card.text(sub[0], MARGIN + w + 22, y + size + 6, { size: 28, color: sub[1] })
  }
  const elo = player.elo_delta_7d === null ? null : signed(player.elo_delta_7d)
  const value = player.value_delta_7d
  stat('Oyuncu Elo', String(Math.round(player.player_elo)), 306, 96, elo ? [`${elo} (7 gün)`, direction(player.elo_delta_7d)] : undefined)
  stat('Tahmini piyasa değeri', euroMillions(player.market_value_eur), 466, 96,
    value ? [`${value > 0 ? '+' : '−'}${euroMillions(Math.abs(value))} (7 gün)`, direction(value)] : undefined)

  const small = (label: string, text: string, x: number, y: number) => {
    card.text(label, x, y, { size: 24, color: soft })
    card.text(text, x, y + 44, { size: 40, weight: 700 })
  }
  small('Hücum etkisi (Elo)', decimal(player.attack_impact_elo), MARGIN, 640)
  small('Savunma etkisi (Elo)', decimal(player.defense_impact_elo), MARGIN + 290, 640)
  small('Ligde Elo sırası', `${ranks.league.place}. / ${ranks.league.of}`, MARGIN, 738)
  small(`${player.primary_position} sırası`, `${ranks.position.place}. / ${ranks.position.of}`, MARGIN + 290, 738)

  card.pitch(player, RIGHT - 340, 300, 340, color('ink'))

  card.rect(MARGIN, 850, INNER, 372, color('panel'), 16)
  card.text('Tahmini piyasa değeri', MARGIN + 28, 898, { size: 26, weight: 600 })
  card.text('Bugünkü modelle geriye dönük', RIGHT - 28, 898, { size: 20, align: 'right', color: soft })
  card.chart([{ color: color('accent'), points: history(player, 'market_value_eur') }], euroShort, MARGIN + 28, 932, INNER - 56, 268)
  return card.canvas
}

export function drawCompareCard({ players, teams, updated }: {
  players: [Player, Player]; teams: [string, string]; updated: string
}): HTMLCanvasElement {
  const card = new Card(updated)
  const soft = color('soft')
  const colors = [color('first'), color('second')] as const
  const half = INNER / 2 - 24
  const center = WIDTH / 2

  players.forEach((p, i) => {
    const x = i ? RIGHT : MARGIN
    const align = i ? 'right' : 'left'
    card.rect(i ? RIGHT - half : MARGIN, 60, half, 6, colors[i]!, 3)
    card.text(p.name, x, 124, { size: 48, weight: 700, align, max: half })
    card.text(teams[i]!, x, 166, { size: 26, color: soft, align, max: half })
    card.text(positionText(p), x, 202, { size: 26, color: soft, align, max: half })
    card.pitch(p, i ? RIGHT - half / 2 - 115 : MARGIN + half / 2 - 115, 232, 230, colors[i]!)
  })

  const rows = compareRows(...players).filter((r) => r.label !== 'Lig dakikası')
  rows.forEach((row, i) => {
    const y = 612 + i * 47
    if (i) card.line([[MARGIN, y - 33], [RIGHT, y - 33]], color('line'), 1.5)
    card.text(row.label, center, y, { size: 24, color: soft, align: 'center' })
    row.text.forEach((text, side) => {
      const better = row.better === side
      const w = card.text(text, side ? RIGHT : MARGIN, y, {
        size: 32, weight: better ? 700 : 400, color: better ? color('ink') : soft, align: side ? 'right' : 'left' })
      if (better) card.rect(side ? RIGHT - w - 30 : MARGIN + w + 16, y - 18, 14, 14, colors[side]!, 7)
    })
  })

  card.rect(MARGIN, 988, INNER, 252, color('panel'), 16)
  card.text('Tahmini piyasa değeri', MARGIN + 28, 1030, { size: 24, weight: 600 })
  // Çizgilerin adı da yazılır; renk tek başına bilgi taşımaz.
  let x = RIGHT - 28
  for (const i of [1, 0] as const) {
    const w = card.text(players[i].name, x, 1030, { size: 21, color: soft, align: 'right', max: 250 })
    card.rect(x - w - 38, 1021, 28, 5, colors[i], 2)
    x -= w + 64
  }
  card.chart(players.map((p, i) => ({ color: colors[i]!, points: history(p, 'market_value_eur') })), euroShort, MARGIN + 28, 1058, INNER - 56, 168)
  return card.canvas
}

const ROWS = 8

export function drawScenarioCard({ title, league, summary, result, teams, updated }: {
  title: string; league: string; summary: TeamSummary[]; result: SimResult; teams: Map<string, Team>; updated: string
}): HTMLCanvasElement {
  const card = new Card(updated)
  const soft = color('soft')
  card.text(`${league} simülasyonu`, MARGIN, 88, { size: 30, color: soft })
  card.text(title, MARGIN, 158, { size: 60, weight: 700, max: INNER })

  const shown = summary.slice(0, 3)
  shown.forEach((s, i) => {
    const y = 226 + i * 92
    card.text(`${s.name}: ${s.text}`, MARGIN, y, { size: 30, weight: 600, max: INNER })
    const parts = [['Hücum', s.change.attack], ['Savunma', s.change.defense]] as const
    let x = MARGIN
    for (const [label, value] of parts) {
      x += card.text(`${label} ${signed(value) ?? '0'} Elo`, x, y + 38, { size: 26, color: direction(signed(value) ? value : 0) }) + 32
    }
  })
  let y = 226 + shown.length * 92
  if (summary.length > shown.length) {
    card.text(`ve ${summary.length - shown.length} takımda daha değişiklik`, MARGIN, y, { size: 24, color: soft })
    y += 44
  }

  // Değişen takımlar her zaman, kalan satırlarda ligin en üstündekiler
  const changed = new Set(summary.map((s) => s.teamId))
  const byPoints = [...result.teams].sort((a, b) => b.scenario.expected_points - a.scenario.expected_points)
  const place = new Map(byPoints.map((t, i) => [t.teamId, i + 1]))
  const picked = new Set([...new Set([...byPoints.filter((t) => changed.has(t.teamId)), ...byPoints])].slice(0, ROWS))
  const rows = byPoints.filter((t) => picked.has(t))

  const columns = { title: 640, titleDelta: 760, points: 900, pointsDelta: RIGHT - 20 }
  const top = y + 8
  const step = Math.min(92, (1215 - top - 70) / ROWS)
  card.rect(MARGIN, top, INNER, 70 + rows.length * step, color('panel'), 16)
  card.text('Şampiyonluk', columns.titleDelta, top + 44, { size: 24, color: soft, align: 'right' })
  card.text('Beklenen puan', columns.pointsDelta, top + 44, { size: 24, color: soft, align: 'right' })
  rows.forEach((r, i) => {
    const mid = top + 70 + i * step
    if (changed.has(r.teamId)) card.rect(MARGIN, mid, INNER, step, color('raised'))
    else card.line([[MARGIN, mid], [RIGHT, mid]], color('line'), 1.5)
    const base = mid + step / 2 + 11
    card.text(String(place.get(r.teamId)), MARGIN + 52, base, { size: 26, color: soft, align: 'right' })
    card.text(teams.get(r.teamId)!.name, MARGIN + 76, base, { size: 32, weight: changed.has(r.teamId) ? 700 : 500, max: 340 })
    card.text(percent(r.scenario.title_prob), columns.title, base, { size: 32, weight: 700, align: 'right' })
    card.text(decimal(r.scenario.expected_points), columns.points, base, { size: 32, weight: 700, align: 'right' })
    const delta = (value: number, x: number) => {
      const text = signed(value)
      card.text(text ?? '0', x, base, { size: 26, color: direction(text ? value : 0), align: 'right' })
    }
    delta(r.delta.title_prob * 100, columns.titleDelta)
    delta(r.delta.expected_points, columns.pointsDelta)
  })
  return card.canvas
}
