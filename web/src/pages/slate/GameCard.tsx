/** One matchup on the slate (ADR 0017), game first: teams, kickoff or score, the line, why this game, a stark tendencies contrast, then the model (and your line) against the market (M35). */
import { cardMove } from '../game/line'
import { useId } from 'react'
import { Link } from 'react-router'
import { ProbStrip } from '../../charts'
import { StatusBadge } from '../../components/ui'
import { TeamAccent } from '../../components/TeamAccent'
import type { GameRow, LeagueFile, Meta } from '../../data/contract'
import { kickoffEt, pct, spreadLabel } from '../../lib/format'
import { SHORT } from '../../lib/models'
import { matchupVars } from '../../lib/teamColors'
import { teamInfo } from '../../lib/teams'
import { useHeadline, useLines } from '../../you/current'
import { Unofficial } from '../../you/YouBar'
import { YourPick } from '../../components/YourPick'
import { cardSentence, contrastLine, gameStatus, pickOf, stakesLine, whyLine } from './helpers'

function TeamCode({ team, color }: { team: string; color: string }) {
  return (
    <span className="inline-flex flex-col" title={teamInfo(team).name}>
      <span>{team}</span>
      <TeamAccent team={team} color={color} />
    </span>
  )
}

/** "Final 23–20" with the winner's score emphasized. */
function FinalScore({ g }: { g: GameRow }) {
  const r = g.result
  if (!r || r.home_score == null || r.away_score == null) return null
  const cls = (won: boolean) => (won ? 'font-semibold text-ink' : 'text-ink-3')
  return (
    <span className="tabular whitespace-nowrap text-[15px]" aria-label={`Final: ${g.away} ${r.away_score}, ${g.home} ${r.home_score}`}>
      <span className="mr-1.5 text-[11px] font-medium uppercase tracking-wide text-ink-3">Final</span>
      <span className={cls(r.margin < 0)}>{r.away_score}</span>
      <span className="text-ink-3">–</span>
      <span className={cls(r.margin > 0)}>{r.home_score}</span>
    </span>
  )
}

/** `showStatus` is false when this card's status is the usual one for the week (said once above the grid). */
export function GameCard({ g, meta, showStatus, league }: { g: GameRow; meta: Meta; showStatus: boolean; league?: LeagueFile }) {
  const headline = useHeadline()
  const { approaches } = useLines()
  const { status } = gameStatus(g, headline)
  const mk = g.market?.p_home ?? null
  const models = approaches.flatMap((id) => {
    const p = g.models[id]?.p_home
    return p == null ? [] : [{ id, label: SHORT[id], p }]
  })
  const fav = mk == null ? null : `${mk >= 0.5 ? g.home : g.away} ${pct(mk >= 0.5 ? mk : 1 - mk)}`
  const pregame = g.result == null
  const id = useId()
  const pk = pickOf(g, headline)
  const why = whyLine(g, meta)
  const contrast = contrastLine(g)
  const stakes = g.result == null ? stakesLine(g, league) : null
  const move = pregame ? cardMove(g.line_move, g.home, g.away) : null
  return (
    <div data-matchup style={matchupVars(g.away, g.home)} className="relative flex min-w-0 flex-col overflow-hidden rounded-lg border border-line bg-surface-1">
      <span aria-hidden className="absolute inset-x-0 top-0 h-[3px]" style={{ background: 'linear-gradient(90deg, var(--team-away) 50%, var(--team-home) 50%)' }} />
      <Link
        to={`/game/${g.game_id}`}
        aria-labelledby={`${id}-head`}
        aria-describedby={why ? `${id}-why` : undefined}
        className="flex min-w-0 flex-1 flex-col gap-2 p-3 pt-3.5 hover:bg-surface-2 hover:no-underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--accent)]"
      >
        <div id={`${id}-head`} className="flex items-start justify-between gap-2">
          <span className="inline-flex items-baseline gap-2 text-lg font-semibold text-ink">
            <TeamCode team={g.away} color="var(--team-away)" />
            <span className="text-ink-3">@</span>
            <TeamCode team={g.home} color="var(--team-home)" />
          </span>
          <span className="flex flex-col items-end gap-1 text-right">
            {g.result ? <FinalScore g={g} /> : <span className="text-[13px] text-ink-2">{kickoffEt(g.kickoff_utc)}</span>}
            {showStatus && <StatusBadge status={status} />}
          </span>
        </div>
        <div className="text-[13px] text-ink-2">
          {spreadLabel(g.market?.spread_home, g.home, g.away)}
          {g.market?.total != null && <span className="text-ink-3"> · total {g.market.total}</span>}
          {fav && <span className="text-ink-3"> · market {fav}</span>}
        </div>
        {move && <div className="text-[13px] text-ink-2">{move}</div>}
        {pk && (
          <div className="text-[14px] font-medium text-ink">
            {headline === 'you' ? "Your line's pick" : `${SHORT[headline]}'s pick`}: {pk.team} {pct(pk.p)}
            {g.models[headline]?.spread_home != null && <span className="font-normal text-ink-2"> ({spreadLabel(g.models[headline].spread_home, g.home, g.away)})</span>}
            {headline === 'you' && <Unofficial />}
          </div>
        )}
        {why && <div id={`${id}-why`} className="text-[14px] text-ink">{why}</div>}
        {contrast && <div className="text-[13px] text-ink-2">{contrast}</div>}
        {stakes && <div className="tabular text-[13px] text-ink-2">{stakes}</div>}
        <div className={`flex items-center gap-2 text-[11px] text-ink-3 ${pregame ? 'border-t border-line pt-2' : ''}`}>
          <span>{g.away}</span>
          <div className="min-w-0 flex-1">
            <ProbStrip compact home={g.home} market={mk} models={models} />
          </div>
          <span>{g.home}</span>
        </div>
        <div className={pregame ? 'text-[12px] text-ink-3' : 'text-[14px] text-ink'}>{cardSentence(g, headline)}</div>
      </Link>
      <YourPick g={g} />
    </div>
  )
}
