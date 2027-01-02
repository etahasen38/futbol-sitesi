import { LINE_POSITIONS } from '../leagues'
import {
  LINES, POSITIONS, type DepthChart, type DepthEntry, type Player, type Position, type PositionalStrength, type Score,
} from '../types'

// pipeline/config.py ile aynı sayılar. Formüller docs/DATA_CONTRACT.md'de.
const STARTER_WEIGHT = 0.8
const SCORE_ELO = 1560
const SCORE_STEP = 8
export const SECONDARY_WEIGHT = 0.85
const RESERVE_SHARE = 0.2
const TEAM_PART = 0.5
const IMPACT_MIN = -15
const IMPACT_MAX = 45
const ATTACK_SPLIT: Record<Position, number> = {
  GK: 0, CB: 0.1, LB: 0.3, RB: 0.3, DM: 0.3, CM: 0.5, AM: 0.8, LW: 0.85, RW: 0.85, ST: 0.95,
}

/** Oyuncunun simülasyonda kullanılan alanları */
export type SimPlayer = Pick<Player, 'id' | 'team_id' | 'primary_position' | 'secondary_positions' | 'effective_elo'
  | 'impact_elo' | 'attack_impact_elo' | 'defense_impact_elo' | 'impact_weight'>

/** Kadro değişikliğinin takıma etkisi, Elo olarak. Eksi: takım zayıflar. */
export interface Change {
  attack: number
  defense: number
}

export interface SquadChange {
  change: Change
  /** Derinlik tablosu bilinmeyen takımda null */
  strength: { before: PositionalStrength; after: PositionalStrength } | null
  /** Telafi modunda ayrılanların yerine eklenen ortalama oyuncular */
  fills: Fill[]
}

/** Ayrılan oyuncunun mevkisine eklenen sentetik oyuncu */
export interface Fill {
  /** Yerini aldığı oyuncu */
  playerId: string
  position: Position
  elo: number
  /** true: kadrodaki yedek daha iyi, ilk 11'e o girer */
  benched: boolean
}

const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length
export const score = (elo: number): Score => Math.round(Math.min(100, Math.max(0, 50 + (elo - SCORE_ELO) / SCORE_STEP)) * 10) / 10
const softLimit = (x: number) => (x >= 0 ? IMPACT_MAX * Math.tanh(x / IMPACT_MAX) : IMPACT_MIN * Math.tanh(x / IMPACT_MIN))

/** 10 mevkinin ve 4 hattın skoru; pipeline/strength.py ile aynı hesap. */
export function positionalStrength(chart: DepthChart): PositionalStrength {
  const raw = {} as Record<Position, number>
  const positions = {} as PositionalStrength['positions']
  for (const p of POSITIONS) {
    const { slots, starters, reserves } = chart.positions[p]
    const elos = starters.map((s) => s.elo)
    while (elos.length < Math.max(slots, 1)) elos.push(chart.emergency_elo)
    const depth = Math.max(chart.emergency_elo, reserves[0]?.elo ?? 0)
    raw[p] = STARTER_WEIGHT * mean(elos) + (1 - STARTER_WEIGHT) * depth
    positions[p] = { score: score(raw[p]), starters: score(mean(elos)), depth: score(depth), slots }
  }
  const lines = {} as PositionalStrength['lines']
  for (const line of LINES) {
    const members = LINE_POSITIONS[line]
    const unused = members.every((p) => chart.positions[p].slots === 0)
    const weight = (p: Position) => (unused ? 1 : chart.positions[p].slots)
    lines[line] = score(members.reduce((s, p) => s + weight(p) * raw[p], 0) / members.reduce((s, p) => s + weight(p), 0))
  }
  return { lines, positions }
}

const byElo = (a: DepthEntry, b: DepthEntry) => b.elo - a.elo

/** Derinlik tablosu yokken: oyuncuların kendi etkilerinin toplamı. */
function plainChange(out: SimPlayer[], incoming: SimPlayer[]): Change {
  const sum = (key: 'attack_impact_elo' | 'defense_impact_elo') =>
    incoming.reduce((s, p) => s + p[key], 0) - out.reduce((s, p) => s + p[key], 0)
  return { attack: sum('attack_impact_elo'), defense: sum('defense_impact_elo') }
}

/**
 * Takımdan çıkan ve takıma gelen oyuncuların etkisi.
 *
 * Tek oyuncu çıkınca kayıp, yayımlanan impact_elo'nun kendisidir. Birkaç oyuncu birden çıkınca her boşluğu ayrı bir
 * yedek doldurur, yedek bitince emergency_elo kullanılır; bu yüzden yedeği zayıf mevkide kayıp hızla büyür.
 *
 * `fill`: her ayrılanın mevkisine, takımın kalan ilk 11'inin ortalamasında bir oyuncu eklenir ve ayrılanın dakikalarını
 * oynar. Kayıp, iki oyuncu arasındaki farktır. Kadrodaki yedek ondan iyiyse yedek oynar, sonuç `fill` olmadan neyse odur.
 */
export function changeSquad(chart: DepthChart | undefined, out: SimPlayer[], incoming: SimPlayer[], fill = false): SquadChange {
  if (!chart) return { change: plainChange(out, incoming), strength: null, fills: [] }
  const gone = new Set(out.map((p) => p.id))
  const used = new Set<string>() // boşluk dolduran yedekler
  const after = structuredClone(chart)
  const change = { attack: 0, defense: 0 }
  const add = (p: Position, elo: number) => {
    change.attack += elo * ATTACK_SPLIT[p]
    change.defense += elo * (1 - ATTACK_SPLIT[p])
  }
  const next = (p: Position) => after.positions[p].reserves.find((r) => !gone.has(r.id) && !used.has(r.id))
  const fills: Fill[] = []
  const eleven = POSITIONS.flatMap((p) => (chart.positions[p].slots ? chart.positions[p].starters : [])).filter((s) => !gone.has(s.id))
  const average = Math.max(chart.average_elo, eleven.length ? mean(eleven.map((s) => s.elo)) : 0)
  /** İlk 11'deki yeri; asıl mevkisinden farklı olabilir. Kullanılmayan mevkideki ad yalnızca bilgidir. */
  const placeOf = (p: SimPlayer) => POSITIONS.find((q) => chart.positions[q].slots > 0 && chart.positions[q].starters.some((s) => s.id === p.id))
  const isStarter = (p: SimPlayer) => placeOf(p) !== undefined

  // En etkili oyuncunun yerini en iyi yedek alır.
  const order = [...out].sort((a, b) => Number(isStarter(b)) - Number(isStarter(a)) || b.impact_elo - a.impact_elo || a.id.localeCompare(b.id))
  for (const p of order) {
    const position = placeOf(p) ?? p.primary_position
    const elo = (entry?: DepthEntry) => Math.max(chart.emergency_elo, entry?.elo ?? 0)
    const usual = elo(chart.positions[position].reserves.find((r) => r.id !== p.id))
    const entry = next(position)
    const now = elo(entry)
    if (fill) {
      // Yedeğin yerine gelen, gidenden iyi sayılmaz: kulübeden ayrılan oyuncu takımı güçlendirmesin.
      const level = isStarter(p) ? average : Math.min(average, p.effective_elo)
      const synthetic = { id: `average-${p.id}`, elo: level }
      const starts = isStarter(p) && level > now
      fills.push({ playerId: p.id, position, elo: level, benched: isStarter(p) && !starts })
      if (starts || !isStarter(p)) {
        add(position, -softLimit(p.impact_weight * chart.level * (p.effective_elo - level)))
        const { starters, reserves } = after.positions[position]
        if (starts) starters.splice(starters.findIndex((s) => s.id === p.id), 1, synthetic)
        else reserves.push(synthetic)
        reserves.sort(byElo)
        continue
      }
      after.positions[position].reserves.push(synthetic)
      after.positions[position].reserves.sort(byElo)
    }
    const loss = (replacement: number) => softLimit(p.impact_weight * chart.level
      * (TEAM_PART * (p.effective_elo - chart.average_elo) + (1 - TEAM_PART) * Math.max(0, p.effective_elo - replacement)))
    change.attack -= p.attack_impact_elo
    change.defense -= p.defense_impact_elo
    add(position, loss(usual) - loss(now))
    const { starters } = after.positions[position]
    const place = starters.findIndex((s) => s.id === p.id)
    if (place < 0) continue
    starters.splice(place, 1)
    if (entry) {
      used.add(entry.id)
      starters.push(entry)
    }
  }
  // Çıkan oyuncu başka bir mevkiyi yan mevkisiyle dolduruyorsa orası da boşalır.
  for (const position of POSITIONS) {
    const c = after.positions[position]
    const left = c.starters.filter((s) => !gone.has(s.id))
    for (let hole = left.length; hole < c.starters.length; hole++) {
      const entry = next(position)
      if (entry) {
        used.add(entry.id)
        left.push(entry)
      }
    }
    c.starters = left
  }

  for (const p of [...incoming].sort((a, b) => b.effective_elo - a.effective_elo || a.id.localeCompare(b.id))) {
    const c = after.positions[p.primary_position]
    c.starters.sort(byElo)
    const full = c.starters.length >= Math.max(c.slots, 1)
    const weakest = full ? c.starters.at(-1)! : null
    const displaced = Math.max(chart.emergency_elo, weakest?.elo ?? 0)
    const power = p.impact_weight * chart.level
    if (p.effective_elo > displaced) {
      add(p.primary_position, softLimit(power * (p.effective_elo - displaced)))
      c.starters = [...c.starters.filter((s) => s !== weakest), { id: p.id, elo: p.effective_elo }]
      if (weakest && !used.delete(weakest.id)) c.reserves.push(weakest)
    } else {
      const reserve = Math.max(chart.emergency_elo, next(p.primary_position)?.elo ?? 0)
      add(p.primary_position, softLimit(RESERVE_SHARE * power * Math.max(0, p.effective_elo - reserve)))
      c.reserves.push({ id: p.id, elo: p.effective_elo })
      const floor = chart.emergency_elo
      for (const other of p.secondary_positions) {
        after.positions[other].reserves.push({ id: p.id, elo: floor + SECONDARY_WEIGHT * (p.effective_elo - floor) })
      }
    }
    c.reserves.sort(byElo)
    for (const other of p.secondary_positions) after.positions[other].reserves.sort(byElo)
  }
  for (const position of POSITIONS) {
    const c = after.positions[position]
    c.reserves = c.reserves.filter((r) => !gone.has(r.id) && !used.has(r.id))
  }
  return { change, strength: { before: positionalStrength(chart), after: positionalStrength(after) }, fills }
}
