import { scale as chartScale, segments, type Point } from '../chart'
import { PITCH_SPOTS } from '../leagues'
import { shortDate } from '../format'
import type { PitchPlayer } from '../components/Pitch'
import { POSITIONS } from '../types'

export const WIDTH = 1080
export const HEIGHT = 1350
export const MARGIN = 72
/** 2160 x 2700 piksel: Instagram'ın 4:5 gönderi ölçüsünün iki katı */
const PIXEL_RATIO = 2

/** Sitedeki renkler, src/index.css'teki temadan okunur. */
export function color(name: string): string {
  return getComputedStyle(document.documentElement).getPropertyValue(`--color-${name}`).trim()
}

export interface TextOptions {
  size: number
  weight?: number
  color?: string
  align?: CanvasTextAlign
  /** Sığmazsa yazı küçülür, yine sığmazsa … ile kesilir */
  max?: number
}

export class Card {
  readonly canvas = document.createElement('canvas')
  readonly ctx: CanvasRenderingContext2D
  private readonly family = getComputedStyle(document.body).fontFamily

  constructor(updated: string) {
    this.canvas.width = WIDTH * PIXEL_RATIO
    this.canvas.height = HEIGHT * PIXEL_RATIO
    this.ctx = this.canvas.getContext('2d')!
    this.ctx.scale(PIXEL_RATIO, PIXEL_RATIO)
    this.rect(0, 0, WIDTH, HEIGHT, color('ground'))
    this.rect(0, 0, WIDTH, 12, color('accent'))
    this.signature(updated)
  }

  rect(x: number, y: number, w: number, h: number, fill: string, radius = 0) {
    this.ctx.fillStyle = fill
    this.ctx.beginPath()
    this.ctx.roundRect(x, y, w, h, radius)
    this.ctx.fill()
  }

  line(points: [number, number][], stroke: string, width = 2) {
    this.ctx.strokeStyle = stroke
    this.ctx.lineWidth = width
    this.ctx.lineJoin = this.ctx.lineCap = 'round'
    this.ctx.beginPath()
    points.forEach(([x, y], i) => (i ? this.ctx.lineTo(x, y) : this.ctx.moveTo(x, y)))
    this.ctx.stroke()
  }

  /** `y` yazının taban çizgisidir. Yazının genişliğini döndürür. */
  text(value: string, x: number, y: number, { size, weight = 400, color: fill = color('ink'), align = 'left', max = Infinity }: TextOptions): number {
    const { ctx } = this
    const font = (s: number) => { ctx.font = `${weight} ${s}px ${this.family}` }
    let s = size
    font(s)
    while (ctx.measureText(value).width > max && s > size * 0.65) font(--s)
    let shown = value
    while (ctx.measureText(shown).width > max && shown.length > 1) shown = `${shown.replace(/…$/, '').slice(0, -1).trimEnd()}…`
    ctx.fillStyle = fill
    ctx.textAlign = align
    ctx.fillText(shown, x, y)
    return ctx.measureText(shown).width
  }

  /** Sığmayan yazıyı ikinci satıra böler. Son satırın taban çizgisini döndürür. */
  twoLines(value: string, x: number, y: number, options: TextOptions & { max: number }): number {
    const { ctx } = this
    ctx.font = `${options.weight ?? 400} ${options.size}px ${this.family}`
    const words = value.split(' ')
    let count = words.length
    while (count > 1 && ctx.measureText(words.slice(0, count).join(' ')).width > options.max) count--
    this.text(words.slice(0, count).join(' '), x, y, options)
    if (count === words.length) return y
    const next = y + options.size * 1.15
    this.text(words.slice(count).join(' '), x, next, options)
    return next
  }

  private signature(updated: string) {
    const y = HEIGHT - 56
    const w = this.text('TransferLab', WIDTH - MARGIN, y, { size: 36, weight: 700, align: 'right' })
    const x = WIDTH - MARGIN - w - 54
    this.rect(x, y - 32, 40, 40, color('raised'), 8)
    this.line([[x + 7.5, y - 2], [x + 17.5, y - 14.5], [x + 25, y - 9.5], [x + 32.5, y - 22]], color('accent'), 5)
    this.text(`Model tahmini, ${shortDate(updated, true)}`, MARGIN, y, { size: 24, color: color('soft') })
  }

  pitch(player: PitchPlayer, x: number, y: number, width: number, dot: string) {
    const { ctx } = this
    const k = width / 100
    const chalk = color('chalk')
    ctx.save()
    ctx.translate(x, y)
    ctx.scale(k, k)
    this.rect(0, 0, 100, 140, color('pitch'), 4)
    ctx.strokeStyle = chalk
    ctx.lineWidth = 0.7
    ctx.stroke(new Path2D('M4 4H96V136H4ZM4 70H96M27 4V24H73V4M38 4V11H62V4M27 136V116H73V136M38 136V129H62V136M62 70A12 12 0 1 1 38 70A12 12 0 1 1 62 70M41 24A10.5 10.5 0 0 0 59 24M41 116A10.5 10.5 0 0 1 59 116'))
    for (const p of POSITIONS) {
      const px = PITCH_SPOTS[p].x
      const py = PITCH_SPOTS[p].y * 1.4
      const main = p === player.primary_position
      const circle = (r: number) => { ctx.beginPath(); ctx.arc(px, py, r, 0, Math.PI * 2) }
      ctx.fillStyle = ctx.strokeStyle = main || player.secondary_positions.includes(p) ? dot : chalk
      if (!main && !player.secondary_positions.includes(p)) {
        ctx.globalAlpha = 0.55
        circle(1.6)
        ctx.fill()
      } else {
        const hollow = main && player.position_estimated
        ctx.globalAlpha = main ? 0.25 : 0.55
        if (main && !hollow) { circle(11.5); ctx.fill(); ctx.globalAlpha = 1 }
        if (hollow) { ctx.globalAlpha = 1; ctx.lineWidth = 1; ctx.setLineDash([2.5, 1.8]); circle(8); ctx.stroke(); ctx.setLineDash([]) }
        else { circle(8); ctx.fill() }
        this.text(p, px, py + 2.2, { size: 6.2, weight: 700, align: 'center', color: color(hollow ? 'ink' : 'ground') })
      }
      ctx.globalAlpha = 1
    }
    ctx.restore()
  }

  chart(series: { color: string; points: Point[] }[], format: (v: number) => string, x: number, y: number, w: number, h: number) {
    const all = series.flatMap((s) => s.points)
    if (all.length < 2) return void this.text('Yeterli geçmiş yok', x, y + h / 2, { size: 24, color: color('soft') })
    const box = { left: x + 92, right: x + w - 10, top: y, bottom: y + h - 40 }
    const s = chartScale(all, box)
    for (const v of s.values) {
      this.line([[box.left, s.y(v)], [box.right, s.y(v)]], color('line'), 1.5)
      this.text(format(v), box.left - 14, s.y(v) + 7, { size: 20, align: 'right', color: color('soft') })
    }
    const dates = all.map((p) => p.date).sort()
    this.text(shortDate(dates[0]!, true), box.left, y + h - 4, { size: 20, color: color('soft') })
    this.text(shortDate(dates.at(-1)!, true), box.right, y + h - 4, { size: 20, align: 'right', color: color('soft') })
    for (const { color: stroke, points } of series) {
      for (const part of segments(points)) this.line(part.map((p) => [s.x(p.date), s.y(p.value)]), stroke, 5)
      const last = points.at(-1)
      if (last) this.rect(s.x(last.date) - 9, s.y(last.value) - 9, 18, 18, stroke, 9)
    }
  }
}
