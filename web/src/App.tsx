import { useEffect, useRef } from 'react'
import { SearchBox } from './components/SearchBox'
import { SiteFooter } from './components/SiteFooter'
import { Notice } from './components/ui'
import { useMeta, type Index } from './data'
import { DEFAULT_LEAGUE, leagueName } from './leagues'
import { ComparePage } from './pages/ComparePage'
import { LeaguePage } from './pages/LeaguePage'
import { PlayerPage } from './pages/PlayerPage'
import { PlayersPage } from './pages/PlayersPage'
import { SimulatorPage } from './pages/SimulatorPage'
import { TeamPage } from './pages/TeamPage'
import { UefaPage } from './pages/UefaPage'
import { go, link, readScenario, useRoute, type Page, type Route } from './router'
import type { LeagueInfo } from './types'

const SITE = 'TransferLab'
const BY_LEAGUE: Page[] = ['league', 'players', 'simulator']

function pageTitle({ page, id }: Route, index?: Index): string {
  const name = index?.byId.get(id)?.name
  switch (page) {
    case 'league': return `${leagueName(id)} puan durumu ve güç tablosu`
    case 'players': return `${leagueName(id)} oyuncuları`
    case 'uefa': return 'Avrupa sıralaması'
    case 'compare': return 'Oyuncu kıyaslama'
    case 'simulator': return `${leagueName(id)} What-If simülatörü`
    case 'missing': return 'Sayfa bulunamadı'
    default: return name ?? 'Dinamik Futbol Elo'
  }
}

function Content({ route, index }: { route: Route; index: Index }) {
  const { page, id, query } = route
  switch (page) {
    case 'league': return <LeaguePage code={id} />
    case 'players': return <PlayersPage code={id} />
    case 'uefa': return <UefaPage />
    case 'player': return <PlayerPage id={id} index={index} />
    case 'team': return <TeamPage id={id} index={index} />
    case 'compare': return <ComparePage query={query} index={index} />
    case 'simulator': return <SimulatorPage code={id} query={query} index={index} />
    case 'missing': return <Notice>Bu sayfa yok. <a href={link.league(DEFAULT_LEAGUE)} className="text-accent underline">Ana sayfaya dön</a></Notice>
  }
}

function LeaguePicker({ leagues, route }: { leagues: LeagueInfo[]; route: Route }) {
  const { page, id, query } = route
  const nav = useRef<HTMLElement>(null)
  useEffect(() => {
    nav.current?.querySelector('[aria-current]')?.scrollIntoView({ block: 'nearest', inline: 'center' })
  }, [id])
  const pill = 'rounded-full border px-2.5 py-1.5 text-sm whitespace-nowrap'
  return (
    <nav ref={nav} aria-label="Lig seç" className="mb-5 flex gap-1.5 overflow-x-auto pb-1">
      {leagues.map((l) => (
        <a key={l.id} aria-current={page !== 'uefa' && l.id === id ? 'page' : undefined}
          href={page === 'players' ? link.players(l.id) : page === 'simulator' ? link.simulator(l.id, readScenario(query)) : link.league(l.id)}
          className={`${pill} ${page !== 'uefa' && l.id === id ? 'border-accent bg-accent/15 font-semibold' : 'border-line text-soft hover:bg-raised hover:text-ink'}`}>
          {l.name}
        </a>
      ))}
      {page !== 'simulator' && page !== 'players' && (
        <a href={link.uefa()} aria-current={page === 'uefa' ? 'page' : undefined}
          className={`${pill} ${page === 'uefa' ? 'border-accent bg-accent/15 font-semibold' : 'border-line text-soft hover:bg-raised hover:text-ink'}`}>
          UEFA sıralaması
        </a>
      )}
    </nav>
  )
}

export default function App() {
  const route = useRoute()
  const { data, error } = useMeta()
  const { page, id } = route

  // Menü, son bakılan ligde ve kurulan senaryoda kalır.
  const league = useRef(DEFAULT_LEAGUE)
  const scenario = useRef('')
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
    ['Oyuncular', link.players(league.current), ['players', 'player']],
    ['Avrupa', link.uefa(), ['uefa']],
    ['Kıyasla', link.compare(), ['compare']],
    ['Simülatör', scenario.current || link.simulator(league.current), ['simulator']],
  ]

  return (
    <div className="flex min-h-screen flex-col">
      <header className="sticky top-0 z-20 border-b border-line bg-ground/95 backdrop-blur">
        <div className="mx-auto grid max-w-7xl grid-cols-[auto_minmax(0,1fr)] items-center gap-x-6 gap-y-2 px-4 pt-3 md:grid-cols-[auto_minmax(0,1fr)_20rem] md:py-3">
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
          <nav aria-label="Sayfalar" className="col-span-2 -mx-4 flex overflow-x-auto px-4 md:col-span-1 md:mx-0 md:px-0">
            {tabs.map(([label, href, pages]) => (
              <a key={label} href={href} aria-current={pages.includes(page) ? 'page' : undefined}
                className={`border-b-2 px-3 py-2 text-sm whitespace-nowrap ${pages.includes(page) ? 'border-accent font-semibold' : 'border-transparent text-soft hover:text-ink'}`}>
                {label}
              </a>
            ))}
          </nav>
        </div>
      </header>
      <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-5">
        {data && (BY_LEAGUE.includes(page) || page === 'uefa') && <LeaguePicker leagues={data.meta.leagues} route={route} />}
        {data ? <Content route={route} index={data.index} /> : <Notice error={error}>Yükleniyor…</Notice>}
      </main>
      <SiteFooter lastUpdated={data?.meta.last_updated} />
    </div>
  )
}
