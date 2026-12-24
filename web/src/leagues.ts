export interface LeagueRules {
  name: string
  relegationSlots: number
  tiebreak: 'goal_difference' | 'head_to_head'
}

// pipeline/config.py içindeki LEAGUES ile aynı kurallar. Yeni lig eklerken ikisini de güncelle.
export const LEAGUES: Record<string, LeagueRules> = {
  'TUR-1': { name: 'Süper Lig', relegationSlots: 3, tiebreak: 'head_to_head' },
  'ENG-1': { name: 'Premier League', relegationSlots: 3, tiebreak: 'goal_difference' },
}
