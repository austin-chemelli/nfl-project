import fs from 'node:fs'
import path from 'node:path'
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { Game } from '../../data/contract'
import { Lately } from './Lately'

const FIX = path.resolve(import.meta.dirname, '../../test/fixtures/site')
const game = () => Game.parse(JSON.parse(fs.readFileSync(path.join(FIX, 'game/2026_14_TB_BAL.json'), 'utf8')))

afterEach(cleanup)

describe('Lately (game)', () => {
  it("shows BAL's quarterback story with its watch line", () => {
    render(<Lately g={game()} />)
    expect(screen.getByText('Lately')).toBeInTheDocument()
    expect(screen.getByText(/without Lamar Jackson/)).toBeInTheDocument()
    expect(screen.getByText(/Watch for/)).toBeInTheDocument()
    expect(screen.getByTestId('lately-BAL')).toBeInTheDocument()
  })

  it('renders nothing without form', () => {
    const { container } = render(<Lately g={{ ...game(), form: null }} />)
    expect(container).toBeEmptyDOMElement()
  })

  it('renders nothing when no story is for the preview', () => {
    const g = game()
    const form = { ...g.form!, home: g.form!.home.map((s) => ({ ...s, preview: false })), away: g.form!.away.map((s) => ({ ...s, preview: false })) }
    const { container } = render(<Lately g={{ ...g, form }} />)
    expect(container).toBeEmptyDOMElement()
  })
})
