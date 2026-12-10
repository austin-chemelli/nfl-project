import fs from 'node:fs'
import path from 'node:path'
import { cleanup, render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, describe, expect, it } from 'vitest'
import { TrendsFile } from '../../data/contract'
import { Changed } from './Changed'

const FIX = path.resolve(import.meta.dirname, '../../test/fixtures/site')
const file = TrendsFile.parse(JSON.parse(fs.readFileSync(path.join(FIX, 'trends.json'), 'utf8')))
const show = (f: TrendsFile) => render(<MemoryRouter><Changed file={f} /></MemoryRouter>)

afterEach(cleanup)

describe('Changed', () => {
  it('lists BAL with the quarterback as the cause', () => {
    show(file)
    const row = screen.getAllByRole('row').find((r) => within(r).queryByRole('link', { name: 'BAL' }))!
    expect(within(row).getByText('Quarterback')).toBeInTheDocument()
  })

  it('says so when nothing stands out', () => {
    show({ ...file, teams: {} })
    expect(screen.getByText("No team's recent games stand out from its season.")).toBeInTheDocument()
  })
})
