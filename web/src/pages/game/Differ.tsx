import { ModelBadge, Section } from '../../components/ui'
import type { Game, Meta } from '../../data/contract'
import { groupOf } from '../../lib/meta'
import { isLine, theName, theNameLower } from '../../lib/models'
import { useHeadline } from '../../you/current'
import { STRONG_GAP, WHY, factorLines, gapSentence, liveGaps, outcome, whatIfLine, whoText } from './differ'

/** Who "has CIN at 70%": "The Student", or "Your line" (the saved name reads oddly as a subject). */
const subject = (model: string, lower = false) => (model === 'you' ? (lower ? 'your line' : 'Your line') : lower ? theNameLower(model) : theName(model))

/**
 * Where the model (and the reader's line) differs from the market, and what could swing the game (ADR 0024; M35). The strong calls
 * were recorded at the lock with their reasons; the what-if is our model's own sensitivity to the
 * quarterback, rescored with the locked models. Nothing here is the market's view.
 */
export function Differ({ g, meta }: { g: Game; meta: Meta }) {
  const headline = useHeadline()
  const qbs = g.swings.filter((s) => s.kind === 'qb')
  const factors = factorLines(g.swings)
  const gaps = liveGaps(g, (id) => groupOf(meta, id)?.name ?? id)
  const strong = gaps.filter((x) => x.gap >= STRONG_GAP - 1e-9)
  const calls = g.strong_calls.filter((c) => isLine(c.model_id)) // the personas' calls are on Build
  if (g.result != null && calls.length === 0) return null // the retro tab tells the rest
  if (calls.length === 0 && gaps.length === 0 && qbs.length === 0 && factors.length === 0) return null
  return (
    <Section title="Where we differ from the market" help="The model 10 or more points of win chance from the market is a strong call: the lock records it with its reasons, and it's graded after the game.">
      {(calls.length > 0 || strong.length > 0) ? (
        <ul className="m-0 flex list-none flex-col gap-2 p-0">
          {calls.map((c) => (
            <li key={`${c.model_id}-${c.lock_ts}`} className="rounded-md border border-line bg-surface-1 p-2.5">
              <div className="flex flex-wrap items-baseline justify-between gap-x-3 text-[13px]">
                <ModelBadge modelId={c.model_id} />
                <span className={c.result === 'right' ? 'text-[var(--good)]' : c.result === 'wrong' ? 'text-[var(--critical)]' : 'text-ink-3'}>{outcome(c) ?? 'Recorded at the lock'}</span>
              </div>
              <p className="m-0 mt-1 text-ink">{c.sentence}</p>
            </li>
          ))}
          {strong.map((x) => (
            <li key={x.model} className="rounded-md border border-line bg-surface-1 p-2.5">
              <div className="flex flex-wrap items-baseline justify-between gap-x-3 text-[13px]">
                <ModelBadge modelId={x.model} />
                <span className="text-ink-3">{x.model === 'you' ? 'Unofficial: scored in this browser, never recorded' : x.locked ? 'At the lock' : 'Not locked yet: the next lock records it if it holds'}</span>
              </div>
              <p className="m-0 mt-1 text-ink">{subject(x.model)} {gapSentence(x)}</p>
            </li>
          ))}
        </ul>
      ) : gaps.length > 0 ? (
        <p className="m-0 text-ink-2">{gaps.length > 1 ? 'Both lines are' : `${subject(gaps[0].model)} is`} within 10 points of the market{gaps.length > 1 ? `. The bigger gap: ${subject(gaps[0].model, true)} ${gapSentence(gaps[0])}` : `: it ${gapSentence(gaps[0])}`}</p>
      ) : null}
      {qbs.map((s) => {
        const line = whatIfLine(g, s, headline)
        return line ? (
          <p key={s.team ?? ''} className="m-0 mt-3 text-ink">
            <span className="text-ink-2">Our line assumes {whoText(s.assumed)} starts for {s.team}, though {WHY[s.why ?? ''] ?? 'the starter is in doubt'}.</span> {line}
          </p>
        ) : null
      })}
      {factors.length > 0 && (
        <div className="mt-3">
          <h3 className="text-[13px] font-medium text-ink">Also worth watching</h3>
          <ul className="mt-1 list-disc pl-5 text-[13px] text-ink-2">
            {factors.map((f) => <li key={f}>{f}</li>)}
          </ul>
        </div>
      )}
    </Section>
  )
}

/** On a finished game: each strong call and how it turned out. */
export function StrongCallsOutcome({ g }: { g: Game }) {
  const done = g.strong_calls.filter((c) => c.result != null && isLine(c.model_id))
  if (done.length === 0) return null
  return (
    <Section title="Strong calls on this game">
      <ul className="m-0 flex list-none flex-col gap-1.5 p-0 text-[14px]">
        {done.map((c) => (
          <li key={`${c.model_id}-${c.lock_ts}`} className="flex flex-wrap items-baseline gap-x-2">
            <ModelBadge modelId={c.model_id} />
            <span className="text-ink">had {c.team} at {Math.round(100 * (c.side === 'home' ? c.p_home : 1 - c.p_home))}% against the market&apos;s {Math.round(100 * (c.side === 'home' ? c.market_p : 1 - c.market_p))}%:</span>
            <span className={c.result === 'right' ? 'text-[var(--good)]' : c.result === 'wrong' ? 'text-[var(--critical)]' : 'text-ink-3'}>{outcome(c)}</span>
          </li>
        ))}
      </ul>
    </Section>
  )
}

