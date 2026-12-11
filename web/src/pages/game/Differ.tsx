import { ModelBadge, Section } from '../../components/ui'
import type { Game } from '../../data/contract'
import { isLine } from '../../lib/models'
import { outcome } from './differ'

/** On a finished game: each strong call and how it turned out. */
export function StrongCallsOutcome({ g }: { g: Game }) {
  const done = g.strong_calls.filter((c) => c.result != null && isLine(c.model_id))
  if (done.length === 0) return null
  return (
    <Section title="Strong calls on this game">
      <ul className="m-0 flex list-none flex-col gap-1.5 p-0 text-[14px]">
        {done.map((c) => (
          <li key={`${c.model_id}-${c.lock_ts}`} className="flex flex-wrap items-baseline gap-x-2">
            <ModelBadge modelId={c.model_id} />
            <span className="text-ink">had {c.team} at {Math.round(100 * (c.side === 'home' ? c.p_home : 1 - c.p_home))}% against the market&apos;s {Math.round(100 * (c.side === 'home' ? c.market_p : 1 - c.market_p))}%:</span>
            <span className={c.result === 'right' ? 'text-[var(--good)]' : c.result === 'wrong' ? 'text-[var(--critical)]' : 'text-ink-3'}>{outcome(c)}</span>
          </li>
        ))}
      </ul>
    </Section>
  )
}

