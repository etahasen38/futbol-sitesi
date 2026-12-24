import { useEffect, useState } from 'react'
import { LeagueTable } from './components/LeagueTable'
import { PlayersTable } from './components/PlayersTable'
import { SiteFooter } from './components/SiteFooter'
import { NO_CHANGES, Simulator } from './components/Simulator'
import { LEAGUES } from './leagues'
import type { Modifications } from './sim/engine'
import { useData, type Data } from './useData'

const TABS = {
  // [geniş ekran, telefon]
  lig: ['Lig ve Güç Sıralaması', 'Lig'],
  oyuncular: ['Oyuncu Elo ve Piyasa Değeri', 'Oyuncular'],
  simulator: ['What-If Transfer ve Lig Simülatörü', 'Simülatör'],
}
type Tab = keyof typeof TABS

const tabFromHash = (): Tab => {
  const hash = location.hash.slice(1)
  return hash in TABS ? (hash as Tab) : 'lig'
}

function Site({ data }: { data: Data }) {
  const [league, setLeague] = useState(Object.keys(LEAGUES)[0]!)
  const [tab, setTab] = useState<Tab>(tabFromHash)
  // Senaryo burada durur; sekme değişince kaybolmaz.
  const [mods, setMods] = useState<Modifications>(NO_CHANGES)

  useEffect(() => {
    const sync = () => setTab(tabFromHash())
    addEventListener('hashchange', sync)
    return () => removeEventListener('hashchange', sync)
  }, [])

  const updated = new Date(data.teams[0]!.last_updated)
  return (
    <>
      <header className="border-b border-line bg-panel">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-x-6 gap-y-3 px-4 pt-4 pb-3">
          <h1 className="flex items-center gap-2.5 text-xl font-semibold">
            <svg viewBox="0 0 16 16" aria-hidden="true" className="size-7">
              <rect width="16" height="16" rx="3" className="fill-raised" />
              <path d="M3 12l4-5 3 2 3-5" fill="none" strokeWidth="2" className="stroke-accent" />
            </svg>
            TransferLab
          </h1>
          <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
            <p className="text-xs text-soft">
              Son güncelleme:{' '}
              <time dateTime={data.teams[0]!.last_updated}>
                {updated.toLocaleString('tr-TR', { dateStyle: 'long', timeStyle: 'short' })}
              </time>
            </p>
            <div role="group" aria-label="Lig" className="flex rounded-md border border-line bg-ground p-0.5">
              {Object.entries(LEAGUES).map(([code, l]) => (
                <button key={code} type="button" aria-pressed={code === league} onClick={() => setLeague(code)}
                  className={`cursor-pointer rounded px-3 py-1.5 text-sm ${code === league ? 'bg-accent font-semibold text-ground' : 'text-soft hover:text-ink'}`}>
                  {l.name}
                </button>
              ))}
            </div>
          </div>
        </div>
        <nav aria-label="Bölümler" className="mx-auto flex max-w-7xl gap-6 overflow-x-auto px-4">
          {Object.entries(TABS).map(([key, [label, short]]) => (
            <a key={key} href={`#${key}`} aria-current={key === tab ? 'page' : undefined}
              className={`border-b-2 py-2.5 text-sm whitespace-nowrap ${key === tab ? 'border-accent font-semibold' : 'border-transparent text-soft hover:text-ink'}`}>
              <span className="hidden sm:inline">{label}</span>
              <span className="sm:hidden">{short}</span>
            </a>
          ))}
        </nav>
      </header>
      <main className="mx-auto max-w-7xl px-4 py-6">
        {tab === 'lig' && <LeagueTable teams={data.teams} league={league} />}
        {tab === 'oyuncular' && <PlayersTable key={league} teams={data.teams} players={data.players} league={league} />}
        {tab === 'simulator' && <Simulator data={data} league={league} mods={mods} onMods={setMods} />}
      </main>
      <SiteFooter />
    </>
  )
}

export default function App() {
  const { data, error } = useData()
  if (error) return <p role="alert" className="p-8 text-center text-down">{error}. Önce pipeline/run_pipeline.py çalıştırılmalı.</p>
  if (!data) return <p className="p-8 text-center text-soft">Veriler yükleniyor…</p>
  return <Site data={data} />
}
