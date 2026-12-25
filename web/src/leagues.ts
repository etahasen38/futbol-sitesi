import type { CupId, Line, Position } from './types'

export interface LeagueRules {
  name: string
  relegationSlots: number
  tiebreak: 'goal_difference' | 'head_to_head' | 'wins'
  /** Lig bu haftadan sonra üst ve alt yarı olarak ayrılır (İskoçya) */
  splitAfter?: number
}

// pipeline/config.py içindeki LEAGUES ile aynı kurallar. Yeni lig eklerken ikisini de güncelle.
export const LEAGUES: Record<string, LeagueRules> = {
  'TUR-1': { name: 'Süper Lig', relegationSlots: 3, tiebreak: 'head_to_head' },
  'ENG-1': { name: 'Premier League', relegationSlots: 3, tiebreak: 'goal_difference' },
  'ESP-1': { name: 'La Liga', relegationSlots: 3, tiebreak: 'head_to_head' },
  'GER-1': { name: 'Bundesliga', relegationSlots: 2, tiebreak: 'goal_difference' },
  'ITA-1': { name: 'Serie A', relegationSlots: 3, tiebreak: 'head_to_head' },
  'FRA-1': { name: 'Ligue 1', relegationSlots: 2, tiebreak: 'goal_difference' },
  'NED-1': { name: 'Eredivisie', relegationSlots: 2, tiebreak: 'goal_difference' },
  'POR-1': { name: 'Liga Portugal', relegationSlots: 2, tiebreak: 'head_to_head' },
  'BEL-1': { name: 'Belgian Pro League', relegationSlots: 2, tiebreak: 'wins' },
  'SCO-1': { name: 'Scottish Premiership', relegationSlots: 1, tiebreak: 'goal_difference', splitAfter: 33 },
}
export const DEFAULT_LEAGUE = 'TUR-1'

export const leagueName = (code: string) => LEAGUES[code]?.name ?? code

const CUPS: Record<string, string> = {
  UCL: 'Şampiyonlar Ligi', UEL: 'Avrupa Ligi', UECL: 'Konferans Ligi',
  'UCL-Q': 'Şampiyonlar Ligi elemesi', 'UEL-Q': 'Avrupa Ligi elemesi', 'UECL-Q': 'Konferans Ligi elemesi',
}
export const competitionName = (code: string) => CUPS[code] ?? leagueName(code)

export const POSITION_NAMES: Record<Position, string> = {
  GK: 'Kaleci', CB: 'Stoper', LB: 'Sol bek', RB: 'Sağ bek', DM: 'Ön libero', CM: 'Merkez orta saha',
  AM: 'Ofansif orta saha', LW: 'Sol kanat', RW: 'Sağ kanat', ST: 'Santrfor',
}

export const CUP_NAMES: Record<CupId, string> = {
  UCL: 'UEFA Şampiyonlar Ligi', UEL: 'UEFA Avrupa Ligi', UECL: 'UEFA Konferans Ligi',
}

export const LINE_NAMES: Record<Line, string> = { GK: 'Kaleci', DEF: 'Savunma', MID: 'Orta saha', ATT: 'Hücum' }
// pipeline/config.py ile aynı
export const LINE_POSITIONS: Record<Line, Position[]> = {
  GK: ['GK'], DEF: ['CB', 'LB', 'RB'], MID: ['DM', 'CM', 'AM'], ATT: ['LW', 'RW', 'ST'],
}

/** Sahadaki yer, yüzde olarak: x soldan sağa, y rakip kaleden kendi kalesine (hücum yukarı). */
export const PITCH_SPOTS: Record<Position, { x: number; y: number }> = {
  ST: { x: 50, y: 13 }, LW: { x: 17, y: 24 }, RW: { x: 83, y: 24 }, AM: { x: 50, y: 32 }, CM: { x: 50, y: 48 },
  DM: { x: 50, y: 63 }, LB: { x: 15, y: 72 }, RB: { x: 85, y: 72 }, CB: { x: 50, y: 78 }, GK: { x: 50, y: 92 },
}
