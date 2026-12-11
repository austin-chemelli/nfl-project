/**
 * The game page's default tab before kickoff: who has the edge, as the model weighs it (Austin,
 * 2026-12-11: one set of numbers on the page, not history's and the model's side by side). One bar per
 * part of the game the model uses, the line move and the news adjustment included, labelled with how
 * lopsided this matchup is next to every game since 2005. The week's readings the model doesn't weigh
 * (public bets, sentiment, hype) follow as plain text, never as bars, so they don't read as part of the
 * pick. What history alone says about each feature is on Hypotheses.
 */
import { Help } from '../../components/Help'
import { useSetTab } from '../../components/Tabs'
import { DataTable, Section, td, th } from '../../components/ui'
import type { Game, Meta } from '../../data/contract'
import { pct, ptsToward } from '../../lib/format'
import { HEADLINE } from '../../lib/models'
import { leanRows, lineMoveWords, outsideModel, previewRows, type LiveBar } from './helpers'
import { newsLine } from './news'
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
  // every part the model weighs, with the features inside it; the edge labels come from the matchup
  const edges = new Map(previewRows(g, meta, HEADLINE).map((r) => [r.id, r.edge]))
  const news = newsLine(g)
  const sub = (id: string) => (id === 'market' ? lineMoveWords(g) : id === 'news' ? (news?.why || 'nothing in the news moved it') : edges.get(id) || undefined)
  const rows = leanRows(g, meta, HEADLINE).map((r) => ({ ...r, name: r.id === 'news' ? 'News' : r.name, help: r.id === 'news' ? 'The capped news adjustment: a quarterback change, key players ruled out, and the other readings from the week\'s research the model weighs.' : r.help, edge: sub(r.id) }))
  const outside = outsideModel(g, meta, HEADLINE)
  const pick = pickSentence(g)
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
          sub: r.edge,
          pp: r.pp,
          mine: mine.size > 0 ? mine.get(r.id) ?? 0 : null,
          features: r.features,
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
                <td className={`${td} tabular`}>{ptsToward(r.pp, g.home, g.away)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </DataTable>
      {outside.length > 0 && <OutsideModel bars={outside} />}
    </Section>
  )
}

/** The week's readings the model doesn't weigh (Austin, 2026-12-11): plain text under its own label,
 * no bars, so nothing here reads as part of the pick. Public bets, sentiment and hype today. */
function OutsideModel({ bars }: { bars: LiveBar[] }) {
  return (
    <div className="mt-6 rounded-lg border border-dashed border-line px-4 py-3" data-testid="outside-model">
      <h3 className="m-0 text-[14px] font-semibold">
        <Help text="Readings from this week's research and betting splits. The model records them but gives them no weight: in the backtest they didn't help, or there is no history to learn them from.">Not in the model</Help>
      </h3>
      <p className="mb-2 mt-0.5 text-[12.5px] text-ink-2">Other readings from this week, for context. None of them moves the bars above.</p>
      <dl className="m-0 grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1 text-[13px]">
        {bars.map((b) => (
          <div key={b.feature} className="contents">
            <dt className="text-ink-2"><Help text={b.help}>{b.label}</Help></dt>
            <dd className="m-0 tabular">
              {b.both ?? b.text}
              {b.toward && <span className="text-ink-3"> · leans {b.toward}</span>}
            </dd>
          </div>
        ))}
      </dl>
    </div>
  )
}
