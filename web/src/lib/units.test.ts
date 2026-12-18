import { describe, expect, it } from 'vitest'
import type { UnitRank } from '../data/contract'
import { adjustedText, partsText, scheduleText } from './units'

const cin: UnitRank = {
  rank: 21, of: 32, score: 47.7, plays: 407, epa_pp: 0.059, success: 0.484, explosive: 0.088,
  epa_rank: 15, success_rank: 25, explosive_rank: 24, adj_epa_pp: 0.102, adj_rank: 24, sched_rank: 32,
}

describe('unit ranks (M36)', () => {
  it('writes the three parts with their ranks, as allowed for a defense', () => {
    expect(partsText(cin, true)).toBe('+0.059 EPA a play allowed (15th) · 48.4% success allowed (25th) · 8.8% explosive allowed (24th)')
    expect(partsText({ ...cin, epa_pp: -0.02 }, false)).toMatch(/^−0\.020 EPA a play \(15th\)/)
  })
  it('gives the figure against average opponents', () => {
    expect(adjustedText(cin)).toBe('Against average opponents: 24th')
    expect(adjustedText({ ...cin, adj_rank: null })).toBeNull()
  })
  it('names the schedule only among the five toughest or easiest', () => {
    expect(scheduleText(cin, 'passing offenses')).toBe('Faced the easiest passing offenses so far')
    expect(scheduleText({ ...cin, sched_rank: 2 }, 'run games')).toBe('Faced the 2nd-toughest run games so far')
    expect(scheduleText({ ...cin, sched_rank: 28 }, 'run games')).toBe('Faced the 5th-easiest run games so far')
    expect(scheduleText({ ...cin, sched_rank: 6 }, 'run games')).toBeNull()
    expect(scheduleText({ ...cin, sched_rank: 27 }, 'run games')).toBeNull()
  })
})
