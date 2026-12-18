import { Link } from 'react-router'
import { Section } from '../../components/ui'
import type { GameRow, LeagueNew } from '../../data/contract'
import { impactMarker } from '../game/helpers'

/** "What changed this week" (M38): the week's biggest items from the games' research, across the
 * league (quarterback changes, coaching, suspensions, starters out or back), each linked to its
 * game and its source. Nothing when no game's research has them yet. */
export function WhatChanged({ items, games }: { items: LeagueNew[]; games: GameRow[] }) {
  if (items.length === 0) return null
  const matchup = new Map(games.map((g) => [g.game_id, `${g.away} @ ${g.home}`]))
  return (
    <Section
      title="What changed this week"
      help="The biggest news across the league this week, from the same research as each game's Key news: who starts at quarterback, coaching changes, suspensions, and starters out or back. ▲ helps, ▼ hurts the team named."
    >
      <ul className="m-0 flex max-w-4xl list-none flex-col gap-1.5 p-0" data-testid="what-changed">
        {items.map((i) => {
          const m = impactMarker(i.impact)
          return (
            <li key={`${i.game_id}-${i.team}`} className="grid grid-cols-[1.5rem_3rem_minmax(0,1fr)] items-baseline gap-x-1 text-[13.5px] leading-snug">
              <span aria-label={m.words} className="whitespace-nowrap font-medium" style={{ color: i.impact > 0 ? 'var(--good)' : i.impact < 0 ? 'var(--critical)' : 'var(--text-muted)' }}>
                {i.impact === 0 ? '•' : m.arrows}
              </span>
              <span className="text-[12.5px] font-semibold">{i.team}</span>
              <span>
                {i.text}{' '}
                <span className="whitespace-nowrap text-[12px] text-ink-3">
                  <Link to={`/game/${i.game_id}`} className="underline decoration-line underline-offset-2 hover:text-ink">
                    {matchup.get(i.game_id) ?? 'game'}
                  </Link>
                  {' · '}
                  <a href={i.source_url} target="_blank" rel="noreferrer" className="underline decoration-line underline-offset-2 hover:text-ink">
                    source
                  </a>
                </span>
              </span>
            </li>
          )
        })}
      </ul>
    </Section>
  )
}
