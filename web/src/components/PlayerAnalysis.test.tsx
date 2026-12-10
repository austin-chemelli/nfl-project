import { cleanup, render, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { Backup, PlayerClaim, PlayerForm, TeamFile } from '../data/contract'
import { lately, sortBackups } from '../lib/playerAnalysis'
import { Players } from '../pages/team/Players'
import { BackupRow, ClaimCard } from './PlayerAnalysis'

afterEach(cleanup)

// real output of `nfl site` for TEN @ DET, Week 14 (M32), trimmed
const claim = PlayerClaim.parse({ kind: 'edge', direction: 'up', gsis_id: '00-0036624', name: 'Alim McNeill', team: 'DET', opp: 'TEN', games: 11, usual: 1.55, allowed: 1.68, rank: 4, units: 32, rank_words: '4th most of 32', rate: 0.208, rate_usual: 0.17, history_n: 1585, badge: 'stable', split_half_r: 0.412, sentence: "Alim McNeill (1.6 pressures a game): TEN's protection allows 1.7 pressures a game more than its opponents' rushers usually get, 4th most of 32.", history: 'Big games against a bottom-five protection: 21%, against 17% in all games' })
const moore = Backup.parse({ slot: 'LDE', grp: 'EDGE', key: true, starter: { name: 'Aidan Hutchinson', gsis_id: '00-0037236', status: 'IR' }, sub: { name: 'Derrick Moore', gsis_id: '00-0041441', starts_now: 4, starts: 4, draft: '2nd-round pick, in the league since 2026' }, measure: { label: 'pressures per game', unit: 'pressures/game', sub_rate: 1.333, sub_n: 9.0, sub_est: 1.472, small: false, starter_rate: 3.08, starter_n: 25.0, starter_est: 2.745, prior_band: '2nd-3rd', prior_rate: 1.627, prior_players: 64, league: 1.698 }, verdict: 'a big drop', room: { rank: 9, now_rank: 27 }, sentence: 'Derrick Moore steps in for Aidan Hutchinson (4 starts this season).' })
const zavala = Backup.parse({ slot: 'LG', grp: 'OL', key: true, starter: { name: 'Peter Skoronski', gsis_id: '00-0039034', status: 'IR' }, sub: { name: 'Chandler Zavala', gsis_id: '00-0038536', starts_now: 2, starts: 4, draft: '4th-round pick, in the league since 2023' }, measure: null, verdict: null, room: { rank: 15, now_rank: 20 }, sentence: 'Chandler Zavala steps in for Peter Skoronski (2 starts this season).' })

describe('ClaimCard', () => {
  it('names the player, what the opponent gives up and the two historical rates with the badge', () => {
    render(<ul><ClaimCard c={claim} /></ul>)
    const card = screen.getByTestId('claim-00-0036624')
    expect(card).toHaveTextContent('Alim McNeill')
    expect(card).toHaveTextContent("1.6 pressures a game · TEN's line gives rushers 1.7 pressures more than usual (4th most of 32)")
    expect(card).toHaveTextContent('Big games in this spot: 21%, against 17% in all games')
    expect(within(card).getByText('stable')).toBeInTheDocument()
  })
})

describe('BackupRow', () => {
  it('shows both records and the read when the position has a measure', () => {
    render(<ul><BackupRow b={moore} /></ul>)
    const row = screen.getByTestId('backup-LDE')
    expect(row).toHaveTextContent('Derrick Moore for Aidan Hutchinson ★')
    expect(row).toHaveTextContent('1.3 pressures per game on 9 games · Hutchinson 3.1')
    expect(row).toHaveTextContent('a big drop')
  })
  it('falls back to the room rank and says there is no read without a measure', () => {
    render(<ul><BackupRow b={zavala} /></ul>)
    const row = screen.getByTestId('backup-LG')
    expect(row).toHaveTextContent('Room #15 at full strength, about #20 now')
    expect(row).toHaveTextContent('no read')
  })
  it('sorts key players with a read first', () => {
    expect(sortBackups([zavala, moore]).map((b) => b.slot)).toEqual(['LDE', 'LG'])
  })
})

describe('lately', () => {
  const f = (o: Partial<PlayerForm>) => PlayerForm.parse({ kind: 'rb', gsis_id: 'x', name: 'X', games: 8, unit: 'rushing yards', usual: 44, last3: 38, before: 48, lately: -10, ...o })
  it('names only a swing of a quarter of his usual and the kind floor', () => {
    expect(lately(f({})).tone).toBe('flat') // 10 yards is under the 15-yard floor
    expect(lately(f({ lately: -20, before: 60 }))).toEqual({ text: '−20 a game', tone: 'down' })
    expect(lately(f({ kind: 'edge', usual: 1.73, last3: 0.67, before: 2.12, lately: -1.46 })).tone).toBe('down')
    expect(lately(f({ lately: null, before: null })).tone).toBe('none')
  })
})

describe('team Players tab', () => {
  it('leads with lately and who steps in before the health sections', () => {
    const file = {
      analysis: { week: 14, opponent: 'TEN', claims: [claim], backups: [zavala, moore],
        form: [PlayerForm.parse({ kind: 'edge', gsis_id: 'k', name: "K'Lavon Chaisson", games: 11, unit: 'pressures', usual: 1.73, last3: 0.67, before: 2.12, lately: -1.46 })] },
      health: null, leaders: null,
    } as unknown as TeamFile
    render(<Players file={file} />)
    const heads = screen.getAllByRole('heading', { level: 3 }).map((h) => h.textContent)
    expect(heads).toEqual(['Who matters, lately', 'Against TEN, Week 14', 'Out, and who steps in'])
    expect(screen.getByTestId('team-form')).toHaveTextContent("K'Lavon Chaisson")
    expect(screen.getAllByTestId(/^backup-/).map((r) => r.getAttribute('data-testid'))).toEqual(['backup-LDE', 'backup-LG'])
  })
})

describe('Key absences', () => {
  it("lists each team's key players out or in doubt, ruled out first, and says when everyone is available", async () => {
    const { KeyAbsences } = await import('../pages/game/PreviewHub')
    const st = (o: Record<string, unknown>) => ({ slot: 'QB', unit: 'offense', player: 'X', grp: 'QB', value_pts: null, status: null, reserve: false, p_play: 1, missing_pts: null, doubt: false, depth: [], key: true, weight: 1, ...o })
    const g = {
      game_id: 'g', week: 14, home: 'DET', away: 'TEN',
      health: {
        home: { health: 0.9, missing_pts: 0, full_pts: 1, out: 2, key_out: 2, reported: true, starters: [
          st({ slot: 'WR1', player: 'Questionable Guy', status: 'Questionable', p_play: 0.7 }),
          st({ slot: 'LDE', player: 'Aidan Hutchinson', status: 'IR', reserve: true, p_play: 0, eligible_week: 16 }),
          st({ slot: 'RB', player: 'Not Key', status: 'Out', p_play: 0, key: false }),
          st({ slot: 'TE', player: 'Long Gone', status: 'IR', reserve: true, p_play: 0, eligible_week: 7 }),
          st({ slot: 'QB', player: 'Jared Goff' }),
        ] },
        away: { health: 1, missing_pts: 0, full_pts: 1, out: 0, key_out: 0, reported: true, starters: [st({ player: 'Cam Ward' })] },
      },
    } as never
    const { MemoryRouter } = await import('react-router')
    render(<MemoryRouter><KeyAbsences g={g} /></MemoryRouter>)
    const det = screen.getByTestId('absences-DET')
    expect(within(det).getAllByRole('listitem').map((li) => li.textContent)).toEqual(['Aidan Hutchinson LDE · IR, eligible Wk 16', 'Long Gone TE · IR, could return', 'Questionable Guy WR · questionable'])
    expect(screen.getByTestId('absences-TEN')).toHaveTextContent('Every key player is available.')
  })
})

describe("How they'll attack", () => {
  it('shows each habit as a short row with its badge, marks the area column and rings the receiver who lives there', async () => {
    const { AttackColumn } = await import('./HowTheyAttack')
    const side = {
      offense: 'CHI', defense: 'MIA',
      lines: [{ habit: 'area_outside_short', value: 0.0554, league: 0, rank: 4, units: 32, direction: 'most', badge: 'some', repeat_r: 0.19, player: 'Colston Loveland', gsis_id: 'cl', sentence: "Offenses throw short to the outside against MIA 6 points more often than they usually do (4th most). That's where Colston Loveland gets 39% of his targets." },
        { habit: 'blitz', value: 0.2187, league: 0.3122, rank: 30, units: 32, direction: 'least', badge: 'stable', repeat_r: 0.76, player: null, gsis_id: null, sentence: 'MIA blitzes on 22% of dropbacks (3rd fewest; league 31%).' }],
      receivers: [{ gsis_id: 'cl', name: 'Colston Loveland', grp: 'TE', games: 10, targets_pg: 5.5, team_share: 0.18, areas: { behind: 0.164, middle_short: 0.279, outside_short: 0.393, deep: 0.164 }, adot: 6.6, yac: 4.9 }],
    } as never
    render(<AttackColumn side={side} color="red" />)
    const short = screen.getByTestId('habit-area_outside_short')
    expect(short).toHaveTextContent('Short outside · Colston Loveland')
    expect(short).toHaveTextContent('+6 pts')
    expect(short.getAttribute('title')).toContain("That's where Colston Loveland gets 39%")
    expect(within(short).getByRole('img', { name: '4th most of 32' })).toBeInTheDocument()
    const blitz = screen.getByTestId('habit-blitz')
    expect(blitz).toHaveTextContent('22%lg 31%')
    expect(within(blitz).getByText('stable')).toBeInTheDocument()
    expect(within(blitz).getByRole('img', { name: '3rd least of 32' })).toBeInTheDocument()
    expect(screen.getByRole('columnheader', { name: 'Short out' })).toHaveTextContent('▲ Short out')
    const row = screen.getByRole('img', { name: /Colston Loveland's targets: behind the line 16%, short throws to the outside 39%, short throws over the middle 28%, deep 16%/ })
    expect(row).toBeInTheDocument()
  })
})
