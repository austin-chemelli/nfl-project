/**
 * What pushes a line's pick (Austin, 2026-12-11): one bar per group, in points of the home team's win
 * chance, on one scale. A group with feature detail opens in place to show the features inside it, on
 * the same scale, so the breakdown is read where the bar is rather than in a list below. HTML rather
 * than SVG so a row can grow. Color means the team (ADR 0017).
 */
import { useState } from 'react'
import { Help } from '../../components/Help'
import { ptsFor, ptsToward } from '../../lib/format'

export type LeanFeature = { feature: string; label: string; help?: string; pp: number }
export type LeanRow = { id: string; name: string; help?: string; pp: number; features: LeanFeature[] }

const light = (c: string) => `color-mix(in srgb, ${c} 55%, transparent)`

function Bar({ pp, domain, home, away, thin }: { pp: number; domain: number; home: string; away: string; thin?: boolean }) {
  const w = Math.min(50, (50 * Math.abs(pp)) / domain)
  const c = pp >= 0 ? 'var(--team-home)' : 'var(--team-away)'
  return (
    <span className="relative block h-full" role="img" aria-label={ptsToward(pp, home, away)}>
      <span aria-hidden className="absolute inset-y-0 left-1/2 w-px bg-[var(--border)]" />
      <span
        aria-hidden
        className={`absolute top-1/2 -translate-y-1/2 rounded-sm ${thin ? 'h-2' : 'h-3.5'}`}
        style={{ width: `max(1px, ${w}%)`, left: pp >= 0 ? '50%' : `${50 - w}%`, background: thin ? light(c) : c }}
      />
    </span>
  )
}

function Value({ pp, home, away }: { pp: number; home: string; away: string }) {
  return (
    <span className="tabular whitespace-nowrap text-right text-[12.5px] text-ink-2">
      {Math.abs(pp) < 0.05 ? '0.0 pts' : <>{ptsFor(pp)} <span className="text-ink-3">{pp > 0 ? home : away}</span></>}
    </span>
  )
}

const GRID = 'grid grid-cols-[minmax(0,8rem)_minmax(0,1fr)_5.25rem] items-center gap-x-2 sm:grid-cols-[minmax(8rem,14rem)_minmax(0,1fr)_5.5rem]'

/** `limit` shows only the biggest rows by size (the Preview's teaser); `openable` false draws no toggles. */
export function LeanBars({ rows, home, away, domain, openable = true, limit, testid = 'lean-bars' }: {
  rows: LeanRow[]
  home: string
  away: string
  domain?: number
  openable?: boolean
  limit?: number
  testid?: string
}) {
  const [open, setOpen] = useState<Set<string>>(new Set())
  const shown = limit ? [...rows].sort((a, b) => Math.abs(b.pp) - Math.abs(a.pp)).slice(0, limit) : rows
  const max = domain ?? Math.max(1, ...rows.map((r) => Math.abs(r.pp)), ...rows.flatMap((r) => r.features.map((f) => Math.abs(f.pp)))) * 1.1
  const toggle = (id: string) => setOpen((s) => {
    const n = new Set(s)
    if (n.has(id)) n.delete(id)
    else n.add(id)
    return n
  })
  return (
    <div data-testid={testid} className="flex flex-col">
      <div className={`${GRID} mb-1 text-[11.5px] text-ink-3`}>
        <span />
        <span className="flex justify-between"><span>← {away}</span><span>{home} →</span></span>
        <span />
      </div>
      {shown.map((r) => {
        const can = openable && r.features.length > 0
        const isOpen = can && open.has(r.id)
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
                <span className="flex min-w-0 items-center gap-1.5 text-[13.5px] text-ink">
                  <span aria-hidden className={`inline-block text-[10px] text-ink-3 transition-transform duration-[var(--dur-fast)] ${isOpen ? 'rotate-90' : ''}`}>▶</span>
                  <span className="truncate">{r.name}</span>
                  <span className="shrink-0 text-[11px] text-ink-3">{r.features.length}</span>
                </span>
                <span className="h-5"><Bar pp={r.pp} domain={max} home={home} away={away} /></span>
                <Value pp={r.pp} home={home} away={away} />
              </button>
            ) : (
              <div className={`${GRID} py-1.5`}>
                <span className="flex min-w-0 items-center gap-1.5 text-[13.5px] text-ink">
                  {openable && <span aria-hidden className="inline-block w-[10px]" />}
                  <span className="truncate"><Help text={r.help}>{r.name}</Help></span>
                </span>
                <span className="h-5"><Bar pp={r.pp} domain={max} home={home} away={away} /></span>
                <Value pp={r.pp} home={home} away={away} />
              </div>
            )}
            {isOpen && (
              <ul className="m-0 mb-2 list-none rounded-md bg-surface-2/60 p-0 py-1" data-testid={`lean-features-${r.id}`}>
                {r.features.map((f) => (
                  <li key={f.feature} className={`${GRID} py-0.5`}>
                    <span className="min-w-0 pl-3 text-[12.5px] leading-tight sm:pl-5 text-ink-2"><Help text={f.help}>{f.label}</Help></span>
                    <span className="h-4"><Bar pp={f.pp} domain={max} home={home} away={away} thin /></span>
                    <Value pp={f.pp} home={home} away={away} />
                  </li>
                ))}
              </ul>
            )}
          </div>
        )
      })}
    </div>
  )
}
