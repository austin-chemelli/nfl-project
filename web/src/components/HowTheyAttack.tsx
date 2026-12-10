/**
 * How they'll attack (M32.7, Austin 2026-12-10): each defense's habits that stand out (where
 * opponents throw on it, blitz, pressure, contested throws, yards after the catch), each paired with
 * the receiver whose style meets it, and every top receiver's target map. Style, not a forecast:
 * in 2016-2025 these pairings didn't change a receiver's targets or yards. Numbers from the JSON.
 */
import type { AttackReceiver, AttackSide } from '../data/contract'
import { AREA_ORDER, AREA_SHORT } from '../lib/playerAnalysis'
import { Badge } from './PlayerAnalysis'

const SHADE = [0.3, 0.5, 0.75, 1] // behind → deep: deeper throws darker, in the team's color

export function TargetMap({ r, color, mark }: { r: AttackReceiver; color: string; mark?: string | null }) {
  return (
    <li className="grid grid-cols-[minmax(0,13rem)_minmax(0,1fr)] items-center gap-2 text-[12.5px]" data-testid={`map-${r.gsis_id}`}>
      <span className="min-w-0 truncate" title={`${r.name}, ${r.grp}: ${r.targets_pg} targets a game, ${r.adot ?? '–'} air yards a target`}>
        <span className="font-medium text-ink">{r.name}</span> <span className="text-ink-3">{r.grp} · {r.targets_pg} a game</span>
      </span>
      <span className="flex h-3.5 overflow-hidden rounded-sm" role="img" aria-label={`${r.name}'s targets: ${AREA_ORDER.map((a) => `${AREA_SHORT[a]} ${Math.round(100 * (r.areas[a] ?? 0))}%`).join(', ')}`}>
        {AREA_ORDER.map((a, i) => (
          <span
            key={a}
            title={`${AREA_SHORT[a]}: ${Math.round(100 * (r.areas[a] ?? 0))}% of his targets`}
            style={{ width: `${100 * (r.areas[a] ?? 0)}%`, background: color, opacity: SHADE[i], outline: mark === a ? '2px solid var(--text-primary)' : undefined, outlineOffset: -2 }}
          />
        ))}
      </span>
    </li>
  )
}

export function AttackColumn({ side, color }: { side: AttackSide; color: string }) {
  const marks = new Map(side.lines.filter((l) => l.habit.startsWith('area_') && l.gsis_id).map((l) => [l.gsis_id!, l.habit.slice(5)]))
  return (
    <div className="flex min-w-0 flex-col gap-3" data-testid={`attack-${side.offense}`}>
      <h4 className="m-0 flex items-center gap-2 text-[14px] font-semibold">
        <span className="inline-block h-3 w-3 rounded-sm" style={{ background: color }} />
        {side.offense} offense <span className="font-normal text-ink-3">against</span> {side.defense} defense
      </h4>
      {side.lines.length > 0 ? (
        <ul className="m-0 flex list-none flex-col gap-2 p-0">
          {side.lines.map((l) => (
            <li key={l.habit} className="text-[13px] leading-snug">
              {l.sentence} <Badge badge={l.badge} r={l.repeat_r} />
            </li>
          ))}
        </ul>
      ) : (
        <p className="m-0 text-[13px] text-ink-3">{side.defense} plays it down the middle: no habit in the league&apos;s top or bottom five.</p>
      )}
      {side.receivers.length > 0 && (
        <ul className="m-0 flex list-none flex-col gap-1.5 p-0" aria-label={`${side.offense} receivers' target maps`}>
          {side.receivers.map((r) => (
            <TargetMap key={r.gsis_id} r={r} color={color} mark={marks.get(r.gsis_id)} />
          ))}
        </ul>
      )}
    </div>
  )
}

export function AreaKey({ color }: { color: string }) {
  return (
    <p className="m-0 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11.5px] text-ink-3">
      <span>Target map, short to deep:</span>
      {AREA_ORDER.map((a, i) => (
        <span key={a} className="inline-flex items-center gap-1">
          <span className="inline-block h-2.5 w-3 rounded-sm" style={{ background: color, opacity: SHADE[i] }} />
          {AREA_SHORT[a]}
        </span>
      ))}
      <span>· outlined: the spot a habit above meets</span>
    </p>
  )
}
