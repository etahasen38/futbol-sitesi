import { useMemo } from 'react'
import type { Index } from './data'
import { searchKey } from './format'
import type { IndexEntry } from './types'

interface Keyed {
  entry: IndexEntry
  key: string
}

const cache = new WeakMap<IndexEntry[], Keyed[]>()

function keyed(entries: IndexEntry[]): Keyed[] {
  let list = cache.get(entries)
  if (!list) {
    list = entries.map((entry) => ({ entry, key: searchKey(entry.name) }))
    cache.set(entries, list)
  }
  return list
}

/** Aranan her kelime adda geçmeli. Tam eşleşen, sonra kelime başı eşleşenler öne gelir; eşitlikte önce takımlar, sonra değerli olan. */
export function search(entries: IndexEntry[], query: string, limit: number, only?: (e: IndexEntry) => boolean): IndexEntry[] {
  const q = searchKey(query.trim())
  if (q.length < 2) return []
  const words = q.split(/\s+/)
  const hits: { entry: IndexEntry; rank: number }[] = []
  for (const { entry, key } of keyed(entries)) {
    if (!words.every((w) => key.includes(w)) || (only && !only(entry))) continue
    const rank = key === q ? 0 : words.every((w) => ` ${key}`.includes(` ${w}`)) ? 1 : 2
    hits.push({ entry, rank: rank * 2 + Number(entry.type === 'player') })
  }
  return hits.sort((a, b) => a.rank - b.rank || b.entry.market_value_eur - a.entry.market_value_eur)
    .slice(0, limit).map((h) => h.entry)
}

export const useSearch = (index: Index, query: string, limit: number, only?: (e: IndexEntry) => boolean) =>
  useMemo(() => search(index.entries, query, limit, only), [index, query, limit, only])
