import { describe, expect, it } from 'vitest'
import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { renderRoute } from '../../test/render'

describe('Method page', () => {
  it('explains the three lines, points to the starting points on Build, links the locks and shows data freshness', async () => {
    renderRoute('/method')
    expect(await screen.findByText(/three lines/)).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: /^Starting points \(on Build\)/ })).toBeInTheDocument()
    expect(screen.queryByRole('heading', { level: 3, name: 'The Analyst' })).toBeNull() // the cards moved to Build
    expect(screen.getAllByRole('link', { name: 'Build' }).some((a) => a.getAttribute('href') === '/build#starting-points')).toBe(true)
    expect(screen.getByRole('link', { name: /browse the lock files/ })).toHaveAttribute('href', 'https://github.com/austin-chemelli/nfl-project/tree/main/public/predictions')
    // freshness is on the data tab
    await userEvent.click(screen.getByRole('tab', { name: 'Data' }))
    expect(await screen.findByText('2026-10-27 22:46 UTC')).toBeInTheDocument()
    expect(screen.getByText('pbp')).toBeInTheDocument()
  })

  it('has the null-rate audit behind a disclosure', async () => {
    renderRoute('/method?tab=data')
    expect(await screen.findByText(/Show the \d+ columns with the most missing values/)).toBeInTheDocument()
  })
})
