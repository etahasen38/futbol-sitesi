import { compareRows, seasonRows } from '../compare'
import type { League } from '../data'
import { decimal, euroMillions, euroShort, percent, signed } from '../format'
import { leagueName, POSITION_NAMES } from '../leagues'
import { mostAffected, type TeamSummary } from '../scenario'
import type { SimResult, TeamResult } from '../sim/engine'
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

  const season = seasonRows(...players).filter((r) => r.label !== 'Maç' && r.label !== 'Dakika')
    .map((r) => ({ ...r, label: `Bu sezon ${r.label === 'G+A / 90 dk' ? r.label : r.label.toLocaleLowerCase('tr')}` }))
  const rows = [...compareRows(...players), ...season]
  rows.forEach((row, i) => {
    const y = 602 + i * 40
    if (i) card.line([[MARGIN, y - 28], [RIGHT, y - 28]], color('line'), 1.5)
    card.text(row.label, center, y, { size: 24, color: soft, align: 'center' })
    row.text.forEach((text, side) => {
      const better = row.better === side
      const w = card.text(text, side ? RIGHT : MARGIN, y, {
        size: 28, weight: better ? 700 : 400, color: better ? color('ink') : soft, align: side ? 'right' : 'left' })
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

const OUTCOMES = [
  { key: 'expected_points', label: 'Beklenen puan', format: decimal, scale: 1, goodWhenUp: true },
  { key: 'title_prob', label: 'Şampiyonluk', format: percent, scale: 100, goodWhenUp: true },
  { key: 'top4_prob', label: 'İlk 4', format: percent, scale: 100, goodWhenUp: true },
  { key: 'relegation_prob', label: 'Düşme', format: percent, scale: 100, goodWhenUp: false },
] as const
/** Karta önce-sonra tablosu sığan takım sayısı */
const MAX_TEAMS = 2

export function drawScenarioCard({ title, league, summary, result, teams, updated }: {
  title: string; league: string; summary: TeamSummary[]; result: SimResult; teams: Map<string, Team>; updated: string
}): HTMLCanvasElement {
  const card = new Card(updated)
  const soft = color('soft')
  const pad = 28
  const difference = (r: TeamResult, o: (typeof OUTCOMES)[number], x: number, y: number, size: number) => {
    const value = r.delta[o.key] * o.scale
    const text = signed(value)
    card.text(text ?? '0', x, y, { size, weight: 700, align: 'right', color: direction(text ? (o.goodWhenUp ? value : -value) : 0) })
  }

  card.text(`${league}, What-If simülasyonu`, MARGIN, 84, { size: 30, color: soft })
  let top = card.twoLines(title, MARGIN, 150, { size: 58, weight: 700, max: INNER }) + 34

  // Başka ligdeki takımın bu simülasyonda sonucu yoktur; yalnızca değişikliği yazılır.
  const results = new Map(result.teams.map((t) => [t.teamId, t]))
  const inLeague = summary.filter((s) => results.has(s.teamId)).sort((a, b) =>
    Math.abs(results.get(b.teamId)!.delta.expected_points) - Math.abs(results.get(a.teamId)!.delta.expected_points))
  const shown = inLeague.slice(0, MAX_TEAMS)
  const others = summary.filter((s) => !shown.includes(s))
  if (others.length > 0) {
    top = 24 + card.twoLines(`Ayrıca ${others.map((s) => `${s.name}: ${s.text}`).join('; ')}`, MARGIN, top + 14, { size: 24, color: soft, max: INNER })
  }

  const k = shown.length === 1 ? 1.35 : 1
  const blockHeight = 286 * k
  for (const s of shown) {
    const r = results.get(s.teamId)!
    card.rect(MARGIN, top, INNER, blockHeight, color('panel'), 16)
    card.text(s.name, MARGIN + pad, top + 48 * k, { size: 34 * k, weight: 700, max: INNER - 2 * pad })
    card.text(s.text, MARGIN + pad, top + 82 * k, { size: 23 * k, color: soft, max: INNER - 2 * pad })
    const [head, before, after, delta] = [126, 170, 216, 262].map((y) => top + y * k) as [number, number, number, number]
    card.rect(MARGIN, after - 34 * k, INNER, 46 * k, color('raised'))
    for (const [label, y] of [['Önce', before], ['Sonra', after], ['Fark', delta]] as const) {
      card.text(label, MARGIN + pad, y, { size: 25 * k, color: label === 'Sonra' ? color('ink') : soft, weight: label === 'Sonra' ? 700 : 400 })
    }
    OUTCOMES.forEach((o, i) => {
      const x = MARGIN + 356 + i * 184
      card.text(o.label, x, head, { size: 24, color: soft, align: 'right', max: 172 })
      card.text(o.format(r.baseline[o.key]), x, before, { size: 28 * k, color: soft, align: 'right' })
      card.text(o.format(r.scenario[o.key]), x, after, { size: 32 * k, weight: 700, align: 'right' })
      difference(r, o, x, delta, 28 * k)
    })
    top += blockHeight + 20
  }

  const rows = mostAffected(result)
  const columns = { before: 440, after: 530, points: 620, title: 716, top4: 812, relegation: INNER - pad }
  const x = (c: keyof typeof columns) => MARGIN + columns[c]
  const header = 96
  const step = Math.min(104, (1226 - top - header) / Math.max(rows.length, 1))
  card.rect(MARGIN, top, INNER, header + Math.max(rows.length, 1) * step, color('panel'), 16)
  card.text('En çok etkilenen takımlar', MARGIN + pad, top + 40, { size: 27, weight: 700 })
  card.text('Olasılık farkları yüzde puanıdır', RIGHT - pad, top + 40, { size: 20, color: soft, align: 'right' })
  const label = (text: string, c: keyof typeof columns) => card.text(text, x(c), top + 80, { size: 21, color: soft, align: 'right' })
  label('Puan: önce', 'before')
  label('sonra', 'after')
  label('fark', 'points')
  label('Şamp.', 'title')
  label('İlk 4', 'top4')
  label('Düşme', 'relegation')
  if (rows.length === 0) card.text('Hiçbir takımın sonucu değişmedi.', MARGIN + pad, top + header + step / 2 + 8, { size: 26, color: soft })
  const changed = new Set(summary.map((s) => s.teamId))
  rows.forEach((r, i) => {
    const y = top + header + i * step
    card.line([[MARGIN, y], [RIGHT, y]], color('line'), 1.5)
    const base = y + step / 2 + 9
    card.text(teams.get(r.teamId)!.name, MARGIN + pad, base, { size: 28, weight: changed.has(r.teamId) ? 700 : 400, max: 300 })
    card.text(decimal(r.baseline.expected_points), x('before'), base, { size: 26, color: soft, align: 'right' })
    card.text(decimal(r.scenario.expected_points), x('after'), base, { size: 26, weight: 700, align: 'right' })
    OUTCOMES.forEach((o, c) => difference(r, o, x((['points', 'title', 'top4', 'relegation'] as const)[c]!), base, 26))
  })
  return card.canvas
}
