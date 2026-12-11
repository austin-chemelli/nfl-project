import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'
import { fireEvent, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { renderRoute } from '../../test/render'

describe('Game page', () => {
  it('renders header, contributions, edges, tendencies and the narrative for CAR @ GB', async () => {
    renderRoute('/game/2026_08_CAR_GB')
    expect(await screen.findByText(/Lambeau Field/)).toBeInTheDocument()
    expect(screen.getAllByText(/Bryce Young/).length).toBeGreaterThan(0)
    // summary strip, then the matchup with no approach in it (the default before kickoff)
    expect(screen.getByRole('group', { name: 'Game summary' })).toBeInTheDocument()
    expect(screen.getByRole('tab', { name: 'Preview' })).toHaveAttribute('aria-selected', 'true')
    expect(screen.getByRole('heading', { name: /^Who has the edge/ })).toBeInTheDocument()
    expect(screen.queryByRole('img', { name: /Home win chance for GB: market/ })).toBeNull()
    // the approaches, one tab over
    await userEvent.click(screen.getByRole('tab', { name: 'Model vs market' }))
    expect(screen.getByRole('img', { name: /Home win chance for GB: market/ })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: /^When the model is this far from the market/ })).toBeInTheDocument()
    expect(screen.getAllByText(/toward GB/).length).toBeGreaterThan(0)
    // tendencies have their own tab
    await userEvent.click(screen.getByRole('tab', { name: 'Matchups' }))
    expect(screen.getByText('CAR offense vs GB defense')).toBeInTheDocument()
    expect(screen.getByText(/When CAR has the ball/)).toBeInTheDocument()
    // narrative, on the news tab
    await userEvent.click(screen.getByRole('tab', { name: 'News' }))
    expect(screen.getByText(/What people are saying about the matchup/)).toBeInTheDocument()
    expect(screen.getByText(/Carolina's run defense is among the league's worst/)).toBeInTheDocument()
    expect(screen.getByText(/claude-code\/sonnet-5.5/)).toBeInTheDocument()
    expect(screen.getByText(/Claims and sources/)).toBeInTheDocument()
  })

  it('the Matchups tab leads with the lede, then per side of the ball the face-off and the habits', async () => {
    renderRoute('/game/2026_08_CAR_GB?tab=tendencies')
    expect(await screen.findByText(/^The biggest mismatch: GB's pass defense \(4th\) against CAR's passing offense \(22nd\)\./)).toBeInTheDocument()
    expect(screen.getAllByTestId('side-title').map((h) => h.textContent)).toEqual([expect.stringMatching(/^When GB has the ball/), expect.stringMatching(/^When CAR has the ball/)])
    expect(screen.getAllByTestId('face-off')).toHaveLength(2)
    expect(screen.getAllByTestId('habit-list')).toHaveLength(2)
    expect(screen.queryByText('Defensive habits')).toBeNull() // the tendency charts are folded in
    expect(screen.getAllByText(/at least eight places better/)).toHaveLength(1)
  })

  it('without matchups the tab shows the tendencies as before', async () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'nfl-nomatchups-'))
    fs.cpSync(path.resolve(import.meta.dirname, '../../test/fixtures'), root, { recursive: true })
    const gp = path.join(root, 'site/game/2026_08_CAR_GB.json')
    const game = JSON.parse(fs.readFileSync(gp, 'utf8'))
    game.matchups = null
    fs.writeFileSync(gp, JSON.stringify(game))
    renderRoute('/game/2026_08_CAR_GB?tab=tendencies', root)
    expect(await screen.findByText('Defensive habits')).toBeInTheDocument()
    expect(screen.queryByTestId('face-off')).toBeNull()
    expect(screen.queryByText(/Ranks are this season's games/)).toBeNull()
    fs.rmSync(root, { recursive: true, force: true })
  })

  it('steps to the previous and next game of the week, opening each on its first tab', async () => {
    renderRoute('/game/2026_08_ARI_DAL?tab=approaches')
    await screen.findByText(/Not locked: no lock was recorded/)
    const nav = screen.getByRole('navigation', { name: 'Games this week' })
    expect(await within(nav).findByRole('link', { name: 'Previous game: CAR @ GB' })).toHaveAttribute('href', '/game/2026_08_CAR_GB')
    expect(within(nav).getByRole('link', { name: 'Next game: ATL @ TB' })).toHaveAttribute('href', '/game/2026_08_ATL_TB')
    expect(within(nav).getByRole('link', { name: /Week 8 · 2 of 14/ })).toBeInTheDocument()
    // the left arrow goes back a game, back on the Preview
    fireEvent.keyDown(document.body, { key: 'ArrowLeft' })
    expect(await screen.findByText(/Lambeau Field/)).toBeInTheDocument()
    expect(screen.getByRole('tab', { name: 'Preview' })).toHaveAttribute('aria-selected', 'true')
  })

  it('the first game of the week has no previous link', async () => {
    renderRoute('/game/2026_08_CAR_GB')
    const nav = screen.getByRole('navigation', { name: 'Games this week' })
    expect(await within(nav).findByRole('link', { name: 'Next game: ARI @ DAL' })).toHaveAttribute('href', '/game/2026_08_ARI_DAL')
    expect(within(nav).queryByRole('link', { name: /^Previous game/ })).toBeNull()
  })

  it('the model\'s tab shows the market, the model and Elo; the personas are a link to Build (M35)', async () => {
    renderRoute('/game/2026_08_CAR_GB')
    await screen.findByText(/Lambeau Field/)
    await userEvent.click(screen.getByRole('tab', { name: 'Model vs market' }))
    expect(screen.getByRole('heading', { name: /^The market and the model/ })).toBeInTheDocument()
    expect(screen.getByTestId('disagree-history')).toHaveTextContent(/^Here the model is \d+ points more on (CAR|GB) than the market\./)
    expect(screen.queryByText('Analyst')).toBeNull()
    expect(screen.queryByText('Traditionalist')).toBeNull()
    expect(screen.getByRole('link', { name: 'on Build →' })).toHaveAttribute('href', '/build#starting-points')
  })

  it('labels a game scored without a lock as not locked', async () => {
    renderRoute('/game/2026_08_ARI_DAL?tab=approaches')
    expect(await screen.findByText(/Not locked: no lock was recorded/)).toBeInTheDocument()
  })

  it('the Preview stands on its own: the edge bars, both edge cards, key news, the line and the tape, each linking to its tab', async () => {
    const { container } = renderRoute('/game/2026_08_CAR_GB')
    await screen.findByRole('heading', { name: /^Who has the edge/ })
    expect(screen.queryByRole('radiogroup', { name: 'Overlay an approach' })).toBeNull()
    expect(container.querySelector('[data-testid="overlay"]')).toBeNull()
    expect(container.textContent).not.toMatch(/Global/)
    // one set of numbers: the model's pick heads the edge bars (Austin, 2026-12-11)
    expect(screen.getByTestId('model-pick')).toHaveTextContent(/^The model gives (CAR|GB) \d+% to win/)
    const hub = screen.getByTestId('preview-hub')
    const order = [...hub.querySelectorAll('h2, section[data-testid^="teaser-"] h3')].map((h) => h.textContent)
    expect(order).toEqual([
      expect.stringMatching(/^Who has the edge/),
      expect.stringMatching(/^Where each team has the edge/),
      expect.stringMatching(/^Key news/),
      'The line',
      'Tale of the tape',
    ])
    // both edge cards in full, the underdog first, with the mismatch lede above them
    const cards = within(screen.getByTestId('edge-cards')).getAllByRole('heading', { name: /^Where \w+ has the edge/ })
    expect(cards.map((h) => h.textContent)).toEqual([expect.stringMatching(/^Where CAR has the edge/), expect.stringMatching(/^Where GB has the edge/)])
    expect(within(screen.getByTestId('edge-cards')).getAllByTestId(/^lever-/).length).toBeGreaterThan(2)
    // key news: the storyline, each team's top research notes, the most-cited matchup
    const news = screen.getByTestId('teaser-news')
    expect(news).toHaveTextContent(/^Both teams are coming off losses/)
    // injuries are Key absences' job: Key news keeps form, scheme and coaching (Austin, 2026-12-11)
    expect(within(screen.getByTestId('news-CAR')).queryByText(/Moton \(RT\) broke his fibula/)).toBeNull()
    expect(within(screen.getByTestId('news-CAR')).getByText(/Carolina allowed 258 rushing yards/)).toBeInTheDocument()
    expect(within(screen.getByTestId('news-GB')).getAllByRole('listitem').length).toBeGreaterThan(0)
    expect(news).toHaveTextContent(/The most-cited matchup: Carolina's run defense/)
    const line = screen.getByTestId('teaser-line')
    expect(within(line).getByText(/books disagree/i)).toBeInTheDocument()
    // the spread and the total as from -> now strips, labelled from the record
    expect(within(line).getByRole('img', { name: /^Spread: (GB|CAR) −[\d.]+(, unchanged| when first seen, (GB|CAR) −[\d.]+ now)$/ })).toBeInTheDocument()
    expect(within(line).getByRole('img', { name: /^Total: [\d.]+/ })).toBeInTheDocument()
    expect(within(screen.getByTestId('teaser-tape')).getAllByTestId(/^gap-/)).toHaveLength(4) // the four widest gaps, on the league band
    expect(within(hub).getByTestId('outside-model')).toBeInTheDocument() // readings the model doesn't weigh, apart from the bars
    for (const [name, tab] of [
      ['The model against the market →', 'Model vs market'],
      ['Unit ranks and habits →', 'Matchups'],
      ['Health →', 'Health'],
      ['News and sources →', 'News'],
      ['Movement and every book →', /^The line/],
      ['Every stat →', 'Details'],
    ] as const) {
      await userEvent.click(screen.getByRole('button', { name }))
      expect(screen.getByRole('tab', { name: tab })).toHaveAttribute('aria-selected', 'true')
      await userEvent.click(screen.getByRole('tab', { name: 'Preview' }))
    }
  })

  it('"Who has the edge" lists the readings the model doesn\'t weigh as text, not bars', async () => {
    renderRoute('/game/2026_08_CAR_GB')
    await screen.findByRole('heading', { name: /^Who has the edge/ })
    expect(screen.queryByTestId('live-only')).toBeNull()
    const out = screen.getByTestId('outside-model')
    expect(within(out).getByText('Not in the model')).toBeInTheDocument()
    for (const name of ['Public betting on the home team', 'Media sentiment', 'Hype']) expect(within(out).getByText(name)).toBeInTheDocument()
    expect(within(out).getByText(/51% on GB/)).toBeInTheDocument()
    expect(within(out).queryByRole('img')).toBeNull() // no bars
    expect(screen.queryByText(/The biggest mismatch/)).toBeNull() // the edge cards carry the ranks
  })

  it('the line has its own tab, with each book and a flag when they disagree', async () => {
    renderRoute('/game/2026_08_CAR_GB')
    await screen.findByRole('heading', { name: /^Who has the edge/ })
    expect(screen.queryByRole('heading', { name: /^How the line moved/ })).toBeNull() // not on the Preview
    const tab = screen.getByRole('tab', { name: /^The line: books disagree$/ })
    await userEvent.click(tab)
    expect(screen.getByRole('heading', { name: /^How the line moved/ })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: /^What each sportsbook says/ })).toBeInTheDocument()
    expect(screen.getByTestId('books-read')).toHaveTextContent(/Books split on the spread: The books sit on both sides of 3, a key number: GB −3 at DraftKings, GB −4 at FanDuel/)
    expect(screen.getByRole('cell', { name: 'BetMGM' })).toBeInTheDocument()
  })

  it('names each QB under its team, links the Preview to the Approaches tab, and builds the narrative help from the record', async () => {
    renderRoute('/game/2026_08_CAR_GB')
    expect(await screen.findByText(/CAR Bryce Young · GB /)).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'The model against the market →' }))
    expect(screen.getByRole('tab', { name: 'Model vs market' })).toHaveAttribute('aria-selected', 'true')
    await userEvent.click(screen.getByRole('tab', { name: 'News' }))
    expect(screen.getByText(/This week's coverage, as of \w{3}, \w{3} \d+\. It never feeds the probabilities\./)).toBeInTheDocument()
    expect(screen.getByText(/Written by a language model \(claude-code\/sonnet-5.5, /)).toBeInTheDocument()
  })

  it('has no line tab until there is a line or three books', async () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'nfl-noline-'))
    fs.cpSync(path.resolve(import.meta.dirname, '../../test/fixtures'), root, { recursive: true })
    const gp = path.join(root, 'site/game/2026_08_CAR_GB.json')
    const game = JSON.parse(fs.readFileSync(gp, 'utf8'))
    Object.assign(game, { market_history: [], line_move: null, books: null })
    fs.writeFileSync(gp, JSON.stringify(game))
    renderRoute('/game/2026_08_CAR_GB', root)
    await screen.findByRole('tab', { name: 'Preview' })
    expect(screen.queryByRole('tab', { name: /^The line/ })).toBeNull()
    fs.rmSync(root, { recursive: true, force: true })
  })

  it('the Preview opens a group in place to show its features, with no history outline', async () => {
    const { container } = renderRoute('/game/2026_08_CAR_GB')
    await screen.findByRole('heading', { name: /^Who has the edge/ })
    expect(container.querySelector('[data-testid="overlay"]')).toBeNull()
    expect(container.textContent).not.toMatch(/Global/)
    const bars = screen.getByTestId('lean-bars')
    const toggle = within(bars).getAllByRole('button', { expanded: false })[0]
    const row = toggle.closest('[data-testid^="lean-"]')!
    const id = row.getAttribute('data-testid')!.replace('lean-', '')
    expect(screen.queryByTestId(`lean-features-${id}`)).toBeNull()
    await userEvent.click(toggle)
    expect(toggle).toHaveAttribute('aria-expanded', 'true')
    expect(within(screen.getByTestId(`lean-features-${id}`)).getAllByRole('listitem').length).toBeGreaterThan(0)
    await userEvent.click(toggle)
    expect(screen.queryByTestId(`lean-features-${id}`)).toBeNull()
  })

  it('never shows a push toward a team as a negative number', async () => {
    renderRoute('/game/2026_08_CAR_GB')
    await screen.findByRole('heading', { name: /^Who has the edge/ })
    const chart = screen.getByTestId('lean-bars')
    expect(chart.textContent).toMatch(/\+\d+\.\d pts/)
    expect(chart.textContent).not.toMatch(/[−-]\d/)
  })

  it('keeps the tab row stuck under the header before kickoff', async () => {
    renderRoute('/game/2026_08_ARI_DAL')
    const row = await screen.findByTestId('sticky-tabs')
    expect(within(row).getByRole('tab', { name: 'Preview' })).toBeInTheDocument()
    expect(screen.queryByTestId('view-switch')).toBeNull()
  })

  it('draws the tape on league bands and says how many gaps stand out', async () => {
    const { container } = renderRoute('/game/2026_08_CAR_GB?tab=details')
    expect(await screen.findByText(/\d+ of \d+ gaps stands? out/)).toBeInTheDocument()
    expect(container.querySelectorAll('[data-testid="band"]').length).toBeGreaterThan(0)
    expect(container.querySelectorAll('[data-testid="band-core"]').length).toBeGreaterThan(0)
  })

  it('a hovered band row shows both teams and where the league sits; it leaves with the pointer', async () => {
    const { container } = renderRoute('/game/2026_08_CAR_GB?tab=details')
    await screen.findByText(/\d+ of \d+ gaps stands? out/)
    const row = container.querySelector('svg g[tabindex]')!
    fireEvent.pointerMove(row, { clientX: 40, clientY: 10 })
    const tip = await screen.findByTestId('chart-tip')
    expect(tip).toHaveTextContent(/CAR/)
    expect(tip).toHaveTextContent(/GB/)
    expect(tip).toHaveTextContent(/League median/)
    fireEvent.pointerLeave(row)
    expect(screen.queryByTestId('chart-tip')).toBeNull()
  })

  it('a band row shows the same card on keyboard focus', async () => {
    const { container } = renderRoute('/game/2026_08_CAR_GB?tab=details')
    await screen.findByText(/\d+ of \d+ gaps stands? out/)
    fireEvent.focus(container.querySelector('svg g[tabindex]')!)
    expect(await screen.findByTestId('chart-tip')).toHaveTextContent(/League median/)
  })

  it('wears the matchup colors from the banner down', async () => {
    const { container } = renderRoute('/game/2026_08_CAR_GB')
    await screen.findByRole('heading', { name: /^Who has the edge/ })
    const scope = container.querySelector<HTMLElement>('[data-matchup]')!
    expect(scope.style.getPropertyValue('--team-away-dark')).toMatch(/^#/)
    expect(scope.style.getPropertyValue('--team-home-light')).toMatch(/^#/)
  })

  it('shows "no narrative" for a game without one', async () => {
    renderRoute('/game/2026_08_ARI_DAL?tab=news')
    expect(await screen.findByText(/No narrative research for this game yet/)).toBeInTheDocument()
  })

  it('is friendly when the game file is missing', async () => {
    renderRoute('/game/2026_08_AAA_BBB')
    expect(await screen.findByText(/No detail file for this game yet/)).toBeInTheDocument()
  })

  describe('retrospective', () => {
    // a copy of the fixtures where CAR @ GB has a final score, so the shared game file stays untouched
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'nfl-retro-'))
    const src = path.resolve(import.meta.dirname, '../../test/fixtures')
    fs.cpSync(src, root, { recursive: true })
    const gp = path.join(root, 'site/game/2026_08_CAR_GB.json')
    const game = JSON.parse(fs.readFileSync(gp, 'utf8'))
    game.result = { home_score: 20, away_score: 23, margin: -3 }
    fs.writeFileSync(gp, JSON.stringify(game))
    afterAll(() => fs.rmSync(root, { recursive: true, force: true }))

    it('opens a finished game on the retrospective, with the post-game summary', async () => {
      renderRoute('/game/2026_08_CAR_GB', root)
      expect(await screen.findByRole('heading', { name: /^How the forecasts did/ })).toBeInTheDocument()
      expect(screen.getByRole('heading', { name: /^Which groups mattered/ })).toBeInTheDocument()
      // the retro is its own view, not one tab among the pre-game ones (Austin, 2026-12-11)
      const views = screen.getByTestId('view-switch')
      expect(within(views).getByRole('button', { name: /^After the game/ })).toHaveAttribute('aria-pressed', 'true')
      expect(screen.queryByRole('tab', { name: 'Preview' })).toBeNull()
      expect(screen.getByLabelText('Final: CAR 23, GB 20')).toBeInTheDocument()
      const strip = screen.getByRole('group', { name: 'Game summary' })
      expect(within(strip).getByText('Did the model call it?')).toBeInTheDocument()
      expect(within(strip).getByText('Wrong')).toBeInTheDocument()
      // what the lines said is in the pre-game view, marked as looking back
      expect(screen.queryByRole('img', { name: /Home win chance for GB/ })).toBeNull()
      await userEvent.click(within(views).getByRole('button', { name: /^Before kickoff/ }))
      expect(screen.getByTestId('pregame-note')).toHaveTextContent(/pre-game view/)
      expect(screen.getByRole('tab', { name: 'Preview' })).toHaveAttribute('aria-selected', 'true')
      await userEvent.click(screen.getByRole('tab', { name: 'Model vs market' }))
      expect(screen.getByRole('img', { name: /Home win chance for GB: market/ })).toBeInTheDocument()
      // and back from the sticky row
      await userEvent.click(screen.getByRole('button', { name: '← What happened' }))
      expect(screen.getByRole('heading', { name: /^How the forecasts did/ })).toBeInTheDocument()
    })

    it('switches tabs from a summary tile', async () => {
      renderRoute('/game/2026_08_CAR_GB?tab=news', root)
      await screen.findByRole('tab', { name: 'News' })
      await userEvent.click(within(screen.getByRole('group', { name: 'Game summary' })).getByText('Deserved to win'))
      expect(screen.getByTestId('retro-view')).toBeInTheDocument()
      expect(within(screen.getByTestId('view-switch')).getByRole('button', { name: /^After the game/ })).toHaveAttribute('aria-pressed', 'true')
    })

    it('renders nothing extra when there is no retro for the game', async () => {
      fs.rmSync(path.join(root, 'site/retro'), { recursive: true, force: true })
      renderRoute('/game/2026_08_CAR_GB', root)
      expect(await screen.findByText(/Lambeau Field/)).toBeInTheDocument()
      expect(screen.queryByRole('heading', { name: /^How the forecasts did/ })).toBeNull()
      expect(screen.queryByTestId('view-switch')).toBeNull()
      expect(screen.getByRole('tab', { name: 'Preview' })).toHaveAttribute('aria-selected', 'true')
      expect(screen.queryByRole('alert')).toBeNull()
    })

    it('does not ask for a retro on a game without a result', async () => {
      renderRoute('/game/2026_08_ARI_DAL?tab=approaches')
      expect(await screen.findByText(/Not locked: no lock was recorded/)).toBeInTheDocument()
      expect(screen.queryByRole('heading', { name: /^How the forecasts did/ })).toBeNull()
    })
  })
})

describe('Game loading', () => {
  it('shows the page shape while the game is pending', async () => {
    const { container } = renderRoute('/game/2026_08_CAR_GB')
    await screen.findByRole('status', { name: 'Loading game…' })
    expect(container.querySelectorAll('[data-skeleton="tile"]')).toHaveLength(5)
    expect(container.querySelector('[data-skeleton="tabs"]')).not.toBeNull()
    await screen.findByText(/Lambeau Field/)
  })
})
