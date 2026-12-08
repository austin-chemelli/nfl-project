/** The week's standout players (ADR 0036): top performers as a visible block, the other kinds inside "Full recap". */
import { Link } from 'react-router'
import { Help } from '../../components/Help'
import { TeamAccent } from '../../components/TeamAccent'
import type { WeekRecap } from '../../data/contract'
import { epaText, STANDOUT_KINDS, STANDOUT_ORDER } from '../../lib/players'
import { teamInfo } from '../../lib/teams'

type Row = WeekRecap['standouts'][number]

function rowEpa(s: Row): string | null {
  if (s.value == null) return null
  const base = `${epaText(s.value)} EPA`
  return s.kind === 'off_day' && s.usual != null ? `${base}, usual ${epaText(s.usual)}` : base
}

function PlayerRow({ s }: { s: Row }) {
  const epa = rowEpa(s)
  return (
    <li className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5 sm:flex-nowrap">
      <Link to={`/game/${s.game_id}?tab=retro`} className="shrink-0 font-medium text-accent hover:underline">{s.name}</Link>
      <span className="inline-flex shrink-0 flex-col text-[12px] text-ink-3" title={teamInfo(s.team).name}>
        <span>{s.team}</span>
        <TeamAccent team={s.team} />
      </span>
      <span className="min-w-0 text-ink-2 sm:flex-1">{s.line}</span>
      {epa && <span className="tabular shrink-0 text-ink-2">{epa}</span>}
    </li>
  )
}

/** "Players of the week": the top performers, always visible. */
export function PlayersOfTheWeek({ standouts }: { standouts: Row[] }) {
  const top = standouts.filter((s) => s.kind === 'top').slice(0, 5)
  if (top.length === 0) return null
  return (
    <section aria-label="Players of the week">
      <h3 className="text-[12px] font-medium uppercase tracking-wide text-ink-3">Players of the week</h3>
      <ul className="mt-1.5 flex flex-col gap-2 text-[14px]">{top.map((s) => <PlayerRow key={`${s.player_id}-${s.game_id}`} s={s} />)}</ul>
    </section>
  )
}

/** Breakouts, out-of-nowhere games, underperformers and defensive plays, grouped by kind. */
export function MoreStandouts({ standouts }: { standouts: Row[] }) {
  const groups = STANDOUT_ORDER.filter((k) => k !== 'top')
    .map((k) => ({ k, rows: standouts.filter((s) => s.kind === k) }))
    .filter((g) => g.rows.length > 0)
  if (groups.length === 0) return null
  return (
    <div className="mt-4 border-t border-line pt-3">
      <h3 className="text-[12px] font-medium uppercase tracking-wide text-ink-3">Standouts</h3>
      <div className="mt-1.5 flex flex-col gap-3">
        {groups.map(({ k, rows }) => (
          <div key={k}>
            <h4 className="text-[13px] text-ink-3"><Help text={STANDOUT_KINDS[k].help}>{STANDOUT_KINDS[k].label}</Help></h4>
            <ul className="mt-1 flex flex-col gap-2 text-[14px]">{rows.map((s) => <PlayerRow key={`${s.player_id}-${s.game_id}`} s={s} />)}</ul>
          </div>
        ))}
      </div>
    </div>
  )
}
