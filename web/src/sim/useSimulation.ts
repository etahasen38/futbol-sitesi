import { useEffect, useRef, useState } from 'react'
import type { SimInput, SimResult } from './engine'
import type { SimRequest, SimResponse } from './simWorker'

export interface SimState {
  result: SimResult | null
  ms: number
  running: boolean
  error: string | null
}

/** `input` her değiştiğinde simülasyonu Web Worker'da çalıştırır. `input` useMemo ile sabitlenmeli. */
export function useSimulation(input: SimInput | null): SimState {
  const worker = useRef<Worker | null>(null)
  const lastId = useRef(0)
  const [state, setState] = useState<SimState>({ result: null, ms: 0, running: false, error: null })

  useEffect(() => {
    const w = new Worker(new URL('./simWorker.ts', import.meta.url), { type: 'module' })
    w.onmessage = ({ data }: MessageEvent<SimResponse>) => {
      if (data.id !== lastId.current) return // daha yeni bir istek var
      setState((s) => data.ok
        ? { result: data.result, ms: data.ms, running: false, error: null }
        : { ...s, running: false, error: data.error })
    }
    w.onerror = (e) => setState((s) => ({ ...s, running: false, error: e.message || 'Simülasyon başlatılamadı' }))
    worker.current = w
    return () => w.terminate()
  }, [])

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
