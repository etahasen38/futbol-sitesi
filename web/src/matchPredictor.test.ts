import { describe, expect, it } from 'vitest'
import { competitionName } from './leagues'
import { difficulty, findMatch, forecast, insights, matchCompetition, predict, teamMatches } from './matchPredictor'
import { expectedGoals, goalAverages, squadChanges } from './sim/engine'
import { readIndex, readLeague, readMatchPlayers, readUefa } from './testData'
import type { PositionalStrength } from './types'

const league = readLeague('TUR-1')
const cups = readUefa()
const chances = (f: { home: number; draw: number; away: number }) => f.home + f.draw + f.away

describe('maç tahmini', () => {
  it('ihtimaller ve skorlar aynı dağılımdan gelir', () => {
    const f = forecast(1.7, 0.9, 200)
    expect(chances(f)).toBeCloseTo(1, 6)
    const sum = (test: (h: number, a: number) => boolean) => f.scores.filter((s) => test(s.home, s.away)).reduce((t, s) => t + s.prob, 0)
    expect(sum((h, a) => h > a)).toBeCloseTo(f.home, 5)
    expect(sum((h, a) => h === a)).toBeCloseTo(f.draw, 5)
    expect(sum((h, a) => h + a > 2)).toBeCloseTo(f.over25, 5)
    expect(sum((h, a) => h > 0 && a > 0)).toBeCloseTo(f.bothScore, 5)
    // Elle: e^-2.6 (1 + 2.6 + 2.6²/2)
    expect(f.over25).toBeCloseTo(1 - Math.exp(-2.6) * (1 + 2.6 + 3.38), 6)
    expect(forecast(1.7, 0.9).scores[0]).toMatchObject({ home: 1, away: 0 })
    expect(forecast(1.7, 0.9).scores).toHaveLength(5)
  })
  it('lig maçı sezon simülasyonunun formülünü kullanır', () => {
    const f = league.fixtures.find((x) => x.status === 'SCHEDULED')!
    const team = (id: string) => league.teams.find((t) => t.id === id)!
    const goals = expectedGoals(team(f.home_team_id), team(f.away_team_id), goalAverages(league.fixtures))
    expect(predict(findMatch(f.id, league)!)!.goals).toEqual({ home: goals.lambda_home, away: goals.lambda_away })
  })
  it('en etkili oyuncu çıkınca takımının ihtimali düşer', () => {
    const match = findMatch(league.fixtures.find((x) => x.status === 'SCHEDULED')!.id, league)!
    const star = league.players.filter((p) => p.team_id === match.home.id).sort((a, b) => b.impact_elo - a.impact_elo)[0]!
    const { change } = squadChanges([star], { removedPlayerIds: [star.id], transferredPlayers: [] }, league.teams).get(match.home.id)!
    const [before, after] = [predict(match)!, predict(match, { home: change })!]
    expect(after.home).toBeLessThan(before.home)
    expect(after.away).toBeGreaterThan(before.away)
  })
  it('oynanmış maçta güçlü takım daha favoridir, hükmen maçın tahmini yoktur', () => {
    const f = league.fixtures.find((x) => x.status === 'FINISHED')!
    const match = findMatch(f.id, league)!
    const at = (home_elo: number | null, away_elo: number | null) => predict({ ...match, fixture: { ...f, home_elo, away_elo } })
    expect(at(1700, 1400)!.home).toBeGreaterThan(at(1500, 1500)!.home)
    expect(at(1500, 1500)!.home).toBeGreaterThan(at(1500, 1500)!.away)
    expect(at(null, null)).toBeNull()
  })
  it('bütün UEFA maçları bulunur ve tahmin edilir, finalde ev sahibi avantajı yoktur', () => {
    const all = [...cups.tournaments.flatMap((t) => t.fixtures), ...cups.qualifiers]
    for (const f of all) {
      const p = predict(findMatch(f.id, cups)!)
      if (f.status === 'SCHEDULED' || f.home_elo) expect(chances(p!)).toBeCloseTo(1, 6)
    }
    const f = cups.tournaments[0]!.fixtures[0]!
    const final = { ...cups, tournaments: [{ ...cups.tournaments[0]!, fixtures: [{ ...f, stage: 'final' as const }] }] }
    const { averages } = findMatch(f.id, final)!
    expect(averages.home).toBe(averages.away)
  })
})

describe('maç kimliği', () => {
  it('yarışma kimlikten bulunur, yarışmanın adı vardır', () => {
    expect(matchCompetition('tur-1-2026-galatasaray-besiktas')).toEqual({ code: 'TUR-1', cup: false })
    expect(matchCompetition('uecl-q-2026-a-b')).toEqual({ code: 'UECL', cup: true })
    expect(matchCompetition('xyz-1-2026-a-b')).toBeNull()
    expect(matchCompetition('')).toBeNull()
    for (const f of [...league.fixtures, ...cups.tournaments.flatMap((t) => t.fixtures), ...cups.qualifiers]) expect(matchCompetition(f.id)).not.toBeNull()
    expect(competitionName('UCL-Q')).toBe('Şampiyonlar Ligi elemesi')
  })
  it('oyuncu listeleri fikstürle eşleşir, goller skoru aşmaz', () => {
    for (const m of readMatchPlayers('TUR-1')) {
      const f = findMatch(m.id, league)!.fixture
      const goals = (rows: typeof m.home, k: 4 | 6) => rows.reduce((s, p) => s + p[k], 0)
      expect(goals(m.home, 4) + goals(m.away, 6)).toBeLessThanOrEqual(f.home_goals!)
    }
  })
  it('maçtaki oyuncu değişimi, oyuncunun son maçlarındakiyle aynıdır', () => {
    const own = new Map(league.players.map((p) => [p.id, p]))
    let compared = 0
    for (const m of readMatchPlayers('TUR-1')) {
      const date = findMatch(m.id, league)!.fixture.date.slice(0, 10)
      for (const row of [...m.home, ...m.away]) {
        const recent = own.get(row[0])?.recent_matches.find((r) => r.date === date)
        if (!recent) continue
        compared++
        expect(row[9]).toBe(recent.elo_delta)
        expect(row[10] === null ? null : Math.round(row[10] * 1e6)).toBe(recent.value_delta)
      }
    }
    expect(compared).toBeGreaterThan(500)
  })
})

describe('takım fikstürü', () => {
  it('lig ve UEFA maçları eksiksizdir, sonuçlar puan durumunu verir', () => {
    for (const t of league.teams) {
      const { played, upcoming } = teamMatches(t.id, league, cups)
      const inLeague = played.filter((m) => m.match.competition === 'TUR-1')
      const count = (r: string) => inLeague.filter((m) => m.result === r).length
      expect([inLeague.length, count('G'), count('B'), count('M')]).toEqual([t.played, t.won, t.drawn, t.lost])
      expect(played.map((m) => m.date)).toEqual(played.map((m) => m.date).sort().reverse())
      expect(upcoming.map((m) => m.date)).toEqual(upcoming.map((m) => m.date).sort())
      for (const m of upcoming) expect(m.difficulty).toBe(difficulty(m.atHome ? m.forecast!.home : m.forecast!.away))
    }
    expect(teamMatches('galatasaray', league, cups).played.some((m) => m.match.competition === 'UCL')).toBe(true)
  })
  it('zorluk kazanma ihtimaliyle azalır', () => {
    expect([0.9, 0.55, 0.4, 0.25, 0.1].map(difficulty)).toEqual([0, 1, 2, 3, 4])
  })
  it('on ligdeki her takımın UEFA rakipleri dizindeki kimliklerle aynıdır', () => {
    const teams = new Set(readIndex().filter((e) => e.type === 'team').map((e) => e.id))
    for (const t of cups.tournaments.flatMap((x) => x.teams)) expect(teams.has(t.id)).toBe(t.league !== null)
  })
})

describe('içgörüler', () => {
  const map = (scores: Record<string, number>, unused: string[] = []) => ({ lines: {}, positions: Object.fromEntries(
    ['GK', 'CB', 'LB', 'RB', 'DM', 'CM', 'AM', 'LW', 'RW', 'ST'].map((p) =>
      [p, { score: scores[p] ?? 50, slots: unused.includes(p) ? 0 : 1, starters: 50, depth: 50 }])) }) as unknown as PositionalStrength
  it('karşı karşıya gelen bölgeleri kıyaslar', () => {
    // Ev sahibinin solu, rakibin sağıyla karşılaşır.
    expect(insights(map({ LW: 80, LB: 60 }), map({ RW: 50, RB: 40 }))).toEqual([{ side: 'home', area: 'left', clear: true, own: 70, other: 45 }])
    expect(insights(map({}), map({ RW: 62, RB: 60 }))).toEqual([{ side: 'away', area: 'right', clear: false, own: 61, other: 50 }])
  })
  it('yakın takımlarda ve kullanılmayan mevkide sonuç üretmez', () => {
    expect(insights(map({}), map({ GK: 53 }))).toEqual([])
    expect(insights(map({ ST: 90 }, ['ST']), map({}))).toEqual([])
  })
})
