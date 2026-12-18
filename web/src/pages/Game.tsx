import { useState, type ReactNode } from 'react'
import { Link, useParams, useSearchParams } from 'react-router'
import { FinePrint } from '../components/FinePrint'
import { Condensed, SummaryStrip, Tile } from '../components/SummaryStrip'
import { Tabs, useSetTab, type TabDef } from '../components/Tabs'
import { Card, ErrorBox, Loaded, Loading, Page } from '../components/ui'
import { useGame, useMeta, useRetro, isNotFound } from '../data/api'
import type { Game, Meta, RetroGame } from '../data/contract'
import { Injuries, MatchupsSection, Tendencies, TaleOfTheTape } from './game/Sections'
import { GameHeader, GameTitle, PinnedResult } from './game/Header'
import { YourPick } from '../components/YourPick'
import { NarrativeSection } from './game/Narrative'
import { StrongCallsOutcome } from './game/Differ'
import { BetsView } from './game/BetsView'
import { HelpLine } from './betting/common'
import { TheLine, hasLine } from './game/TheLine'
import { PreviewHub, StepsInSection } from './game/PreviewHub'
import { Books } from './game/Books'
import { disagrees, hasBooks } from './game/books'
import { Retro } from './game/Retro'
import { GameNav } from './game/GameNav'
import { summaryTiles } from './game/summary'
import { useHeadline } from '../you/current'
import { gameStatus } from './slate/helpers'
import { matchupVars } from '../lib/teamColors'

const STATUS_TEXT: Record<string, string> = {
  preview: 'Preview: scored now, not yet a lock.',
  locked: 'Locked: recorded before kickoff.',
  backfill: 'Backfill: finished game scored after the fact by frozen models.',
  pregame: 'Not locked: no lock was recorded before kickoff, so this is what the models said an hour before kickoff, using only data known then. Not part of the live record.',
  none: 'No forecast for this game yet: it has not been locked or scored.',
}

/** "2026_08_CAR_GB" -> CAR @ GB so the title shows before the data arrives. */
function teamsOf(id: string | undefined): { away: string; home: string } | null {
  const m = id?.match(/^\d{4}_\d{2}_([A-Z]+)_([A-Z]+)$/)
  return m ? { away: m[1], home: m[2] } : null
}

export default function GamePage() {
  const { id } = useParams()
  const q = useGame(id)
  const meta = useMeta()
  const missing = q.isError && isNotFound(q.error)
  const teams = teamsOf(id)
  return (
    <div data-matchup style={teams ? matchupVars(teams.away, teams.home) : undefined}>
    <Page kicker={<GameNav id={id} />} title={teams ? <GameTitle {...teams} /> : 'Game'} docTitle={q.data ? `${q.data.away} @ ${q.data.home}, Week ${q.data.week}` : undefined}>
      {missing ? (
        <Card>
          <div className="font-medium">No detail file for this game yet.</div>
          <p className="mt-1 text-ink-2">
            Game pages appear once the week's slate is published. <Link to="/" className="text-accent hover:underline">Back to the current slate</Link>.
          </p>
        </Card>
      ) : q.isError ? (
        <ErrorBox error={q.error} />
      ) : (
        <Loaded q={meta} what="game" shape="game">
          {(m) => <Loaded q={q} what="game" shape="game">{(g) => <GameBody g={g} meta={m} />}</Loaded>}
        </Loaded>
      )}
    </Page>
    </div>
  )
}

function GameBody({ g, meta }: { g: Game; meta: Meta }) {
  const headline = useHeadline()
  const final = g.result != null
  const rq = useRetro(g.game_id, final)
  const [strip, setStrip] = useState<HTMLDivElement | null>(null)
  const [params] = useSearchParams()
  // wait for the retro (a final game's default tab depends on it); a 404 just means not built yet
  if (final && rq.isPending) return <Loading what="game" shape="game" />
  const retro: RetroGame | null = rq.isSuccess ? rq.data : null
  const retroError = rq.isError && !isNotFound(rq.error) ? rq.error : null
  const { status } = gameStatus(g)

  // A finished game has two views (Austin, 2026-12-11): what happened (the retro, by default) and the
  // pre-game tabs, looked back on. `?tab=retro` or no tab is the retro; any pre-game tab id is the other.
  const hasRetro = Boolean(retro || retroError)
  const retroBody = retro ? <TabBody><Retro r={retro} you={g.models.you} calls={<StrongCallsOutcome g={g} />} /></TabBody> : <ErrorBox error={retroError} />
  const tabs: TabDef[] = []
  tabs.push(
    {
      id: 'preview',
      label: 'Preview',
      content: (
        <TabBody>
          <PreviewHub g={g} meta={meta} />
          <FinePrint>
            {g.edge_cards && <p>{EDGE_NOTE}</p>}
            <p>"Who has the edge" bars are the model's: how much each part of the game moves its pick. They add up only approximately to the pick: the effects overlap and the final probability is calibrated.</p>
            <p>{STATUS_TEXT[status] ?? status} The market is the reference the model is compared with, never an input.</p>
            <p>Probabilities are the models' estimates, not advice.</p>
          </FinePrint>
        </TabBody>
      ),
    },
  )
  // the line waits for data: two snapshots for a path, three books for the book-by-book (Austin, 2026-11-07)
  if (hasLine(g) || hasBooks(g))
    tabs.push({
      id: 'line',
      label: (
        <>
          The line
          {disagrees(g.books) && (
            <>
              <span aria-hidden className="ml-1.5 inline-block h-1.5 w-1.5 -translate-y-[2px] rounded-full bg-[var(--warning)]" />
              <span className="sr-only">: books disagree</span>
            </>
          )}
        </>
      ),
      content: (
        <TabBody>
          <BetsView g={g} />
          <TheLine g={g} />
          <Books g={g} />
          <FinePrint>
            <p>What to bet: the Bets card's rules (guide-v1), measured on our own paper bets since 2006; past results don't promise future ones. Not betting advice.</p>
            {hasLine(g) && <p>How the line moved: each point is the median across sportsbooks at one of our snapshots before kickoff, with at least three books quoting it. "First seen" is our first snapshot of the game, not when books opened it; our snapshots start 2026-10-26. The events are what our data shows changed between two snapshots (the depth chart's quarterback, a starter's status on the injury report, timed when we pulled it, a result, the lock), listed beside the move, not as its cause.</p>}
            <p>What each sportsbook says: the US books our odds feed lists, at our latest snapshot before kickoff. They're flagged as disagreeing when they're 1.5 points or more apart on the spread or the total, or when the spread sits on both sides of 3, 7 or pick'em (3 and 7 are the most common winning margins, so a half point across one matters more than one anywhere else). The price beside a spread is what that side pays: a book can hold the same number and charge more for it. Not betting advice.</p>
            <HelpLine />
          </FinePrint>
        </TabBody>
      ),
    })
  tabs.push(
    {
      id: 'tendencies',
      label: 'Matchups',
      content: (
        <TabBody>
          {g.matchups ? <MatchupsSection g={g} meta={meta} /> : <Tendencies g={g} meta={meta} />}
          <FinePrint>
            {g.matchups && <p>Ranks are this season's games before this one, 1st best of 32, every play counted once and garbage time (win probability under 10% or over 90%) left out. Passing and running are the unit ranks used across the site: expected points per play (half), success rate and explosive plays (a quarter each), not adjusted for opponents (a line says when a schedule was among the five toughest or easiest). The other rows are rates per play: explosive plays per play, sacks per dropback, turnovers per play, third downs converted, touchdowns per red-zone trip. A unit "has the edge" when it ranks at least eight places better than the one it meets. Habits (how often) repeat week to week; how a team did in a situation barely does, so the edges are words with an evidence label, not a forecast. Coverage (man or zone) arrives with the season's participation file after the season.</p>}
            <p>Tendencies are season-to-date rates, shrunk toward the league average when plays are few.</p>
          </FinePrint>
        </TabBody>
      ),
    },
    {
      id: 'details',
      label: 'Details',
      content: (
        <TabBody>
          <TaleOfTheTape g={g} meta={meta} />
          <FinePrint>
            <p>The typical range runs from the league's 10th to its 90th percentile team, as of the latest data, so an older game's values sit on today's league.</p>
            <p>Values that describe the game as a whole (like the market line) show the same number for both teams.</p>
          </FinePrint>
        </TabBody>
      ),
    },
    {
      id: 'health',
      label: 'Health',
      content: (
        <TabBody>
          <Injuries g={g} />
          <StepsInSection g={g} />
        </TabBody>
      ),
    },
    {
      id: 'news',
      label: 'News',
      content: (
        <TabBody>
          <NarrativeSection g={g} />
        </TabBody>
      ),
    },
  )

  const raw = params.get('tab')
  const retroView = hasRetro && (raw == null || !tabs.some((t) => t.id === raw))
  const tiles = summaryTiles(g, meta, retro, headline)
  return (
    <>
      {final && (
        <Condensed watch={strip}>
          <PinnedResult g={g} verdict={tiles.find((t) => t.id === 'result')?.value} ot={retro?.wp_series?.ot ?? false} />
        </Condensed>
      )}
      <GameHeader g={g} />
      <YourPick g={g} size="page" />
      <SummaryStrip ref={setStrip} label="Game summary">
        {tiles.map((t) => (
          <Tile key={t.id} label={t.label} value={t.value} sub={t.sub} tab={tabs.some((x) => x.id === t.tab) || (hasRetro && t.tab === 'retro') ? t.tab : undefined} modelId={t.modelId} accent={t.team === g.home ? 'var(--team-home)' : t.team === g.away ? 'var(--team-away)' : undefined} />
        ))}
      </SummaryStrip>
      {hasRetro && <ViewSwitch retro={retroView} />}
      {retroView ? (
        <div data-testid="retro-view">{retroBody}</div>
      ) : (
        <>
          {hasRetro && <PregameNote />}
          <Tabs label="Game sections" tabs={tabs} default="preview" sticky offset={final ? PINNED : 0} lead={hasRetro ? <BackToRetro /> : undefined} />
        </>
      )}
      <p className="text-[12px] text-ink-3">Fan-made, not affiliated with the NFL. Not betting advice.</p>
    </>
  )
}

const EDGE_NOTE = '"Where each team has the edge" picks the battles where a team\'s unit ranks in the top half and at least eight places above the other team\'s matching unit this season, and shows how often teams in its spot (underdogs, favorites, or both sides of close games) won since 2006, overall and when they won that battle. It is history, not a forecast: the chance at the top doesn\'t move. Passing and early downs partly describe the result itself, so their win rates overstate what leaning on them buys. Hover a battle\'s name for how well it repeats from week to week: turnovers and red-zone finishing barely do.'

const PINNED = 36 // the pinned result line (`Condensed`, h-9) under the header on a finished game

/** After the game or before kickoff: the two views of a finished game, as one switch above them. */
function ViewSwitch({ retro }: { retro: boolean }) {
  const setTab = useSetTab()
  const opt = (on: boolean, id: string, title: string, sub: string) => (
    <button
      type="button"
      aria-pressed={on}
      onClick={() => setTab(id)}
      className={`flex min-w-0 flex-col rounded-lg border px-3 py-2 text-left ${on ? 'border-[var(--accent)] bg-accent/10' : 'border-line bg-surface-1 hover:bg-surface-2'}`}
    >
      <span className={`text-[15px] ${on ? 'font-semibold text-ink' : 'font-medium text-ink-2'}`}>{title}</span>
      <span className="text-[12.5px] text-ink-3">{sub}</span>
    </button>
  )
  return (
    <div role="group" aria-label="Which view of the game" data-testid="view-switch" className="grid grid-cols-2 gap-2">
      {opt(retro, 'retro', 'After the game', 'What happened, and how the forecasts did')}
      {opt(!retro, 'preview', 'Before kickoff', 'The preview, the line and the model, looked back on')}
    </div>
  )
}

function PregameNote() {
  const setTab = useSetTab()
  return (
    <p data-testid="pregame-note" className="m-0 rounded-md border border-dashed border-line px-3 py-2 text-[13px] text-ink-2">
      Looking back: this is the pre-game view, what the site showed before kickoff. The game is over.{' '}
      <button type="button" onClick={() => setTab('retro')} className="cursor-pointer border-0 bg-transparent p-0 text-[13px] text-accent hover:underline">What happened →</button>
    </p>
  )
}

/** In the sticky tab row of a finished game's pre-game view: the way back to the retro from anywhere down the page. */
function BackToRetro() {
  const setTab = useSetTab()
  return (
    <button
      type="button"
      onClick={() => { setTab('retro'); window.scrollTo({ top: 0 }) }}
      className="mr-1 whitespace-nowrap rounded-full border border-line bg-surface-1 px-2.5 py-0.5 text-[12.5px] text-ink-2 hover:text-ink"
    >
      ← What happened
    </button>
  )
}

function TabBody({ children }: { children: ReactNode }) {
  return <div className="flex flex-col gap-8">{children}</div>
}
