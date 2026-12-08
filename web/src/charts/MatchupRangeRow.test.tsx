import { describe, expect, it } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { MatchupRangeRow, type MatchupRangeRowData } from './MatchupRangeRow'

const f = (v: number) => v.toFixed(2)
const row = (o: Partial<MatchupRangeRowData>): MatchupRangeRowData => ({
  key: 'epa', label: 'EPA per play', game: 0.2, season: 0.05, allowed: -0.02, league: 0.0, lo: -0.1, hi: 0.12, tip: <span>TIP BODY</span>, ...o,
})
const R = (rows: MatchupRangeRowData[]) => render(<MatchupRangeRow rows={rows} format={f} offColor="var(--team-home)" defColor="var(--team-away)" />)
const cx = (el: Element) => Number(el.getAttribute('cx'))

describe('MatchupRangeRow', () => {
  it('draws the band, a filled game dot and a season ring in the offense color, and a defense marker in the other', () => {
    const { container } = R([row({})])
    expect(screen.getByTestId('band')).toBeInTheDocument()
    expect(screen.getByTestId('league')).toBeInTheDocument()
    const game = screen.getByTestId('game')
    const season = screen.getByTestId('season')
    expect(game).toHaveAttribute('fill', 'var(--team-home)')
    expect(season).toHaveAttribute('stroke', 'var(--team-home)')
    expect(season).toHaveAttribute('fill', 'var(--surface-1)')
    expect(screen.getByTestId('allowed')).toHaveAttribute('stroke', 'var(--team-away)')
    expect(cx(game)).toBeGreaterThan(cx(season))
    expect(container.textContent).toContain('0.20')
  })

  it('omits markers for null values and says when there is no league range', () => {
    const { container } = R([row({ season: null, allowed: null, lo: null, hi: null })])
    expect(screen.queryByTestId('season')).toBeNull()
    expect(screen.queryByTestId('allowed')).toBeNull()
    expect(screen.queryByTestId('band')).toBeNull()
    expect(container.textContent).toContain('no league range')
  })

  it('shows the tip on focus', () => {
    R([row({})])
    expect(screen.queryByText('TIP BODY')).toBeNull()
    fireEvent.focus(screen.getByLabelText(/EPA per play/).querySelector('g[tabindex]')!)
    expect(screen.getByText('TIP BODY')).toBeInTheDocument()
  })
})
