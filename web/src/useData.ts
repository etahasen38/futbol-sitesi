import { useEffect, useState } from 'react'
import type { Fixture, Player, Team } from './types'

export interface Data {
  teams: Team[]
  players: Player[]
  fixtures: Fixture[]
}

async function load<T>(name: string): Promise<T> {
  const response = await fetch(`${import.meta.env.BASE_URL}data/${name}.json`)
  if (!response.ok) throw new Error(`${name}.json yüklenemedi (HTTP ${response.status})`)
  return response.json()
}

export function useData() {
  const [data, setData] = useState<Data | null>(null)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => {
    Promise.all([load<Team[]>('teams'), load<Player[]>('players'), load<Fixture[]>('fixtures')])
      .then(([teams, players, fixtures]) => setData({ teams, players, fixtures }))
      .catch((e: unknown) => setError(e instanceof Error ? e.message : String(e)))
  }, [])
  return { data, error }
}
