import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import { RetroGame } from '../../../data/contract'
import { Retro } from '../Retro'

const load = (id: string) => RetroGame.parse(JSON.parse(fs.readFileSync(path.resolve(import.meta.dirname, `../../../test/fixtures/site/retro/${id}.json`), 'utf8')))

describe('the retro section row', () => {
  it('lists the sections that rendered, in page order, players after efficiency and forecasts last', async () => {
    render(<div data-matchup><Retro r={load('2026_12_CHI_DET')} /></div>)
    const nav = await screen.findByRole('navigation', { name: 'Sections of the retro' })
    expect(within(nav).getAllByRole('button').map((b) => b.textContent)).toEqual(['How it went', 'Deserved to win', 'Drives', 'Phases', 'Efficiency', 'Players', 'Forecasts'])
  })

  it('leaves out sections a record lacks (no players before schema 10)', async () => {
    render(<div data-matchup><Retro r={load('2026_13_PHI_ARI')} /></div>)
    const nav = await screen.findByRole('navigation', { name: 'Sections of the retro' })
    expect(within(nav).queryByRole('button', { name: 'Players' })).toBeNull()
  })

  it('folds the forecasts and the groups away', () => {
    render(<div data-matchup><Retro r={load('2026_12_CHI_DET')} /></div>)
    const fold = screen.getByTestId('forecasts-fold') as HTMLDetailsElement
    expect(fold.open).toBe(false)
    expect(fold.contains(screen.getByRole('heading', { name: /How the forecasts did/ }))).toBe(true)
    expect(fold.contains(screen.getByRole('heading', { name: /Which groups mattered/ }))).toBe(true)
  })

  it('puts the strong calls inside the forecasts fold', () => {
    render(<div data-matchup><Retro r={load('2026_12_CHI_DET')} calls={<section><h2>Strong calls on this game</h2></section>} /></div>)
    const fold = screen.getByTestId('forecasts-fold')
    expect(fold.contains(screen.getByRole('heading', { name: 'Strong calls on this game' }))).toBe(true)
  })
})
