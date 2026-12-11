/**
 * What pushes the model's pick (Austin, 2026-12-11): one bar per group, in points of the home team's win
 * chance, on one scale. A group with feature detail opens in place to show the features inside it, on
 * the same scale. When the reader has saved an approach, `mine` draws theirs as an outline on the same
 * row, named in a key above, so they can see where they differ from the model. HTML rather than SVG so
 * a row can grow. Color means the team (ADR 0017).
 */
import { useState, type ReactNode } from 'react'
import { Help } from '../../components/Help'
import { ptsFor, ptsToward } from '../../lib/format'

export type LeanFeature = { feature: string; label: string; help?: string; pp: number }
export type LeanRow = { id: string; name: string; help?: string; sub?: string; pp: number; mine?: number | null; features: LeanFeature[] }

const light = (c: string) => `color-mix(in srgb, ${c} 55%, transparent)`
const teamColor = (pp: number) => (pp >= 0 ? 'var(--team-home)' : 'var(--team-away)')
const widthOf = (pp: number, domain: number) => Math.min(50, (50 * Math.abs(pp)) / domain)

function Bar({ pp, mine, domain, home, away, thin }: { pp: number; mine?: number | null; domain: number; home: string; away: string; thin?: boolean }) {
  const w = widthOf(pp, domain)
  const c = teamColor(pp)
  const label = `${ptsToward(pp, home, away)}${mine != null ? `; yours ${ptsToward(mine, home, away)}` : ''}`
  return (
    <span className="relative block h-full" role="img" aria-label={label}>
      <span aria-hidden className="absolute inset-y-0 left-1/2 w-px bg-[var(--border)]" />
      <span
        aria-hidden
        className={`absolute top-1/2 -translate-y-1/2 rounded-sm ${thin ? 'h-2' : 'h-3.5'}`}
        style={{ width: `max(1px, ${w}%)`, left: pp >= 0 ? '50%' : `${50 - w}%`, background: thin ? light(c) : c }}
      />
      {mine != null && (
        <span
          aria-hidden
          data-testid="mine-overlay"
          className="absolute inset-y-0 rounded-sm border-[1.5px] border-dashed border-[var(--text-primary)]"
          style={{ width: `max(2px, ${widthOf(mine, domain)}%)`, left: mine >= 0 ? '50%' : `${50 - widthOf(mine, domain)}%` }}
        />
      )}
    </span>
  )
}

const amount = (pp: number, home: string, away: string): ReactNode =>
  Math.abs(pp) < 0.05 ? '0.0 pts' : <>{ptsFor(pp)} <span className="text-ink-3">{pp > 0 ? home : away}</span></>

function Value({ pp, mine, home, away }: { pp: number; mine?: number | null; home: string; away: string }) {
  return (
    <span className="tabular flex flex-col whitespace-nowrap text-right text-[12.5px] leading-tight text-ink-2">
      <span>{amount(pp, home, away)}</span>
      {mine != null && <span className="text-[11.5px] text-ink-3">yours {Math.abs(mine) < 0.05 ? '0.0' : `${ptsFor(mine).replace(' pts', '')} ${mine > 0 ? home : away}`}</span>}
    </span>
  )
}

const GRID = 'grid grid-cols-[minmax(0,8rem)_minmax(0,1fr)_5.25rem] items-center gap-x-2 sm:grid-cols-[minmax(8rem,14rem)_minmax(0,1fr)_5.5rem]'

function Name({ r, toggle }: { r: LeanRow; toggle?: { open: boolean } }) {
  return (
    <span className="flex min-w-0 items-center gap-1.5 text-[13.5px] text-ink">
      {toggle ? (
        <span aria-hidden className={`inline-block text-[10px] text-ink-3 transition-transform duration-[var(--dur-fast)] ${toggle.open ? 'rotate-90' : ''}`}>▶</span>
      ) : (
        <span aria-hidden className="inline-block w-[10px]" />
      )}
      <span className="flex min-w-0 flex-col leading-tight">
        <span className="truncate">
          {toggle ? r.name : <Help text={r.help}>{r.name}</Help>}
          {toggle && <span className="ml-1.5 text-[11px] text-ink-3">{r.features.length}</span>}
        </span>
        {r.sub && <span className="truncate text-[11px] text-ink-3">{r.sub}</span>}
      </span>
    </span>
  )
}

/** `mineName` names the outline in the key when any row has `mine`. */
export function LeanBars({ rows, home, away, domain, mineName, testid = 'lean-bars' }: {
  rows: LeanRow[]
  home: string
  away: string
  domain?: number
  mineName?: string
  testid?: string
}) {
  const [open, setOpen] = useState<Set<string>>(new Set())
  const hasMine = rows.some((r) => r.mine != null)
  const max = domain ?? Math.max(1, ...rows.map((r) => Math.max(Math.abs(r.pp), Math.abs(r.mine ?? 0))), ...rows.flatMap((r) => r.features.map((f) => Math.abs(f.pp)))) * 1.1
  const toggle = (id: string) => setOpen((s) => {
    const n = new Set(s)
    if (n.has(id)) n.delete(id)
    else n.add(id)
    return n
  })
  return (
    <div data-testid={testid} className="flex flex-col">
      {hasMine && (
        <div className="mb-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-[12px] text-ink-2" data-testid="lean-key">
          <span className="inline-flex items-center gap-1.5"><span aria-hidden className="inline-block h-2.5 w-5 rounded-sm bg-[var(--text-muted)]" /> The model</span>
          <span className="inline-flex items-center gap-1.5"><span aria-hidden className="inline-block h-3 w-5 rounded-sm border-[1.5px] border-dashed border-[var(--text-primary)]" /> {mineName ?? 'Your approach'}</span>
        </div>
      )}
      <div className={`${GRID} mb-1 text-[11.5px] text-ink-3`}>
        <span />
        <span className="flex justify-between"><span>← {away}</span><span>{home} →</span></span>
        <span />
      </div>
      {rows.map((r) => {
        const can = r.features.length > 0
        const isOpen = can && open.has(r.id)
        const body = (
          <>
            <Name r={r} toggle={can ? { open: isOpen } : undefined} />
            <span className="h-5"><Bar pp={r.pp} mine={r.mine} domain={max} home={home} away={away} /></span>
            <Value pp={r.pp} mine={r.mine} home={home} away={away} />
          </>
        )
        return (
          <div key={r.id} data-testid={`lean-${r.id}`} className="border-t border-line first-of-type:border-t-0">
            {can ? (
              <button
                type="button"
                onClick={() => toggle(r.id)}
                aria-expanded={isOpen}
                title={r.help}
                className={`${GRID} w-full cursor-pointer rounded border-0 bg-transparent py-1.5 text-left hover:bg-surface-2`}
              >
                {body}
              </button>
            ) : (
              <div className={`${GRID} py-1.5`}>{body}</div>
            )}
            {isOpen && (
              <ul className="m-0 mb-2 list-none rounded-md bg-surface-2/60 p-0 py-1" data-testid={`lean-features-${r.id}`}>
                {r.features.map((f) => (
                  <li key={f.feature} className={`${GRID} py-0.5`}>
                    <span className="min-w-0 pl-3 text-[12.5px] leading-tight text-ink-2 sm:pl-5"><Help text={f.help}>{f.label}</Help></span>
                    <span className="h-4"><Bar pp={f.pp} domain={max} home={home} away={away} thin /></span>
                    <Value pp={f.pp} home={home} away={away} />
                  </li>
                ))}
                {hasMine && <li className="px-3 pt-1 text-[11.5px] text-ink-3 sm:px-5">Your approach weighs groups, not single features.</li>}
              </ul>
            )}
          </div>
        )
      })}
    </div>
  )
}
