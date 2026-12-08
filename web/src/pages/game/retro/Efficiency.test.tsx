import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { fireEvent, render, screen, within } from '@testing-library/react'
import { RetroGame } from '../../../data/contract'
import { EfficiencySection } from './Efficiency'

const r = RetroGame.parse(JSON.parse(fs.readFileSync(path.resolve(import.meta.dirname, '../../../test/fixtures/site/retro/2026_13_PHI_ARI.json'), 'utf8')))
const show = () => render(<div data-matchup><EfficiencySection r={r} /></div>)

describe('EfficiencySection', () => {
  it('has two blocks, no team toggle, eight rows each, and the game value printed', () => {
    show()
    expect(screen.queryByRole('radiogroup', { name: 'Team' })).toBeNull()
    expect(screen.queryByRole('radio')).toBeNull()
    expect(screen.getByText(`When ${r.away} had the ball`)).toBeInTheDocument()
    expect(screen.getByText(`When ${r.home} had the ball`)).toBeInTheDocument()
    for (const side of ['away', 'home'] as const) {
      const block = screen.getByTestId(`eff-${side}`)
      expect(block.querySelectorAll('g[tabindex]')).toHaveLength(8)
      const e = r.teams[side].efficiency.find((x) => x.metric === 'off_epa_play')!
      expect(within(block).getByRole('img').textContent ?? '').toContain((e.game as number).toFixed(2).replace('-', '−'))
    }
  })

  it('the tip lists the offense and the opposing defense season', () => {
    show()
    const g = screen.getByTestId('eff-home').querySelector('g[tabindex]')!
    fireEvent.focus(g)
    const tip = screen.getByTestId('chart-tip')
    expect(tip.textContent).toContain(`${r.home} usually`)
    expect(tip.textContent).toContain(`${r.away} defense usually allows`)
    expect(tip.textContent).toContain('League average')
  })
})
