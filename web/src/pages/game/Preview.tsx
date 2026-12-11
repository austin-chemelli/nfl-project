/**
 * The game page's default tab before kickoff: who has the edge, as the model weighs it (Austin,
 * 2026-12-11: one set of numbers on the page, not history's and the model's side by side). One bar per
 * part of the game the model uses, labelled with how lopsided this matchup is next to every game since
 * 2005, then the live-only readings (Market behavior, Buzz) as their raw values. Every group with its
 * features is on the model's tab; what history alone says about each feature is on Hypotheses.
 */
import { Help } from '../../components/Help'
import { useSetTab } from '../../components/Tabs'
import { DivergingBars, TipNote, TipTitle } from '../../charts'
import { DataTable, Section, td, th } from '../../components/ui'
import type { Game, Meta } from '../../data/contract'
import { pct, ptsToward } from '../../lib/format'
import { HEADLINE } from '../../lib/models'
import { leanRows, liveBars, liveOnlyGroups, liveReady, previewRows, type LiveBar } from './helpers'
import { LeanBars } from './LeanBars'
import { Link } from 'react-router'
import { useSaved } from '../../you/store'
import { YOU } from '../../you/current'
import { NewsLine } from './NewsLine'
import { Edges } from './Sections'

/** "The model gives CLE 70% to win, 9 points more on CLE than the market." */
function pickSentence(g: Game): string | null {
  const p = g.models[HEADLINE]?.p_home
  if (p == null) return null
  const team = p >= 0.5 ? g.home : g.away
  const mkt = g.market?.p_home ?? null
  const gap = mkt == null ? null : 100 * (p - mkt)
  const vs = gap == null ? '' : Math.abs(gap) < 1 ? ', about where the market is' : `, ${Math.abs(gap).toFixed(0)} points more on ${gap > 0 ? g.home : g.away} than the market`
  return `The model gives ${team} ${pct(p >= 0.5 ? p : 1 - p)} to win${vs}.`
}

export function Preview({ g, meta }: { g: Game; meta: Meta }) {
  const setTab = useSetTab() // before the early return: hooks keep their order
  const savedName = useSaved()?.name ?? 'You'
  if (!g.contributions.global || !g.contributions[HEADLINE]) return (<><NewsLine g={g} /><Edges g={g} meta={meta} /></>)
  // the model's push per part (with the neutral-site discount on home field), the edge labels from the matchup
  const rows = previewRows(g, meta, HEADLINE).filter((r) => r.overlay != null).map((r) => ({ ...r, pp: r.overlay }))
  const live = liveOnlyGroups(g, meta)
  const bars = liveBars(g, meta).filter((b) => b.lean != null) // a reading the week hasn't produced isn't a row
  const pick = pickSentence(g)
  const features = new Map(leanRows(g, meta, HEADLINE).map((r) => [r.id, r.features]))
  // the reader's saved approach, drawn as an outline when there is one (Austin, 2026-12-11)
  const mine = new Map(g.contributions[YOU] ? leanRows(g, meta, YOU).map((r) => [r.id, r.pp]) : [])
  const yours = g.models[YOU]?.p_home
  return (
    <Section
      title="Who has the edge"
      help="Each bar is how much that part of the game moves the model's pick, in points (percentage points of win chance). The label under each name compares this matchup with every game since 2005."
      aside={
        <button type="button" onClick={() => setTab('approaches')} className="cursor-pointer whitespace-nowrap border-0 bg-transparent p-0 text-[13px] text-accent hover:underline">
          The model against the market →
        </button>
      }
    >
      <NewsLine g={g} />
      {pick && (
        <p className="mb-1 mt-0 max-w-3xl text-[14px] text-ink" data-testid="model-pick">
          {pick}
          {yours != null && ` Yours gives ${yours >= 0.5 ? g.home : g.away} ${pct(yours >= 0.5 ? yours : 1 - yours)}.`}
        </p>
      )}
      <p className="mb-3 max-w-3xl text-[13px] text-ink-2">
        How much each part of the game pushes that pick toward {g.away} or {g.home}, in win-chance points.
      </p>
      <LeanBars
        mineName={mine.size > 0 ? `Yours (${savedName})` : undefined}
        rows={rows.map((r) => ({
          id: r.id,
          name: r.name,
          help: r.help,
          sub: r.edge || undefined,
          pp: r.pp ?? 0,
          mine: mine.size > 0 ? mine.get(r.id) ?? 0 : null,
          features: features.get(r.id) ?? [],
        }))}
        home={g.home}
        away={g.away}
      />
      <p className="mb-0 mt-2 text-[12.5px] text-ink-3">
        {mine.size > 0 ? 'Click a group to see the features inside it. The dashed outline is your saved approach.' : (
          <>Click a group to see the features inside it. <Link to="/build" className="text-accent hover:underline">Build your own approach</Link> to see yours beside it.</>
        )}
      </p>
      <DataTable>
        <table className="w-full border-collapse text-[14px]">
          <thead>
            <tr>
              <th className={th}>Part of the game</th>
              <th className={th}>Edge</th>
              <th className={th}>Worth</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id}>
                <td className={td}>{r.name}</td>
                <td className={td}>{r.edge || '–'}</td>
                <td className={`${td} tabular`}>{r.pp == null ? '–' : ptsToward(r.pp, g.home, g.away)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </DataTable>
      {liveReady(live) && <LiveBars bars={bars} />}
    </Section>
  )
}

/** Market behavior and Buzz (Austin, 2026-11-07): this week's readings as bars beside the ones
 * history prices, set apart under a "Live" heading. History can't price them, so each bar is on its
 * own scale and labelled in its own units; lighter team colors say they aren't the same measure. */
function LiveBars({ bars }: { bars: LiveBar[] }) {
  const light = (c: string) => `color-mix(in srgb, ${c} 55%, transparent)`
  return (
    <div className="mt-6 border-t border-dashed border-line pt-4" data-testid="live-only">
      <div className="flex items-baseline gap-2">
        <span className="rounded border border-[var(--text-muted)] px-1.5 text-[11px] font-medium uppercase tracking-wide text-ink-2">Live</span>
        <h3 className="m-0 text-[15px] font-semibold">
          <Help text="Readings from this week's lines and news. Read which way a bar leans, not its length next to the bars above.">This week only</Help>
        </h3>
      </div>
      <p className="mb-2 mt-1 max-w-3xl text-[13px] text-ink-2">Raw readings from this week's lines and news, each bar on its own scale.</p>
      <DivergingBars
        domain={1.6} // the longest bar stops short of the edge, so its label always fits
        format={() => ''}
        rowHeight={42}
        leftColor={light('var(--team-away)')}
        rightColor={light('var(--team-home)')}
        ariaLabel={bars.map((b) => `${b.label}: ${b.text ?? 'no reading yet'}${b.toward ? `, toward ${b.toward}` : ''}`).join('; ')}
        rows={bars.map((b) => ({
          key: b.feature,
          label: (
            <span className="flex min-w-0 flex-col leading-tight">
              <span className="truncate text-ink">{b.label}</span>
              <span className="truncate text-[11px] text-ink-3">{b.group}</span>
            </span>
          ),
          value: b.lean,
          text: b.text ?? undefined,
          tip: (
            <>
              <TipTitle note={b.help}>{b.label}</TipTitle>
              <TipNote>{b.text == null ? 'No reading yet.' : `${b.both ?? b.text}${b.toward ? `: leans toward ${b.toward}` : ': no lean'}.`}</TipNote>
            </>
          ),
        }))}
      />
      <DataTable>
        <table className="w-full border-collapse text-[14px]">
          <thead>
            <tr>
              <th className={th}>Live reading</th>
              <th className={th}>Reading</th>
              <th className={th}>Leans toward</th>
            </tr>
          </thead>
          <tbody>
            {bars.map((b) => (
              <tr key={b.feature}>
                <td className={td}>{b.label}</td>
                <td className={`${td} tabular`}>{b.both ?? b.text ?? 'no reading yet'}</td>
                <td className={td}>{b.toward ?? '–'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </DataTable>
    </div>
  )
}
