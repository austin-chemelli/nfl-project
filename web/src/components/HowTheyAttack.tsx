/**
 * How they'll attack (M32.7, Austin 2026-12-10): each defense's habits that stand out (where
 * opponents throw on it, blitz, pressure, contested throws, yards after the catch) and every top
 * receiver's target map. Austin (2026-12-10, second look): too wordy, lean on visuals. So each
 * habit is one compact row (label, value, where it ranks), the template sentence moves to the
 * tooltip, and the receivers are a heat grid whose columns the defense's area habits mark: the
 * pairing reads off the grid. Style, not a forecast. Numbers from the JSON.
 */
import type { AttackLine, AttackReceiver, AttackSide } from '../data/contract'
import { AREA_ORDER } from '../lib/playerAnalysis'
import { Badge } from './PlayerAnalysis'

const HEAD: Record<string, string> = { behind: 'Screens', outside_short: 'Short out', middle_short: 'Short mid', deep: 'Deep' }
const HEAD_TIP: Record<string, string> = {
  behind: 'Behind the line: screens and flats',
  outside_short: 'Short throws to the outside',
  middle_short: 'Short throws over the middle',
  deep: 'Deep: 15+ yards downfield',
}
const LABEL: Record<string, string> = {
  area_behind: 'Screens, flats',
  area_outside_short: 'Short outside',
  area_middle_short: 'Short middle',
  area_deep: 'Deep shots',
  to_rb: 'Throws to RBs',
  blitz: 'Blitz rate',
  pressure: 'Pressure rate',
  contested: 'Contested throws',
  yac: 'Yards after catch',
}

const pct = (v: number) => `${Math.round(100 * v)}%`
const signed = (v: number, unit: string) => `${v > 0 ? '+' : '−'}${unit === 'pts' ? Math.round(100 * Math.abs(v)) : Math.abs(v).toFixed(1)} ${unit}`

/** The short value: shifts against what offenses usually do in points, rates against the league. */
function value(l: AttackLine): { main: string; sub: string | null } {
  if (l.habit.startsWith('area_') || l.habit === 'to_rb') return { main: signed(l.value, 'pts'), sub: 'vs usual' }
  if (l.habit === 'yac') return { main: signed(l.value, 'yds'), sub: 'vs usual' }
  return { main: pct(l.value), sub: `lg ${pct(l.league)}` }
}

const ordinal = (n: number) => `${n}${n % 10 === 1 && n % 100 !== 11 ? 'st' : n % 10 === 2 && n % 100 !== 12 ? 'nd' : n % 10 === 3 && n % 100 !== 13 ? 'rd' : 'th'}`

/** Where the unit ranks, 1 (most) on the right: a dot on a short league track. */
function RankTrack({ l, color }: { l: AttackLine; color: string }) {
  const pos = (l.units - l.rank) / Math.max(1, l.units - 1)
  const n = l.direction === 'most' ? l.rank : l.units + 1 - l.rank
  const words = `${n === 1 ? '' : `${ordinal(n)} `}${l.direction} of ${l.units}`
  return (
    <span className="flex items-center" title={words}>
      <span className="relative h-1.5 w-16 rounded-full bg-line" aria-label={words} role="img">
        <span className="absolute top-1/2 h-2.5 w-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full ring-2 ring-[var(--surface-1)]" style={{ left: `${100 * pos}%`, background: color }} />
      </span>
    </span>
  )
}

function HabitRow({ l, color }: { l: AttackLine; color: string }) {
  const v = value(l)
  const up = l.direction === 'most'
  return (
    <li className="grid grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-x-3 py-1 text-[12.5px]" title={l.sentence} data-testid={`habit-${l.habit}`}>
      <span className="min-w-0 truncate">
        <span className="mr-1 text-[11px]" style={{ color }} aria-hidden>{up ? '▲' : '▼'}</span>
        <span className="font-medium text-ink">{LABEL[l.habit] ?? l.habit}</span>
        {l.player && <span className="text-ink-3"> · {l.player}</span>}
      </span>
      <span className="whitespace-nowrap text-right tabular-nums">
        <span className="font-semibold">{v.main}</span>
        {v.sub && <span className="ml-1 text-[10.5px] text-ink-3">{v.sub}</span>}
      </span>
      <span className="flex items-center gap-2">
        <RankTrack l={l} color={color} />
        <span className="w-12 text-right"><Badge badge={l.badge} r={l.repeat_r} /></span>
      </span>
    </li>
  )
}

/** Each receiver's targets by area, shaded by share; a column the defense gives up more (▲) or
 * less (▼) is marked, and the receiver a habit pairs with is ringed in that cell. */
export function TargetGrid({ side, color }: { side: AttackSide; color: string }) {
  const cols = new Map<string, 'most' | 'least'>()
  const ring = new Set<string>()
  let rbMark: 'most' | 'least' | null = null
  for (const l of side.lines) {
    if (l.habit.startsWith('area_')) {
      cols.set(l.habit.slice(5), l.direction)
      if (l.gsis_id) ring.add(`${l.gsis_id}:${l.habit.slice(5)}`)
    }
    if (l.habit === 'to_rb') rbMark = l.direction
  }
  if (side.receivers.length === 0) return null
  return (
    <table className="w-full table-fixed border-separate border-spacing-[2px] text-[12px]" aria-label={`${side.offense} receivers' target maps`}>
      <colgroup>
        <col />
        {AREA_ORDER.map((a) => <col key={a} className="w-[17%] sm:w-[15%]" />)}
      </colgroup>
      <thead>
        <tr>
          <th className="text-left text-[10.5px] font-normal text-ink-3">Share of targets</th>
          {AREA_ORDER.map((a) => {
            const m = cols.get(a)
            return (
              <th key={a} title={HEAD_TIP[a] + (m ? ` · ${side.defense} gives up ${m === 'most' ? 'more' : 'less'} here than usual` : '')} className="whitespace-nowrap text-center text-[10.5px] font-medium text-ink-3" style={m ? { color } : undefined}>
                {m && <span aria-hidden>{m === 'most' ? '▲ ' : '▼ '}</span>}
                {HEAD[a]}
              </th>
            )
          })}
        </tr>
      </thead>
      <tbody>
        {side.receivers.map((r) => (
          <GridRow key={r.gsis_id} r={r} color={color} cols={cols} ring={ring} rbMark={r.grp === 'RB' ? rbMark : null} />
        ))}
      </tbody>
    </table>
  )
}

function GridRow({ r, color, cols, ring, rbMark }: { r: AttackReceiver; color: string; cols: Map<string, string>; ring: Set<string>; rbMark: 'most' | 'least' | null }) {
  return (
    <tr data-testid={`map-${r.gsis_id}`} role="img" aria-label={`${r.name}'s targets: ${AREA_ORDER.map((a) => `${HEAD_TIP[a].split(':')[0].toLowerCase()} ${pct(r.areas[a] ?? 0)}`).join(', ')}`}>
      <td className="truncate pr-1" title={`${r.name}, ${r.grp}: ${r.targets_pg} targets a game${r.adot != null ? `, ${r.adot} air yards a target` : ''}`}>
        <span className="font-medium text-ink">{r.name}</span>{' '}
        <span className="text-[10.5px] text-ink-3">
          {r.grp} {r.targets_pg}
          {rbMark && <span style={{ color }} title={`Offenses throw to RBs ${rbMark === 'most' ? 'more' : 'less'} than usual against this defense`}> {rbMark === 'most' ? '▲' : '▼'}</span>}
        </span>
      </td>
      {AREA_ORDER.map((a) => {
        const s = r.areas[a] ?? 0
        const marked = cols.has(a)
        const ringed = ring.has(`${r.gsis_id}:${a}`)
        return (
          <td key={a} className="relative h-6 overflow-hidden rounded-sm text-center tabular-nums" style={{ background: marked ? 'var(--surface-2)' : 'rgba(127,127,127,0.06)', outline: ringed ? `2px solid ${color}` : undefined, outlineOffset: -2 }}>
            <span className="absolute inset-0" style={{ background: color, opacity: Math.min(0.85, 0.08 + 1.3 * s) }} aria-hidden />
            <span className="relative text-[11px] font-medium" style={{ color: s >= 0.38 ? 'white' : undefined }}>{Math.round(100 * s)}</span>
          </td>
        )
      })}
    </tr>
  )
}

export function AttackColumn({ side, color }: { side: AttackSide; color: string }) {
  return (
    <div className="flex min-w-0 flex-col gap-2" data-testid={`attack-${side.offense}`}>
      <h4 className="m-0 flex items-center gap-2 text-[13.5px] font-semibold">
        <span className="inline-block h-3 w-3 rounded-sm" style={{ background: color }} />
        {side.offense} <span className="font-normal text-ink-3">vs</span> {side.defense} D
      </h4>
      {side.lines.length > 0 ? (
        <ul className="m-0 list-none divide-y divide-line p-0">
          <li className="grid grid-cols-[minmax(0,1fr)_auto] pb-0.5 text-[10.5px] text-ink-3" aria-hidden>
            <span>Stands out about {side.defense}&apos;s defense</span>
            <span className="pr-14">less · rank · more</span>
          </li>
          {side.lines.map((l) => (
            <HabitRow key={l.habit} l={l} color={color} />
          ))}
        </ul>
      ) : (
        <p className="m-0 text-[12.5px] text-ink-3">Nothing unusual about {side.defense}&apos;s defense.</p>
      )}
      <TargetGrid side={side} color={color} />
    </div>
  )
}
