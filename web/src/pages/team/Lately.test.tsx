import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { TeamForm } from '../../data/contract'
import { TeamLately } from './Lately'

afterEach(cleanup)

const form = TeamForm.parse({
  team: 'BAL',
  as_of_week: 14,
  games: 12,
  stories: [
    { kind: 'record', since_week: 6, direction: 'worse', sentence: '0-7 since Week 6 (4-1 before)', sub: null, watch: null, label_text: null, preview: false },
    {
      kind: 'shift', since_week: 8, direction: 'worse', sentence: 'Sacks allowed up', sub: null, watch: null, label_text: 'Past shifts held about half', preview: false,
      phase: 'pass_pro', label: 'Pass protection', unit: 'share of dropbacks ending in sacks', before: 0.05, since: 0.09, season: 0.07, band: { lo: 0.04, hi: 0.09, mid: 0.065 },
      higher_better: false, games_before: 6, games_since: 6,
    },
  ],
})

describe('TeamLately', () => {
  it('shows the record sentence and a chart row for the shift', () => {
    render(<TeamLately form={form} />)
    expect(screen.getByRole('region', { name: 'Lately' })).toBeInTheDocument()
    expect(screen.getByText('Going into Week 14.')).toBeInTheDocument()
    expect(screen.getByText('0-7 since Week 6 (4-1 before)')).toBeInTheDocument()
    expect(screen.getByText('Pass protection')).toBeInTheDocument()
    expect(screen.getByText('Past shifts held about half')).toBeInTheDocument()
  })

  it('renders nothing for null or empty form', () => {
    expect(render(<TeamLately form={null} />).container).toBeEmptyDOMElement()
    expect(render(<TeamLately form={{ ...form, stories: [] }} />).container).toBeEmptyDOMElement()
  })
})
