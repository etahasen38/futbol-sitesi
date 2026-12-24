import { useMemo, useState } from 'react'
import { collator } from './format'

type Value = string | number | null

export interface Sort<K extends string> {
  key: K
  descending: boolean
  toggle: (key: K) => void
}

/** Sütuna göre sıralar. Boş değerler yönden bağımsız olarak sonda kalır. */
export function sortRows<T>(rows: T[], value: (row: T) => Value, descending: boolean): T[] {
  const sign = descending ? -1 : 1
  return [...rows].sort((a, b) => {
    const x = value(a)
    const y = value(b)
    if (x === null || y === null) return Number(x === null) - Number(y === null)
    return sign * (typeof x === 'string' ? collator.compare(x, String(y)) : x - Number(y))
  })
}

export function useSort<T, K extends string>(rows: T[], columns: Record<K, (row: T) => Value>, initial: NoInfer<K>) {
  const [state, setState] = useState({ key: initial, descending: true })
  const sorted = useMemo(
    () => sortRows(rows, columns[state.key], state.descending), [rows, columns, state])
  const sort: Sort<K> = {
    ...state,
    toggle: (key) => setState((s) => s.key === key
      ? { key, descending: !s.descending }
      // İlk tıklamada sayılar büyükten küçüğe, adlar A'dan Z'ye sıralanır.
      : { key, descending: rows.length === 0 || typeof columns[key](rows[0]!) !== 'string' }),
  }
  return { sorted, sort }
}
