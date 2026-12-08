import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { RetroGame } from '../../data/contract'
import { youRow } from './helpers'
import { Retro } from './Retro'

const FIX = path.resolve(import.meta.dirname, '../../test/fixtures/site/retro/2026_08_CAR_GB.json')
const r = RetroGame.parse(JSON.parse(fs.readFileSync(FIX, 'utf8')))

describe('Retro', () => {
  it('adds the reader\'s own line to the forecasts, graded in the browser and marked unofficial (ADR 0034)', () => {
    const away = r.result.margin < 0
    const you = { p_home: away ? 0.3 : 0.7, spread_home: away ? -4 : 4 }
    const row = youRow(r, you)
    expect(row).toMatchObject({ model_id: 'you', right: true, pick: away ? r.away : r.home, best: false })
    expect(row.log_loss).toBeCloseTo(-Math.log(0.7), 6)
    expect(row.spread_error).toBeCloseTo(Math.abs(you.spread_home - r.result.margin), 6)
    render(<Retro r={r} you={you} />)
    const tr = screen.getByText('unofficial').closest('tr') as HTMLElement
    expect(within(tr).getByText('✓ right')).toBeInTheDocument()
  })

  it('renders headlines and the forecast table with the best model highlighted', () => {
    const { container } = render(<Retro r={r} />)
    expect(screen.getAllByText(/Green Bay lost 3 of its 3 fumbles/, { selector: 'li' }).length).toBeGreaterThan(0)
    expect(screen.queryByText(/came closest/)).toBeNull()
    const best = container.querySelectorAll('tr[data-best]')
    expect(best).toHaveLength(1)
    expect(within(best[0] as HTMLElement).getByText('The Traditionalist')).toBeInTheDocument()
    expect(within(best[0] as HTMLElement).getByText('Best')).toBeInTheDocument()
    const market = screen.getByText('Market at lock').closest('tr') as HTMLElement
    expect(within(market).getByText('reference')).toBeInTheDocument()
  })

  it('opens with the deserved-to-win meter, how it adds up and the key points', () => {
    render(<Retro r={r} />)
    expect(screen.getByTestId('deserved-headline')).toHaveTextContent('GB 79%')
    expect(screen.getByRole('img', { name: 'Deserved to win: GB 79%, CAR 21%' })).toBeInTheDocument()
    expect(screen.getByText('✓ won')).toBeInTheDocument() // CAR won the game
    expect(screen.getByText(/GB deserved to win: 79%, the plays were worth 3\.4 points to GB, but CAR won by 3\./)).toBeInTheDocument()
    // How it adds up: the plays, the bounces, everything else, the final
    const ladder = screen.getByTestId('ladder')
    expect(ladder).toHaveTextContent(/GB by 3\.4/)
    expect(ladder).toHaveTextContent(/CAR by 3/)
    expect(screen.getByText('No garbage time: every snap counted in full.')).toBeInTheDocument()
    expect(screen.queryAllByText('context')).toHaveLength(0) // success rate and third downs aren't in the meter
    expect(screen.queryByText('Third downs faced')).toBeNull()
    expect(screen.getByText('Key points')).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: /^Played like/ })).toBeNull()
    expect(screen.getByText(/that is garbage time/)).toBeInTheDocument()
  })

  it('keeps played-like on a retro from before schema 8, and its inputs only from schema 3', () => {
    const v7 = { ...r, deserved: undefined }
    const { unmount } = render(<Retro r={v7} />)
    expect(screen.getByRole('img', { name: /Played like: GB 61%, CAR 39%/ })).toBeInTheDocument()
    expect(screen.getByText('decides it')).toBeInTheDocument()
    expect(screen.getByText(/Before any plays, the home side wins 59% of the time\. GB's edge of 0\.009 EPA a play moves GB to 61%\./)).toBeInTheDocument()
    expect(screen.queryByTestId('deserved-headline')).toBeNull()
    unmount()
    const old = structuredClone(v7)
    Object.assign(old.played_like, { home_epa: null, away_epa: null, home_success: null, away_success: null, p_base: null })
    render(<Retro r={old} />)
    expect(screen.queryByText('decides it')).toBeNull()
  })

  it('names when garbage time began', () => {
    const late = structuredClone(r)
    Object.assign(late.deserved!, { garbage_clock: 'Q4 9:15', garbage_t: 3045, snaps_full: 95, snaps: 118 })
    render(<Retro r={late} />)
    expect(screen.getByText('Garbage time from Q4 9:15; 95 of 118 snaps counted in full.')).toBeInTheDocument()
  })

  it('folds the swing plays into the deserved ladder from schema 8, keeps them before, and hides Global', () => {
    const { unmount } = render(<Retro r={r} />)
    expect(screen.queryByRole('heading', { name: /^Swing plays/ })).toBeNull()
    expect(screen.getByTestId('ladder-bounces')).toBeInTheDocument() // the pure-luck part lives here now
    expect(screen.queryByText(/Global fit/)).toBeNull()
    unmount()
    render(<Retro r={{ ...r, deserved: undefined }} />)
    expect(screen.getByRole('heading', { name: /^Swing plays/ })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Variance' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Pure luck' })).toBeInTheDocument()
    expect(screen.getByText('CAR +14.9')).toBeInTheDocument() // GB net −9.6, CAR +5.3
  })

  it('shows who won each phase, and nothing on a record without them', () => {
    const { container, unmount } = render(<Retro r={r} />)
    expect(screen.getByRole('heading', { name: /^Phase by phase/ })).toBeInTheDocument()
    expect(screen.getByText('CAR won 4 of 7 contested phases')).toBeInTheDocument() // GB 3, one even
    expect(container.querySelectorAll('[data-won]')).toHaveLength(7)
    expect(screen.getByText('2 of 4')).toBeInTheDocument()
    unmount()
    render(<Retro r={{ ...r, phases: [] }} />)
    expect(screen.queryByRole('heading', { name: /^Phase by phase/ })).toBeNull()
  })

  it('names the most valuable group', () => {
    render(<Retro r={r} />)
    // defaults to the best model (Traditionalist); its most valuable group is labeled
    expect(screen.getByText(/Most valuable for The Traditionalist/)).toBeInTheDocument()
    expect(screen.getByText(/read their order, not their size/)).toBeInTheDocument()
  })

  it('switches approach in the groups section', async () => {
    render(<Retro r={r} />)
    await userEvent.click(within(screen.getByRole('radiogroup', { name: 'Approach' })).getByRole('radio', { name: 'Analyst' }))
    expect(screen.getByText(/Most valuable for The Analyst/)).toBeInTheDocument()
    expect(screen.getByText('Offensive scheme', { selector: 'b' })).toBeInTheDocument()
  })

  it('renders a week-1 retro with no season-to-date or league values', () => {
    const w1 = structuredClone(r)
    for (const t of [w1.teams.home, w1.teams.away]) for (const e of t.efficiency) Object.assign(e, { season: null, league: null, season_games: 0 })
    render(<Retro r={w1} />)
    expect(screen.getByRole('heading', { name: /^Efficiency/ })).toBeInTheDocument()
    expect(screen.getByTestId('ladder')).toBeInTheDocument()
  })

  it('puts "How it unfolded" right after the headlines, with the turning points matching the marks', () => {
    const { container } = render(<Retro r={r} />)
    const heads = [...container.querySelectorAll('h2')].map((h) => h.textContent)
    const order = ['Deserved to win', 'How it unfolded'] // a record without a story keeps the old order
    expect(heads.slice(0, 2).map((t, i) => t?.startsWith(order[i]))).toEqual([true, true])
    expect(heads.some((t) => t?.startsWith('Played like'))).toBe(false)
    expect(screen.getByText(/CAR won 23–20 after its win chance fell to 16% in Q2\./)).toBeInTheDocument()
    const items = screen.getAllByRole('listitem').filter((li) => li.closest('details'))
    const marks = screen.getAllByTestId('wp-mark')
    expect(items).toHaveLength(marks.length)
    expect(items[1]).toHaveTextContent('Q4 3:02 · GB: CAR win chance 36% → 79% (+43 pts). (Shotgun) J.Love')
    expect(items[1]).toHaveTextContent('Counted in: Fumble recoveries.')
    expect(screen.getByText('Turning points')).toBeInTheDocument()
    expect(screen.getByText(/not one of this site's approaches/)).toBeInTheDocument()
  })

  it('renders the strip and Drive by drive with drives, and neither without', () => {
    const drives = [{ n: 1, team: 'CAR', qtr: 1, t0: 0, t1: 171, start_yl: 25, end_yl: 40, plays: 6, result: 'Punt' }, { n: 2, team: 'GB', qtr: 1, t0: 180, t1: 400, start_yl: 20, end_yl: 99, plays: 9, result: 'Touchdown' }]
    const { unmount } = render(<Retro r={{ ...r, drives }} />)
    expect(screen.getAllByTestId('drive-segment')).toHaveLength(2)
    expect(screen.getByRole('heading', { name: /Drive by drive/ })).toBeInTheDocument()
    expect(screen.getByText('CAR scored on 0 of 1 drives, GB on 1 of 1.')).toBeInTheDocument()
    unmount()
    render(<Retro r={{ ...r, drives: null }} />)
    expect(screen.queryByTestId('drive-segment')).toBeNull()
    expect(screen.queryByRole('heading', { name: /Drive by drive/ })).toBeNull()
  })

  it('opens a schema-9 record with the story, then deserved to win, without key points or swing plays', () => {
    const fix = path.resolve(import.meta.dirname, '../../test/fixtures/site/retro/2026_13_PHI_ARI.json')
    const v9 = RetroGame.parse(JSON.parse(fs.readFileSync(fix, 'utf8')))
    const { container } = render(<div data-matchup><Retro r={v9} /></div>)
    const heads = [...container.querySelectorAll('h2')].map((h) => h.textContent ?? '')
    expect(heads.slice(0, 3).map((t) => t.split('?')[0])).toEqual(['How it went', 'Deserved to win', 'Drive by drive'])
    expect(screen.getByText(/ARI won 39–38 after trailing by 15 in the third quarter\./)).toBeInTheDocument()
    expect(screen.queryByText('Key points')).toBeNull()
    expect(screen.queryByRole('heading', { name: /^Swing plays/ })).toBeNull()
  })

  it('renders no win-probability section when wp_series is null or missing', () => {
    const { unmount } = render(<Retro r={{ ...r, wp_series: null }} />)
    expect(screen.queryByRole('heading', { name: /How it unfolded/ })).toBeNull()
    expect(screen.queryByText('Turning points')).toBeNull()
    unmount()
    const { wp_series: _omit, ...rest } = r
    render(<Retro r={rest as typeof r} />)
    expect(screen.queryByRole('heading', { name: /How it unfolded/ })).toBeNull()
  })
})
