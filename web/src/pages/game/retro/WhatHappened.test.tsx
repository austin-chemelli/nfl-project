import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import { RetroGame } from '../../../data/contract'
import { WhatHappened } from './WhatHappened'

const load = (name: string) =>
  RetroGame.parse(JSON.parse(fs.readFileSync(path.resolve(import.meta.dirname, `../../../test/fixtures/site/retro/${name}.json`), 'utf8')))
const wrap = (r: RetroGame) => render(<div data-matchup><WhatHappened r={r} /></div>)

describe('WhatHappened: deserved to win', () => {
  it('shows the waterfall: one short line per factor, the plays with its win chance, bounces, the rest, the final', () => {
    wrap(load('2026_13_PHI_ARI'))
    expect(screen.getByRole('heading', { level: 2, name: /Deserved to win/ })).toBeInTheDocument()
    expect(screen.getByText('How it adds up')).toBeInTheDocument()
    expect(screen.getByText('← PHI')).toBeInTheDocument()
    expect(screen.getByText('even')).toBeInTheDocument()
    expect(screen.getByText('ARI →')).toBeInTheDocument()
    const eff = screen.getByTestId('ladder-efficiency')
    expect(within(eff).getByText('ARI +0.5')).toBeInTheDocument()
    expect(within(eff).getByText('PHI +0.19 · ARI +0.21 EPA a play')).toBeInTheDocument()
    expect(within(screen.getByTestId('ladder-plays')).getByText('PHI by 0.6')).toBeInTheDocument()
    expect(within(screen.getByTestId('ladder-final')).getByText('ARI by 1')).toBeInTheDocument()
    expect(within(screen.getByTestId('ladder-plays')).getByText('a margin teams win 55% of the time')).toBeInTheDocument()
    expect(within(screen.getByTestId('ladder-bounces')).getByTestId('ladder-parts')).toBeInTheDocument()
    expect(screen.getByTestId('ladder-rest')).toBeInTheDocument()
  })

  it('has no key points when the record has a story, and keeps them when it does not', () => {
    const r = load('2026_13_PHI_ARI')
    const { unmount } = wrap(r)
    expect(screen.queryByText('Key points')).toBeNull()
    unmount()
    wrap({ ...r, story: undefined })
    expect(screen.getByText('Key points')).toBeInTheDocument()
  })

  it('falls back to the old values on a record without the schema 9 fields', () => {
    const r = load('2026_08_CAR_GB')
    wrap(r)
    expect(screen.getByTestId('ladder')).toBeInTheDocument()
    expect(screen.getByText('Key points')).toBeInTheDocument()
  })
})
