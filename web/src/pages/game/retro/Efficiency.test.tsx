import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import { RetroGame } from '../../../data/contract'
import { EfficiencySection } from './Efficiency'
import { compare, trackPos } from './efficiency'

const r = RetroGame.parse(JSON.parse(fs.readFileSync(path.resolve(import.meta.dirname, '../../../test/fixtures/site/retro/2026_13_PHI_ARI.json'), 'utf8')))
const show = () => render(<div data-matchup><EfficiencySection r={r} /></div>)

describe('EfficiencySection', () => {
  it('has a table per offense, no team toggle, eight rows each, and the game value printed', () => {
    show()
    expect(screen.queryByRole('radio')).toBeNull()
    expect(screen.getByText(`When ${r.away} had the ball`)).toBeInTheDocument()
    expect(screen.getByText(`When ${r.home} had the ball`)).toBeInTheDocument()
    for (const side of ['away', 'home'] as const) {
      const block = screen.getByTestId(`eff-${side}`)
      expect(within(block).getAllByTestId('eff-row')).toHaveLength(8)
      const e = r.teams[side].efficiency.find((x) => x.metric === 'off_epa_play')!
      expect(block.textContent ?? '').toContain((e.game as number).toFixed(2).replace('-', '−'))
    }
    // column heads name both teams in words, so the comparisons need no legend
    expect(within(screen.getByTestId("eff-home")).getAllByText(`vs ${r.home} usual`).length).toBeGreaterThan(0)
    expect(within(screen.getByTestId("eff-home")).getAllByText(`vs ${r.away} allows`).length).toBeGreaterThan(0)
  })
})

describe('compare and trackPos', () => {
  const e = { game: 0.1, unit: 'epa', higher_is_better: true, metric: 'off_epa_play', league_lo: -0.1, league_hi: 0.1 }
  it('reads from the offense\'s view and colors by who it favored', () => {
    expect(compare(e, 0.0, 'x')).toMatchObject({ text: '+0.10 better', favors: 'off' })
    expect(compare(e, 0.2, 'x')).toMatchObject({ text: '−0.10 worse', favors: 'def' })
    expect(compare(e, 0.09, 'x')).toMatchObject({ text: 'about the same', favors: null })
    const sack = { ...e, unit: 'pct', higher_is_better: false, metric: 'off_sack_rate', game: 0.1 }
    expect(compare(sack, 0.05, 'x')).toMatchObject({ text: '+5.0 pts worse', favors: 'def' })
    const proe = { ...e, unit: 'pp', metric: 'off_proe', game: 5 }
    expect(compare(proe, 0, 'x')).toMatchObject({ text: '+5.0 pts more passing', favors: null })
    expect(compare(e, null, 'x')).toBeNull()
  })
  it('puts better for the offense on the right, the band in the middle 60%', () => {
    expect(trackPos(e, 0.1)).toBeCloseTo(0.8)
    expect(trackPos(e, -0.1)).toBeCloseTo(0.2)
    expect(trackPos({ ...e, higher_is_better: false, metric: 'off_sack_rate' }, 0.1)).toBeCloseTo(0.2)
    expect(trackPos(e, 9)).toBe(1)
    expect(trackPos({ ...e, league_lo: null }, 0)).toBeNull()
  })
})
