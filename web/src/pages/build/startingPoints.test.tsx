import fs from 'node:fs'
import path from 'node:path'
import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { Tracker } from '../../data/contract'
import { renderRoute } from '../../test/render'
import { gapText, lineRecord, rangeText } from './startingPoints'

const tracker = Tracker.parse(JSON.parse(fs.readFileSync(path.resolve(import.meta.dirname, '../../test/fixtures/site/tracker.json'), 'utf8')))

describe('lineRecord', () => {
  it('reads a persona\'s season, backtest and paper bets from the tracker file', () => {
    const r = lineRecord(tracker, 'sharp')
    expect(r.season).toEqual({ games: 106, logLoss: 0.6741, live: 0 }) // seven weeks, the latest running log loss
    expect(r.backtest).toMatchObject({ gap: 0.0193, lo: 0.0145, hi: 0.0246 })
    expect(r.bets).toEqual({ roi: -0.0123, bets: 3843 })
    expect(r.strong).toBeNull() // the fixture predates strong calls
  })
  it('is empty for a line the file doesn\'t carry', () => {
    expect(lineRecord(tracker, 'nope')).toEqual({ season: null, backtest: null, strong: null, bets: null })
  })
  it('words a gap and its range', () => {
    expect(gapText(0.0193)).toBe('0.019 behind the market')
    expect(gapText(-0.004)).toBe('0.004 ahead of the market')
    expect(gapText(0.0001)).toBe('level with the market')
    expect(rangeText(0.0145, 0.0246)).toBe('90% range 0.015 to 0.025 behind')
    expect(rangeText(-0.02, -0.01)).toBe('90% range 0.010 to 0.020 ahead')
    expect(rangeText(-0.01, 0.02)).toBe('90% range −0.010 to +0.020, crossing level')
  })
})

describe('Build: the starting points (M35)', () => {
  it('a card per persona with its weights, its record and a start button that applies it', async () => {
    renderRoute('/build')
    const section = (await screen.findByRole('heading', { name: /^Starting points/ })).closest('section')!
    for (const name of ['The Traditionalist', 'The Analyst', 'The Sharp']) expect(within(section).getByRole('heading', { level: 3, name })).toBeInTheDocument()
    expect(within(section).queryByRole('heading', { level: 3, name: 'The Student' })).toBeNull()
    expect(within(section).getAllByText(/Attention budget/)).toHaveLength(3)
    expect(await within(section).findByText('0.019 behind the market')).toBeInTheDocument() // the Sharp's backtest gap, once the tracker loads
    expect(within(section).getAllByText(/a bet/).length).toBe(3) // paper bets per card
    fireEvent.click(within(section).getByRole('button', { name: 'Start from the Sharp' }))
    await waitFor(() => expect(screen.getByRole('slider', { name: /Quarterback/ })).toHaveValue('100'))
  })

  it('keeps "Leans on" and the minus note from the Method cards', async () => {
    renderRoute('/build')
    const card = (await screen.findByRole('heading', { level: 3, name: 'The Sharp' })).closest('div') as HTMLElement
    expect(within(card).getByText(/Leans on/)).toBeInTheDocument()
    expect(within(card).getByText(/A minus means it leans against that group/)).toBeInTheDocument()
    expect(within(card).getByText('−5')).toBeInTheDocument()
  })

  it('shows what history would change per starting point, and where they split this week', async () => {
    renderRoute('/build')
    expect(await screen.findByRole('heading', { name: /What history would change/ })).toBeInTheDocument()
    expect(screen.getByText(/History would move \d+ of the \w+'s 100 attention points/)).toBeInTheDocument()
    const group = screen.getByRole('radiogroup', { name: 'Starting point' })
    expect(within(group).getAllByRole('radio').map((r) => r.textContent)).toEqual(['Traditionalist', 'Analyst', 'Sharp'])
    const split = (await screen.findByRole('heading', { name: /^Where they split, Week 8/ })).closest('section')!
    expect(within(split).getAllByRole('link', { name: /@/ })).toHaveLength(3)
    expect(within(split).getAllByText(/pts apart/)).toHaveLength(3)
  })
})
