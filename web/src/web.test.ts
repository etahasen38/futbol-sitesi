import { describe, expect, it } from 'vitest'
import { segments, ticks } from './chart'
import { compareRows, seasonRows } from './compare'
import type { Index } from './data'
import { countryName } from './countries'
import { filterPlayers, filterTeams, goalsAssists, joinRows, MAX_FORM, MIN_MINUTES, PLAYER_SORTS, readFilters, TEAM_SORTS, teamCups, topPlayers, topTeams, topTeamTitle, topTitle, type PlayerSort } from './explore'
import { setMessages } from './i18n'
import { LEAGUES } from './leagues'
import { LEAGUE_OUTCOMES } from './outcomes'
import { roundMatches } from './matchPredictor'
import { fromHash, LEAGUE_VIEWS, link, parsePath, readLeagueView, readReplay, readScenario } from './router'
import { knownScenario, mostAffected, scenarioTitle } from './scenario'
import { search } from './search'
import { playerRanks, recentForm } from './stats'
import { links, scoreChange, tone } from './strength'
import { readExplore, readIndex, readLeague, readNationalTeams, readSeasonMovers, readTournaments, readWeekly } from './testData'

const entries = readIndex()
const index: Index = { entries, byId: new Map(entries.map((e) => [e.id, e])), lastUpdated: '' }

describe('adresler', () => {
  it('oyuncu, takım ve lig bağlantıları geri okunur', () => {
    expect(parsePath(link.player('espn-1'))).toMatchObject({ page: 'player', id: 'espn-1' })
    expect(parsePath('/team/galatasaray')).toMatchObject({ page: 'team', id: 'galatasaray' })
    expect(parsePath(link.compare('x', 'y')).query.get('b')).toBe('y')
    expect(parsePath('')).toMatchObject({ page: 'league', id: 'TUR-1' })
    expect(parsePath('/oyuncular')).toMatchObject({ page: 'players', id: '' })
    expect(parsePath(link.list('teams', 'ENG-1', { nat: 'Ivory Coast', q: '' }))).toMatchObject({ page: 'teams', id: 'ENG-1' })
    expect(parsePath(link.list('teams', '', { nat: 'Ivory Coast' })).query.get('nat')).toBe('Ivory Coast')
    expect(parsePath('/uefa')).toMatchObject({ page: 'uefa', id: 'UCL' })
    expect(parsePath(link.uefa('UECL', 'whatif'))).toMatchObject({ page: 'uefa', id: 'UECL' })
    expect(parsePath('/uefa/XYZ').page).toBe('missing')
    expect(parsePath(link.nationalTeam('turkiye'))).toMatchObject({ page: 'national-team', id: 'turkiye' })
    expect(parsePath(link.team('galatasaray', 'fixtures')).query.get('view')).toBe('fixtures')
    expect(parsePath(link.match('ucl-q-2026-a-b', { removedPlayerIds: ['espn-1'], transferredPlayers: [] }))).toMatchObject({ page: 'match', id: 'ucl-q-2026-a-b' })
    expect(parsePath('/match/abc-1-2026-a-b').page).toBe('missing')
    expect(parsePath('/yok').page).toBe('missing')
    expect(parsePath('/league/XXX-9').page).toBe('missing')
    expect(parsePath('/player/%E0%A4%A').id).toBe('')
    expect(parsePath(link.matchSimulator('a', 'b'))).toMatchObject({ page: 'match-simulator' })
  })
  it('# ile paylaşılmış eski bağlantılar yeni adrese çevrilir', () => {
    expect(fromHash('#/player/espn-1')).toBe('/player/espn-1')
    expect(fromHash('#/compare?a=x&b=y')).toBe('/compare?a=x&b=y')
    expect(fromHash('#oyuncular')).toBe('/oyuncular')
    expect([fromHash(''), fromHash('#'), fromHash('#//kotu.example')]).toEqual([null, null, null])
  })
  it('senaryo adresten aynen okunur, bilinmeyen oyuncu ayıklanır', () => {
    const [p, q] = entries.filter((e) => e.type === 'player')
    const mods = { removedPlayerIds: [p!.id], transferredPlayers: [{ playerId: q!.id, toTeamId: 'galatasaray' }] }
    expect(readScenario(parsePath(link.simulator('TUR-1', mods)).query)).toEqual(mods)
    expect(readScenario(parsePath(link.uefa('UEL', 'whatif', mods)).query)).toEqual(mods)
    const filled = { ...mods, fill: 'average' as const }
    const { query } = parsePath(link.simulator('TUR-1', filled, undefined, 'season'))
    expect([readScenario(query), readReplay(query)]).toEqual([filled, 'season'])
    expect(knownScenario(filled, index)).toEqual({ mods: filled, dropped: 0 })
    expect(readReplay(parsePath(link.simulator('TUR-1', mods)).query)).toBeNull()
    expect(knownScenario({ removedPlayerIds: ['yok', p!.id], transferredPlayers: [{ playerId: q!.id, toTeamId: 'yok' }] }, index))
      .toEqual({ mods: { removedPlayerIds: [p!.id], transferredPlayers: [] }, dropped: 2 })
  })
})

describe('arama', () => {
  it('Türkçe harf aramadan da bulur, takım oyuncudan önce gelir', () => {
    expect(search(entries, 'fenerbahce', 5)[0]!.id).toBe('fenerbahce')
    expect(search(entries, 'arda guler', 5)[0]!.name).toBe('Arda Güler')
    expect(search(entries, 'guler arda', 5)[0]!.name).toBe('Arda Güler')
    expect(search(entries, 'a', 5)).toEqual([])
  })
  it('her tuşta takılmayacak kadar hızlıdır', () => {
    const start = performance.now()
    for (const q of ['ma', 'man', 'manc', 'an']) search(entries, q, 8)
    expect((performance.now() - start) / 4).toBeLessThan(30)
  })
})

it('lig görünümü ve hafta adresten okunur, geçersiz hafta güncel haftadır', () => {
  for (const view of LEAGUE_VIEWS) {
    const { page, id, query } = parsePath(link.league('TUR-1', view, 5))
    expect([page, id, readLeagueView(query, 16, 34)]).toEqual(['league', 'TUR-1', { view, week: 5 }])
  }
  expect(link.league('TUR-1')).toBe('/league/TUR-1')
  const read = (q: string) => readLeagueView(new URLSearchParams(q), 16, 34)
  for (const q of ['', 'week=0', 'week=-3', 'week=x', 'week=2.5', 'view=yok']) expect(read(q)).toEqual({ view: 'table', week: 16 })
  expect(read('week=99').week).toBe(34)
})

it('bütün liglerin sezon listesi, lig listelerinin en iyilerini içerir', () => {
  const all = readSeasonMovers()
  const best = Object.keys(LEAGUES).flatMap((c) => readWeekly(c).season.value_up).sort((a, b) => b.value_delta! - a.value_delta!)
  expect(all.value_up[0]).toEqual(best[0])
  expect(all.value_up.map((p) => p.value_delta)).toEqual(best.slice(0, all.value_up.length).map((p) => p.value_delta))
})

it('grafik eksenleri veriyi kapsar, uzun boşlukta çizgi kopar', () => {
  for (const [min, max] of [[1587, 1809], [20.4e6, 64.6e6], [5, 5], [0, 0]] as const) {
    const t = ticks(min, max)
    expect(t.length).toBeGreaterThan(1)
    expect(t[0]).toBeLessThanOrEqual(min)
    expect(t.at(-1)).toBeGreaterThanOrEqual(max)
  }
  const at = (date: string) => ({ date, value: 1 })
  expect(segments([at('2024-05-31'), at('2024-08-31'), at('2025-08-31')]).map((s) => s.length)).toEqual([2, 1])
})

describe.each(Object.keys(LEAGUES))('%s', (code) => {
  const league = readLeague(code)
  it('puan durumu oynanmış maçlarla aynıdır', () => {
    const all = recentForm(league, 99)
    for (const t of league.teams) {
      const matches = all.get(t.id)!
      const count = (result: string) => matches.filter((m) => m.result === result).length
      const goals = (side: number) => matches.reduce((sum, m) => sum + Number(m.score.split('-')[side]), 0)
      expect({ played: matches.length, won: count('G'), drawn: count('B'), lost: count('M'), goals_for: goals(0), goals_against: goals(1) })
        .toEqual({ played: t.played, won: t.won, drawn: t.drawn, lost: t.lost, goals_for: t.goals_for, goals_against: t.goals_against })
      expect(t.goal_difference).toBe(t.goals_for - t.goals_against)
      expect(recentForm(league).get(t.id)).toEqual(matches.slice(-5))
    }
  })
  it('her hafta bütün takımlar vardır, son haftanın özeti puan durumuyla aynıdır', () => {
    const { rounds, current_round, season } = readWeekly(code)
    expect(league.currentRound).toBe(current_round)
    expect(rounds.at(-1)!.round).toBe(current_round)
    const form = recentForm(league)
    for (const t of rounds.at(-1)!.teams) {
      const { played, points, position, title_prob } = league.teams.find((x) => x.id === t.team_id)!
      expect(t).toMatchObject({ played, points, position, title_prob, form: form.get(t.team_id)!.map((m) => m.result).join('') })
    }
    const last = Math.max(...league.fixtures.map((f) => f.round))
    for (let week = 1; week <= last; week++) {
      const matches = roundMatches(league, week)
      const teams = matches.flatMap(({ match }) => [match.home.id, match.away.id])
      expect(new Set(teams).size).toBe(teams.length)
      expect(teams.length).toBe(league.teams.length)
      expect(matches.every(({ match, forecast }) => (match.fixture.status === 'SCHEDULED') === (forecast !== null))).toBe(true)
    }
    for (const lists of [season, ...rounds.map((r) => r.players)]) {
      const sorted = (values: (number | null)[], sign: number) =>
        expect(values).toEqual([...values].filter((x) => x! * sign > 0).sort((a, b) => sign * (b! - a!)))
      sorted(lists.elo_up.map((p) => p.elo_delta), 1)
      sorted(lists.elo_down.map((p) => p.elo_delta), -1)
      sorted(lists.value_up.map((p) => p.value_delta), 1)
      sorted(lists.value_down.map((p) => p.value_delta), -1)
      expect(Object.values(lists).flat().every((p) => index.byId.has(p.id) && index.byId.has(p.team_id))).toBe(true)
    }
  })
  it('en yüksek Elo ligde birinci', () => {
    const top = league.players.reduce((a, b) => (b.player_elo > a.player_elo ? b : a))
    expect(playerRanks(top, league.players)).toMatchObject({ league: { place: 1 }, position: { place: 1 } })
  })
})

it('kıyaslamada yüksek olan işaretlenir, yaş kıyaslanmaz', () => {
  const [a, b] = [...readLeague('ENG-1').players].sort((x, y) => y.player_elo - x.player_elo).filter((_, i) => i === 0 || i === 300)
  const rows = compareRows(a!, b!)
  expect(rows.find((r) => r.label === 'Güç İndeksi')!.better).toBe(0)
  expect(compareRows(b!, a!).find((r) => r.label === 'Güç İndeksi')!.better).toBe(1)
  expect(rows.find((r) => r.label === 'Yaş')!.better).toBeNull()
  expect(compareRows(a!, a!).every((r) => r.better === null)).toBe(true)
})

it('sezon satırları lig ve UEFA toplamını gösterir', () => {
  const players = readLeague('TUR-1').players
  for (const { season_stats: s } of players) {
    for (const key of ['matches', 'minutes', 'goals', 'assists'] as const) {
      expect(s[key]).toBe(s.by_competition.league[key] + s.by_competition.uefa[key])
    }
  }
  const scorer = players.reduce((a, b) => (b.season_stats.goals > a.season_stats.goals ? b : a))
  const unused = players.find((p) => p.season_stats.matches === 0)!
  const rows = seasonRows(scorer, unused)
  expect(rows.map((r) => r.label)).toEqual(['Maç', 'Dakika', 'Gol', 'Asist', 'G+A / 90'])
  expect(rows[2]).toMatchObject({ text: [String(scorer.season_stats.goals), '0'], better: 0 })
  expect(rows[4]).toMatchObject({ better: null })
})

it('senaryo başlığı oyuncuları ve takımı söyler', () => {
  const [a, b, c, d] = entries.filter((e) => e.type === 'player')
  const out = (...list: typeof entries) => ({ removedPlayerIds: list.map((e) => e.id), transferredPlayers: [] })
  expect(scenarioTitle(out(a!), index)).toBe(`${a!.name} olmasaydı`)
  expect(scenarioTitle(out(a!, b!, c!), index)).toBe(`${a!.name}, ${b!.name} ve ${c!.name} olmasaydı`)
  expect(scenarioTitle(out(a!, b!, c!, d!), index)).toBe('Kadrolar değişseydi')
  const transferredPlayers = [a!, b!].map((e) => ({ playerId: e.id, toTeamId: 'galatasaray' }))
  expect(scenarioTitle({ removedPlayerIds: [], transferredPlayers }, index)).toBe('Galatasaray kadrosuna 2 transfer')
  expect(scenarioTitle({ removedPlayerIds: [c!.id], transferredPlayers }, index)).toBe('Kadrolar değişseydi')
})

it('en çok etkilenen takımlar en büyük farklarına göre sıralanır, değişmeyen girmez', () => {
  const none = { expected_points: 0, title_prob: 0, top4_prob: 0, relegation_prob: 0 }
  const deltas = [{ expected_points: 0.5 }, { expected_points: -3 }, { expected_points: 0.01 }, { title_prob: 0.07 },
    {}, { relegation_prob: -0.02 }, { top4_prob: 0.01 }, { expected_points: 0.3 }]
  const rows = deltas.map((delta, i) => ({ teamId: String(i), baseline: none, scenario: none, delta: { ...none, ...delta } }))
  expect(mostAffected(rows, LEAGUE_OUTCOMES).map((t) => t.teamId)).toEqual(['3', '1', '5', '6', '0'])
})

describe('keşif filtreleri', () => {
  const { players, teams } = joinRows(index, readExplore())
  const name = (id: string) => index.byId.get(id)!.name
  const find = (q: string, league = '') => filterPlayers(players, league, readFilters(new URLSearchParams(q)), name)
  const findTeams = (q: string, league = '') => filterTeams(teams, league, readFilters(new URLSearchParams(q)))

  it('arama dosyasındaki herkes listededir', () => {
    expect(players.length + teams.length).toBe(entries.length)
    expect(find('')).toHaveLength(players.length)
  })
  it('filtreler birlikte uygulanır', () => {
    const list = find('pos=ST&age=u23&value=5-20&nat=France', 'FRA-1')
    expect(list.length).toBeGreaterThan(0)
    for (const p of list) {
      expect([p.position, ...p.secondary_positions]).toContain('ST')
      expect(p.age).toBeLessThanOrEqual(23)
      expect(p.market_value_eur >= 5e6 && p.market_value_eur < 20e6).toBe(true)
      expect([p.nationality, p.league]).toEqual(['France', 'FRA-1'])
    }
  })
  it('yaş aralıkları herkesi tam kapsar', () => {
    const known = players.filter((p) => p.age !== null).length
    expect(find('age=u23').length + find('age=24-29').length + find('age=30').length).toBe(known)
    expect(find('age=u21').every((p) => p.age! <= 21)).toBe(true)
  })
  it('sıralama büyükten küçüğedir; az oynayan G+A/90 listesinin başına geçmez', () => {
    const impact = find('sort=impact').map((p) => p.impact_elo)
    expect(impact).toEqual([...impact].sort((a, b) => b - a))
    expect(find('sort=ga').slice(0, 100).every((p) => p.minutes >= MIN_MINUTES)).toBe(true)
    expect(find('sort=toString')[0]!.id).toBe(find('')[0]!.id)
  })
  it('her ölçüt iki yöne de sıralanır, verisi olmayan hep sondadır', () => {
    for (const key of Object.keys(PLAYER_SORTS) as PlayerSort[]) for (const dir of ['asc', 'desc']) {
      const values = find(`sort=${key}&dir=${dir}`).map(PLAYER_SORTS[key].of)
      const known = values.filter((v) => v !== null)
      expect(known.length).toBeGreaterThan(0)
      expect(values.slice(0, known.length)).toEqual([...known].sort((a, b) => (dir === 'asc' ? a - b : b - a)))
    }
    // Yön yazılmamışsa yaşta en genç, ötekilerde en yüksek başta
    expect(find('sort=age')[0]!.id).toBe(find('sort=age&dir=asc')[0]!.id)
    expect(find('sort=power')[0]!.id).toBe(find('sort=power&dir=desc')[0]!.id)
  })
  it('gol + asist toplamı lig dosyasındaki toplamla aynıdır', () => {
    const totals = new Map(players.map((p) => [p.id, goalsAssists(p)]))
    for (const league of Object.keys(LEAGUES)) for (const p of readLeague(league).players) {
      expect(totals.get(p.id), p.name).toBe(p.season_stats.goals + p.season_stats.assists)
    }
  })
  it('Top 10 kartına en çok on oyuncu girer, form kartına yalnızca o yönde değişenler', () => {
    const top = (q: string, league = '') => topPlayers(find(q, league), readFilters(new URLSearchParams(q)))
    expect(top('sort=impact', 'TUR-1').map((p) => p.id)).toEqual(find('sort=impact', 'TUR-1').slice(0, 10).map((p) => p.id))
    expect(top('sort=form').every((p) => p.elo_delta_7d! <= MAX_FORM)).toBe(true)
    expect(top('sort=form').every((p) => p.elo_delta_7d! > 0)).toBe(true)
    expect(top('sort=form&dir=asc').every((p) => p.elo_delta_7d! < 0)).toBe(true)
    expect(top('sort=total&pos=GK').every((p) => goalsAssists(p) > 0)).toBe(true)
  })
  it('kart başlığı filtrelerden iki dilde oluşur', () => {
    const title = (q: string, league = '') => topTitle(league, readFilters(new URLSearchParams(q))).title
    const all = () => [title('sort=impact', 'TUR-1'), title('age=u23&pos=CB'), title('sort=power', 'ENG-1'), title('sort=age&pos=ST&nat=Germany')]
    try {
      expect(all()).toEqual(['Süper Lig · En Yüksek Etki Puanı', 'U23 · En Değerli Stoperler', 'Premier League · En Yüksek Güç İndeksi', 'Almanya · En Genç Santrforlar'])
      setMessages('en')
      expect(all()).toEqual(['Süper Lig · Highest Impact Score', 'U23 · Most Valuable Centre-Backs', 'Premier League · Highest Power Index', 'Germany · Youngest Strikers'])
    } finally {
      setMessages('tr')
    }
  })
  it('oyuncu takım adıyla da bulunur', () => {
    expect(find('q=galatasaray').every((p) => p.team === 'galatasaray')).toBe(true)
  })
  it('mevki seçilince takımlar o mevkinin skoruna göre sıralanır', () => {
    const scores = findTeams('pos=ST').map((t) => t.positions.ST!)
    expect(scores).toEqual([...scores].sort((a, b) => b - a))
    expect(findTeams('pos=ST&sort=value')[0]!.id).toBe(findTeams('sort=value')[0]!.id)
    expect(findTeams('nat=Türkiye', 'ENG-1').every((t) => t.nations.get('Türkiye')! > 0)).toBe(true)
  })
  it('takımlar her ölçüte göre iki yöne de sıralanır', () => {
    for (const key of Object.keys(TEAM_SORTS) as (keyof typeof TEAM_SORTS)[]) for (const dir of ['asc', 'desc']) {
      const values = findTeams(`sort=${key}&dir=${dir}`).map(TEAM_SORTS[key].of)
      const known = values.filter((v) => v !== null)
      expect(known.length).toBeGreaterThan(0)
      expect(values.slice(0, known.length)).toEqual([...known].sort((a, b) => (dir === 'asc' ? a - b : b - a)))
    }
    expect(findTeams('sort=age')[0]!.id).toBe(findTeams('sort=age&dir=asc')[0]!.id)
  })
  it('UEFA durumu ve Güç İndeksi aralığı takımları süzer', () => {
    const cups = teamCups(readTournaments())
    const inCup = (q: string) => filterTeams(teams, '', readFilters(new URLSearchParams(q)), cups)
    const each = ['UCL', 'UEL', 'UECL'].map((c) => inCup(`cup=${c}`))
    for (const list of each) expect(list.length).toBeGreaterThan(0)
    expect(each.flat()).toHaveLength(inCup('cup=any').length)
    expect(inCup('cup=any').length + inCup('cup=none').length).toBe(teams.length)
    const middle = findTeams('pmin=1500&pmax=1600')
    expect(middle.length).toBeGreaterThan(0)
    expect(middle.every((t) => Math.round(t.elo) >= 1500 && Math.round(t.elo) <= 1600)).toBe(true)
  })
  it('takım kartının başlığı filtrelerden iki dilde oluşur, form kartına yalnızca o yönde değişenler girer', () => {
    const title = (q: string, league = '') => topTeamTitle(league, readFilters(new URLSearchParams(q))).title
    const all = () => [title('sort=att'), title('sort=age', 'TUR-1'), title('cup=UCL&sort=value'), title('pos=CB', 'ENG-1')]
    try {
      expect(all()).toEqual(['Avrupa · En Güçlü Hücum Hatları', 'Süper Lig · En Genç Kadrolar', 'Şampiyonlar Ligi · En Değerli Kadrolar', 'Premier League · Mevkisinde En Güçlü Takımlar: Stoper'])
      setMessages('en')
      expect(all()).toEqual(['Europe · Strongest Attacks', 'Süper Lig · Youngest Squads', 'Champions League · Most Valuable Squads', 'Premier League · Strongest Teams by Position: Centre-back'])
    } finally {
      setMessages('tr')
    }
    const fallers = topTeams(findTeams('sort=form&dir=asc'), readFilters(new URLSearchParams('sort=form&dir=asc')))
    expect(fallers.length).toBeLessThanOrEqual(10)
    expect(fallers.every((t) => t.elo_delta_7d! < 0)).toBe(true)
  })
  it('milli kadrodaki oyuncunun uyruğu o takımdır, ülke adları Türkçedir', () => {
    const nation = new Map(players.map((p) => [p.id, p.nationality]))
    for (const t of readNationalTeams()) for (const p of t.squad) expect(nation.get(p.id)).toBe(t.name)
    expect(countryName('Türkiye')).toBe('Türkiye')
    expect(countryName('Ivory Coast')).toBe('Fildişi Sahili')
  })
})

describe('mevki gücü gösterimi', () => {
  it('renk ekranda yazan tam sayıya göre seçilir', () => {
    expect([tone(79.4)!.name, tone(79.6)!.name, tone(0)!.name, tone(100)!.name]).toEqual(['strong', 'elite', 'weak', 'elite'])
    expect(tone(null)).toBeNull()
    expect(scoreChange(62.6, 54.4)).toBe(-9)
    expect(scoreChange(null, 50)).toBe(0)
  })
  it('güçlü ve zayıf halkalar kullanılan mevkilerdendir, eksik kadroda gösterilmez', () => {
    for (const t of readLeague('TUR-1').teams) {
      const { strong, weak } = links(t.positional_strength)
      const score = (p: (typeof strong)[number]) => t.positional_strength.positions[p]
      expect([...strong, ...weak].every((p) => score(p).slots > 0)).toBe(true)
      expect(Math.min(...strong.map((p) => score(p).score!))).toBeGreaterThanOrEqual(Math.max(...weak.map((p) => score(p).score!)))
    }
    const jamaica = readNationalTeams().find((t) => t.squad.length < 5)!
    expect(links(jamaica.positional_strength)).toEqual({ strong: [], weak: [] })
  })
  it('kadro verisi olmayan UEFA takımlarının mevki skoru da yoktur', () => {
    for (const t of readTournaments().flatMap((x) => x.teams)) expect(t.positional_strength === null).toBe(t.league === null)
  })
})
