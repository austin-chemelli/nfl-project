import { Help } from '../../../components/Help'
import { Section } from '../../../components/ui'
import type { BoxLine, RetroGame, Standout, TeamBox } from '../../../data/contract'
import { showUsual, BOX_COLUMNS, boxCell, epaText, SECTION_LABEL, STANDOUT_KINDS, STANDOUT_ORDER, type BoxSection } from '../../../lib/players'

const teamVar = (r: RetroGame, team: string) => (team === r.home ? 'var(--team-home)' : 'var(--team-away)')

function StandoutCard({ s, r }: { s: Standout; r: RetroGame }) {
  const offense = s.kind !== 'defense' && s.value != null
  return (
    <li data-testid="standout" className="rounded-lg border border-line bg-surface-1 p-3 text-[13px]" style={{ borderLeft: `3px solid ${teamVar(r, s.team)}` }}>
      <div className="flex items-baseline justify-between gap-2">
        <span className="min-w-0 truncate font-semibold text-ink" title={s.name}>{s.name}</span>
        <span className="shrink-0 text-ink-3">{s.team} · {s.pos}</span>
      </div>
      <div className="mt-0.5 text-ink-2">{s.line}</div>
      {offense && (
        <div className="tabular mt-0.5 text-ink-3">
          {epaText(s.value)} EPA{showUsual(s) ? ` · usual ${epaText(s.usual)}` : ''}
        </div>
      )}
    </li>
  )
}

function BoxTable({ box, section, r }: { box: TeamBox; section: BoxSection; r: RetroGame }) {
  const cols = BOX_COLUMNS[section]
  const lines = box[section] as BoxLine[]
  return (
    <div className="min-w-0" data-testid={`box-${section}-${box.team}`}>
      <div className="mb-1 flex items-center gap-1.5 text-[13px] font-semibold">
        <span aria-hidden className="inline-block h-3 w-1 rounded-sm" style={{ background: teamVar(r, box.team) }} />
        {box.team}
      </div>
      {lines.length === 0 ? (
        <p className="text-[12px] text-ink-3">None</p>
      ) : (
        <table className="w-full table-fixed text-[12px]">
          <thead>
            <tr className="text-ink-3">
              <th scope="col" className="w-[38%] py-1 text-left font-medium"><span className="sr-only">Player</span></th>
              {cols.map((c) => (
                <th key={c.key} scope="col" title={c.title} className="py-1 text-right font-medium">{c.label}</th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {lines.map((l) => (
              <tr key={l.player_id}>
                <td className="truncate py-1 pr-1 text-ink" title={l.name}>{l.name}</td>
                {cols.map((c) => <td key={c.key} className="tabular py-1 text-right text-ink-2">{boxCell(l, c.key)}</td>)}
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  )
}

function BoxSectionView({ section, r }: { section: BoxSection; r: RetroGame }) {
  const p = r.players
  if (!p || ((p.away[section] as BoxLine[]).length === 0 && (p.home[section] as BoxLine[]).length === 0)) return null
  return (
    <div data-testid={`box-${section}`}>
      <h3 className="mb-2 text-[14px] font-semibold">{SECTION_LABEL[section]}</h3>
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 md:gap-6">
        <BoxTable box={p.away} section={section} r={r} />
        <BoxTable box={p.home} section={section} r={r} />
      </div>
    </div>
  )
}

export function Players({ r }: { r: RetroGame }) {
  const p = r.players
  if (!p) return null
  const groups = STANDOUT_ORDER.map((kind) => ({ kind, items: p.standouts.filter((s) => s.kind === kind) })).filter((g) => g.items.length > 0)
  return (
    <Section title="Players">
      <p className="mb-4 text-[14px] text-ink-2">Who stood out against his own season; the full box score is below.</p>
      {groups.length > 0 && (
        <div className="mb-6 flex flex-col gap-4">
          {groups.map((g) => (
            <div key={g.kind} data-testid={`standouts-${g.kind}`}>
              <h3 className="mb-2 text-[14px] font-semibold">
                <Help text={STANDOUT_KINDS[g.kind].help}>{STANDOUT_KINDS[g.kind].label}</Help>
              </h3>
              <ul className="grid grid-cols-1 gap-2 md:grid-cols-2">
                {g.items.map((s) => <StandoutCard key={`${s.kind}-${s.player_id}`} s={s} r={r} />)}
              </ul>
            </div>
          ))}
        </div>
      )}
      {/* the whole box score behind one disclosure (Austin, 2026-12-08: all at once clogged the page) */}
      <details className="border-t border-line pt-3" data-testid="box-score">
        <summary className="cursor-pointer text-[14px] font-medium text-ink-2 hover:text-ink">Box score: passing, rushing, receiving, defense, kicking</summary>
        <div className="mt-4 flex flex-col gap-6">
          {(['passing', 'rushing', 'receiving', 'defense', 'kicking'] as BoxSection[]).map((s) => <BoxSectionView key={s} section={s} r={r} />)}
        </div>
      </details>
    </Section>
  )
}
