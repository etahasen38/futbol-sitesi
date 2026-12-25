import { runWhatIf, type SimInput, type TeamResult } from './engine'
import { runCupWhatIf, type CupInput, type CupTeamResult } from './tournament'

/** Lig senaryosunda SimInput, kupa senaryosunda CupInput */
export type Job = SimInput | CupInput
export type JobRows<J extends Job> = J extends CupInput ? CupTeamResult[] : TeamResult[]

export interface SimRequest {
  id: number
  input: Job
}

export type SimResponse =
  | { id: number; ok: true; rows: TeamResult[] | CupTeamResult[] }
  | { id: number; ok: false; error: string }

self.onmessage = (event: MessageEvent<SimRequest>) => {
  const { id, input } = event.data
  let response: SimResponse
  try {
    response = { id, ok: true, rows: 'tournament' in input ? runCupWhatIf(input) : runWhatIf(input).teams }
  } catch (e) {
    response = { id, ok: false, error: e instanceof Error ? e.message : String(e) }
  }
  self.postMessage(response)
}
