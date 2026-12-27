import { msg } from '../i18n'
import { LEAGUE_VIEWS, link, type LeagueView } from '../router'
import { SubTabs } from './ui'

/** Lig sayfasının ve simülatörün ortak sekmeleri. Seçili hafta sekmeler arasında korunur. */
export function LeagueTabs({ code, active, week, simulator }: { code: string; active: LeagueView | 'simulator'; week?: number; simulator: string }) {
  return (
    <SubTabs label={msg.league.view} tabs={[
      ...LEAGUE_VIEWS.map((v) => ({ ...msg.league.tabs[v], href: link.league(code, v, week), active: v === active })),
      { ...msg.league.tabs.simulator, href: simulator, active: active === 'simulator' },
    ]} />
  )
}
