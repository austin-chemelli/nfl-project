import { render, screen, within } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router'
import { describe, expect, it } from 'vitest'
import type { Game } from '../../data/contract'
import { stubFetch } from '../../test/render'
import { betsLede, modelWords } from './bets'
import { BetsView } from './BetsView'

const side = (team: string, s: 'home' | 'away', view: 'target' | 'avoid' | 'none', label: string) => ({ side: s, team, view, label, price: 150 }) as never
const card = (sides: never[]) => ({ sides }) as never

describe('the Bets card on the line tab (Austin, 2026-12-11)', () => {
  it('one sentence per game', () => {
    expect(betsLede(card([side('MIN', 'away', 'target', 'Underdog, Student agrees'), side('SF', 'home', 'avoid', 'Pricey favorite')]))).toBe("MIN +150 is one of this week's targets: underdog, the model agrees.")
    expect(betsLede(card([side('TB', 'away', 'avoid', 'Long shot'), side('DET', 'home', 'avoid', 'Model too far off')]))).toMatch(/^Both sides are on the skip list/)
    expect(betsLede(card([side('NYJ', 'away', 'none', 'x'), side('LAC', 'home', 'avoid', 'x')]))).toBe('Nothing to target here, and LAC is a skip.')
    expect(modelWords('Student likes it less')).toBe('The model likes it less')
  })

  const renderView = (g: Partial<Game>) => {
    stubFetch()
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    return render(
      <QueryClientProvider client={client}>
        <MemoryRouter><BetsView g={{ season: 2026, week: 11, game_id: '2026_11_MIN_SF', ...g } as Game} /></MemoryRouter>
      </QueryClientProvider>,
    )
  }

  it("shows each side's verdict from this week's card", async () => {
    renderView({})
    const v = await screen.findByTestId('bets-view')
    expect(v).toHaveTextContent(/^MIN [+−-]\d+ is one of this week's targets/)
    expect(within(screen.getByTestId('bet-away')).getByText('Target')).toBeInTheDocument()
    expect(within(screen.getByTestId('bet-home')).getByText('Skip')).toBeInTheDocument()
    expect(screen.queryByText(/Student/)).toBeNull()
  })

  it("says the card is still to come for a later week, and stays quiet for a past one", async () => {
    renderView({ week: 12, game_id: '2026_12_MIN_SF' })
    expect(await screen.findByTestId('bets-pending')).toHaveTextContent("The Bets card for Week 12 isn't out yet.")
  })
})
