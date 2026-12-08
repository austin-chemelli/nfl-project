import fs from 'node:fs'
import path from 'node:path'
import { render, screen, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { Game } from '../../data/contract'
import { LeadersSection } from './Leaders'

const raw = JSON.parse(fs.readFileSync(path.resolve(import.meta.dirname, '../../test/fixtures/site/game/2026_08_CAR_GB.json'), 'utf8'))
const leader = (player_id: string, name: string, pos: string, stats: Record<string, number>, per_game = 70) => ({ player_id, name, pos, games: 7, stats, per_game })
const game = (leaders: unknown) => Game.parse({ ...raw, leaders })

const LEADERS = {
  away: {
    passing: [leader('a1', 'Bryce Young', 'QB', { passing_yards: 1800, passing_tds: 12, passing_interceptions: 5 }, 257.1)],
    sacks: [leader('a2', 'Derrick Brown', 'DT', { def_sacks: 4.5, def_qb_hits: 9 })],
  },
  home: {
    passing: [leader('h1', 'Jordan Love', 'QB', { passing_yards: 2100, passing_tds: 15, passing_interceptions: 3 }, 300)],
    rushing: [
      leader('h2', 'Josh Jacobs', 'RB', { carries: 120, rushing_yards: 540, rushing_tds: 4 }, 77.1),
      leader('h3', 'Emanuel Wilson', 'RB', { carries: 40, rushing_yards: 180, rushing_tds: 1 }, 25.7),
      leader('h4', 'Third Back', 'RB', { carries: 10, rushing_yards: 30, rushing_tds: 0 }, 4.3),
    ],
  },
}

describe('LeadersSection', () => {
  it('shows both teams with names, lines and games, skipping a category neither has', () => {
    render(<LeadersSection g={game(LEADERS)} />)
    expect(screen.getByRole('heading', { name: /Players to watch/ })).toBeInTheDocument()
    const away = within(screen.getByTestId('leaders-away'))
    const home = within(screen.getByTestId('leaders-home'))
    expect(away.getByText('Bryce Young')).toBeInTheDocument()
    expect(away.getByText(/1,800 yds, 12 TD, 5 INT/)).toBeInTheDocument()
    expect(away.getByText(/257\.1 yds a game/)).toBeInTheDocument()
    expect(away.getByText(/4\.5 sacks, 9 QB hits/)).toBeInTheDocument()
    expect(home.getByText('Jordan Love')).toBeInTheDocument()
    expect(home.getByText('Josh Jacobs')).toBeInTheDocument()
    expect(home.getByText('Emanuel Wilson')).toBeInTheDocument()
    expect(home.queryByText('Third Back')).toBeNull() // rushing shows two
    expect(home.queryByText('Sacks')).toBeNull() // this team has none
    expect(screen.queryByText('Receiving')).toBeNull() // neither team has it
    expect(screen.queryByText('Tackles')).toBeNull()
  })

  it('renders nothing when leaders is null', () => {
    const { container } = render(<LeadersSection g={game(null)} />)
    expect(container).toBeEmptyDOMElement()
  })
})
