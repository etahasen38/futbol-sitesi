import { useEffect, useRef } from 'react'
import { SearchBox } from './components/SearchBox'
import { SiteFooter } from './components/SiteFooter'
import { field, Notice, tapLink } from './components/ui'
import { useMeta, type Index } from './data'
import { LANGUAGES, msg, useLang, type Lang } from './i18n'
import { DEFAULT_LEAGUE } from './leagues'
import { BuilderPage } from './pages/BuilderPage'
import { ComparePage } from './pages/ComparePage'
import { ExplorePage } from './pages/ExplorePage'
import { LeaguePage } from './pages/LeaguePage'
import { MatchPage } from './pages/MatchPage'
import { MatchSimulatorPage } from './pages/MatchSimulatorPage'
import { NationalTeamPage, NationalTeamsPage } from './pages/NationalPages'
import { PlayerPage } from './pages/PlayerPage'
import { SimulatorPage } from './pages/SimulatorPage'
import { TeamPage } from './pages/TeamPage'
import { UefaPage } from './pages/UefaPage'
import { matchCompetition } from './matchPredictor'
import { go, link, readReplay, readScenario, useRoute, type Page, type Route } from './router'
import { applyMeta, entryMeta, routeMeta } from './seo'
import { CUP_IDS, type CupId, type LeagueInfo } from './types'

const BY_LEAGUE: Page[] = ['league', 'simulator']

function Content({ route, index, simulator }: { route: Route; index: Index; simulator: string }) {
  const { page, id, query } = route
  switch (page) {
    case 'league': return <LeaguePage code={id} query={query} index={index} simulator={simulator} />
    case 'players':
    case 'teams': return <ExplorePage view={page} league={id} query={query} index={index} />
    case 'uefa': return <UefaPage cup={id as CupId} query={query} index={index} />
    case 'national-teams': return <NationalTeamsPage query={query} />
    case 'national-team': return <NationalTeamPage id={id} index={index} />
    case 'player': return <PlayerPage id={id} index={index} />
    case 'team': return <TeamPage id={id} query={query} index={index} />
    case 'match': return <MatchPage key={id} id={id} query={query} index={index} />
    case 'compare': return <ComparePage query={query} index={index} />
    case 'simulator': return <SimulatorPage code={id} query={query} index={index} />
    case 'match-simulator': return <MatchSimulatorPage query={query} index={index} />
    case 'builder': return <BuilderPage query={query} index={index} />
    case 'missing': return <Notice>{msg.site.notFoundText} <a href={link.league(DEFAULT_LEAGUE)} className={`text-accent ${tapLink}`}>{msg.site.home}</a></Notice>
  }
}

/** Ligler ve Avrupa kupaları. Dar ekranda tek liste, geniş ekranda iki satır düğme. */
function CompetitionPicker({ leagues, route }: { leagues: LeagueInfo[]; route: Route }) {
  const { page, id, query } = route
  // Simülatördeyken senaryo da taşınır.
  const mods = readScenario(query)
  const whatIf = page === 'simulator' || query.get('view') === 'whatif'
  const groups = [
    { name: msg.nav.leagues, items: leagues.map((l) => ({ id: l.id, name: l.name, href: whatIf ? link.simulator(l.id, mods, undefined, readReplay(query)) : link.league(l.id) })) },
    { name: msg.nav.cups, items: CUP_IDS.map((c) => ({ id: c as string, name: `${msg.cups[c]} (${c})`, href: whatIf ? link.uefa(c, 'whatif', mods) : link.uefa(c) })) },
  ]
  return (
    <nav aria-label={msg.nav.competition} className="mb-6">
      <select aria-label={msg.nav.competition} value={id} className={`${field} w-full font-semibold md:hidden`}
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

const ICONS = {
  leagues: 'M4 20V10M10 20V4M16 20v-8M21 20H3',
  uefa: 'M7 4h10v5a5 5 0 0 1-10 0zM7 6H3.5c0 3 1.5 5 3.8 5M17 6h3.5c0 3-1.5 5-3.8 5M12 14v4M8 20.5h8',
  national: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM3 12h18M12 3c5 5.5 5 12.5 0 18M12 3c-5 5.5-5 12.5 0 18',
  compare: 'M8 4v16M4 8l4-4 4 4M16 20V4M12 16l4 4 4-4',
  search: 'M10.5 17a6.5 6.5 0 1 0 0-13 6.5 6.5 0 0 0 0 13zM15.5 15.5 21 21',
}

/** Telefonda üst menünün yerini alan, başparmakla erişilen alt sekme çubuğu */
function TabBar({ page, league, cup }: { page: Page; league: string; cup: string }) {
  const tabs: [keyof typeof ICONS, string, string, Page[]][] = [
    ['leagues', msg.nav.leagues, league, ['league', 'team', 'simulator', 'match-simulator', 'builder']],
    ['uefa', msg.nav.uefa, cup, ['uefa']],
    ['national', msg.nav.nationalShort, link.nationalTeams(), ['national-teams', 'national-team']],
    ['compare', msg.nav.compare, link.compare(), ['compare']],
    ['search', msg.nav.search, link.list('players'), ['players', 'teams', 'player']],
  ]
  return (
    <nav aria-label={msg.nav.pages} className="fixed inset-x-0 bottom-0 z-20 flex h-(--tabbar) border-t border-line bg-panel pb-[env(safe-area-inset-bottom)] md:hidden">
      {tabs.map(([icon, label, href, pages]) => {
        const active = pages.includes(page)
        return (
          <a key={icon} href={href} aria-current={active ? 'page' : undefined}
            className={`flex min-w-0 flex-1 flex-col items-center justify-center gap-0.5 text-[0.6875rem] ${active ? 'font-semibold text-accent' : 'text-soft'}`}>
            <svg viewBox="0 0 24 24" aria-hidden="true" className="size-6 fill-none stroke-current" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round"><path d={ICONS[icon]} /></svg>
            <span className="max-w-full truncate px-0.5">{label}</span>
          </a>
        )
      })}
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
  const scenario = useRef({ league: '', href: '' })
  const { lang, setLang } = useLang()
  // Maç sayfası, maçın yarışmasının sekmesinde görünür.
  const match = page === 'match' ? matchCompetition(id) : null
  const section: Page = match ? (match.cup ? 'uefa' : 'league') : page
  if (section === 'uefa') cup.current = (match?.code ?? id) as CupId
  league.current = (match && !match.cup ? match.code : BY_LEAGUE.includes(page) ? id : data?.index.byId.get(id)?.league) ?? league.current
  if (page === 'simulator') scenario.current = { league: id, href: link.simulator(id, readScenario(route.query), undefined, readReplay(route.query)) }
  const simulator = scenario.current.league === league.current ? scenario.current.href : link.simulator(league.current)

  useEffect(() => {
    // Maç, milli takım ve on lig dışındaki takımın sayfası başlığını kendi verisinden yazar.
    const entry = data?.index.byId.get(id)
    if (entry?.type === page) applyMeta(entryMeta(entry, data!.index))
    else if (page === 'player' ? data : !['match', 'national-team', 'team'].includes(page)) {
      applyMeta(location.pathname === '/' ? { ...routeMeta(route), path: '/' } : routeMeta(route))
    }
  }, [route, data, lang])
  useEffect(() => { scrollTo(0, 0) }, [page, id])
  useEffect(() => {
    const focusSearch = (e: KeyboardEvent) => {
      if (e.key !== '/' || (e.target as HTMLElement).closest('input, select, textarea')) return
      e.preventDefault()
      document.getElementById('search')?.focus()
    }
    addEventListener('keydown', focusSearch)
    return () => removeEventListener('keydown', focusSearch)
  }, [])

  const tabs: [string, string, Page[]][] = [
    [msg.nav.leagues, link.league(league.current), ['league', 'team']],
    [msg.nav.uefa, link.uefa(cup.current), ['uefa']],
    [msg.nav.national, link.nationalTeams(), ['national-teams', 'national-team']],
    [msg.nav.explore, link.list('players'), ['players', 'teams', 'player']],
    [msg.nav.compare, link.compare(), ['compare']],
    [msg.nav.simulator, simulator, ['simulator']],
    [msg.nav.matchSimulator, link.matchSimulator(), ['match-simulator']],
    [msg.nav.builder, link.builder(), ['builder']],
  ]

  return (
    <div className="flex min-h-screen flex-col pb-(--tabbar)">
      <header className="sticky top-0 z-20 border-b border-line bg-ground/95 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-x-3 px-4 pt-[env(safe-area-inset-top)] max-md:min-h-14 md:min-h-16">
          <a href={link.league(DEFAULT_LEAGUE)} className="flex items-center gap-2 text-lg font-semibold max-md:min-h-11">
            <svg viewBox="0 0 16 16" aria-hidden="true" className="size-6">
              <rect width="16" height="16" rx="3" className="fill-raised" />
              <path d="M3 12l4-5 3 2 3-5" fill="none" strokeWidth="2" className="stroke-accent" />
            </svg>
            TransferLab
          </a>
          <nav aria-label={msg.nav.pages} className="flex flex-1 self-stretch max-md:hidden">
            {tabs.map(([label, href, pages]) => (
              <a key={label} href={href} aria-current={pages.includes(section) ? 'page' : undefined}
                className={`flex items-center border-b-2 px-1 text-[0.8125rem] whitespace-nowrap lg:px-2.5 lg:text-sm ${pages.includes(section) ? 'border-accent font-semibold' : 'border-transparent text-soft hover:text-ink'}`}>
                {label}
              </a>
            ))}
          </nav>
          <div className="w-56 max-lg:hidden">
            {data && <SearchBox id="search" index={data.index} label={msg.search.label} placeholder={msg.search.label}
              onPick={(e) => go(e.type === 'team' ? link.team(e.id) : link.player(e.id))} />}
          </div>
          <div role="group" aria-label={msg.site.language} className="flex rounded-md border border-line p-0.5 text-xs font-semibold">
            {(Object.keys(LANGUAGES) as Lang[]).map((l) => (
              <button key={l} type="button" lang={l} aria-pressed={l === lang} onClick={() => setLang(l)}
                className={`cursor-pointer rounded px-2 py-1.5 max-md:min-h-11 max-md:min-w-11 ${l === lang ? 'bg-raised text-ink' : 'text-soft hover:text-ink'}`}>{l.toUpperCase()}</button>
            ))}
          </div>
        </div>
      </header>
      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6">
        {data && (BY_LEAGUE.includes(page) || page === 'uefa') && <CompetitionPicker leagues={data.meta.leagues} route={route} />}
        {/* Dil değişince içerik yeniden kurulur; bellekteki metinler de yeni dile geçer. */}
        {data ? <Content key={lang} route={route} index={data.index} simulator={simulator} /> : <Notice error={error}>{msg.site.loading}</Notice>}
      </main>
      <SiteFooter lastUpdated={data?.meta.last_updated} />
      <TabBar page={section} league={link.league(league.current)} cup={link.uefa(cup.current)} />
    </div>
  )
}
