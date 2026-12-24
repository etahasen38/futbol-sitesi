import { readFileSync } from 'node:fs'
import { toLeague } from './data'
import type { IndexEntry, LeagueFile } from './types'

const read = <T>(name: string): T => JSON.parse(readFileSync(new URL(`../public/data/${name}.json`, import.meta.url), 'utf8'))

export const readLeague = (code: string) => toLeague(read<LeagueFile>(`leagues/${code}`))
export const readIndex = () => read<IndexEntry[]>('search_index')
