import { cleanup, render, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import type { Leader, TeamLeaders } from '../../data/contract'
import { Leaders } from './Leaders'

afterEach(cleanup)

const L = (name: string, pos: string, games: number, stats: Record<string, number>, per_game: number): Leader =>
  ({ player_id: name, name, pos, games, stats, per_game }) as Leader

const leaders: TeamLeaders = {
  passing: [L('Bryce Young', 'QB', 9, { passing_yards: 2816, passing_tds: 19, passing_interceptions: 7 }, 312.9)],
  sacks: [L('Derrick Brown', 'DT', 1, { def_sacks: 1.5, def_qb_hits: 4 }, 1.5)],
  rushing: [],
}

describe('Leaders', () => {
  it('shows one card per category with rows, in the shared order, skipping empty ones', () => {
    render(<Leaders leaders={leaders} />)
    const heads = screen.getAllByRole('heading', { level: 4 }).map((h) => h.textContent)
    expect(heads).toEqual(['Passing', 'Sacks'])
    const passing = within(screen.getByRole('region', { name: 'Passing' }))
    expect(passing.getByText('Bryce Young')).toBeInTheDocument()
    expect(passing.getByText('2,816 yds, 19 TD, 7 INT')).toBeInTheDocument()
    expect(passing.getByText('312.9 yds a game · in 9 games')).toBeInTheDocument()
    const sacks = within(screen.getByRole('region', { name: 'Sacks' }))
    expect(sacks.getByText('1.5 sacks, 4 QB hits')).toBeInTheDocument()
    expect(sacks.getByText('in 1 game')).toBeInTheDocument()
  })
})
