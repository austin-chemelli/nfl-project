/**
 * "Players to watch" on the game Preview (ADR 0036): each team's season leaders before this game, away
 * left and home right on a wide screen, stacked on a phone. Context only; it moves no forecast. Renders
 * nothing for played games or without player stats.
 */
import { Section } from '../../components/ui'
import type { Game, Leader } from '../../data/contract'
import { LEADER_CATEGORIES, leaderLine, perGame } from '../../lib/players'

/** How many leaders per category the preview shows. */
const SHOWN: Record<string, number> = { passing: 1, rushing: 2, receiving: 3, sacks: 1, interceptions: 1, tackles: 1 }

function TeamColumn({ team, color, cats, side }: { team: string; color: string; cats: { id: string; label: string; rows: Leader[] }[]; side: 'home' | 'away' }) {
  return (
    <div data-testid={`leaders-${side}`} className="min-w-0">
      <h3 className="m-0 mb-2 flex items-center gap-2 text-[14px] font-semibold">
        <span className="inline-block h-3 w-1 rounded-sm" style={{ background: color }} />
        {team}
      </h3>
      {cats.map((c) => (
        <div key={c.id} className="mb-2">
          <div className="text-[11.5px] uppercase tracking-wide text-ink-3">{c.label}</div>
          <ul className="m-0 list-none p-0">
            {c.rows.map((l) => {
              const pg = perGame(c.id, l)
              return (
                <li key={l.player_id} className="border-b border-line py-1 text-[13px] leading-snug">
                  <b>{l.name}</b> <span className="text-ink-3">{l.pos}</span>
                  <div className="tabular text-ink-2">
                    {leaderLine(c.id, l)}
                    {pg ? ` · ${pg}` : ''} <span className="text-ink-3">in {l.games} {l.games === 1 ? 'game' : 'games'}</span>
                  </div>
                </li>
              )
            })}
          </ul>
        </div>
      ))}
    </div>
  )
}

export function LeadersSection({ g }: { g: Game }) {
  const L = g.leaders
  if (!L) return null
  const pick = (side: 'home' | 'away') =>
    LEADER_CATEGORIES.map((c) => ({ ...c, rows: (L[side][c.id] ?? []).slice(0, SHOWN[c.id] ?? 1) })).filter((c) => c.rows.length > 0)
  const home = pick('home')
  const away = pick('away')
  const have = new Set([...home, ...away].map((c) => c.id))
  if (have.size === 0) return null
  const keep = (cats: typeof home) => cats.filter((c) => have.has(c.id))
  return (
    <Section title="Players to watch">
      <p className="mb-3 mt-0 max-w-3xl text-[14px] text-ink">Each team's leaders this season, before this game.</p>
      <div className="grid grid-cols-1 gap-6 sm:grid-cols-2">
        <TeamColumn team={g.away} color="var(--team-away)" cats={keep(away)} side="away" />
        <TeamColumn team={g.home} color="var(--team-home)" cats={keep(home)} side="home" />
      </div>
    </Section>
  )
}
