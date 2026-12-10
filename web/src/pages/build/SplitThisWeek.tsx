/** Where the starting points split this week: the current slate's games with the widest gap between them (M35; was the slate's). */
import { Link } from 'react-router'
import { ModelBadge, Section } from '../../components/ui'
import { useSlate } from '../../data/api'
import type { Meta } from '../../data/contract'
import { pct } from '../../lib/format'
import { PERSONAS } from '../../lib/models'
import { disagreements } from '../slate/helpers'

export function SplitThisWeek({ meta }: { meta: Meta }) {
  const slate = useSlate(meta.season, meta.current_week)
  const games = (slate.data?.games ?? []).filter((g) => g.result == null)
  const top = disagreements(games, 3, PERSONAS)
  if (top.length === 0) return null
  return (
    <Section
      title={`Where they split, Week ${meta.current_week}`}
      help="The games this week where the starting points are furthest apart on the home team's chance: the same evidence, weighed by different beliefs."
    >
      <ul className="m-0 flex list-none flex-col gap-3 p-0">
        {top.map((d) => {
          const g = d.game
          return (
            <li key={g.game_id} className="text-[14px]">
              <Link to={`/game/${g.game_id}`} className="font-semibold text-accent hover:underline">
                {g.away} @ {g.home}
              </Link>{' '}
              <span className="text-ink-2">{Math.round(100 * d.spread)} pts apart</span>
              <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-[13px]">
                {PERSONAS.filter((id) => id in d.ps).map((id) => {
                  const p = d.ps[id]
                  return (
                    <span key={id} className="inline-flex items-center gap-1.5 tabular">
                      <ModelBadge modelId={id} /> {p >= 0.5 ? g.home : g.away} {pct(p >= 0.5 ? p : 1 - p)}
                    </span>
                  )
                })}
              </div>
            </li>
          )
        })}
      </ul>
    </Section>
  )
}
