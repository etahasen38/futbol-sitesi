import { describe, expect, it } from 'vitest'
import {
  BUILT_ID, changeFormation, EMPTY, FORMATION_NAMES, FORMATIONS, pickedPlayers, place, playMatch, readLineup, replaceTeam, shortName, SIZE,
  starterStrength, summarizeLineup, teamElo, type Lineup, type Picked,
} from './builder'
import type { Index } from './data'
import { LEAGUES } from './leagues'
import { link, parsePath } from './router'
import { runReplay } from './sim/engine'
import { readIndex, readLeague } from './testData'
import { POSITIONS } from './types'

const entries = readIndex()
const index: Index = { entries, byId: new Map(entries.map((e) => [e.id, e])), lastUpdated: '2027-01-02T00:00:00Z' }
const leagues = new Map(Object.keys(LEAGUES).map((code) => [code, readLeague(code)]))

/** Her yere o mevkinin en güçlü boştaki oyuncusu */
function best(formation: Lineup['formation']): Lineup {
  const used = new Set<string>()
  return { formation, name: '', players: FORMATIONS[formation].map(({ position }) => {
    const e = entries.filter((x) => x.position === position && !used.has(x.id)).reduce((a, b) => (b.elo > a.elo ? b : a))
    used.add(e.id)
    return e.id
  }) }
}
const full = (l: Lineup) => pickedPlayers(l, index, leagues) as Picked[]

describe('kadro kurma', () => {
  it('her dizilişte 11 yer ve tek kaleci vardır', () => {
    for (const f of FORMATION_NAMES) {
      expect(FORMATIONS[f]).toHaveLength(SIZE)
      expect(FORMATIONS[f].filter((s) => s.position === 'GK')).toHaveLength(1)
    }
  })
  it('diziliş değişince kimse kaybolmaz, kaleci kalede kalır', () => {
    for (const from of FORMATION_NAMES) for (const to of FORMATION_NAMES) {
      const start = best(from)
      const next = changeFormation(start, to)
      expect([...next.players].sort()).toEqual([...start.players].sort())
      expect(next.players[0]).toBe(start.players[0])
    }
  })
  it('kadrodaki oyuncu seçilince iki yer değişir', () => {
    const l = best('4-3-3')
    const moved = place(l, 1, l.players[2]!)
    expect([moved.players[1], moved.players[2]]).toEqual([l.players[2], l.players[1]])
    expect(place(l, 3, null).players[3]).toBeNull()
  })
  it('kadro adresten aynen okunur; tanınmayan, yinelenen ve kaleye uymayan oyuncu alınmaz', () => {
    const l = { ...best('3-5-2'), name: 'Öz & Co' }
    const url = link.builder({ f: l.formation, name: l.name, xi: l.players.join(','), view: '' })
    expect(readLineup(parsePath(url).query, index)).toEqual(l)
    const striker = l.players.at(-1)!
    const broken = readLineup(new URLSearchParams(`xi=${striker},${striker},${striker},yok`), index)
    expect(broken.players).toEqual([null, striker, ...Array(9).fill(null)])
    expect(readLineup(new URLSearchParams('f=9-9-9'), index)).toEqual(EMPTY)
  })
  it('sahada kısa ad yazar', () => {
    expect(['Virgil van Dijk', 'Vinícius Júnior', 'Pedri'].map(shortName)).toEqual(['van Dijk', 'Vinícius', 'Pedri'])
  })
})

describe('kurulan takımın gücü', () => {
  it('ilk 11\'den tahmin, gerçek takımların gücünü tutturur', () => {
    const errors = [...leagues.values()].flatMap((l) => l.teams).map((t) => {
      const elos = POSITIONS.flatMap((p) => t.depth_chart.positions[p].starters.slice(0, t.depth_chart.positions[p].slots).map((s) => s.elo))
      return t.elo - teamElo(elos.reduce((a, b) => a + b, 0) / elos.length)
    })
    expect(errors.length).toBe(180)
    expect(Math.abs(errors.reduce((a, b) => a + b, 0) / errors.length)).toBeLessThan(20)
    expect(Math.sqrt(errors.reduce((s, e) => s + e * e, 0) / errors.length)).toBeLessThan(50)
  })
  it('değer ve yaş toplanır, 11 dolmadan da hesaplanır', () => {
    const l = best('4-3-3')
    const built = summarizeLineup(full(l))!
    expect(built.complete).toBe(true)
    expect(built.value).toBe(l.players.reduce((s, id) => s + index.byId.get(id!)!.market_value_eur, 0))
    expect(built.strength.positions.CB.slots).toBe(2)
    expect(summarizeLineup(pickedPlayers(EMPTY, index, leagues))).toBeNull()
    expect(summarizeLineup(pickedPlayers(place(EMPTY, 0, l.players[0]!), index, leagues))).toMatchObject({ count: 1, complete: false })
  })
  it('mevkisi dışında oynayan oyuncu takımı zayıflatır', () => {
    const l = best('4-3-3')
    const swapped = place(l, 2, l.players.at(-2)!) // stoper ile santrfor yer değiştirir
    expect(summarizeLineup(full(swapped))!.elo).toBeLessThan(summarizeLineup(full(l))!.elo - 5)
    expect(full(swapped)[2]!.fit).toBe('foreign')
  })
})

describe('kurulan takımın simülasyonu', () => {
  const league = leagues.get('TUR-1')!
  const opponent = league.teams[0]!
  const picked = full(best('4-2-3-1'))
  const built = summarizeLineup(picked)!
  const play = (atHome: boolean) => playMatch({ name: 'X', built, picked, opponent, atHome, date: '',
    opponentPlayers: league.players.filter((p) => p.team_id === opponent.id), averages: { home: 1.85, away: 1.4 } })
  it('ev sahibi avantajı ve taraflar doğru yerdedir', () => {
    const [home, away] = [play(true), play(false)]
    expect([home.match.home.id, away.match.away.id]).toEqual([BUILT_ID, BUILT_ID])
    expect(home.sim.home).toBeGreaterThan(away.sim.away)
    expect(home.sim.players.home!.map((p) => p.id).sort()).toEqual(picked.map((p) => p.player.id).sort())
    expect(home.strength.away).toEqual(starterStrength(opponent))
    expect(home.strength.away.lines.ATT).not.toBeNull()
  })
  it('ligde yerine geçtiği takımın kimliğini ve fikstürünü alır, gücü kendisininkidir', () => {
    const team = replaceTeam(league.teams, opponent.id, built)
    expect(team).toMatchObject({ id: opponent.id, elo: built.elo })
    expect(team.attack_rating).toBeGreaterThan(opponent.attack_rating)
    expect(team.defense_rating).toBeLessThan(1)
    // Kendi gücüyle konan takımın katsayıları gerçeğine yakındır.
    const same = replaceTeam(league.teams, opponent.id, { ...built, elo: opponent.elo })
    expect(Math.abs(Math.log(same.attack_rating / opponent.attack_rating))).toBeLessThan(0.35)
  })
  it('lig simülasyonunda gerçek puan yerine geçilen takımındır, güçlü kadro sonucu iyileştirir', () => {
    const weakest = league.teams.reduce((a, b) => (b.elo < a.elo ? b : a))
    const rows = runReplay({ replay: true, league: league.id, teams: league.teams, players: [], fixtures: league.fixtures, iterations: 300,
      modifications: { removedPlayerIds: [], transferredPlayers: [] }, teamOverrides: [replaceTeam(league.teams, weakest.id, built)] })
    const row = rows.find((r) => r.teamId === weakest.id)!
    expect(row.toDate.actualPoints).toBe(weakest.points)
    expect(row.toDate.points).toBeGreaterThan(row.toDate.before.points + 5)
    expect(row.season.outcome.expected_points).toBeGreaterThan(row.season.before.expected_points + 15)
    expect(row.season.outcome.title_prob).toBeGreaterThan(0.5)
  })
})
