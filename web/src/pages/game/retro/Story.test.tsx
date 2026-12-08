import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { fireEvent, render, screen, within } from '@testing-library/react'
import { RetroGame } from '../../../data/contract'
import { Unfolded } from './Unfolded'

const load = (name: string) =>
  RetroGame.parse(JSON.parse(fs.readFileSync(path.resolve(import.meta.dirname, `../../../test/fixtures/site/retro/${name}.json`), 'utf8')))
const wrap = (r: RetroGame) => render(<div data-matchup><Unfolded r={r} /></div>)

describe('Unfolded story', () => {
  const r = load('2026_13_PHI_ARI')

  it('shows the lede, the stretches, the sealed tag and the chart numbers', () => {
    wrap(r)
    expect(screen.getByText('How it went')).toBeInTheDocument()
    expect(screen.getByText(/after trailing by 15 in the third quarter/)).toBeInTheDocument()
    const rows = screen.getAllByTestId('stretch')
    expect(rows).toHaveLength(5)
    expect(screen.getAllByText('Sealed it')).toHaveLength(1)
    expect(screen.queryByText('Turning points')).toBeNull()
    expect(within(rows[4]).getByLabelText("Turning point 5")).toBeInTheDocument()
    expect(within(rows[1]).getByText(/Q2 6:04 · ARI — K.Slovis/)).toBeInTheDocument()
  })

  it('shades the stretch on the chart while hovered or focused', () => {
    wrap(r)
    const rows = screen.getAllByTestId('stretch')
    expect(screen.queryByTestId('wp-highlight')).toBeNull()
    fireEvent.mouseEnter(rows[1])
    expect(screen.getByTestId('wp-highlight')).toBeInTheDocument()
    fireEvent.mouseLeave(rows[1])
    expect(screen.queryByTestId('wp-highlight')).toBeNull()
    fireEvent.focus(rows[2])
    expect(screen.getByTestId('wp-highlight')).toBeInTheDocument()
  })

  it('keeps the old turning-points list for a record without a story', () => {
    wrap(load('2026_08_CAR_GB'))
    expect(screen.getByText('Turning points')).toBeInTheDocument()
    expect(screen.queryByTestId('stretch')).toBeNull()
  })
})
