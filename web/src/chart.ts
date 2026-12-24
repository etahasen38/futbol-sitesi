export interface Point {
  date: string
  value: number
}

/** Eksen için yuvarlak değerler, küçükten büyüğe. */
export function ticks(min: number, max: number, count = 4): number[] {
  const span = max - min || Math.abs(max) || 1
  const raw = span / count
  const power = 10 ** Math.floor(Math.log10(raw))
  const step = [1, 2, 5, 10].map((m) => m * power).find((s) => s >= raw)!
  const out: number[] = []
  for (let v = Math.floor(min / step) * step; v < max + step; v += step) out.push(Math.round(v / step) * step)
  if (out.length === 1) out.push(out[0]! + step)
  return out
}

export interface Scale {
  values: number[]
  x: (date: string) => number
  y: (value: number) => number
}

/** Noktaları verilen dikdörtgene yerleştirir. */
export function scale(points: Point[], box: { left: number; right: number; top: number; bottom: number }): Scale {
  const times = points.map((p) => Date.parse(p.date))
  const from = Math.min(...times)
  const to = Math.max(...times)
  const values = ticks(Math.min(...points.map((p) => p.value)), Math.max(...points.map((p) => p.value)))
  const low = values[0]!
  const high = values.at(-1)!
  return {
    values,
    x: (date) => to === from ? (box.left + box.right) / 2 : box.left + ((Date.parse(date) - from) / (to - from)) * (box.right - box.left),
    y: (value) => box.bottom - ((value - low) / (high - low)) * (box.bottom - box.top),
  }
}

const GAP = 100 * 86_400_000

/** Arada uzun boşluk olan yerde (takım ligde değilken) çizgi kopar. */
export function segments(points: Point[]): Point[][] {
  const out: Point[][] = []
  points.forEach((p, i) => {
    const previous = points[i - 1]
    if (!previous || Date.parse(p.date) - Date.parse(previous.date) > GAP) out.push([])
    out.at(-1)!.push(p)
  })
  return out
}
