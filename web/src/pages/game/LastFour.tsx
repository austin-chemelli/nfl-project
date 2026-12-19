/**
 * "Last four games" at the top of the Preview (M39, Austin 2026-12-18): each team's last four results
 * this season before this kickoff, most recent first, each linking to that game's page (its retro once
 * played). Plain scores from src/nfl/last_games.py; nothing here is in the model. A win is a filled
 * letter in the team's color, a loss an empty one: the letter carries the result, the color the team.
 */
import { Link } from 'react-router'
import { Section } from '../../components/ui'
import type { Game, PastResult } from '../../data/contract'

const ROUND: Record<string, string> = { WC: 'WC', DIV: 'Div', CON: 'Conf', SB: 'SB' }
const SITE: Record<PastResult['site'], string> = { home: 'vs', away: '@', neutral: 'vs' }
const WORD: Record<PastResult['result'], string> = { W: 'Won', L: 'Lost', T: 'Tied' }

/** "3–1", "2–1–1": wins, losses and any ties over the games shown. */
function record(rows: PastResult[]): string {
  const n = (x: PastResult['result']) => rows.filter((r) => r.result === x).length
  return [n('W'), n('L'), ...(n('T') > 0 ? [n('T')] : [])].join('–')
}

function Row({ r, color }: { r: PastResult; color: string }) {
  const when = ROUND[r.game_type] ?? `Wk ${r.week}`
  const where = `${SITE[r.site]} ${r.opp}${r.site === 'neutral' ? ' (neutral site)' : ''}`
  return (
    <li>
      <Link
        to={`/game/${r.game_id}`}
        aria-label={`${when}: ${WORD[r.result]} ${r.pts}–${r.opp_pts} ${where}`}
        className="grid grid-cols-[1.5rem_2.75rem_minmax(0,1fr)_auto] items-center gap-x-2 rounded-md px-1 py-1 text-[13.5px] text-ink no-underline hover:bg-surface-2"
      >
        <span
          aria-hidden
          className="inline-flex h-6 w-6 items-center justify-center rounded text-[12px] font-bold"
          style={
            r.result === 'W'
              ? { background: `color-mix(in srgb, ${color} 28%, transparent)`, border: `1.5px solid ${color}` }
              : { border: '1.5px solid var(--border)', color: 'var(--text-muted)' }
          }
        >
          {r.result}
        </span>
        <span className="text-[12px] text-ink-3">{when}</span>
        <span className="truncate">
          {SITE[r.site]} <b className="font-semibold">{r.opp}</b>
          {r.site === 'neutral' && <span className="text-[12px] text-ink-3"> · neutral</span>}
        </span>
        <span className={`tabular text-right ${r.result === 'W' ? 'font-semibold' : 'text-ink-2'}`}>
          {r.pts}–{r.opp_pts}
        </span>
      </Link>
    </li>
  )
}

export function LastFour({ g }: { g: Game }) {
  const lg = g.last_games
  if (!lg || (lg.home.length === 0 && lg.away.length === 0)) return null
  const sides = [
    { team: g.away, color: 'var(--team-away)', rows: lg.away },
    { team: g.home, color: 'var(--team-home)', rows: lg.home },
  ]
  return (
    <Section
      title="Last four games"
      help="Each team's last four finished games this season before this one, most recent first; a bye week is skipped and playoff games count. Early in the season there are fewer. Each row opens that game. Plain results: the model doesn't read this list."
    >
      <p className="mb-3 mt-0 max-w-3xl text-[13px] text-ink-2">Each team's latest results this season, most recent first.</p>
      <div data-testid="last-four" className="grid grid-cols-1 gap-x-8 gap-y-4 sm:grid-cols-2">
        {sides.map((s) => (
          <div key={s.team} data-testid={`last-four-${s.team}`} className="min-w-0">
            <h4 className="m-0 mb-1 flex items-center gap-2 text-[14px] font-semibold">
              <span className="inline-block h-3 w-3 rounded-sm" style={{ background: s.color }} />
              {s.team}
              {s.rows.length > 0 && <span className="tabular text-[13px] font-normal text-ink-2">{record(s.rows)}</span>}
            </h4>
            {s.rows.length > 0 ? (
              <ol className="m-0 flex list-none flex-col p-0">
                {s.rows.map((r) => (
                  <Row key={r.game_id} r={r} color={s.color} />
                ))}
              </ol>
            ) : (
              <p className="m-0 text-[13px] text-ink-3">No games yet this season.</p>
            )}
          </div>
        ))}
      </div>
    </Section>
  )
}
