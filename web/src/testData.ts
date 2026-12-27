import { readFileSync } from 'node:fs'
import { toLeague } from './data'
import type { Explore, IndexEntry, LeagueFile, MatchPlayers, NationalTeams, SeasonMovers, UefaTournaments, WeeklyFile } from './types'

const read = <T>(name: string): T => JSON.parse(readFileSync(new URL(`../public/data/${name}.json`, import.meta.url), 'utf8'))

export const readLeague = (code: string) => toLeague(read<LeagueFile>(`leagues/${code}`))
export const readIndex = () => read<IndexEntry[]>('search_index')
export const readExplore = () => read<Explore>('explore')
export const readUefa = () => read<UefaTournaments>('uefa_tournaments')
export const readTournaments = () => readUefa().tournaments
export const readMatchPlayers = (code: string) => read<MatchPlayers>(`matches/${code}`).matches
export const readWeekly = (code: string) => read<WeeklyFile>(`weekly/${code}`)
export const readSeasonMovers = () => read<SeasonMovers>('season_movers').players
export const readNationalTeams = () => read<NationalTeams>('national_teams').teams
