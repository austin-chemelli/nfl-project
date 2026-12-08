import { Fragment } from 'react'
import { Help } from '../../../components/Help'
import { Card, Section, TableScroll, td, th } from '../../../components/ui'
import type { RetroGame } from '../../../data/contract'
import { phaseSummary } from '../helpers'

// ---------------------------------------------------------------------------------------- phases

const GROUPS = [['moving', 'Moving the ball'], ['downs', 'Key downs'], ['hidden', 'Hidden yards']] as const

export function Phases({ r }: { r: RetroGame }) {
  if (r.phases.length === 0) return null
  const cell = (side: 'home' | 'away', p: RetroGame['phases'][number]) => {
    const won = p.leader === side
    const text = side === 'home' ? p.home_text : p.away_text
    const detail = side === 'home' ? p.home_detail : p.away_detail
    const chip = (
        <span
          data-won={won || undefined}
          className={`inline-block min-w-16 rounded px-2 py-0.5 ${won ? 'font-semibold text-ink' : 'text-ink-3'}`}
          style={won ? { background: `color-mix(in srgb, var(--team-${side}) 32%, transparent)` } : undefined}
        >
          {text}
        </span>
    )
    return (
      <td className={`${td} tabular whitespace-nowrap`}>
        {detail ? <Help text={detail}>{chip}</Help> : chip}
      </td>
    )
  }
  const row = (p: RetroGame['phases'][number]) => (
    <tr key={p.phase}>
      <td className={td}><Help text={p.note}>{p.label}</Help></td>
      {cell('away', p)}
      {cell('home', p)}
    </tr>
  )
  const grouped = r.phases.some((p) => p.group)
  return (
    <Section title="Phase by phase" help="Who won each part of the game. Phases aren't worth the same, so this describes the game; it doesn't score it.">
      <Card>
        <p className="mb-2 text-[15px] font-semibold">{phaseSummary(r)}</p>
        <TableScroll>
          <table className="w-full border-collapse text-[14px]">
            <thead>
              <tr><th className={th}>Phase</th><th className={th}>{r.away}</th><th className={th}>{r.home}</th></tr>
            </thead>
            <tbody>
              {grouped
                ? GROUPS.map(([g, title]) => {
                    const ps = r.phases.filter((p) => p.group === g)
                    if (ps.length === 0) return null
                    return (
                      <Fragment key={g}>
                        <tr data-testid="phase-group"><th colSpan={3} scope="colgroup" className="pb-1 pt-3 text-left text-[12px] font-medium uppercase tracking-wide text-ink-3">{title}</th></tr>
                        {ps.map(row)}
                      </Fragment>
                    )
                  })
                : r.phases.map(row)}
            </tbody>
          </table>
        </TableScroll>
      </Card>
    </Section>
  )
}
