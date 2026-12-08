/**
 * Every drive on one field (ADR 0020): a row per drive in time order, a bar from where it started to
 * where it ended in the offense's color, and a glyph for how it ended. The away team drives left to
 * right and the home team right to left, so the end zones can carry the team colors. No logos (ADR 0011).
 */
import { scaleLinear } from 'd3-scale'
import type { CSSProperties, KeyboardEvent } from 'react'
import type { Drive } from '../data/contract'
import { TipNote, TipRow, TipTitle, useChartTip } from './ChartTip'
import type { DriveTip } from './PossessionStrip'
import { useWidth } from './useWidth'

type Glyph = 'score' | 'kick' | 'miss' | 'punt' | 'lost' | null

const GLYPHS: Record<string, Glyph> = {
  Touchdown: 'score',
  'Field goal': 'kick',
  'Missed field goal': 'miss',
  Punt: 'punt',
  Turnover: 'lost',
  'Turnover on downs': 'lost',
  'Opp touchdown': 'lost',
  Safety: 'lost',
}

// oxlint-disable-next-line react/only-export-components
export const driveGlyph = (result: string | null): Glyph => (result ? (GLYPHS[result] ?? null) : null)

function Mark({ glyph, x, y, color }: { glyph: Glyph; x: number; y: number; color: string }) {
  if (!glyph) return null
  const r = 4
  const stroke = { stroke: color, strokeWidth: 2, strokeLinecap: 'round' as const }
  return (
    <g data-glyph={glyph}>
      {glyph === 'score' && <circle cx={x} cy={y} r={r + 0.5} fill={color} stroke="var(--surface-1)" strokeWidth={1} />}
      {glyph === 'kick' && <circle cx={x} cy={y} r={r} fill="var(--surface-1)" {...stroke} />}
      {glyph === 'miss' && <circle cx={x} cy={y} r={r} fill="var(--surface-1)" {...stroke} strokeDasharray="2 2.5" strokeLinecap="butt" />}
      {glyph === 'punt' && <line x1={x} x2={x} y1={y - r} y2={y + r} {...stroke} />}
      {glyph === 'lost' && (
        <>
          <line x1={x - r} x2={x + r} y1={y - r} y2={y + r} {...stroke} />
          <line x1={x - r} x2={x + r} y1={y + r} y2={y - r} {...stroke} />
        </>
      )}
    </g>
  )
}

/** Turnovers where the ball changes hands at the end of the drive (a return for a score is drawn separately). */
const HANDOVERS = new Set(['interception', 'fumble', 'downs', 'blocked_kick'])
const handsOver = (d: Drive) => !d.defense_td && d.turnover != null && HANDOVERS.has(d.turnover)

const LEGEND: [Glyph, string][] = [['score', 'Touchdown'], ['kick', 'Field goal'], ['miss', 'Missed kick'], ['punt', 'Punt'], ['lost', 'Lost the ball']]

const HEAD = 20
const FOOT = 18
const qtrLabel = (q: number) => (q >= 5 ? 'OT' : `Q${q}`)

export function DriveField({ drives, home, away, describe, selected = null, onSelect }: {
  drives: Drive[]
  home: string
  away: string
  describe: (d: Drive) => DriveTip
  selected?: number | null
  onSelect?: (n: number) => void
}) {
  const [ref, width] = useWidth()
  const { box, at, bind, card } = useChartTip()
  const narrow = width < 480
  const rowH = narrow ? 15 : 18
  const left = narrow ? 58 : 72
  const scored = drives.some((d) => d.away_score != null && d.home_score != null)
  const gutter = scored ? (narrow ? 36 : 44) : 4
  const h = HEAD + drives.length * rowH + FOOT
  const bottom = h - FOOT
  const x = scaleLinear().domain([-10, 110]).range([left, width - gutter])
  const color = (d: Drive) => `var(--team-${d.team === home ? 'home' : 'away'})`
  // yards from the offense's own goal, placed on a field with the away team's goal on the left
  const pos = (d: Drive, yl: number) => x(d.team === home ? 100 - yl : yl)
  const yards = narrow ? [20, 50, 80] : [10, 20, 30, 40, 50, 60, 70, 80, 90]
  const active = drives.find((d) => String(d.n) === at?.key)
  const tip = active ? describe(active) : null
  const other = (d: Drive) => `var(--team-${d.team === home ? 'away' : 'home'})`
  const endX = (d: Drive) => {
    const end = d.result === 'Touchdown' ? 100 : d.end_yl
    return end != null ? pos(d, end) : null
  }
  const startX = (d: Drive) => (d.start_yl != null ? pos(d, d.start_yl) : null)
  const keyDown = (n: number) => (e: KeyboardEvent) => {
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onSelect?.(n) }
  }
  const anyHandover = drives.some(handsOver)
  const anyDefTd = drives.some((d) => d.defense_td)
  return (
    <div ref={ref} className="w-full">
      <div ref={box} className="relative">
        <svg width={width} height={h} className="block text-[11px]">
          <rect x={x(-10)} y={0} width={x(0) - x(-10)} height={bottom} fill="var(--team-away)" fillOpacity={0.22} />
          <rect x={x(100)} y={0} width={x(110) - x(100)} height={bottom} fill="var(--team-home)" fillOpacity={0.22} />
          <text x={x(-5)} y={13} textAnchor="middle" fontWeight={600} fontSize={narrow ? 9.5 : 11} className="fill-[var(--text-secondary)]">{away}</text>
          <text x={x(105)} y={13} textAnchor="middle" fontWeight={600} fontSize={narrow ? 9.5 : 11} className="fill-[var(--text-secondary)]">{home}</text>
          {[0, 10, 20, 30, 40, 50, 60, 70, 80, 90, 100].map((v) => (
            <line key={v} x1={x(v)} x2={x(v)} y1={0} y2={bottom} stroke={v === 50 ? 'var(--text-muted)' : 'var(--border)'} />
          ))}
          {yards.map((v) => (
            <text key={v} x={x(v)} y={h - 5} textAnchor="middle" className="tabular fill-[var(--text-muted)]">{v > 50 ? 100 - v : v}</text>
          ))}
          {selected != null && drives.some((d) => d.n === selected) && (
            <rect data-testid="drive-selected" x={0} y={HEAD + drives.findIndex((d) => d.n === selected) * rowH} width={width} height={rowH} rx={3} fill="var(--surface-2)" stroke="var(--text-muted)" strokeOpacity={0.6} />
          )}
          {active && <rect x={0} y={HEAD + drives.indexOf(active) * rowH} width={width} height={rowH} rx={3} fill="var(--surface-2)" />}
          {drives.map((d, i) => {
            const y = HEAD + i * rowH + rowH / 2
            const newQtr = i === 0 || drives[i - 1].qtr !== d.qtr
            // a touchdown's last snap is short of the line the ball crossed
            const end = d.result === 'Touchdown' ? 100 : d.end_yl
            const drawn = d.start_yl != null && end != null
            const x0 = d.start_yl != null ? pos(d, d.start_yl) : null
            const x1 = end != null ? pos(d, end) : null
            const tipFor = describe(d)
            const b = bind(String(d.n))
            const prev = drives[i - 1]
            const changed = d.away_score != null && d.home_score != null && (d.away_score !== (prev?.away_score ?? 0) || d.home_score !== (prev?.home_score ?? 0))
            return (
              <g key={d.n} {...b} onClick={(e) => { b.onClick(e as never); onSelect?.(d.n) }} onKeyDown={onSelect ? keyDown(d.n) : undefined} role={onSelect ? 'button' : 'group'} aria-pressed={onSelect ? selected === d.n : undefined} data-testid="drive-row" data-selected={selected === d.n ? 'true' : undefined} aria-label={[tipFor.title, tipFor.result, tipFor.span, tipFor.detail].filter(Boolean).join(', ')}>
                <rect x={0} y={y - rowH / 2} width={width} height={rowH} fill="transparent" />
                {newQtr && i > 0 && <line x1={0} x2={width} y1={y - rowH / 2} y2={y - rowH / 2} stroke="var(--border)" />}
                {newQtr && <text x={0} y={y + 4} className="fill-[var(--text-muted)]">{qtrLabel(d.qtr)}</text>}
                <text x={left - 6} y={y + 4} textAnchor="end" className="fill-[var(--text-secondary)]">{d.team}</text>
                {drawn && x0 != null && x1 != null && (
                  <rect data-testid="drive-bar" className="bar-grow" x={Math.min(x0, x1)} y={y - 3} width={Math.max(2, Math.abs(x1 - x0))} height={6} rx={2} fill={color(d)} style={{ '--i': Math.min(i, 7), transformOrigin: x1 >= x0 ? 'left' : 'right' } as CSSProperties} />
                )}
                {x1 != null && <Mark glyph={driveGlyph(d.result)} x={x1} y={y} color={color(d)} />}
                {d.away_score != null && d.home_score != null && (
                  <text data-testid="drive-score" x={width - 2} y={y + 4} textAnchor="end" fontWeight={changed ? 700 : 400} className={`tabular ${changed ? 'fill-[var(--text-primary)]' : 'fill-[var(--text-muted)]'}`}>{d.away_score}–{d.home_score}</text>
                )}
              </g>
            )
          })}
          {drives.map((d, i) => {
            const y = HEAD + i * rowH + rowH / 2
            const x1 = endX(d)
            if (x1 == null) return null
            if (d.defense_td) {
              const goal = pos(d, 0)
              return (
                <g key={`dt${d.n}`} data-testid="def-td" pointerEvents="none">
                  <line x1={x1} x2={goal} y1={y} y2={y} stroke={other(d)} strokeWidth={2.5} strokeLinecap="round" />
                  <circle cx={goal} cy={y} r={4.5} fill={other(d)} stroke="var(--surface-1)" strokeWidth={1} />
                </g>
              )
            }
            const next = drives[i + 1]
            const nx = next ? startX(next) : null
            if (!handsOver(d) || !next || nx == null) return null
            return <line key={`ho${d.n}`} data-testid="handover" pointerEvents="none" x1={x1} x2={nx} y1={y} y2={y + rowH} stroke={color(next)} strokeWidth={1.5} strokeDasharray="3 3" />
          })}
        </svg>
        {card(tip && (
          <>
            <TipTitle>{tip.title}</TipTitle>
            <TipRow color={active ? color(active) : undefined} value={tip.result} label={tip.span ?? ''} />
            {tip.detail && <TipNote>{tip.detail}</TipNote>}
            {tip.keys && tip.keys.length > 0 && (
              <TipNote>
                {tip.keysNote && <div className="mb-1 text-[11px] font-medium uppercase tracking-wide" data-testid="tip-keys-note">{tip.keysNote}</div>}
                {tip.keys.map((line, i) => <div key={i} className="[&:not(:first-child)]:mt-1">{line}</div>)}
              </TipNote>
            )}
          </>
        ))}
      </div>
      <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-[12px] text-ink-3">
        {LEGEND.map(([g, label]) => (
          <span key={label} className="inline-flex items-center gap-1">
            <svg width={12} height={12} aria-hidden="true"><Mark glyph={g} x={6} y={6} color="var(--text-secondary)" /></svg>
            {label}
          </span>
        ))}
        {anyHandover && (
          <span className="inline-flex items-center gap-1">
            <svg width={18} height={12} aria-hidden="true"><line x1={1} x2={17} y1={6} y2={6} stroke="var(--text-secondary)" strokeWidth={1.5} strokeDasharray="3 3" /></svg>
            Ball changed hands
          </span>
        )}
        {anyDefTd && (
          <span className="inline-flex items-center gap-1">
            <svg width={18} height={12} aria-hidden="true"><line x1={1} x2={13} y1={6} y2={6} stroke="var(--text-secondary)" strokeWidth={2.5} strokeLinecap="round" /><circle cx={13} cy={6} r={4} fill="var(--text-secondary)" /></svg>
            Defense scored
          </span>
        )}
      </div>
    </div>
  )
}
