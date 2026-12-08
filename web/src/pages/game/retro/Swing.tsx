
import { Card, Section } from '../../../components/ui'
import type { RetroGame } from '../../../data/contract'
import { DivergingBars, TipNote, TipRow, TipTitle } from '../../../charts'
import { withCodes } from '../../../lib/teams'
import { pts, ptsFor, ptsSide } from '../../../lib/format'
import { swingRows, type SwingRow } from '../helpers'

// ----------------------------------------------------------------------------------- swing plays

export function SwingSection({ r }: { r: RetroGame }) {
  const { variance, pure, net } = swingRows(r)
  // one scale for both charts: a 2-point swing must look smaller than a 12-point one wherever it sits
  const domain = Math.max(1, ...[...variance, ...pure].map((x) => Math.abs(x.value))) * 1.1
  return (
    <Section
      title="Swing plays"
      help="Swing events against what usually happens in that spot, priced in points. One team's missed kick is the other's gain, so each bar is the net; each team's own numbers are under 'What each swing was'."
    >
      <Card>
        <p className="mb-3 text-[15px] font-semibold">
          {Math.abs(net) < 0.05 ? 'The swing plays came out even' : <>Swing plays, net: <span className="tabular">{ptsSide(net, r.home, r.away)}</span></>}
        </p>
        <SwingChart r={r} title="Variance" note="Conversions, interceptions, penalties: partly skill." rows={variance} domain={domain} />
        <SwingChart r={r} title="Pure luck" note="Fumble bounces, kicks and return plays." rows={pure} domain={domain} />
        <details className="mt-3 border-t border-line pt-2 text-[13px] text-ink-2">
          <summary className="cursor-pointer text-ink-3 hover:text-ink">What each swing was</summary>
          <ul className="mt-2 space-y-1.5">
            {[...variance, ...pure].flatMap((x) => x.teams.filter((t) => t.swing !== 0).map((t) => (
              <li key={`${x.key}-${t.team}`}><span className="font-medium text-ink">{t.team}, {x.label}</span>: {withCodes(t.sentence, [r.away, r.home])}</li>
            )))}
          </ul>
        </details>
      </Card>
    </Section>
  )
}

function SwingChart({ r, title, note, rows, domain }: { r: RetroGame; title: string; note: string; rows: SwingRow[]; domain: number }) {
  if (rows.length === 0) return null
  return (
    <div className="mb-4">
      <h3 className="text-[14px] font-semibold">{title}</h3>
      <p className="mb-1 text-[13px] text-ink-3">{note}</p>
      <DivergingBars
        leftLabel={`toward ${r.away}`}
        rightLabel={`toward ${r.home}`}
        leftColor="var(--team-away)"
        rightColor="var(--team-home)"
        format={ptsFor}
        domain={domain}
        labelWidth={210}
        rows={rows.map((x) => ({
          key: x.key, label: x.label, value: x.value,
          tip: (
            <>
              <TipTitle>{x.label}</TipTitle>
              {x.teams.map((t) => <TipRow key={t.team} color={t.team === r.home ? 'var(--team-home)' : 'var(--team-away)'} value={pts(t.swing)} label={t.team} />)}
              <TipNote>{withCodes(x.teams.find((t) => t.swing !== 0)?.sentence ?? '', [r.away, r.home])}</TipNote>
            </>
          ),
        }))}
      />
    </div>
  )
}
