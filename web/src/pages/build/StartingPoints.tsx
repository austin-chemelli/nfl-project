/**
 * The personas as starting points (M35, three lines): who each is, what it weighs and why, how it has
 * done (it is still locked, graded and published every week), and a button to start from it. The
 * cards moved here from the Method page; their records from the tracker.
 */
import { Link } from 'react-router'
import { Help } from '../../components/Help'
import { Card, Section } from '../../components/ui'
import type { Meta, Tracker } from '../../data/contract'
import { groupName, helpFor } from '../../lib/meta'
import { colorVar, HEADLINE, PERSONAS, theNameLower } from '../../lib/models'
import { sortedShares } from '../method/helpers'
import { shortName } from '../tracker/helpers'
import { gapText, lineRecord, rangeText } from './startingPoints'

export function StartingPoints({ meta, tracker, onStart }: { meta: Meta; tracker: Tracker | undefined; onStart: (id: string) => void }) {
  const personas = PERSONAS.flatMap((id) => meta.approaches.filter((a) => a.id === id))
  if (personas.length === 0) return null
  const model = tracker ? lineRecord(tracker, HEADLINE) : null
  const market = tracker ? lineRecord(tracker, 'market_baseline') : null
  return (
    <section id="starting-points" className="scroll-mt-20">
      <Section
        title="Starting points"
        help="Three kinds of fan, each spreading a 100-point attention budget over the same groups of evidence. Each is still locked before kickoff and scored in public every week, like the model."
      >
        <p className="mb-3 max-w-3xl text-[14px] text-ink-2">
          Three ready-made sets of beliefs to start from, each with how it has done. They read the same evidence as {theNameLower(HEADLINE)}, weighted the way that kind of fan would.
        </p>
        <div className="grid gap-4 md:grid-cols-3">
          {personas.map((a) => {
            const shares = sortedShares(a.public_share)
            const top = Math.max(...shares.map(([, v]) => Math.abs(v)), 1e-9)
            const rec = tracker ? lineRecord(tracker, a.id) : null
            return (
              <Card key={a.id} className="flex flex-col">
                <h3 className="flex items-center gap-2 text-base font-semibold">
                  <span aria-hidden className="inline-block h-3 w-3 rounded-full" style={{ background: colorVar(a.id) }} />
                  {a.name}
                </h3>
                <p className="mt-1 text-[14px] text-ink-2">{a.blurb}</p>
                {a.emphasis.length > 0 && (
                  <p className="mt-2 text-[13px] text-ink-3">
                    Leans on: {a.emphasis.map((g, i) => (
                      <span key={g}>
                        {i > 0 && ', '}
                        <Help text={helpFor(meta, g)}>{groupName(meta, g)}</Help>
                      </span>
                    ))}
                  </p>
                )}
                <div className="mt-3 text-[12px] uppercase tracking-wide text-ink-3">Attention budget, of 100</div>
                <ul className="mt-1 space-y-1">
                  {shares.map(([g, v]) => (
                    <li key={g} className="grid grid-cols-[7rem_1fr_2.25rem] items-center gap-2 text-[13px]">
                      <span className="truncate">
                        <Help text={a.why[g] ? `Why: ${a.why[g]}` : helpFor(meta, g)}>{groupName(meta, g)}</Help>
                      </span>
                      <span className="h-2 rounded-sm bg-surface-2" role="img" aria-label={`${groupName(meta, g)} ${v < 0 ? 'minus ' : ''}${Math.abs(v).toFixed(0)} of 100`}>
                        <span className="block h-2 rounded-sm" style={{ width: `${(100 * Math.abs(v)) / top}%`, background: colorVar(a.id) }} />
                      </span>
                      <span className="tabular text-right text-ink-2">{v < 0 ? '−' : ''}{Math.abs(v).toFixed(0)}</span>
                    </li>
                  ))}
                </ul>
                <p className="mt-1 text-[12px] text-ink-3">
                  Hover a group for why {shortName(a.name)} weighs it.
                  {shares.some(([, v]) => v < 0) && ' Sizes add up to 100, ignoring signs. A minus means it leans against that group.'}
                </p>
                {rec && (rec.season || rec.backtest || rec.strong || rec.bets) && (
                  <dl className="mt-3 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 border-t border-line pt-2 text-[13px]">
                    {rec.season && (
                      <>
                        <dt className="text-ink-3">This season</dt>
                        <dd className="m-0 tabular">
                          {rec.season.logLoss.toFixed(3)} over {rec.season.games} games{rec.season.live > 0 && rec.season.live < rec.season.games ? ` (${rec.season.live} live, the rest backfill)` : ''}
                          <span className="block text-[12px] text-ink-3">
                            {model?.season ? `model ${model.season.logLoss.toFixed(3)}` : ''}
                            {market?.season ? `${model?.season ? ', ' : ''}market ${market.season.logLoss.toFixed(3)}` : ''}
                          </span>
                        </dd>
                      </>
                    )}
                    {rec.backtest && (
                      <>
                        <dt className="text-ink-3">Since {rec.backtest.first}</dt>
                        <dd className="m-0 tabular">
                          {gapText(rec.backtest.gap)}
                          {rec.backtest.lo != null && rec.backtest.hi != null && (
                            <span className="block text-[12px] text-ink-3">{rangeText(rec.backtest.lo, rec.backtest.hi)}</span>
                          )}
                        </dd>
                      </>
                    )}
                    {rec.strong && (
                      <>
                        <dt className="text-ink-3">Strong calls</dt>
                        <dd className="m-0 tabular">{rec.strong.decided ? `${rec.strong.right} of ${rec.strong.decided} right` : `${rec.strong.n} recorded`}</dd>
                      </>
                    )}
                    {rec.bets && (
                      <>
                        <dt className="text-ink-3">Paper bets</dt>
                        <dd className="m-0 tabular">{`${rec.bets.roi >= 0 ? '+' : '−'}${Math.abs(100 * rec.bets.roi).toFixed(1)}% a bet`} <span className="text-[12px] text-ink-3">({rec.bets.bets.toLocaleString('en-US')} in the backtest)</span></dd>
                      </>
                    )}
                  </dl>
                )}
                <div className="mt-auto pt-3">
                  <button type="button" onClick={() => onStart(a.id)} className="rounded-md border border-line bg-surface-1 px-3 py-1.5 text-[14px] hover:bg-surface-2">
                    Start from {shortName(a.name)}
                  </button>
                </div>
              </Card>
            )
          })}
        </div>
        <p className="mt-3 max-w-3xl text-[13px] text-ink-3">
          Log loss: lower is better, 0.693 is a coin flip; one season of games can&apos;t rank lines. The model&apos;s own record is in the{' '}
          <Link to="/tracker" className="text-accent hover:underline">tracker</Link>.
        </p>
      </Section>
    </section>
  )
}
