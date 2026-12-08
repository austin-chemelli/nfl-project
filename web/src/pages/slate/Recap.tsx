/** Week recap above the slate grid (ADR 0016, 0017): a summary strip first, the full model table and lists behind a disclosure. */
import { Link } from 'react-router'
import { Help } from '../../components/Help'
import { SummaryStrip, Tile } from '../../components/SummaryStrip'
import { Card, ErrorBox, ModelBadge, TableScroll, td, th } from '../../components/ui'
import { isNotFound, useCustomSeason, useRecap } from '../../data/api'
import type { WeekRecap } from '../../data/contract'
import { dash } from '../../lib/format'
import { useHeadline, useLines } from '../../you/current'
import { Unofficial } from '../../you/YouBar'
import { youWeek, type YouWeek } from './helpers'
import { recapTiles } from './recapTiles'
import { MoreStandouts, PlayersOfTheWeek } from './Standouts'

export function Recap({ season, week, enabled = true, total }: { season: number; week: number; enabled?: boolean; total?: number }) {
  const q = useRecap(season, week, enabled)
  const headline = useHeadline()
  const { you } = useLines()
  const custom = useCustomSeason(season, enabled && you != null)
  if (!enabled || q.isPending) return null
  if (q.isError) return isNotFound(q.error) ? null : <ErrorBox error={q.error} />
  // the reader's own line on exactly the games this recap graded; computed here, never part of the server's rows
  const mine = you && custom.data ? youWeek(you.line, custom.data.games, week, q.data.games) : null
  return <RecapBlock r={q.data} total={total} mine={mine} headline={headline} />
}

/** Log loss against the market: negative is better. */
function vsMarket(v: number | null | undefined): string {
  if (v == null) return dash
  if (Math.abs(v) < 0.0005) return 'same'
  return `${Math.abs(v).toFixed(3)} ${v < 0 ? 'better' : 'worse'}`
}

function RecapBlock({ r, total, mine, headline }: { r: WeekRecap; total?: number; mine: YouWeek | null; headline: string }) {
  const models = r.models.filter((m) => m.kind !== 'global').sort((a, b) => (a.rank || 99) - (b.rank || 99))
  const { tiles, caption } = recapTiles(r, total, { headline, week: mine })
  return (
    <div role="region" aria-label={`Week ${r.week} recap`} className="flex flex-col gap-3">
      {caption && <p className="text-[13px] text-ink-3">{caption}</p>}
      <SummaryStrip label={`Week ${r.week} summary`}>
        {tiles.map((t) => <Tile key={t.id} label={t.label} value={t.value} sub={t.sub} modelId={t.modelId} help={t.help} />)}
      </SummaryStrip>
      <PlayersOfTheWeek standouts={r.standouts} />
      <details className="text-[14px]">
        <summary className="cursor-pointer text-[13px] text-ink-3 hover:text-ink">Full recap</summary>
        <Card className="mt-2">
          <TableScroll>
            <table className="w-full border-collapse text-[14px]">
              <thead>
                <tr>
                  <th className={th}>Rank</th>
                  <th className={th}>Model</th>
                  <th className={th}>Picks right</th>
                  <th className={th}>
                    <Help text="How surprised the forecast was by the results, averaged: lower is better, 0.693 is a coin flip.">Log loss</Help>
                  </th>
                  <th className={th}>vs market</th>
                </tr>
              </thead>
              <tbody>
                {models.map((m) => {
                  const ref = m.kind !== 'approach'
                  return (
                    <tr key={m.model_id} className={ref ? 'text-ink-3' : m.model_id === r.best_model ? 'bg-surface-2' : undefined}>
                      <td className={`${td} tabular`}>{m.rank || dash}</td>
                      <td className={td}>{ref ? m.label : <ModelBadge modelId={m.model_id} label={m.label} />}</td>
                      <td className={`${td} tabular whitespace-nowrap`}>{m.right} of {m.n}</td>
                      <td className={`${td} tabular`}>{m.log_loss.toFixed(3)}</td>
                      <td className={`${td} tabular whitespace-nowrap`}>{m.rank === 0 ? 'reference' : vsMarket(m.vs_market)}</td>
                    </tr>
                  )
                })}
                {mine && (
                  <tr>
                    <td className={`${td} tabular`}>{dash}</td>
                    <td className={td}><ModelBadge modelId="you" /><Unofficial /></td>
                    <td className={`${td} tabular whitespace-nowrap`}>{mine.right} of {mine.n}</td>
                    <td className={`${td} tabular`}>{mine.logLoss.toFixed(3)}</td>
                    <td className={`${td} tabular whitespace-nowrap`}>{mine.marketLogLoss == null ? dash : vsMarket(mine.logLoss - mine.marketLogLoss)}</td>
                  </tr>
                )}
              </tbody>
            </table>
          </TableScroll>
          <div className="mt-4 grid gap-4 border-t border-line pt-3 sm:grid-cols-2">
            <GameList title="Biggest upsets" rows={r.upsets.map((u) => ({ id: u.game_id, label: `${u.away} @ ${u.home}`, text: u.sentence }))} />
            <GameList title="Most misread" rows={r.misread.map((u) => ({ id: u.game_id, label: `${u.away} @ ${u.home}`, text: u.sentence }))} />
            <GameList title="Luckiest" rows={r.luckiest.map((t) => ({ id: t.game_id, label: t.team, text: t.sentence }))} />
            <GameList title="Unluckiest" rows={r.unluckiest.map((t) => ({ id: t.game_id, label: t.team, text: t.sentence }))} />
          </div>
          <BoldCalls r={r} />
          <MoreStandouts standouts={r.standouts} />
          {r.note && <p className="mt-3 text-[13px] text-ink-3">{r.note}</p>}
        </Card>
      </details>
    </div>
  )
}

/** The week's best right call and costliest wrong call, one each across the approaches. */
function BoldCalls({ r }: { r: WeekRecap }) {
  const rows = [
    { title: 'Best call', c: r.best_call },
    { title: 'Costliest call', c: r.costliest_call },
  ].flatMap((x) => (x.c ? [{ ...x, c: x.c }] : []))
  if (rows.length === 0) return null
  return (
    <div className="mt-4 border-t border-line pt-3">
      <h3 className="text-[12px] font-medium uppercase tracking-wide text-ink-3">Bold calls</h3>
      <p className="mt-1 text-[13px] text-ink-3">
        The score pays for confidence both ways: a right 90% call earns about three times a right 60% call, and a wrong one costs about seven times as much.
      </p>
      <ul className="mt-1.5 flex flex-col gap-1.5 text-[14px]">
        {rows.map(({ title, c }) => (
          <li key={title}>
            <span className="text-ink-3">{title}: </span>
            <Link to={`/game/${c.game_id}`} className="font-medium text-accent hover:underline">{c.away} @ {c.home}</Link>{' '}
            <span className="text-ink-2">{c.sentence}</span>
          </li>
        ))}
      </ul>
    </div>
  )
}

function GameList({ title, rows }: { title: string; rows: { id: string; label: string; text: string }[] }) {
  if (rows.length === 0) return null
  return (
    <div>
      <h3 className="text-[12px] font-medium uppercase tracking-wide text-ink-3">{title}</h3>
      <ul className="mt-1 flex flex-col gap-1.5 text-[14px]">
        {rows.map((x) => (
          <li key={`${x.id}-${x.label}`}>
            <Link to={`/game/${x.id}`} className="font-medium text-accent hover:underline">{x.label}</Link>{' '}
            <span className="text-ink-2">{x.text}</span>
          </li>
        ))}
      </ul>
    </div>
  )
}
