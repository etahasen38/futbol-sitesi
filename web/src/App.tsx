import { useEffect, useRef } from 'react'
import { SearchBox } from './components/SearchBox'
import { SiteFooter } from './components/SiteFooter'
import { field, Notice } from './components/ui'
import { useMeta, type Index } from './data'
import { CUP_NAMES, DEFAULT_LEAGUE, leagueName } from './leagues'
import { ComparePage } from './pages/ComparePage'
import { ExplorePage } from './pages/ExplorePage'
import { LeaguePage } from './pages/LeaguePage'
import { NationalTeamPage, NationalTeamsPage } from './pages/NationalPages'
import { PlayerPage } from './pages/PlayerPage'
import { SimulatorPage } from './pages/SimulatorPage'
import { TeamPage } from './pages/TeamPage'
import { UefaPage } from './pages/UefaPage'
import { go, link, readScenario, useRoute, type Page, type Route } from './router'
import { CUP_IDS, type CupId, type LeagueInfo } from './types'

const SITE = 'TransferLab'
const BY_LEAGUE: Page[] = ['league', 'simulator']

function pageTitle({ page, id }: Route, index?: Index): string {
  const name = index?.byId.get(id)?.name
  switch (page) {
    case 'league': return `${leagueName(id)} puan durumu ve güç tablosu`
    case 'players': return id ? `${leagueName(id)} oyuncuları` : 'Oyuncular'
    case 'teams': return id ? `${leagueName(id)} takımları` : 'Takımlar'
    case 'uefa': return CUP_NAMES[id as CupId]
    case 'national-teams': return 'Milli Takım Güç Sıralaması'
    case 'national-team': return 'Milli takım profili'
    case 'compare': return 'Oyuncu kıyaslama'
    case 'simulator': return `${leagueName(id)} What-If simülatörü`
    case 'missing': return 'Sayfa bulunamadı'
    default: return name ?? 'Futbol Güç İndeksi'
  }
}

function Content({ route, index }: { route: Route; index: Index }) {
  const { page, id, query } = route
  switch (page) {
    case 'league': return <LeaguePage code={id} />
    case 'players':
    case 'teams': return <ExplorePage view={page} league={id} query={query} index={index} />
    case 'uefa': return <UefaPage cup={id as CupId} query={query} index={index} />
    case 'national-teams': return <NationalTeamsPage query={query} />
    case 'national-team': return <NationalTeamPage id={id} index={index} />
    case 'player': return <PlayerPage id={id} index={index} />
    case 'team': return <TeamPage id={id} index={index} />
    case 'compare': return <ComparePage query={query} index={index} />
    case 'simulator': return <SimulatorPage code={id} query={query} index={index} />
    case 'missing': return <Notice>Bu sayfa yok. <a href={link.league(DEFAULT_LEAGUE)} className="text-accent underline">Ana sayfaya dön</a></Notice>
  }
}

/** Ligler ve Avrupa kupaları. Dar ekranda tek liste, geniş ekranda iki satır düğme. */
function CompetitionPicker({ leagues, route }: { leagues: LeagueInfo[]; route: Route }) {
  const { page, id, query } = route
  // Simülatördeyken senaryo da taşınır.
  const mods = readScenario(query)
  const whatIf = page === 'simulator' || query.get('view') === 'whatif'
  const groups = [
    { name: 'Ligler', items: leagues.map((l) => ({ id: l.id, name: l.name, href: whatIf ? link.simulator(l.id, mods) : link.league(l.id) })) },
    { name: 'Avrupa Kupaları', items: CUP_IDS.map((c) => ({ id: c as string, name: `${CUP_NAMES[c]} (${c})`, href: whatIf ? link.uefa(c, 'whatif', mods) : link.uefa(c) })) },
  ]
  return (
    <nav aria-label="Lig ya da kupa seç" className="mb-6">
      <select aria-label="Lig ya da kupa" value={id} className={`${field} w-full font-semibold md:hidden`}
        onChange={(e) => go(groups.flatMap((g) => g.items).find((x) => x.id === e.target.value)!.href)}>
        {groups.map((g) => (
          <optgroup key={g.name} label={g.name}>{g.items.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</optgroup>
        ))}
      </select>
      <div className="space-y-2 max-md:hidden">
        {groups.map((g) => (
          <div key={g.name} className="flex items-baseline gap-3">
            <span className="w-24 shrink-0 text-xs text-soft">{g.name}</span>
            <ul className="flex flex-wrap gap-1">
              {g.items.map((x) => (
                <li key={x.id}>
                  <a href={x.href} aria-current={x.id === id ? 'page' : undefined}
                    className={`block rounded-full border px-2.5 py-1 text-sm whitespace-nowrap ${x.id === id ? 'border-accent bg-accent/15 font-semibold' : 'border-line text-soft hover:bg-raised hover:text-ink'}`}>
                    {x.name}
                  </a>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
    </nav>
  )
}

export default function App() {
  const route = useRoute()
  const { data, error } = useMeta()
  const { page, id } = route

  // Menü, son bakılan ligde ve kurulan senaryoda kalır.
  const league = useRef(DEFAULT_LEAGUE)
  const cup = useRef<CupId>('UCL')
  const scenario = useRef('')
  if (page === 'uefa') cup.current = id as CupId
  league.current = (BY_LEAGUE.includes(page) ? id : data?.index.byId.get(id)?.league) ?? league.current
  if (page === 'simulator') scenario.current = link.simulator(id, readScenario(route.query))

  useEffect(() => { document.title = `${pageTitle(route, data?.index)} | ${SITE}` }, [route, data])
  useEffect(() => { scrollTo(0, 0) }, [page, id])
  useEffect(() => {
    const focusSearch = (e: KeyboardEvent) => {
      if (e.key !== '/' || (e.target as HTMLElement).closest('input, select, textarea')) return
      e.preventDefault()
      document.getElementById('arama')?.focus()
    }
    addEventListener('keydown', focusSearch)
    return () => removeEventListener('keydown', focusSearch)
  }, [])

  const tabs: [string, string, Page[]][] = [
    ['Ligler', link.league(league.current), ['league', 'team']],
    ['UEFA', link.uefa(cup.current), ['uefa']],
    ['Milli Takımlar', link.nationalTeams(), ['national-teams', 'national-team']],
    ['Keşfet', link.list('players'), ['players', 'teams', 'player']],
    ['Kıyasla', link.compare(), ['compare']],
    ['Simülatör', scenario.current || link.simulator(league.current), ['simulator']],
  ]

  return (
    <div className="flex min-h-screen flex-col">
      <header className="sticky top-0 z-20 border-b border-line bg-ground/95 backdrop-blur">
        <div className="mx-auto grid max-w-6xl grid-cols-[auto_minmax(0,1fr)] items-center gap-x-4 gap-y-2 px-4 pt-3 md:grid-cols-[auto_minmax(0,1fr)_16rem] md:py-3">
          <a href={link.league(DEFAULT_LEAGUE)} className="flex items-center gap-2 text-lg font-semibold">
            <svg viewBox="0 0 16 16" aria-hidden="true" className="size-6">
              <rect width="16" height="16" rx="3" className="fill-raised" />
              <path d="M3 12l4-5 3 2 3-5" fill="none" strokeWidth="2" className="stroke-accent" />
            </svg>
            {SITE}
          </a>
          <div className="md:order-last">
            {data
              ? <SearchBox id="arama" index={data.index} label="Takım ya da oyuncu ara" placeholder="Takım ya da oyuncu ara"
                onPick={(e) => go(e.type === 'team' ? link.team(e.id) : link.player(e.id))} />
              : <div className="h-9.5" />}
          </div>
          <nav aria-label="Sayfalar" className="col-span-2 -mx-4 flex overflow-x-auto px-2.5 md:col-span-1 md:mx-0 md:px-0">
            {tabs.map(([label, href, pages]) => (
              <a key={label} href={href} aria-current={pages.includes(page) ? 'page' : undefined}
                className={`border-b-2 px-1.5 py-2 text-[0.8125rem] whitespace-nowrap sm:px-2.5 sm:text-sm ${pages.includes(page) ? 'border-accent font-semibold' : 'border-transparent text-soft hover:text-ink'}`}>
                {label}
              </a>
            ))}
          </nav>
        </div>
      </header>
      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6">
        {data && (BY_LEAGUE.includes(page) || page === 'uefa') && <CompetitionPicker leagues={data.meta.leagues} route={route} />}
        {data ? <Content route={route} index={data.index} /> : <Notice error={error}>Yükleniyor…</Notice>}
      </main>
      <SiteFooter lastUpdated={data?.meta.last_updated} />
    </div>
  )
}
