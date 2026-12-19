import fs from 'node:fs'
import path from 'node:path'
import { cleanup, render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, describe, expect, it } from 'vitest'
import { Game, type PastResult } from '../../data/contract'
import { LastFour } from './LastFour'

const FIX = path.resolve(import.meta.dirname, '../../test/fixtures/site')
const game = () => Game.parse(JSON.parse(fs.readFileSync(path.join(FIX, 'game/2026_14_TB_BAL.json'), 'utf8')))
const show = (g: Game) => render(<MemoryRouter><LastFour g={g} /></MemoryRouter>)

afterEach(cleanup)

describe('Last four games (Preview)', () => {
  it("lists each team's four results, most recent first, each linking to its game", () => {
    show(game())
    const bal = screen.getByTestId('last-four-BAL')
    const links = within(bal).getAllByRole('link')
    expect(links).toHaveLength(4)
    expect(links[0]).toHaveAttribute('href', '/game/2026_12_BAL_HOU')
    expect(links[0]).toHaveAccessibleName('Wk 12: Lost 23–26 @ HOU')
    expect(within(bal).getByText('0–4')).toBeInTheDocument()
    expect(within(screen.getByTestId('last-four-TB')).getAllByRole('link')).toHaveLength(4)
  })

  it('says so for a team with no games yet, and hides when neither has one', () => {
    const g = game()
    show({ ...g, last_games: { home: [], away: g.last_games!.away } })
    expect(within(screen.getByTestId('last-four-BAL')).getByText('No games yet this season.')).toBeInTheDocument()
    cleanup()
    const { container } = show({ ...g, last_games: { home: [], away: [] } })
    expect(container).toBeEmptyDOMElement()
  })

  it('renders nothing on an old file without the field', () => {
    const { container } = show({ ...game(), last_games: null })
    expect(container).toBeEmptyDOMElement()
  })

  it('labels playoff rounds and counts ties', () => {
    const r = (result: PastResult['result'], game_type = 'REG'): PastResult => ({ game_id: `x${result}${game_type}`, week: 19, game_type, opp: 'KC', site: 'neutral', pts: 20, opp_pts: 20, result })
    const g = game()
    show({ ...g, last_games: { home: [r('W', 'WC')], away: [r('W'), r('L'), r('T'), r('W', 'DIV')] } })
    expect(within(screen.getByTestId('last-four-BAL')).getByRole('link')).toHaveAccessibleName('WC: Won 20–20 vs KC (neutral site)')
    expect(within(screen.getByTestId('last-four-TB')).getByText('2–1–1')).toBeInTheDocument()
  })
})
