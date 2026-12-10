/**
 * "Lately" on the team page (M34): what changed in recent games. The record and quarterback stories as
 * text, the one-phase shifts on RangeRow (before as the hollow dot, since the change as the filled one,
 * against the league's typical range). Sentences come from src/nfl/trends.py; nothing is composed here.
 */
import { RangeRow, type RangeRowData } from '../../charts'
import type { FormStory, TeamForm } from '../../data/contract'
import { StoryText } from '../game/Lately'

type Shift = FormStory & { before: number | null; since: number | null; band: NonNullable<FormStory['band']> }
const isShift = (s: FormStory): s is Shift => s.kind === 'shift' && s.band != null

/** Value format by the unit text the Python side writes. */
function formatterFor(unit: string): (v: number) => string {
  if (/sacks/i.test(unit)) return (v) => `${Math.round(v * 100)}%`
  const sign = (v: number, d: number) => `${v < 0 ? '−' : '+'}${Math.abs(v).toFixed(d)}`
  if (/points a game/i.test(unit)) return (v) => sign(v, 1)
  return (v) => sign(v, 2)
}

function Legend() {
  return (
    <div className="mb-1 flex flex-wrap gap-x-4 gap-y-1 text-[12px] text-ink-2">
      <span className="inline-flex items-center gap-1"><span className="inline-block h-2.5 w-2.5 rounded-full border-2 border-[var(--text-secondary)]" /> Before</span>
      <span className="inline-flex items-center gap-1">
        <span className="inline-block h-2.5 w-2.5 rounded-full bg-[var(--good)]" />
        <span className="inline-block h-2.5 w-2.5 rounded-full bg-[var(--critical)]" /> Since the change
      </span>
      <span className="inline-flex items-center gap-1"><span className="inline-block h-3 w-0.5 bg-[var(--text-muted)]" /> League average</span>
      <span className="inline-flex items-center gap-1"><span className="inline-block h-2.5 w-5 rounded-sm bg-[var(--div-mid)]" /> Typical range</span>
    </div>
  )
}

function ShiftRows({ shifts }: { shifts: Shift[] }) {
  // One scale per unit: RangeRow takes a single formatter, so group rows of the same kind of number.
  const groups = new Map<string, Shift[]>()
  for (const s of shifts) groups.set(s.unit ?? '', [...(groups.get(s.unit ?? '') ?? []), s])
  return (
    <div className="flex flex-col gap-3">
      <Legend />
      {[...groups.entries()].map(([unit, list]) => {
        const rows: RangeRowData[] = list.map((s) => ({
          key: s.phase ?? s.label ?? String(s.since_week),
          label: (
            <span className="flex min-w-0 flex-col leading-tight">
              <span className="truncate">{s.label}</span>
              <span className="text-[11px] text-ink-3">since Wk {s.since_week}</span>
            </span>
          ),
          season: s.before,
          game: s.since,
          league: s.band.mid,
          lo: s.band.lo,
          hi: s.band.hi,
          verdict: s.direction === 'better' ? 'better' : 'worse',
        }))
        const f = formatterFor(unit)
        return <RangeRow key={unit} rows={rows} format={f} formatDelta={(d) => (/sacks/i.test(unit) ? `${d < 0 ? '−' : '+'}${Math.round(Math.abs(d) * 100)} pts` : f(d))} legend={false} vs="before" />
      })}
    </div>
  )
}

export function TeamLately({ form }: { form: TeamForm | null | undefined }) {
  if (!form || form.stories.length === 0) return null
  const text = form.stories.filter((s) => !isShift(s) && s.kind !== 'shift')
  const shifts = form.stories.filter(isShift)
  const labels = [...new Set(shifts.map((s) => s.label_text).filter((t): t is string => !!t))]
  return (
    <section aria-label="Lately" className="flex min-w-0 flex-col gap-2">
      <h3 className="text-[15px] font-medium text-ink">Lately</h3>
      <p className="m-0 text-ink-2">Going into Week {form.as_of_week}.</p>
      {text.length > 0 && (
        <div className="flex flex-col gap-3">
          {text.map((s, i) => (
            <StoryText key={`${s.kind}-${i}`} s={s} />
          ))}
        </div>
      )}
      {shifts.length > 0 && (
        <>
          <ShiftRows shifts={shifts} />
          {labels.length > 0 && (
            <ul className="m-0 flex list-none flex-col gap-1 p-0 text-[12px] text-ink-3">
              {labels.map((t) => <li key={t}>{t}</li>)}
            </ul>
          )}
        </>
      )}
    </section>
  )
}
