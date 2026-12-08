/**
 * RangeRow for two teams at once: one metric per row on its own scale, the league's typical range as a
 * band and its average as a tick. This game's value is a filled dot in the offense's color, the
 * offense's season to date a ring in the same color, and what the opposing defense allows on average
 * a diamond ring in the defense's color. The game value is printed at the row end; the tip adds detail.
 */
import { scaleLinear } from 'd3-scale'
import type { ReactNode } from 'react'
import { useChartTip } from './ChartTip'
import { useWidth } from './useWidth'

export type MatchupRangeRowData = {
  key: string
  label: ReactNode
  game: number | null
  /** The offense's season to date. */
  season: number | null
  /** What the opposing defense has allowed this season. */
  allowed: number | null
  league: number | null
  lo: number | null
  hi: number | null
  /** Overrides the chart's `format` for rows on another unit. */
  format?: (v: number) => string
  title?: string
  tip?: ReactNode
}

const VALUE_W = 64
const num = (v: number | null): v is number => v != null && Number.isFinite(v)
const plain = (label: ReactNode) => (typeof label === 'string' || typeof label === 'number' ? String(label) : 'metric')

export function MatchupRangeRow({ rows, format, offColor, defColor, labelWidth = 150, rowHeight = 32 }: {
  rows: MatchupRangeRowData[]
  format: (v: number) => string
  /** CSS colors of the team with the ball and of the defense. */
  offColor: string
  defColor: string
  labelWidth?: number
  rowHeight?: number
}) {
  const [ref, width] = useWidth()
  const { box, at, bind, card } = useChartTip()
  const lw = width < 480 ? Math.min(100, labelWidth) : labelWidth
  const x0 = lw + 8
  const x1 = Math.max(x0 + 40, width - VALUE_W - 8)
  const h = rows.length * rowHeight + 4
  const fmt = (r: MatchupRangeRowData) => r.format ?? format
  // the season references are in the label too, so a screen reader gets what the tip shows
  const aria = rows.map((r) => {
    const f = fmt(r)
    const refs = [num(r.season) ? `offense usually ${f(r.season)}` : null, num(r.allowed) ? `defense usually allows ${f(r.allowed)}` : null].filter(Boolean).join(', ')
    return `${plain(r.label)} ${num(r.game) ? f(r.game) : 'no data'}${refs ? ` (${refs})` : ''}`
  }).join('; ')

  return (
    <div ref={ref} className="w-full">
      <div ref={box} className="relative">
        <svg width={width} height={h} role="img" aria-label={aria} className="block text-[12px]">
          {rows.map((r, i) => {
            const cy = i * rowHeight + rowHeight / 2
            const hasBand = num(r.lo) && num(r.hi)
            const vals = [r.game, r.season, r.allowed, r.league, hasBand ? r.lo : null, hasBand ? r.hi : null].filter(num)
            const lo = vals.length ? Math.min(...vals) : 0
            const hi = vals.length ? Math.max(...vals) : 1
            const pad = (hi - lo) * 0.08 || Math.abs(hi) * 0.1 || 1
            const x = scaleLinear().domain([lo - pad, hi + pad]).range([x0, x1])
            const title = r.title ?? `${plain(r.label)}: ${num(r.game) ? fmt(r)(r.game) : 'no data'}`
            return (
              <g key={r.key} {...(r.tip ? bind(r.key) : {})}>
                {r.tip ? <rect x={0} y={i * rowHeight} width={width} height={rowHeight} rx={4} fill={at?.key === r.key ? 'var(--surface-2)' : 'transparent'} /> : <title>{title}</title>}
                <foreignObject x={0} y={cy - rowHeight / 2} width={lw} height={rowHeight}>
                  <div className="flex h-full items-center text-[13px] leading-tight text-ink-2">{r.label}</div>
                </foreignObject>
                <line x1={x0} x2={x1} y1={cy} y2={cy} stroke="var(--border)" />
                {hasBand && <rect data-testid="band" x={x(r.lo!)} y={cy - 7} width={Math.max(2, x(r.hi!) - x(r.lo!))} height={14} rx={3} fill="var(--band-strong)" />}
                {num(r.league) && <line data-testid="league" x1={x(r.league)} x2={x(r.league)} y1={cy - 8} y2={cy + 8} stroke="var(--text-muted)" strokeWidth={2} />}
                {num(r.allowed) && (
                  <rect
                    data-testid="allowed"
                    x={x(r.allowed) - 4.5}
                    y={cy - 4.5}
                    width={9}
                    height={9}
                    transform={`rotate(45 ${x(r.allowed)} ${cy})`}
                    fill="var(--surface-1)"
                    stroke={defColor}
                    strokeWidth={2}
                  />
                )}
                {num(r.season) && <circle data-testid="season" cx={x(r.season)} cy={cy} r={5} fill="var(--surface-1)" stroke={offColor} strokeWidth={2} />}
                {num(r.game) && <circle data-testid="game" cx={x(r.game)} cy={cy} r={5.5} fill={offColor} stroke="var(--surface-1)" strokeWidth={1.5} />}
                {!hasBand && <text x={x0 + 2} y={cy + 17} fontSize={10} className="fill-[var(--text-muted)]">no league range</text>}
                <text x={width - 2} y={cy + 4} textAnchor="end" fontWeight={600} className="tabular fill-[var(--text-primary)]">{num(r.game) ? fmt(r)(r.game) : '–'}</text>
              </g>
            )
          })}
        </svg>
        {card(rows.find((r) => r.key === at?.key)?.tip)}
      </div>
    </div>
  )
}
