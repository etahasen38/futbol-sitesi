import { runReplay, runWhatIf, type ReplayInput, type ReplayRow, type SimInput, type TeamResult } from './engine'
import { runCupWhatIf, type CupInput, type CupTeamResult } from './tournament'

/** Ligin kalanında SimInput, sezon başından simülasyonda ReplayInput, kupa senaryosunda CupInput */
export type Job = SimInput | ReplayInput | CupInput
export type JobRows<J extends Job> = J extends CupInput ? CupTeamResult[] : J extends ReplayInput ? ReplayRow[] : TeamResult[]

export interface SimRequest {
  id: number
  input: Job
}

export type SimResponse =
  | { id: number; ok: true; rows: TeamResult[] | ReplayRow[] | CupTeamResult[] }
  | { id: number; ok: false; error: string }

self.onmessage = (event: MessageEvent<SimRequest>) => {
  const { id, input } = event.data
  let response: SimResponse
  try {
    response = { id, ok: true, rows: 'tournament' in input ? runCupWhatIf(input) : 'replay' in input ? runReplay(input) : runWhatIf(input).teams }
  } catch (e) {
    response = { id, ok: false, error: e instanceof Error ? e.message : String(e) }
  }
  self.postMessage(response)
}
