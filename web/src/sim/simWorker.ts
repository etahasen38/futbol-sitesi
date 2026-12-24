import { runWhatIf, type SimInput, type SimResult } from './engine'

export interface SimRequest {
  id: number
  input: SimInput
}

export type SimResponse =
  | { id: number; ok: true; result: SimResult; ms: number }
  | { id: number; ok: false; error: string }

self.onmessage = (event: MessageEvent<SimRequest>) => {
  const { id, input } = event.data
  let response: SimResponse
  try {
    const start = performance.now()
    const result = runWhatIf(input)
    response = { id, ok: true, result, ms: performance.now() - start }
  } catch (e) {
    response = { id, ok: false, error: e instanceof Error ? e.message : String(e) }
  }
  self.postMessage(response)
}
