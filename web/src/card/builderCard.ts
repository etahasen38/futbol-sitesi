import { FORMATIONS, shortName, type Built, type Lineup, type Picked } from '../builder'
import { decimal, euroMillions, percentShort, power, signed } from '../format'
import { msg } from '../i18n'
import type { Match } from '../matchPredictor'
import type { ReplayRow } from '../sim/engine'
import type { Forecast } from '../sim/match'
import { tone } from '../strength'
import { LINES } from '../types'
import { Card, color, MARGIN, WIDTH, type CardFormat } from './canvas'

/** Kartın altındaki sonuç: ekranda açık olan simülasyon */
export type BuilderResult =
  | { kind: 'match'; match: Match; sim: Forecast }
  | { kind: 'league'; part: 'toDate' | 'season'; row: ReplayRow; teams: number; league: string; replaced: string }

const INNER = WIDTH - 2 * MARGIN
const RIGHT = WIDTH - MARGIN
const PAD = 28

/** Kurulan kadro, özeti ve simülasyon sonucu */
export function drawBuilderCard({ format, name, lineup, picked, built, result, updated }: {
  format: CardFormat; name: string; lineup: Lineup; picked: Picked[]; built: Built; result: BuilderResult; updated: string
}): HTMLCanvasElement {
  const card = new Card(updated, format)
  const soft = color('soft')
  const square = format === 'square'

  card.text(msg.builder.cardTitle(lineup.formation), MARGIN, square ? 66 : 80, { size: 28, color: soft, max: INNER })
  card.text(name, MARGIN, square ? 128 : 152, { size: square ? 56 : 64, weight: 700, max: INNER })

  // Saha
  const top = square ? 156 : 186
  const resultHeight = square ? 196 : 244
  const resultTop = card.height - 116 - resultHeight
  const field = { x: MARGIN, y: top, w: 640, h: resultTop - 24 - top }
  drawPitch(card, field)
  FORMATIONS[lineup.formation].forEach(({ position, x, y }, i) => {
    const p = picked[i]!
    const cx = field.x + (field.w * x) / 100
    // Kalecinin adı sahanın dışına taşmasın diye düşey aralık biraz daralır.
    const cy = field.y + field.h * (0.035 + (y / 100) * (square ? 0.9 : 0.92)) - 14
    const r = square ? 26 : 33
    const natural = p.fit === 'natural'
    card.rect(cx - r, cy - r, 2 * r, 2 * r, color(natural ? 'ink' : 'mid'), r)
    card.text(power(p.player.player_elo), cx, cy + (square ? 7 : 8), { size: square ? 19 : 23, weight: 700, align: 'center', color: color('ground') })
    const label = shortName(p.player.name)
    card.text(label, cx, cy + r + (square ? 20 : 25), { size: square ? 19 : 22, weight: 600, align: 'center', max: 142 })
    card.text(position, cx, cy + r + (square ? 37 : 47), { size: square ? 15 : 17, align: 'center', color: color('ink') })
  })

  // Özet
  const left = field.x + field.w + 32
  const width = RIGHT - left
  const gap = square ? 84 : 112
  const stats = [[msg.metric.power, power(built.elo)], [msg.builder.totalValue, euroMillions(built.value)], [msg.team.averageAge, built.age === null ? '—' : decimal(built.age)]] as const
  stats.forEach(([label, value], i) => {
    const y = top + 26 + i * gap
    card.text(label, left, y, { size: 23, color: soft, max: width })
    card.text(value, left, y + (square ? 44 : 56), { size: square ? 42 : 52, weight: 700, max: width })
  })
  const linesTop = top + 26 + stats.length * gap
  const step = (field.y + field.h - linesTop) / LINES.length
  LINES.forEach((line, i) => {
    const y = linesTop + i * step + (square ? 8 : 20)
    const score = built.strength.lines[line]
    const fill = scoreColor(score)
    card.text(msg.lines[line], left, y, { size: 23, color: soft, max: width - 60 })
    card.text(score === null ? '—' : String(Math.round(score)), RIGHT, y + 2, { size: 32, weight: 700, align: 'right', color: fill })
    card.rect(left, y + 14, width, 12, color('raised'), 6)
    if (score) card.rect(left, y + 14, (width * score) / 100, 12, fill, 6)
  })

  card.rect(MARGIN, resultTop, INNER, resultHeight, color('panel'), 16)
  if (result.kind === 'match') drawMatch(card, result, resultTop, resultHeight)
  else drawLeague(card, result, resultTop, resultHeight)
  return card.canvas
}

/** Tema renkleri "var(--color-score-3)" biçimindedir; canvas değişken okumaz. */
const scoreColor = (score: number | null) => color(tone(score)?.color.slice('var(--color-'.length, -1) ?? 'soft')

/** En boy oranı serbest saha; orta yuvarlak bozulmaz. */
function drawPitch(card: Card, { x, y, w, h }: { x: number; y: number; w: number; h: number }) {
  card.rect(x, y, w, h, color('pitch'), 20)
  const { ctx } = card
  const m = 20
  ctx.strokeStyle = color('chalk')
  ctx.lineWidth = 3
  ctx.strokeRect(x + m, y + m, w - 2 * m, h - 2 * m)
  const box = (bw: number, bh: number) => {
    ctx.strokeRect(x + (w - bw) / 2, y + m, bw, bh)
    ctx.strokeRect(x + (w - bw) / 2, y + h - m - bh, bw, bh)
  }
  box(w * 0.46, h * 0.13)
  box(w * 0.24, h * 0.05)
  ctx.beginPath()
  ctx.moveTo(x + m, y + h / 2)
  ctx.lineTo(x + w - m, y + h / 2)
  ctx.moveTo(x + w / 2 + h * 0.09, y + h / 2)
  ctx.arc(x + w / 2, y + h / 2, h * 0.09, 0, Math.PI * 2)
  ctx.stroke()
}

function drawMatch(card: Card, { match, sim }: Extract<BuilderResult, { kind: 'match' }>, top: number, height: number) {
  const soft = color('soft')
  const colors = { home: color('first'), draw: soft, away: color('second') }
  const [left, right, center] = [MARGIN + PAD, RIGHT - PAD, WIDTH / 2]
  const wide = INNER - 2 * PAD
  card.text(match.home.name, left, top + 44, { size: 30, weight: 700, max: wide / 2 - 90 })
  card.text(match.away.name, right, top + 44, { size: 30, weight: 700, align: 'right', max: wide / 2 - 90 })
  card.text(msg.match.draw, center, top + 44, { size: 24, color: soft, align: 'center', max: 160 })
  const value = top + (height > 200 ? 116 : 104)
  card.text(percentShort(sim.home), left, value, { size: 60, weight: 700 })
  card.text(percentShort(sim.draw), center, value, { size: 46, weight: 700, align: 'center', color: soft })
  card.text(percentShort(sim.away), right, value, { size: 60, weight: 700, align: 'right' })
  let x = left
  for (const key of ['home', 'draw', 'away'] as const) {
    const w = wide * sim[key]
    card.rect(x, value + 22, Math.max(2, w - 4), 16, colors[key], 5)
    x += w
  }
  const best = sim.scores[0]!
  card.text(`${msg.card.likelyScore}: ${best.home} - ${best.away} (${percentShort(best.prob)})`, left, top + height - 24, { size: 25, max: wide / 2 - 10 })
  card.text(`${msg.match.expectedGoals}: ${decimal(sim.goals.home)} - ${decimal(sim.goals.away)}`, right, top + height - 24, { size: 25, align: 'right', max: wide / 2 - 10 })
}

function drawLeague(card: Card, { part, row, teams, league, replaced }: Extract<BuilderResult, { kind: 'league' }>, top: number, height: number) {
  const soft = color('soft')
  const { toDate, season } = row
  const title = part === 'toDate' ? msg.builder.toDate : msg.builder.season
  card.text(msg.builder.cardLeague(league, title), MARGIN + PAD, top + 44, { size: 28, weight: 700, max: INNER - 2 * PAD })
  const cells: [string, string, string?][] = part === 'toDate' ? [
    [msg.common.rank, `${msg.player.rank(toDate.rank)} / ${teams}`], [msg.builder.points, decimal(toDate.points)],
    [msg.builder.pointsGap, signed(toDate.pointsDelta) ?? '0', color(toDate.pointsDelta > 0 ? 'up' : toDate.pointsDelta < 0 ? 'down' : 'ink')],
  ] : [
    [msg.outcome.expected_points, decimal(season.outcome.expected_points)], [msg.outcome.title_prob, percentShort(season.outcome.title_prob)],
    [msg.replay.europe, percentShort(season.outcome.europe_prob)], [msg.outcome.relegation_prob, percentShort(season.outcome.relegation_prob)],
  ]
  const step = (INNER - 2 * PAD) / cells.length
  const base = top + (height > 200 ? 160 : 136)
  cells.forEach(([label, value, fill], i) => {
    const x = MARGIN + PAD + i * step
    card.text(label, x, base - 62, { size: 23, color: soft, max: step - 16 })
    card.text(value, x, base, { size: 54, weight: 700, color: fill, max: step - 16 })
  })
  card.text(part === 'toDate' ? msg.builder.cardActual(replaced, toDate.actualPoints, toDate.actualRank) : msg.builder.cardInstead(replaced),
    MARGIN + PAD, top + height - 22, { size: 23, color: soft, max: INNER - 2 * PAD })
}
