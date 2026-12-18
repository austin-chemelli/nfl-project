import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { renderRoute } from '../../test/render'
import { WhatChanged } from '../slate/WhatChanged'
import { newsRecord } from './news'

const FIX = path.resolve(import.meta.dirname, '../../test/fixtures')
const GAME = 'site/game/2026_08_CAR_GB.json'
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'whats-new-'))
afterAll(() => fs.rmSync(tmp, { recursive: true, force: true }))

/** The fixtures with CAR @ GB's record turned into a v4 one. */
function v4(edit: (n: Record<string, unknown>) => void): string {
  const root = fs.mkdtempSync(path.join(tmp, 'r-'))
  fs.cpSync(path.join(FIX, 'site'), path.join(root, 'site'), { recursive: true })
  const g = JSON.parse(fs.readFileSync(path.join(FIX, GAME), 'utf8'))
  g.narrative.schema_version = '4'
  edit(g.narrative)
  fs.writeFileSync(path.join(root, GAME), JSON.stringify(g))
  return root
}

const URL_ = 'https://www.example.com/a'
const item = (team: string | null, kind: string, text: string, impact: number, why: string | null = null) => ({ team, kind, text, why, impact, source_url: URL_ })

describe("Key news, What's new (M38)", () => {
  it('lists the items across both teams, at most four, with why only where given', async () => {
    renderRoute('/game/2026_08_CAR_GB', v4((n) => {
      n.whats_new = [
        item('CAR', 'qb', 'Bryce Young is out; Andy Dalton starts.', -2),
        item('GB', 'lineup', 'Both starting tackles are out.', -1, "Carolina's pass rush is among the best."),
        item(null, 'stakes', 'A Green Bay win clinches the division.', 0),
        item('GB', 'return', 'Jayden Reed is back.', 1),
        item('CAR', 'injury', 'A fifth item that should not show.', -1),
      ]
    }))
    const list = await screen.findByTestId('whats-new')
    const items = within(list).getAllByRole('listitem')
    expect(items).toHaveLength(4)
    expect(items[0]).toHaveTextContent(/CAR.*Bryce Young is out; Andy Dalton starts\./)
    expect(items[1]).toHaveTextContent("Carolina's pass rush is among the best.")
    expect(items[2]).toHaveTextContent(/^•Game/)
    expect(list).not.toHaveTextContent(/Why:/)
    expect(screen.queryByTestId('news-CAR')).toBeNull() // the per-team notes give way to the list
  })

  it('says so when nothing is new, and flags only a backup the list does not name', async () => {
    renderRoute('/game/2026_08_CAR_GB', v4((n) => {
      n.whats_new = []
      ;(n.home as Record<string, unknown>).qb_status = 1 // questionable: no flag in v4
      ;(n.away as Record<string, unknown>).qb_status = 2
      ;(n.away as Record<string, unknown>).qb_name = 'Andy Dalton'
    }))
    const list = await screen.findByTestId('whats-new')
    expect(list).toHaveTextContent('Nothing new beyond the injury report this week.')
    expect(list).toHaveTextContent('CAR Andy Dalton: backup expected to start')
    expect(list).not.toHaveTextContent(/^GB /)
  })

  it('an unconfirmed quarterback is never flagged', async () => {
    renderRoute('/game/2026_08_CAR_GB', v4((n) => {
      n.whats_new = []
      Object.assign(n.away as object, { qb_status: 0, qb_unconfirmed: true })
    }))
    const list = await screen.findByTestId('whats-new')
    expect(list).not.toHaveTextContent(/backup/)
  })

  it('the news record reads in words', () => {
    expect(newsRecord({ games: 56, moved: 30, better: 21, worse: 9 })).toBe('news has moved 30 games this season: better in 21, worse in 9')
    expect(newsRecord({ games: 4, moved: 0, better: 0, worse: 0 })).toBeNull()
    expect(newsRecord(null)).toBeNull()
  })

  it("This Week's note links each item to its game and source", () => {
    const games = [{ game_id: '2026_15_JAX_HOU', away: 'JAX', home: 'HOU' }] as Parameters<typeof WhatChanged>[0]['games']
    render(
      <MemoryRouter>
        <WhatChanged games={games} items={[{ game_id: '2026_15_JAX_HOU', team: 'JAX', kind: 'qb', text: 'Lawrence is out; Ewers starts.', impact: -2, source_url: URL_ }]} />
      </MemoryRouter>,
    )
    const li = within(screen.getByTestId('what-changed')).getByRole('listitem')
    expect(li).toHaveTextContent(/▼▼JAXLawrence is out; Ewers starts\. JAX @ HOU · source/)
    expect(within(li).getByRole('link', { name: 'JAX @ HOU' })).toHaveAttribute('href', '/game/2026_15_JAX_HOU')
    expect(within(li).getByRole('link', { name: 'source' })).toHaveAttribute('href', URL_)
  })

  it('nothing on This Week when no record has items', () => {
    const { container } = render(<MemoryRouter><WhatChanged games={[]} items={[]} /></MemoryRouter>)
    expect(container).toBeEmptyDOMElement()
  })
})
