import { describe, expect, it } from 'vitest'
import type { Tracker } from '../../data/contract'
import { bankrollRows, betsVerdict, cellFill, liveNote, noEdgeReturn, returnRows, signedPct, signedUnits } from './bets'

type Line = Tracker['ledger'][number]
const line = (model_id: string, roi: number, lo: number, hi: number, kind = 'backfill'): Line => ({
  model_id, kind, bets: 100, wins: 40, losses: 60, pushes: 0, units: 100 * roi, roi, roi_lo: lo, roi_hi: hi, no_edge_roi: -0.03, clv: null,
})
const season = (model_id: string, season: number, units: number, no_edge_units = -2, live_bets = 0) => ({ model_id, season, bets: 10, live_bets, units, no_edge_units })
const name = (id: string) => `the ${id}`

describe('bankrollRows', () => {
  it('starts at zero and runs the totals forward', () => {
    const rows = bankrollRows([season('sharp', 2006, 5), season('sharp', 2007, -2)])
    expect(rows.map((r) => r.season)).toEqual([2005, 2006, 2007])
    expect(rows.map((r) => r.sharp)).toEqual([0, 5, 3])
  })

  it('carries a line through a season it has no bets in', () => {
    const rows = bankrollRows([season('sharp', 2006, 5), season('student', 2006, 1), season('student', 2007, 1)])
    expect(rows[2].sharp).toBe(5)
  })

  it('takes the no-edge cost from the model, leaving the personas and references out', () => {
    const rows = bankrollRows([season('sharp', 2006, 0, -2), season('student', 2006, 0, -4), season('home_naive', 2006, 0, -40)])
    expect(rows[1].no_edge).toBe(-4)
  })

  it('reports the live bets in a season', () => {
    const rows = bankrollRows([season('sharp', 2026, 1, -1, 7)])
    expect(rows[1].live).toBe(7)
  })

  it('is empty with no seasons', () => {
    expect(bankrollRows([])).toEqual([])
  })
})

describe('returnRows', () => {
  it('keeps the backtest with a range, best first', () => {
    const noRange = { ...line('analyst', 0.05, 0, 0), roi_lo: null }
    const rows = returnRows([line('student', -0.03, -0.06, 0), line('sharp', -0.01, -0.04, 0.02), line('sharp', 0.5, 0.1, 0.9, 'live'), noRange])
    expect(rows.map((r) => r.model_id)).toEqual(['sharp', 'student'])
    expect(rows[0].roi).toBe(-0.01)
  })
})

describe('noEdgeReturn', () => {
  it('reads the model only', () => {
    expect(noEdgeReturn([{ ...line('student', 0, 0, 0), no_edge_roi: -0.02 }, { ...line('sharp', 0, 0, 0), no_edge_roi: -0.9 }, { ...line('elo_v0', 0, 0, 0), no_edge_roi: -0.5 }])).toBe(-0.02)
    expect(noEdgeReturn([])).toBeNull()
  })
})

describe('betsVerdict (the model only, M35)', () => {
  it('says when the model lost, and that beating no edge was within the noise', () => {
    const text = betsVerdict([line('sharp', -0.012, -0.045, 0.02), line('student', -0.025, -0.067, 0)], name)
    expect(text).toBe('In the backtest, the student lost 2.5% a bet. Betting with no edge loses 3.0% a bet; it beat that, but not by more than the noise.')
  })

  it('does not call a profit an edge while its range reaches below break-even', () => {
    expect(betsVerdict([line('student', 0.01, -0.02, 0.04)], name)).toContain('In the backtest, the student is up +1.0% a bet, but its range still reaches below break-even.')
  })

  it('says so when a range clears break-even and no edge', () => {
    const text = betsVerdict([line('student', 0.05, 0.01, 0.09)], name)
    expect(text).toContain('its whole range clears break-even')
    expect(text).toContain('it beat that by more than the noise.')
  })

  it('says when the model did not beat no edge', () => {
    expect(betsVerdict([line('student', -0.05, -0.08, -0.02)], name)).toContain('it did not beat that.')
  })

  it('leaves the references and the personas out of the verdict', () => {
    expect(betsVerdict([line('elo_v0', 0.2, 0.1, 0.3), line('sharp', 0.2, 0.1, 0.3)], name)).toBeNull()
  })

  it('is empty before any bets have a range', () => {
    expect(betsVerdict([], name)).toBeNull()
  })
})

describe('formatting', () => {
  it('never shows a signed zero', () => {
    expect(signedPct(-0.00001)).toBe('0.0%')
    expect(signedUnits(0.01)).toBe('0')
    expect(signedUnits(0.36)).toBe('+0.4')
    expect(signedUnits(-0.73)).toBe('−0.7')
    expect(signedUnits(1.4)).toBe('+1')
    expect(signedUnits(14.6)).toBe('+15')
    expect(signedUnits(-38)).toBe('−38')
  })

  it('counts live bets per line, in the singular too', () => {
    expect(liveNote(0)).toBe('')
    expect(liveNote(1)).toBe(' (up to 1 live bet a line)')
    expect(liveNote(7)).toBe(' (up to 7 live bets a line)')
  })

  it('fills by sign and caps the strength', () => {
    expect(cellFill(15)).toContain('--div-pos) 28%')
    expect(cellFill(-300)).toContain('--div-neg) 55%')
  })
})
