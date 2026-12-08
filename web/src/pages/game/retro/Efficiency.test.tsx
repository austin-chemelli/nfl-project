import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import { RetroGame } from '../../../data/contract'
import { EfficiencySection } from './Efficiency'
import { barFrac } from './efficiency'

const r = RetroGame.parse(JSON.parse(fs.readFileSync(path.resolve(import.meta.dirname, '../../../test/fixtures/site/retro/2026_13_PHI_ARI.json'), 'utf8')))
const show = () => render(<div data-matchup><EfficiencySection r={r} /></div>)

describe('EfficiencySection', () => {
  it('has a block per offense, no team toggle, eight stats of three bars each, and the game value printed', () => {
    show()
    expect(screen.queryByRole('radio')).toBeNull()
    expect(screen.getByText(`When ${r.away} had the ball`)).toBeInTheDocument()
    expect(screen.getByText(`When ${r.home} had the ball`)).toBeInTheDocument()
    for (const side of ['away', 'home'] as const) {
      const block = screen.getByTestId(`eff-${side}`)
      expect(within(block).getAllByTestId('eff-row')).toHaveLength(8)
      expect(within(block).getAllByTestId('eff-bar')).toHaveLength(24)
      const e = r.teams[side].efficiency.find((x) => x.metric === 'off_epa_play')!
      expect(block.textContent ?? '').toContain((e.game as number).toFixed(2).replace('-', '−'))
    }
    // each bar is named in words: this game, the offense's usual, what the defense allows
    const home = screen.getByTestId('eff-home')
    expect(within(home).getAllByText(`${r.home} usual`)).toHaveLength(8)
    expect(within(home).getAllByText(`${r.away} allows`)).toHaveLength(8)
  })
})

describe('barFrac', () => {
  const e = { league: 0, league_lo: -0.1, league_hi: 0.1, higher_is_better: true, metric: 'off_epa_play' }
  it('runs from the league average, right better for the offense', () => {
    expect(barFrac(e, 0)).toBe(0)
    expect(barFrac(e, 0.16)).toBeCloseTo(1)
    expect(barFrac(e, -0.08)).toBeCloseTo(-0.5)
    expect(barFrac(e, 9)).toBe(1)
    expect(barFrac({ ...e, higher_is_better: false, metric: 'off_sack_rate' }, 0.08)).toBeCloseTo(-0.5)
    expect(barFrac({ ...e, higher_is_better: false, metric: 'off_proe' }, 0.08)).toBeCloseTo(0.5) // style: right is more passing
    expect(barFrac(e, null)).toBeNull()
    expect(barFrac({ ...e, league: null }, 0.1)).toBeNull()
  })
})
