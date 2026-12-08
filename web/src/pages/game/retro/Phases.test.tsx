import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { render, screen } from '@testing-library/react'
import { RetroGame } from '../../../data/contract'
import { Phases } from './Phases'

const load = (n: string) => RetroGame.parse(JSON.parse(fs.readFileSync(path.resolve(import.meta.dirname, `../../../test/fixtures/site/retro/${n}.json`), 'utf8')))
const phi = load('2026_13_PHI_ARI')
const car = load('2026_08_CAR_GB')
const show = (r: RetroGame) => render(<div data-matchup><Phases r={r} /></div>)

describe('Phases', () => {
  it('groups the rows under three subheaders in order on a schema 9 record', () => {
    show(phi)
    const heads = screen.getAllByTestId('phase-group').map((h) => h.textContent)
    expect(heads).toEqual(['Moving the ball', 'Key downs', 'Hidden yards'])
    expect(screen.getAllByRole('row')).toHaveLength(1 + 3 + phi.phases.length)
    expect(screen.getByText(/contested phases/)).toBeInTheDocument()
  })

  it('stays flat on an older record', () => {
    show(car)
    expect(screen.queryAllByTestId('phase-group')).toHaveLength(0)
    expect(screen.getAllByRole('row')).toHaveLength(1 + car.phases.length)
  })

  it('makes a cell detail reachable through a help button', () => {
    const { container } = show(phi)
    const withDetail = phi.phases.filter((p) => p.home_detail || p.away_detail)
    expect(withDetail.length).toBeGreaterThan(0)
    expect(container.textContent).toContain('4.2 expected from the distances')
  })
})
