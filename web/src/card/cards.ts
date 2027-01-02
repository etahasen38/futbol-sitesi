import { compareRows, seasonRows } from '../compare'
import type { League } from '../data'
import { decimal, euroMillions, euroShort, integer, lower, percentShort, power, ratio, shortDate, signed } from '../format'
import { msg } from '../i18n'
import { leagueName } from '../leagues'
import type { OutcomeColumn, OutcomeKey, OutcomeRow } from '../outcomes'
import type { Match } from '../matchPredictor'
import type { Forecast } from '../sim/match'
import { mostAffected, type TeamSummary } from '../scenario'
import { metricText, teamMetricText, type PlayerRow, type PlayerSort, type TeamRow, type TeamSort } from '../explore'
import type { playerRanks } from '../stats'
import { LINES, type CupId, type Player, type Position, type PositionalStrength, type Team } from '../types'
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

/** Gelecek maçın tahmini. Kadro verisi olmayan takım varsa hat kıyaslamasının yerini olası skorlar doldurur. */
export function drawMatchCard({ format, match, forecast, strength, insights, competition, updated }: {
  format: CardFormat; match: Match; forecast: Forecast; strength: { home: PositionalStrength; away: PositionalStrength } | null
  insights: string[]; competition: string; updated: string
}): HTMLCanvasElement {
  const card = new Card(updated, format)
  const soft = color('soft')
  const square = format === 'square'
  const colors = { home: color('first'), away: color('second') }
  const half = INNER / 2 - 30
  const center = WIDTH / 2
  const pad = 28

  card.text(`${msg.card.match(competition)}, ${shortDate(match.fixture.date)}`, MARGIN, 76, { size: 28, color: soft, max: INNER })
  for (const side of ['home', 'away'] as const) {
    const [x, align] = side === 'home' ? [MARGIN, 'left'] as const : [RIGHT, 'right'] as const
    const team = match[side]
    card.rect(side === 'home' ? MARGIN : RIGHT - half, 104, half, 6, colors[side], 3)
    card.text(team.name, x, 168, { size: 54, weight: 700, align, max: half })
    if (team.elo) card.text(`${msg.metric.power} ${power(team.elo)}`, x, 208, { size: 26, color: soft, align, max: half })
  }

  const top = square ? 250 : 280
  const columns = [['home', MARGIN, 'left'], ['draw', center, 'center'], ['away', RIGHT, 'right']] as const
  for (const [key, x, align] of columns) {
    card.text(msg.match.sign[key], x, top + 20, { size: 30, weight: 700, align, color: soft })
    card.text(percentShort(forecast[key]), x, top + 108, { size: key === 'draw' ? 64 : 92, weight: 700, align })
  }
  let left = MARGIN
  for (const [key, fill] of [['home', colors.home], ['draw', color('soft')], ['away', colors.away]] as const) {
    const w = INNER * forecast[key]
    card.rect(left, top + 136, Math.max(2, w - 4), 30, fill, 6)
    left += w
  }

  // Skor kutusu
  let y = top + (square ? 192 : 210)
  const scoreHeight = square ? 160 : 210
  const best = forecast.scores[0]!
  card.rect(MARGIN, y, INNER, scoreHeight, color('panel'), 16)
  card.text(msg.card.likelyScore, MARGIN + pad, y + 46, { size: 26, color: soft })
  const w = card.text(`${best.home} - ${best.away}`, MARGIN + pad, y + scoreHeight - (square ? 32 : 52), { size: square ? 76 : 96, weight: 700 })
  card.text(percentShort(best.prob), MARGIN + pad + w + 20, y + scoreHeight - (square ? 32 : 52), { size: 32, color: soft })
  const facts = [
    [msg.match.expectedGoals, `${decimal(forecast.goals.home)} - ${decimal(forecast.goals.away)}`],
    [msg.match.over, percentShort(forecast.over[1])], [msg.match.both, percentShort(forecast.bothScore)],
  ] as const
  facts.forEach(([label, value], i) => {
    const line = y + (square ? 48 : 62) + i * (square ? 42 : 54)
    card.text(label, center + 40, line, { size: 28, color: soft })
    card.text(value, RIGHT - pad, line, { size: 32, weight: 700, align: 'right' })
  })
  y += scoreHeight + 24

  // Hat kıyaslaması
  const end = card.height - 124
  const notes = square ? [] : insights.slice(0, 2)
  const height = end - y - notes.length * 48 - (notes.length ? 10 : 0)
  card.rect(MARGIN, y, INNER, height, color('panel'), 16)
  card.text(strength ? msg.card.lines : msg.match.scores, center, y + 44, { size: 26, color: soft, align: 'center' })
  if (strength) {
    const step = (height - 68) / LINES.length
    LINES.forEach((line, i) => {
      const middle = y + 60 + step * (i + 0.5)
      const [a, b] = [Math.round(strength.home.lines[line] ?? 0), Math.round(strength.away.lines[line] ?? 0)]
      const length = 270
      card.text(msg.lines[line], center, middle + 9, { size: 26, align: 'center', max: 150 })
      card.rect(center - 90 - length, middle - 9, length, 18, color('raised'), 9)
      card.rect(center + 90, middle - 9, length, 18, color('raised'), 9)
      card.rect(center - 90 - (length * a) / 100, middle - 9, (length * a) / 100, 18, colors.home, 9)
      card.rect(center + 90, middle - 9, (length * b) / 100, 18, colors.away, 9)
      card.text(String(a), MARGIN + pad, middle + 13, { size: 38, weight: a >= b ? 700 : 400, color: a >= b ? color('ink') : soft })
      card.text(String(b), RIGHT - pad, middle + 13, { size: 38, weight: b >= a ? 700 : 400, color: b >= a ? color('ink') : soft, align: 'right' })
    })
  } else {
    const step = (height - 68) / forecast.scores.length
    forecast.scores.forEach((s, i) => {
      const middle = y + 60 + step * (i + 0.5)
      const length = INNER - 2 * pad - 260
      card.text(`${s.home} - ${s.away}`, MARGIN + pad, middle + 11, { size: 34, weight: 700 })
      card.rect(MARGIN + pad + 130, middle - 9, (length * s.prob) / best.prob, 18, color('accent'), 9)
      card.text(percentShort(s.prob), RIGHT - pad, middle + 11, { size: 30, align: 'right' })
    })
  }
  notes.forEach((text, i) => {
    const line = end - (notes.length - 1 - i) * 48 - 8
    card.rect(MARGIN, line - 24, 5, 32, color('accent'), 2)
    card.text(text, MARGIN + 22, line, { size: 27, max: INNER - 22 })
  })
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

export interface TopRow {
  name: string
  facts: string
  value: string
  color?: string
}

const facts = (parts: (string | false | undefined)[]) => parts.filter(Boolean).join(' · ')

export const topPlayerRows = (players: PlayerRow[], sort: PlayerSort, position: Position | '', teamName: (id: string) => string): TopRow[] => players.map((p) => ({
  name: p.name, value: metricText(p, sort), color: sort === 'form' ? direction(p.elo_delta_7d) : undefined,
  // Yan mevkisiyle listeye girenin iki mevkisi de yazılır.
  facts: facts([position && position !== p.position ? `${p.position}/${position}` : p.position!, teamName(p.team), sort !== 'age' && p.age !== null && msg.common.yearsShort(p.age)]),
}))

export const topTeamRows = (teams: TeamRow[], sort: TeamSort, position: Position | '', cups: ReadonlyMap<string, CupId>): TopRow[] => teams.map((t) => {
  const cup = cups.get(t.id)
  return {
    name: t.name, value: teamMetricText(t, sort, position), color: sort === 'form' ? direction(t.elo_delta_7d) : undefined,
    facts: facts([leagueName(t.league), cup && msg.competitions[cup]]),
  }
})

/** Keşfet sayfasındaki filtre ve sıralamanın ilk oyuncuları ya da takımları. Birinci sıra daha büyük bir kutudadır. */
export function drawTopCard({ format, title, note, rows, measured, updated }: {
  format: CardFormat; title: string; note: string; rows: TopRow[]
  /** Gol, asist ve yaş ölçümdür; altına "model tahmini" yazılmaz. */
  measured: boolean
  updated: string
}): HTMLCanvasElement {
  const card = new Card(updated, format, measured)
  const soft = color('soft')
  const accent = color('accent')
  const square = format === 'square'
  const pad = 28

  const kicker = msg.top.kicker(rows.length)
  card.text(kicker, MARGIN, square ? 76 : 92, { size: square ? 34 : 40, weight: 700, color: accent })
  let y = card.twoLines(title, MARGIN, square ? 134 : 164, { size: square ? 48 : 58, weight: 700, max: INNER })
  y += square ? 36 : 46
  if (note) card.text(note, MARGIN, y, { size: square ? 22 : 26, color: soft, max: INNER })
  y += square ? 20 : 30

  const space = card.height - (square ? 108 : 124) - y
  // Birinci sıra 1,5 satır yer tutar; az oyuncu varsa satırlar sınırsız büyümez.
  const height = Math.min(square ? 96 : 120, space / (rows.length + 0.5))
  rows.forEach((row, i) => {
    const first = i === 0
    const h = first ? height * 1.5 - 8 : height
    const k = first ? 1.35 : 1
    const middle = y + h / 2
    if (first) {
      card.rect(MARGIN, y, INNER, h, color('raised'), 16)
      card.rect(MARGIN, y, 8, h, accent, 4)
    } else if (i > 1) card.line([[MARGIN, y], [RIGHT, y]], color('line'), 1.5)

    const name = (square ? 28 : 34) * k
    const small = (square ? 20 : 23) * (first ? 1.15 : 1)
    const base = middle - (name + small + 8) / 2 + name * 0.82
    card.text(String(i + 1), MARGIN + 62, middle + name * 0.38, { size: name * 1.1, weight: 700, align: 'center', color: i < 3 ? accent : soft })
    const w = card.text(row.value, RIGHT - pad, middle + name * 0.42, { size: name * 1.25, weight: 700, align: 'right', color: row.color })
    const x = MARGIN + 122
    const max = RIGHT - pad - w - 30 - x
    card.text(row.name, x, base, { size: name, weight: first ? 700 : 600, max })
    card.text(row.facts, x, base + small + 10, { size: small, color: soft, max })
    y += first ? height * 1.5 : height
  })
  return card.canvas
}
