import fs from 'node:fs'
import path from 'node:path'
import { render, screen, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { RetroGame } from '../../../data/contract'
import { Players } from './Players'

const load = (name: string) => RetroGame.parse(JSON.parse(fs.readFileSync(path.resolve(import.meta.dirname, `../../../test/fixtures/site/retro/${name}.json`), 'utf8')))
const show = (r: RetroGame) => render(<div data-matchup><Players r={r} /></div>)

describe('Players', () => {
  it('groups the standouts under their labels (CHI_DET)', () => {
    const r = load('2026_12_CHI_DET')
    show(r)
    expect(screen.getByRole('heading', { name: 'Players' })).toBeInTheDocument()
    expect(screen.getByText('Top performers')).toBeInTheDocument()
    const b = screen.getByTestId('standouts-breakout')
    expect(within(b).getByText('Breakouts')).toBeInTheDocument()
    const s = r.players!.standouts.find((x) => x.kind === 'breakout')!
    expect(within(b).getByText(s.name)).toBeInTheDocument()
    expect(within(b).getByText(s.line)).toBeInTheDocument()
    expect(screen.getByTestId('standouts-defense')).toBeInTheDocument()
    expect(screen.queryByTestId('standouts-off_day')).toBeNull()
  })

  it('shows an off day with his usual EPA (KC_BUF)', () => {
    show(load('2026_12_KC_BUF'))
    const g = screen.getByTestId('standouts-off_day')
    expect(within(g).getByText('Underperformers')).toBeInTheDocument()
    expect(within(g).getByText('Josh Allen')).toBeInTheDocument()
    expect(g).toHaveTextContent(/EPA · usual/)
  })

  it('shows both teams\' passers with C/ATT, and defense inside the details', () => {
    const r = load('2026_12_CHI_DET')
    show(r)
    const passing = screen.getByTestId('box-passing')
    expect(within(passing).getAllByText('C/ATT')).toHaveLength(2)
    for (const box of [r.players!.away, r.players!.home]) {
      const t = within(passing).getByTestId(`box-passing-${box.team}`)
      expect(within(t).getByText(box.passing[0].name)).toBeInTheDocument()
      expect(within(t).getAllByText(/^\d+\/\d+$/).length).toBeGreaterThan(0)
    }
    // the whole box score sits behind one closed disclosure
    const details = screen.getByTestId('box-score') as HTMLDetailsElement
    expect(details.open).toBe(false)
    for (const s of ['passing', 'rushing', 'receiving', 'defense']) expect(details.contains(screen.getByTestId(`box-${s}`))).toBe(true)
    expect(within(screen.getByTestId('box-passing')).queryByText('TKL')).toBeNull()
  })

  it('renders nothing without player stats', () => {
    const { container } = show(load('2026_13_PHI_ARI'))
    expect(container.querySelector('section')).toBeNull()
  })
})
