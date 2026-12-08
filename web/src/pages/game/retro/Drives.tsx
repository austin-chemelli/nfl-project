import { useState } from 'react'
import { Card, Section } from '../../../components/ui'
import type { Drive, DrivePlay, RetroGame } from '../../../data/contract'
import { DriveField } from '../../../charts'
import { driveText } from '../helpers'
import { downAndDistance, driveEnding, driveLede, snapLabel, spot, TAG_CHIPS, keyPlayLine } from './drives'

function Chip({ children, hot }: { children: string; hot?: boolean }) {
  return (
    <span className={`rounded px-1.5 py-px text-[11px] font-semibold ${hot ? 'bg-surface-2 text-ink' : 'bg-surface-2 text-ink-3'}`}>{children}</span>
  )
}

function Snap({ s, offense, defense }: { s: DrivePlay; offense: string; defense: string }) {
  const where = s.kind === 'kickoff' ? null : spot(s.yl, offense, defense)
  const chips = TAG_CHIPS.filter(([tag]) => s.tags.includes(tag) && !(tag === 'penalty' && s.kind === 'penalty'))
  return (
    <li data-testid="snap" data-key={s.key ? 'true' : undefined} className={`py-1.5 text-[13px] leading-snug ${s.key ? 'font-medium text-ink' : 'text-ink-2'}`}>
      <div className="flex items-baseline gap-2">
        <span className={`tabular shrink-0 ${downAndDistance(s) ? '' : 'text-ink-3'}`}>{snapLabel(s)}</span>
        {where && <span className="tabular shrink-0 text-ink-3">{where}</span>}
        <span className="tabular ml-auto shrink-0 text-ink-3">{s.yards == null ? '' : `${s.yards > 0 ? '+' : ''}${s.yards}`}</span>
      </div>
      <div>{s.text}</div>
      {chips.length > 0 && <div className="mt-1 flex flex-wrap gap-1">{chips.map(([tag, label]) => <Chip key={tag} hot={tag !== 'penalty'}>{label}</Chip>)}</div>}
    </li>
  )
}

function PlaysPanel({ drives, i, r, onStep }: { drives: Drive[]; i: number; r: RetroGame; onStep: (n: number) => void }) {
  const d = drives[i]
  const defense = d.team === r.home ? r.away : r.home
  const t = driveText(d).title.split(' · ')[0]
  const step = (by: number) => { const to = drives[i + by]; if (to) onStep(to.n) }
  const btn = 'rounded border border-line px-2 py-1 text-[12px] text-ink-2 disabled:opacity-40'
  return (
    <div data-testid="drive-plays" className="mt-3 border-t border-line pt-3">
      <div className="flex items-start justify-between gap-2">
        <h3 className="text-[14px] font-semibold">{t} · {d.team} drive {d.n} · {driveEnding(d, r.home, r.away)}</h3>
        <div className="flex shrink-0 gap-1">
          <button type="button" className={btn} disabled={i === 0} onClick={() => step(-1)} aria-label="Previous drive">‹ Prev</button>
          <button type="button" className={btn} disabled={i === drives.length - 1} onClick={() => step(1)} aria-label="Next drive">Next ›</button>
        </div>
      </div>
      <ul className="mt-1 divide-y divide-line">
        {(d.snaps ?? []).map((s) => {
          // a row's own offense: the other team's try after a defensive score sits in this drive
          const off = s.team ?? d.team
          return <Snap key={s.play_id} s={s} offense={off} defense={off === d.team ? defense : d.team} />
        })}
      </ul>
    </div>
  )
}

/** "Key plays only · 3 of 11, tap for all": the hover shows a few plays, the panel every one. */
function keysNote(d: Drive): string | undefined {
  const all = d.snaps?.length ?? 0
  const keys = Math.min(4, (d.snaps ?? []).filter((s) => s.key).length)
  if (!keys) return undefined
  return keys >= all ? 'Every play' : `Key plays only · ${keys} of ${all}, tap for all`
}

export function DriveByDrive({ r }: { r: RetroGame }) {
  const [sel, setSel] = useState<number | null>(null)
  if (!r.drives?.length) return null
  const hasSnaps = r.drives.some((d) => d.snaps?.length)
  const i = sel == null ? -1 : r.drives.findIndex((d) => d.n === sel)
  const describe = (d: Drive) => ({
    ...driveText(d),
    result: driveEnding(d, r.home, r.away),
    keys: (d.snaps ?? []).filter((s) => s.key).slice(0, 4).map((s) => keyPlayLine(s, d.team, d.team === r.home ? r.away : r.home)),
    keysNote: keysNote(d),
  })
  return (
    <Section title="Drive by drive" help="One row per drive, in order. Away drives run left to right, home right to left.">
      <p className="mb-3 text-[15px]">{driveLede(r)}</p>
      <Card>
        <DriveField drives={r.drives} home={r.home} away={r.away} describe={describe} selected={hasSnaps ? sel : null} onSelect={hasSnaps ? setSel : undefined} />
        {hasSnaps && (i >= 0 && r.drives[i].snaps?.length
          ? <PlaysPanel drives={r.drives} i={i} r={r} onStep={setSel} />
          : <p className="mt-3 text-[12px] text-ink-3">Tap or click a drive to see its plays.</p>)}
      </Card>
    </Section>
  )
}
