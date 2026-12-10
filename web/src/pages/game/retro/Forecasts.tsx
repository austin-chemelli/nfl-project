import { useState } from 'react'
import { Help } from '../../../components/Help'
import { Card, ModelBadge, Section, Segmented, TableScroll, td, th } from '../../../components/ui'
import type { GradedPick, RetroGame } from '../../../data/contract'
import { DivergingBars } from '../../../charts'
import { dash, pct } from '../../../lib/format'
import { HEADLINE, isPublicLine, SHORT, theNameLower } from '../../../lib/models'
import { Unofficial } from '../../../you/YouBar'
import { youRow, type YouPick } from '../helpers'

// ------------------------------------------------------------------------------------ forecasts

const isRef = (p: GradedPick) => p.kind !== 'approach'
/** The market, the model and the references (M35): Global is a diagnostic, and the personas are shown on Build. */
const shown = (p: GradedPick) => p.kind !== 'global' && isPublicLine(p.model_id)

export function Forecasts({ r, you }: { r: RetroGame; you?: YouPick }) {
  return (
    <Section
      title="How the forecasts did"
      help="Each forecast's pregame pick, scored after the game. Market at lock is the line the model is scored against; the header shows the last line before kickoff."
    >
      <TableScroll>
        <table className="w-full border-collapse text-[14px]">
          <thead>
            <tr>
              <th className={th}>Forecast</th>
              <th className={th}>Pick</th>
              <th className={th}>Result</th>
              <th className={th}>
                <Help text="How surprised the forecast was by the result: lower is better, 0.693 is a coin flip. One game is a very noisy score.">Log loss</Help>
              </th>
              <th className={th}>
                <Help text="How far the forecast's point spread was from the actual margin, in points. Lower is better.">Spread error</Help>
              </th>
            </tr>
          </thead>
          <tbody>
            {r.predictions.filter(shown).map((p) => (
              <PickRow key={p.model_id} p={p} />
            ))}
            {you && <PickRow p={youRow(r, you)} />}
          </tbody>
        </table>
      </TableScroll>
    </Section>
  )
}

function PickRow({ p }: { p: GradedPick }) {
  const ref = isRef(p)
  const cls = ref ? 'text-ink-3' : ''
  return (
    <tr className={p.best ? 'bg-surface-2' : undefined} data-best={p.best || undefined}>
      <td className={`${td} ${cls}`}>
        <span className={p.best ? 'font-semibold' : ''}>
          {ref ? (p.model_id === 'market_baseline' ? `${p.label} at lock` : p.label) : <ModelBadge modelId={p.model_id} />}
        </span>
        {p.best && (
          <span className="ml-2 rounded border border-[var(--good)] px-1.5 py-px text-[11px] font-medium uppercase tracking-wide text-[var(--good)]">Best</span>
        )}
        {ref && <span className="ml-2 text-[11px] uppercase tracking-wide">reference</span>}
        {p.model_id === 'you' && <Unofficial />}
      </td>
      <td className={`${td} tabular whitespace-nowrap ${cls}`}>
        <span className="font-medium">{p.pick}</span> {pct(p.p_pick)}
      </td>
      <td className={`${td} ${cls}`}>
        {p.right == null ? dash : p.right ? <span aria-label="Right">✓ right</span> : <span aria-label="Wrong">✗ wrong</span>}
      </td>
      <td className={`${td} tabular ${cls}`}>{Number.isNaN(p.log_loss) ? dash : p.log_loss.toFixed(2)}</td>
      <td className={`${td} tabular ${cls}`}>{p.spread_error == null ? dash : `${p.spread_error.toFixed(1)} pts`}</td>
    </tr>
  )
}

// ------------------------------------------------------------------------------------ groups

export function Groups({ r }: { r: RetroGame }) {
  // the model's attribution (M35); the personas' are kept in the file for Build
  const lines = r.attribution.filter((x) => isPublicLine(x.model_id))
  const ids = lines.map((a) => a.model_id)
  const [sel, setSel] = useState(ids.includes(HEADLINE) ? HEADLINE : (ids[0] ?? ''))
  const a = lines.find((x) => x.model_id === sel)
  if (!a) return null
  const rows = [...a.groups].sort((x, y) => y.value - x.value).map((g) => {
    const top = g.group === a.most_valuable
    return {
      key: g.group,
      label: top ? <b>★ {g.label}</b> : g.label,
      value: g.value,
      title: `${g.label}: ${g.value >= 0 ? 'helped' : 'hurt'} this forecast by ${Math.abs(g.value).toFixed(3)} log loss (${g.pp >= 0 ? '+' : '−'}${Math.abs(g.pp).toFixed(1)} pts of win chance toward ${r.home} when included).`,
    }
  })
  const topLabel = a.groups.find((g) => g.group === a.most_valuable)?.label
  return (
    <Section
      title="Which groups mattered"
      help="How much worse this forecast would have scored without each group. Positive means the group helped."
    >
      {lines.length > 1 && (
        <div className="mb-3 overflow-x-auto">
          <Segmented label="Line" value={sel} onChange={setSel} options={lines.map((x) => ({ value: x.model_id, label: SHORT[x.model_id] ?? x.label }))} />
        </div>
      )}
      <Card>
        {topLabel && (
          <p className="mb-2 text-[14px]">
            Most valuable for {theNameLower(a.model_id)}: <b>{topLabel}</b>
          </p>
        )}
        <DivergingBars rows={rows} leftLabel="hurt the forecast" rightLabel="helped the forecast" format={(v) => `${v >= 0 ? '+' : '−'}${Math.abs(v).toFixed(3)}`} labelWidth={150} />
      </Card>
    </Section>
  )
}
