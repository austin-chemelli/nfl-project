import fs from 'node:fs'
import path from 'node:path'
import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { Game, Meta } from '../../data/contract'
import { MemoryRouter } from 'react-router'
import { LINES } from '../../lib/models'
import { LinesContext, NO_LINES, type Lines } from '../../you/current'
import { Preview } from './Preview'

const FIX = path.resolve(import.meta.dirname, '../../test/fixtures/site')
const load = (p: string) => JSON.parse(fs.readFileSync(path.join(FIX, p), 'utf8'))
const meta = Meta.parse(load('meta.json'))
const base = Game.parse(load('game/2026_08_CAR_GB.json'))
const g: Game = {
  ...base,
  models: { ...base.models, you: { ...base.models.student, p_home: 0.2, spread_home: 6, status: 'preview' as const, divergence: -0.3 } },
  contributions: { ...base.contributions, you: base.contributions.student },
}
const lines = (headline: string): Lines => ({ ...NO_LINES, headline, approaches: LINES })
const wrap = (headline: string, ui: React.ReactNode) => render(<MemoryRouter><LinesContext.Provider value={lines(headline)}>{ui}</LinesContext.Provider></MemoryRouter>)

describe('the game page with your line', () => {
  it('the Preview outlines your saved approach on the model\'s bars, with a key and your pick', () => {
    const { container } = wrap('student', <Preview g={g} meta={meta} />)
    expect(screen.getByTestId('lean-key')).toHaveTextContent(/The model.*Yours/)
    expect(container.querySelectorAll('[data-testid="mine-overlay"]').length).toBeGreaterThan(0)
    expect(screen.getByTestId('model-pick')).toHaveTextContent(/Yours gives (CAR|GB) \d+%/)
  })
  it('the Preview draws no outline and invites you to build one when nothing is saved', () => {
    const { container } = wrap('student', <Preview g={base} meta={meta} />)
    expect(screen.queryByTestId('lean-key')).toBeNull()
    expect(container.querySelector('[data-testid="mine-overlay"]')).toBeNull()
    expect(screen.getByRole('link', { name: 'Build your own approach' })).toHaveAttribute('href', '/build')
  })
})
