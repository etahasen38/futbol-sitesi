import { compareRows, seasonRows } from '../compare'
import type { League } from '../data'
import { decimal, euroMillions, euroShort, integer, lower, power, ratio, signed } from '../format'
import { msg } from '../i18n'
import { leagueName } from '../leagues'
import type { OutcomeColumn, OutcomeKey, OutcomeRow } from '../outcomes'
import { mostAffected, type TeamSummary } from '../scenario'
import type { playerRanks } from '../stats'
import type { Player, Team } from '../types'
import { Card, color, MARGIN, WIDTH, type CardFormat } from './canvas'

const INNER = WIDTH - 2 * MARGIN
const RIGHT = WIDTH - MARGIN
const history = (p: Player, key: 'elo' | 'market_value_eur') => p.history.map((h) => ({ date: h.date, value: h[key] }))
const positionText = (p: Player) => `${msg.positions[p.primary_position]}${p.position_estimated ? ` (${msg.common.estimated})` : ''}`
const direction = (x: number | null) => color(!x ? 'soft' : x > 0 ? 'up' : 'down')

export function drawPlayerCard({ format, player, team, league, ranks, updated }: {
  format: CardFormat; player: Player; team: Team; league: League; ranks: ReturnType<typeof playerRanks>; updated: string
}): HTMLCanvasElement {
  const card = new Card(updated, format)
  const soft = color('soft')
  card.text(player.name, MARGIN, 128, { size: 76, weight: 700, max: INNER })
  card.text(`${team.name}, ${leagueName(league.id)}`, MARGIN, 180, { size: 34, color: soft, max: INNER })
  card.text(`${positionText(player)}${player.age === null ? '' : `, ${msg.common.years(player.age)}`}`, MARGIN, 226, { size: 30, color: soft, max: INNER })

  const square = format === 'square'
  // Karede grafiğin yerini sezon özeti alır.
  const shift = square ? 24 : 0
  const left = 560
  const stat = (label: string, value: string, y: number, size: number, sub?: [string, string]) => {
    card.text(label, MARGIN, y, { size: 26, color: soft, max: left })
    const w = card.text(value, MARGIN, y + size + 6, { size, weight: 700, max: left })
    if (sub) card.text(sub[0], MARGIN + w + 22, y + size + 6, { size: 28, color: sub[1], max: RIGHT - 360 - (MARGIN + w + 22) })
  }
  const elo = player.elo_delta_7d === null ? null : signed(player.elo_delta_7d)
  const value = player.value_delta_7d
  stat(msg.metric.brand, power(player.player_elo), 306 + shift, 96, elo ? [msg.card.inSevenDays(elo), direction(player.elo_delta_7d)] : undefined)
  stat(msg.metric.marketValue, euroMillions(player.market_value_eur), 466 + shift, 96,
    value ? [msg.card.inSevenDays(`${value > 0 ? '+' : '−'}${euroMillions(Math.abs(value))}`), direction(value)] : undefined)

  const small = (label: string, text: string, x: number, y: number) => {
    card.text(label, x, y, { size: 24, color: soft })
    card.text(text, x, y + 44, { size: 40, weight: 700 })
  }
  small(msg.metric.impact, decimal(player.impact_elo), MARGIN, 640 + shift)
  small(msg.metric.ga90, player.season_stats.ga_per_90 === null ? '—' : ratio(player.season_stats.ga_per_90), MARGIN + 290, 640 + shift)
  small(msg.card.leagueRank, `${msg.player.rank(ranks.league.place)} / ${ranks.league.of}`, MARGIN, 738 + shift)
  small(msg.card.positionRank(player.primary_position), `${msg.player.rank(ranks.position.place)} / ${ranks.position.of}`, MARGIN + 290, 738 + shift)

  card.pitch(player, RIGHT - 340, 300 + shift, 340, color('ink'))

  if (square) {
    const { matches, minutes, goals, assists } = player.season_stats
    card.rect(MARGIN, 846, INNER, 112, color('panel'), 16)
    ;([[msg.common.matches, matches], [msg.common.minutes, minutes], [msg.common.goals, goals], [msg.common.assists, assists]] as const).forEach(([label, n], i) => {
      const x = MARGIN + 28 + i * ((INNER - 28) / 4)
      card.text(label, x, 884, { size: 24, color: soft })
      card.text(integer(n), x, 934, { size: 40, weight: 700 })
    })
    return card.canvas
  }

  card.rect(MARGIN, 850, INNER, 372, color('panel'), 16)
  card.text(msg.metric.marketValue, MARGIN + 28, 898, { size: 26, weight: 600 })
  card.text(msg.card.backdated, RIGHT - 28, 898, { size: 20, align: 'right', color: soft })
  card.chart([{ color: color('accent'), points: history(player, 'market_value_eur') }], euroShort, MARGIN + 28, 932, INNER - 56, 268)
  return card.canvas
}

export function drawCompareCard({ format, players, teams, updated }: {
  format: CardFormat; players: [Player, Player]; teams: [string, string]; updated: string
}): HTMLCanvasElement {
  const card = new Card(updated, format)
  const soft = color('soft')
  const colors = [color('first'), color('second')] as const
  const half = INNER / 2 - 24
  // Karede sahalar yoktur; satırlar ve grafik yukarı çekilir.
  const square = format === 'square'
  const shift = square ? 288 : 0
  const center = WIDTH / 2

  players.forEach((p, i) => {
    const x = i ? RIGHT : MARGIN
    const align = i ? 'right' : 'left'
    card.rect(i ? RIGHT - half : MARGIN, 60, half, 6, colors[i]!, 3)
    card.text(p.name, x, 124, { size: 48, weight: 700, align, max: half })
    card.text(teams[i]!, x, 166, { size: 26, color: soft, align, max: half })
    card.text(positionText(p), x, 202, { size: 26, color: soft, align, max: half })
    if (!square) card.pitch(p, i ? RIGHT - half / 2 - 115 : MARGIN + half / 2 - 115, 232, 230, colors[i]!)
  })

  const season = seasonRows(...players).filter((r) => r.label !== msg.common.matches && r.label !== msg.common.minutes)
    .map((r) => ({ ...r, label: msg.card.seasonRow(r.label === msg.metric.ga90 ? r.label : lower(r.label)) }))
  const rows = [...compareRows(...players), ...season]
  rows.forEach((row, i) => {
    const y = (square ? 278 : 602) + i * (square ? 45 : 43)
    if (i) card.line([[MARGIN, y - 28], [RIGHT, y - 28]], color('line'), 1.5)
    card.text(row.label, center, y, { size: 24, color: soft, align: 'center' })
    row.text.forEach((text, side) => {
      const better = row.better === side
      const w = card.text(text, side ? RIGHT : MARGIN, y, {
        size: 28, weight: better ? 700 : 400, color: better ? color('ink') : soft, align: side ? 'right' : 'left' })
      if (better) card.rect(side ? RIGHT - w - 30 : MARGIN + w + 16, y - 18, 14, 14, colors[side]!, 7)
    })
  })

  card.rect(MARGIN, 988 - shift, INNER, 252, color('panel'), 16)
  card.text(msg.metric.marketValue, MARGIN + 28, 1030 - shift, { size: 24, weight: 600 })
  // Çizgilerin adı da yazılır; renk tek başına bilgi taşımaz.
  let x = RIGHT - 28
  for (const i of [1, 0] as const) {
    const w = card.text(players[i].name, x, 1030 - shift, { size: 21, color: soft, align: 'right', max: 250 })
    card.rect(x - w - 38, 1021 - shift, 28, 5, colors[i], 2)
    x -= w + 64
  }
  card.chart(players.map((p, i) => ({ color: colors[i]!, points: history(p, 'market_value_eur') })), euroShort, MARGIN + 28, 1058 - shift, INNER - 56, 168)
  return card.canvas
}

/** Lig ve UEFA senaryolarının ortak kartı. `outcomes` iki ile dört sütun arasıdır. */
export function drawScenarioCard<K extends OutcomeKey>({ format, title, competition, summary, rows: results, outcomes, nameOf, updated }: {
  format: CardFormat; title: string; competition: string; summary: TeamSummary[]; rows: OutcomeRow<K>[]; outcomes: OutcomeColumn<K>[]
  nameOf: (teamId: string) => string; updated: string
}): HTMLCanvasElement {
  const card = new Card(updated, format)
  const soft = color('soft')
  const pad = 28
  const square = format === 'square'
  const difference = (r: OutcomeRow<K>, o: OutcomeColumn<K>, x: number, y: number, size: number) => {
    const value = r.delta[o.key] * o.scale
    const text = signed(value)
    card.text(text ?? '0', x, y, { size, weight: 700, align: 'right', color: text && o.good === 0 ? color('ink') : direction(text ? value * o.good : 0) })
  }

  card.text(msg.card.simulation(competition), MARGIN, 84, { size: 30, color: soft })
  let top = card.twoLines(title, MARGIN, 150, { size: 58, weight: 700, max: INNER }) + 34

  // Bu yarışmada olmayan takımın sonucu yoktur; yalnızca değişikliği yazılır.
  const byTeam = new Map(results.map((t) => [t.teamId, t]))
  const main = outcomes[0]!
  const size = (s: TeamSummary) => Math.abs(byTeam.get(s.teamId)!.delta[main.key])
  const inside = summary.filter((s) => byTeam.has(s.teamId)).sort((a, b) => size(b) - size(a))
  const shown = inside.slice(0, square ? 1 : 2)
  const others = summary.filter((s) => !shown.includes(s))
  if (others.length > 0) {
    top = 24 + card.twoLines(msg.card.also(others.map((s) => `${s.name}: ${s.text}`).join('; ')), MARGIN, top + 14, { size: 24, color: soft, max: INNER })
  }

  const k = shown.length === 1 && !square ? 1.35 : 1
  const blockHeight = 286 * k
  // Sütunlar sağa yaslıdır; az sütun varsa araları açılır.
  const gap = outcomes.length > 2 ? 184 : 260
  for (const s of shown) {
    const r = byTeam.get(s.teamId)!
    card.rect(MARGIN, top, INNER, blockHeight, color('panel'), 16)
    card.text(s.name, MARGIN + pad, top + 48 * k, { size: 34 * k, weight: 700, max: INNER - 2 * pad })
    card.text(s.text, MARGIN + pad, top + 82 * k, { size: 23 * k, color: soft, max: INNER - 2 * pad })
    const [head, before, after, delta] = [126, 170, 216, 262].map((y) => top + y * k) as [number, number, number, number]
    card.rect(MARGIN, after - 34 * k, INNER, 46 * k, color('raised'))
    for (const [label, y] of [[msg.card.before, before], [msg.card.after, after], [msg.card.difference, delta]] as const) {
      card.text(label, MARGIN + pad, y, { size: 25 * k, color: y === after ? color('ink') : soft, weight: y === after ? 700 : 400 })
    }
    outcomes.forEach((o, i) => {
      const x = RIGHT - pad - (outcomes.length - 1 - i) * gap
      card.text(msg.outcome[o.key], x, head, { size: 24, color: soft, align: 'right', max: gap - 12 })
      card.text(o.format(r.baseline[o.key]), x, before, { size: 28 * k, color: soft, align: 'right' })
      card.text(o.format(r.scenario[o.key]), x, after, { size: 32 * k, weight: 700, align: 'right' })
      difference(r, o, x, delta, 28 * k)
    })
    top += blockHeight + 20
  }

  const header = 96
  const space = card.height - 124 - top - header
  const rows = mostAffected(results, outcomes, Math.min(5, Math.floor(space / 56)))
  const step = 96
  // Sağdan sola: farklar, onların solunda ilk ölçütün önceki ve sonraki değeri
  const at = (i: number) => RIGHT - pad - (outcomes.length - 1 - i) * step
  const [after, before] = [at(0) - step, at(0) - 2 * step - 4]
  const height = Math.min(104, space / Math.max(rows.length, 1))
  card.rect(MARGIN, top, INNER, header + Math.max(rows.length, 1) * height, color('panel'), 16)
  card.text(msg.card.affected, MARGIN + pad, top + 40, { size: 27, weight: 700 })
  card.text(msg.card.points, RIGHT - pad, top + 40, { size: 20, color: soft, align: 'right' })
  const label = (text: string, x: number) => card.text(text, x, top + 80, { size: 21, color: soft, align: 'right', max: step - 8 })
  label(msg.card.beforeShort, before)
  label(msg.card.afterShort, after)
  outcomes.forEach((o, i) => label(msg.outcomeShort[o.key], at(i)))
  if (rows.length === 0) card.text(msg.card.unchanged, MARGIN + pad, top + header + height / 2 + 8, { size: 26, color: soft })
  const changed = new Set(summary.map((s) => s.teamId))
  rows.forEach((r, i) => {
    const y = top + header + i * height
    card.line([[MARGIN, y], [RIGHT, y]], color('line'), 1.5)
    const base = y + height / 2 + 9
    card.text(nameOf(r.teamId), MARGIN + pad, base, { size: 28, weight: changed.has(r.teamId) ? 700 : 400, max: before - MARGIN - pad - 100 })
    card.text(main.format(r.baseline[main.key]), before, base, { size: 26, color: soft, align: 'right' })
    card.text(main.format(r.scenario[main.key]), after, base, { size: 26, weight: 700, align: 'right' })
    outcomes.forEach((o, c) => difference(r, o, at(c), base, 26))
  })
  return card.canvas
}
