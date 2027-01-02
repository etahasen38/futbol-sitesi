import { useEffect, useRef, useState } from 'react'
import { msg } from '../i18n'
import type { Job, JobRows, SimRequest, SimResponse } from './simWorker'

export interface SimState<R> {
  rows: R | null
  running: boolean
  error: string | null
}

/** `input` her değiştiğinde simülasyonu Web Worker'da çalıştırır. `input` useMemo ile sabitlenmeli; null ise çalışmaz. */
export function useSimulation<J extends Job>(input: J | null): SimState<JobRows<J>> {
  const worker = useRef<Worker | null>(null)
  const lastId = useRef(0)
  const [state, setState] = useState<SimState<JobRows<J>>>({ rows: null, running: false, error: null })

  const active = input !== null

  useEffect(() => {
    if (!active) return
    const w = new Worker(new URL('./simWorker.ts', import.meta.url), { type: 'module' })
    w.onmessage = ({ data }: MessageEvent<SimResponse>) => {
      if (data.id !== lastId.current) return // daha yeni bir istek var
      setState((s) => data.ok
        ? { rows: data.rows as JobRows<J>, running: false, error: null }
        : { ...s, running: false, error: data.error })
    }
    w.onerror = (e) => setState((s) => ({ ...s, running: false, error: e.message || msg.whatIf.notStarted }))
    worker.current = w
    return () => w.terminate()
  }, [active])

  useEffect(() => {
    if (!input) return
    setState((s) => ({ ...s, running: true }))
    // Art arda tıklamalarda yalnızca son senaryo çalışsın.
    const timer = setTimeout(() => {
      worker.current?.postMessage({ id: ++lastId.current, input } satisfies SimRequest)
    }, 80)
    return () => {
      clearTimeout(timer)
      lastId.current++
    }
  }, [input])

  return state
}
