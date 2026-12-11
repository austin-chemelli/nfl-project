/**
 * The Bets card's read of this game, at the top of the line tab (Austin, 2026-12-11): which side the
 * guide's rules would target or skip, and why, from the same `betting_week.json` the Bets page reads
 * (ADR 0033). Moneylines, plus the windy under when the card has one. A game that isn't on this week's
 * card says so when its week's card is still to come, and shows nothing once its week has passed.
 */
import { Link } from 'react-router'
import { Help } from '../../components/Help'
import { Section } from '../../components/ui'
import type { BettingWeek, CardSide, Game } from '../../data/contract'
import { useBettingWeek } from '../../data/api'
import { BETTING_VISIBILITY, reachable } from '../../lib/bettingVisibility'
import { american, pct } from '../../lib/format'
import { ChanceBar } from '../betting/ChanceBar'
import { GRADE_TONE } from '../betting/weekFacts'
import { betsLede, modelWords } from './bets'

const VERDICT: Record<CardSide['view'], { word: string; tone: string }> = {
  target: { word: 'Target', tone: 'border-[var(--good)] text-[var(--good)]' },
  avoid: { word: 'Skip', tone: 'border-[var(--critical)] text-[var(--critical)]' },
  none: { word: 'No call', tone: 'border-line text-ink-3' },
}

function SideCard({ w, s }: { w: BettingWeek; s: CardSide }) {
  const v = VERDICT[s.view]
  const cell = w.rules.cells?.find((x) => x.band === s.band && x.cell === s.cell)
  const tip = cell && cell.roi != null ? `How bets like this have done since 2006: ${cell.roi >= 0 ? 'won' : 'lost'} ${pct(Math.abs(cell.roi), 1)} a bet over ${cell.n.toLocaleString('en-US')} bets.` : s.reason
  return (
    <div data-testid={`bet-${s.side}`} className="min-w-0 rounded-lg border border-line bg-surface-1 px-4 py-3">
      <div className="flex items-center justify-between gap-2">
        <span className="flex items-baseline gap-2">
          <span className="inline-block h-3 w-3 rounded-sm" style={{ background: `var(--team-${s.side})` }} />
          <b className="text-[17px]">{s.team}</b>
          <span className="tabular text-[15px] text-ink-2">{s.price != null ? american(s.price) : '–'}</span>
        </span>
        <span className="flex items-center gap-2">
          <span className={`rounded-full border px-2 py-0.5 text-[12px] font-medium ${v.tone}`}>{v.word}</span>
          {s.grade && (
            <Help text={tip}>
              <span role="img" aria-label={`Grade ${s.grade}`} className={`inline-flex h-7 w-7 items-center justify-center rounded-full border-2 text-[13px] font-bold ${GRADE_TONE[s.grade] ?? GRADE_TONE.C}`}>
                {s.grade}
              </span>
            </Help>
          )}
        </span>
      </div>
      {s.label && <p className="mb-0 mt-1 text-[13.5px] font-medium text-ink-2">{modelWords(s.label)}</p>}
      <p className="mb-2 mt-0.5 text-[12.5px] text-ink-3">{modelWords(s.reason)}</p>
      <ChanceBar market={s.p_market} student={s.p_model} />
      <p className="tabular mb-0 mt-1.5 text-[12px] text-ink-3">Fair price with the book's cut removed: {american(s.needed.american)}</p>
    </div>
  )
}

export function BetsView({ g }: { g: Game }) {
  const q = useBettingWeek()
  const w = q.data
  if (!reachable(BETTING_VISIBILITY.card) || !w) return null
  const c = w.card.games.find((x) => x.game_id === g.game_id)
  if (!c) {
    if (w.season !== g.season || w.card.week >= g.week) return null
    return (
      <Section title="What to bet" aside={<Link to="/betting" className="text-[13px] text-accent hover:underline">This week's Bets →</Link>}>
        <p className="m-0 text-[13.5px] text-ink-2" data-testid="bets-pending">The Bets card for Week {g.week} isn't out yet. It reads this game's lines once the week's card is built.</p>
      </Section>
    )
  }
  const sides = (['away', 'home'] as const).map((side) => c.sides.find((s) => s.side === side)).filter((s): s is CardSide => s != null)
  return (
    <Section
      title="What to bet"
      help="The Bets card's read of this game: its rules, measured on our own history since 2006, target a few sides a week and skip the price ranges that have lost money (long shots, mid-sized favorites). Each side's grade is how bets like it have done. The bar is each team's win chance by the market, with the model's dot."
      aside={<Link to="/betting" className="text-[13px] text-accent hover:underline">This week's Bets →</Link>}
    >
      <div data-testid="bets-view" className="flex flex-col gap-3">
        <p className="m-0 max-w-3xl text-[14px] text-ink">{betsLede(c)}</p>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {sides.map((s) => <SideCard key={s.side} w={w} s={s} />)}
        </div>
        {c.total && (
          <p className="m-0 text-[13.5px]" data-testid="bets-total">
            <b>{c.total.label ?? 'Windy under'}:</b> under {c.total.line ?? ''} at {american(c.total.needed.american)} or better. <span className="text-ink-3">{c.total.reason}</span>
          </p>
        )}
        {c.started && <p className="m-0 text-[12.5px] text-ink-3">The game has started: these were the prices before kickoff.</p>}
      </div>
    </Section>
  )
}
