import fs from 'node:fs'
import path from 'node:path'
import { fireEvent, render, screen, within } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { RetroGame } from '../../../data/contract'
import { DriveByDrive } from './Drives'

vi.mock('../../../charts/useWidth', () => ({ useWidth: () => [() => undefined, 600] }))

const load = (name: string) => RetroGame.parse(JSON.parse(fs.readFileSync(path.resolve(import.meta.dirname, `../../../test/fixtures/site/retro/${name}.json`), 'utf8')))

describe('DriveByDrive', () => {
  it('shows a plays panel for the selected drive, with a chip for the interception', () => {
    render(<DriveByDrive r={load('2026_13_PHI_ARI')} />)
    expect(screen.getByText('Tap or click a drive to see its plays.')).toBeInTheDocument()
    fireEvent.click(screen.getAllByTestId('drive-row')[8])
    const panel = screen.getByTestId('drive-plays')
    expect(within(panel).getByRole('heading')).toHaveTextContent('Q2 · ARI drive 9 · Interception, returned for a PHI touchdown')
    expect(within(panel).getAllByTestId('snap').length).toBeGreaterThan(3)
    expect(within(panel).getByText('INT')).toBeInTheDocument()
    expect(within(panel).getByText('Kickoff')).toBeInTheDocument()
    fireEvent.click(within(panel).getByRole('button', { name: 'Next drive' }))
    expect(screen.getByTestId('drive-plays')).toHaveTextContent('drive 10')
  })

  it('has no panel for a record without plays (older schema)', () => {
    const r = load('2026_13_PHI_ARI')
    const old = { ...r, drives: r.drives?.map(({ snaps: _s, away_score: _a, home_score: _h, turnover: _t, defense_td: _d, ...rest }) => rest) }
    render(<DriveByDrive r={old} />)
    expect(screen.queryByText(/Tap or click a drive/)).toBeNull()
    fireEvent.click(screen.getAllByTestId('drive-row')[0])
    expect(screen.queryByTestId('drive-plays')).toBeNull()
    expect(screen.queryAllByTestId('drive-score')).toHaveLength(0)
  })

  it('renders nothing for a record without drives (CAR_GB)', () => {
    const { container } = render(<DriveByDrive r={load('2026_08_CAR_GB')} />)
    expect(container).toBeEmptyDOMElement()
  })
})
