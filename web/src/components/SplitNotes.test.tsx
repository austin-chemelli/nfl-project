import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { StatSplit, type Game, type TeamFile } from '../data/contract'
import { gameSplits, notesFor } from '../lib/statSplits'
import { Players } from '../pages/team/Players'
import { SplitNotes } from './SplitNotes'

afterEach(cleanup)

// real output of `nfl site` going into Week 15 (M37), trimmed
const pit = StatSplit.parse({ kind: 'qb', team: 'PIT', phase: 'passing', feature: 'strength.epa_pass_off', value: 0.1146, other: -0.0281, games: 3, games_other: 10, player: 'Aaron Rodgers', player_id: '00-0023459', sentence: 'PIT without Aaron Rodgers (3 games since Week 12): +0.11 EPA a dropback; -0.03 in his 10.', sub: 'Opponent-adjusted. A small sample.', label_text: "A new starter's first three games carried about 60% of their gap into the next four (131 new starters, 2006-2025)" })
const bal = StatSplit.parse({ kind: 'qb', team: 'BAL', phase: 'passing', feature: 'strength.epa_pass_off', value: -0.07, other: 0.24, games: 9, games_other: 4, sentence: 'BAL without Lamar Jackson (9 games since Week 5): -0.07 EPA a dropback; +0.24 in his 4.', sub: 'Opponent-adjusted.', label_text: null })
const last4 = StatSplit.parse({ kind: 'last4', team: 'PIT', phase: 'rushing', feature: 'strength.epa_rush_off', value: -0.252, other: -0.023, games: 4, games_other: 13, sentence: 'PIT last 4 games: -0.25 EPA a rush; -0.02 for the season.', sub: 'Opponent-adjusted.', label_text: 'Gaps this size over the last four games kept none of it beyond the season number over the next four (1,158 cases, 2006-2025): the season number is the better guide.' })
const usage = StatSplit.parse({ kind: 'usage', team: 'MIN', player: 'T.J. Hockenson', player_id: '00-0035229', mate: 'Gavin Bartholomew', mate_id: '00-0040215', unit: 'targets', value: 5.0, other: 1.8, games: 2, games_other: 4, sentence: 'When T.J. Hockenson sat (2 games): Gavin Bartholomew 5.0 targets a game, 1.8 in the 4 games they played together.', label_text: 'Shifts like this held about 63% the next time a key player sat, and 82% went the same way (374 cases, 2016-2025).' })

const game = { away: 'BAL', home: 'PIT', splits: { as_of_week: 15, away: [bal], home: [pit, last4] } } as unknown as Game

describe('stat splits', () => {
  it('puts each tape note under its feature, away team first, in the side color', () => {
    const n = notesFor(game, ['strength.epa_pass_off', 'strength.epa_off'])
    expect(n.map(({ s }) => s.team)).toEqual(['BAL', 'PIT'])
    expect(n.map(({ color }) => color)).toEqual(['var(--team-away)', 'var(--team-home)'])
    expect(notesFor(game, ['strength.epa_rush_off']).map(({ s }) => s.kind)).toEqual(['last4'])
    expect(notesFor(game, ['strength.epa_def'])).toEqual([])
    expect(gameSplits({ splits: null } as unknown as Game)).toEqual([])
  })

  it('shows the sentence with its counts, then the caveat and what history says', () => {
    render(<SplitNotes notes={notesFor(game, ['strength.epa_rush_off'])} />)
    const li = screen.getByTestId('split-notes').querySelector('li')!
    expect(li).toHaveTextContent('PIT last 4 games: -0.25 EPA a rush; -0.02 for the season.')
    expect(li).toHaveTextContent('kept none of it beyond the season number')
  })

  it('renders nothing when no split differs', () => {
    const { container } = render(<SplitNotes notes={[]} />)
    expect(container).toBeEmptyDOMElement()
  })

  it("adds who got the ball to the team's Players tab, only for usage splits", () => {
    const file = { analysis: null, health: null, leaders: null, splits: [usage, last4] } as unknown as TeamFile
    render(<Players file={file} />)
    expect(screen.getByRole('heading', { level: 3, name: 'Who got the ball when he sat' })).toBeInTheDocument()
    const rows = screen.getByTestId('team-usage').querySelectorAll('li')
    expect(rows).toHaveLength(1)
    expect(rows[0]).toHaveTextContent('Gavin Bartholomew 5.0 targets a game, 1.8 in the 4 games they played together')
  })

  it('puts who got the ball under Key absences, only for a key player listed there', async () => {
    const { KeyAbsences } = await import('../pages/game/PreviewHub')
    const { MemoryRouter } = await import('react-router')
    const st = (o: Record<string, unknown>) => ({ slot: 'TE', unit: 'offense', player: 'X', grp: 'TE', value_pts: null, status: null, reserve: false, p_play: 1, missing_pts: null, doubt: false, depth: [], key: true, weight: 1, ...o })
    const healthy = { health: 1, missing_pts: 0, full_pts: 1, out: 0, key_out: 0, reported: true }
    const g = (doubt: boolean) => ({
      game_id: 'g', week: 15, home: 'MIN', away: 'DET',
      health: { home: { ...healthy, starters: [st({ gsis_id: '00-0035229', player: 'T.J. Hockenson', doubt })] }, away: { ...healthy, starters: [] } },
      splits: { as_of_week: 15, home: [usage], away: [] },
    }) as never
    render(<MemoryRouter><KeyAbsences g={g(true)} /></MemoryRouter>)
    expect(screen.getByTestId('absence-usage-MIN')).toHaveTextContent('When T.J. Hockenson sat (2 games): Gavin Bartholomew 5.0 targets')
    cleanup()
    render(<MemoryRouter><KeyAbsences g={g(false)} /></MemoryRouter>)
    expect(screen.queryByTestId('absence-usage-MIN')).toBeNull()
  })
})
