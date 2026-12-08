/** A team's season leaders (ADR 0036): the top players per category over the games played. */
import { Card } from '../../components/ui'
import type { TeamLeaders } from '../../data/contract'
import { LEADER_CATEGORIES, leaderLine, perGame } from '../../lib/players'
import { Block } from './Block'

export function Leaders({ leaders }: { leaders: TeamLeaders }) {
  const cats = LEADER_CATEGORIES.filter((c) => (leaders[c.id]?.length ?? 0) > 0)
  return (
    <Block title="Season leaders" line="Totals over the games played.">
      <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3" data-testid="team-leaders">
        {cats.map((c) => (
          <Card key={c.id} className="min-w-0">
            <section aria-label={c.label} className="flex flex-col gap-2">
              <h4 className="m-0 text-[13px] font-medium uppercase tracking-wide text-ink-3">{c.label}</h4>
              <ul className="m-0 flex list-none flex-col gap-2 p-0">
                {leaders[c.id].map((l) => {
                  const pg = perGame(c.id, l)
                  return (
                    <li key={l.player_id} className="flex min-w-0 flex-col">
                      <span className="text-ink">
                        <span className="font-medium">{l.name}</span> <span className="text-ink-3">{l.pos}</span>
                      </span>
                      <span className="text-ink-2">{leaderLine(c.id, l)}</span>
                      <span className="text-[13px] text-ink-3">
                        {pg ? `${pg} · ` : ''}in {l.games} {l.games === 1 ? 'game' : 'games'}
                      </span>
                    </li>
                  )
                })}
              </ul>
            </section>
          </Card>
        ))}
      </div>
    </Block>
  )
}
