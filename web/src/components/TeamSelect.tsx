import { useMemo } from 'react'
import type { Index } from '../data'
import { collator } from '../format'
import { LEAGUES, leagueName } from '../leagues'
import type { IndexEntry } from '../types'
import { field } from './ui'

interface TeamGroup {
  code: string
  teams: IndexEntry[]
}

/** On ligin takımları, lig lig ve ada göre sıralı */
export const useTeamGroups = (index: Index): TeamGroup[] => useMemo(() => Object.keys(LEAGUES).map((code) => ({
  code, teams: index.entries.filter((e) => e.type === 'team' && e.league === code).sort((a, b) => collator.compare(a.name, b.name)),
})), [index])

export function TeamSelect({ label, value, groups, onChange }: { label: string; value: string; groups: TeamGroup[]; onChange: (id: string) => void }) {
  return (
    <label className="min-w-0 flex-1 text-xs text-soft">
      {label}
      <select value={value} onChange={(e) => onChange(e.target.value)} className={`${field} mt-1 w-full font-semibold`}>
        {groups.map((g) => (
          <optgroup key={g.code} label={leagueName(g.code)}>{g.teams.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</optgroup>
        ))}
      </select>
    </label>
  )
}
