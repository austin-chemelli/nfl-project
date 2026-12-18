/**
 * The team's Players tab (M32, Austin 2026-12-10): Health and the season leaders folded together with
 * the player analysis. Who matters and how each has gone lately against his own usual, this week's
 * matchup claims, who steps in for the starters out, then everything the Health tab showed (lineup,
 * rooms, by week) and the season leaders. Context only.
 */
import { AttackColumn } from '../../components/HowTheyAttack'
import { BackupRow, ClaimCard } from '../../components/PlayerAnalysis'
import { KIND_LABEL, formValue, lately, sortBackups } from '../../lib/playerAnalysis'
import type { PlayerForm, TeamFile } from '../../data/contract'
import { LEADER_CATEGORIES } from '../../lib/players'
import { Block } from './Block'
import { SplitNotes } from '../../components/SplitNotes'
import { Health } from './Health'
import { Leaders } from './Leaders'

const KIND_ORDER = ['qb', 'rb', 'wr', 'te', 'edge']


const UNIT: Record<string, string> = { qb: 'exp. points', rb: 'rush yds', wr: 'rec yds', te: 'rec yds', edge: 'pressures' }

function FormTable({ form }: { form: PlayerForm[] }) {
  const rows = [...form].sort((a, b) => KIND_ORDER.indexOf(a.kind) - KIND_ORDER.indexOf(b.kind))
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[22rem] border-collapse text-[13px]" data-testid="team-form">
        <thead>
          <tr className="text-left text-[12px] text-ink-3">
            <th className="py-1 pr-2 font-normal">Player</th>
            <th className="py-1 pr-2 text-right font-normal">Usual a game</th>
            <th className="py-1 pr-2 text-right font-normal">Last 3</th>
            <th className="py-1 font-normal">Lately</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((f) => {
            const l = lately(f)
            return (
              <tr key={`${f.kind}-${f.gsis_id}`} className="border-t border-line">
                <td className="py-1.5 pr-2">
                  <span className="font-medium text-ink">{f.name}</span> <span className="text-ink-3">{KIND_LABEL[f.kind] ?? f.kind}</span>
                </td>
                <td className="tabular py-1.5 pr-2 text-right text-ink-2">
                  {formValue(f.kind, f.usual)} <span className="text-[11px] text-ink-3">{UNIT[f.kind]}</span>
                </td>
                <td className="tabular py-1.5 pr-2 text-right text-ink-2">{formValue(f.kind, f.last3)}</td>
                <td className="py-1.5" style={{ color: l.tone === 'up' ? 'var(--good)' : l.tone === 'down' ? 'var(--critical)' : 'var(--text-muted)' }}>
                  {l.tone === 'up' ? '▲ ' : l.tone === 'down' ? '▼ ' : ''}
                  {l.text}
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}


export function Players({ file }: { file: TeamFile }) {
  const a = file.analysis
  const usage = (file.splits ?? []).filter((s) => s.kind === 'usage') // M37
  const leaders = file.leaders && LEADER_CATEGORIES.some((c) => file.leaders?.[c.id]?.length) ? file.leaders : null
  return (
    <div className="flex flex-col gap-8">
      {a && a.form.length > 0 && (
        <Block title="Who matters, lately" line="Each regular's last three games against his games before them. Recent form barely carries into the next game (2016-2025), so this says what happened, not what will.">
          <FormTable form={a.form} />
        </Block>
      )}
      {a && a.claims.length > 0 && (
        <Block title={`Against ${a.opponent}, Week ${a.week}`} line="Where the opponent's rank moved the odds of a big or hard game in past seasons (by about 4 to 6 in 100).">
          <ul className="m-0 grid list-none grid-cols-1 gap-2 p-0 md:grid-cols-2" data-testid="team-claims">
            {a.claims.map((c) => (
              <ClaimCard key={`${c.gsis_id}-${c.kind}`} c={c} />
            ))}
          </ul>
        </Block>
      )}
      {a?.attack && (
        <Block title={`How they'll attack, Week ${a.week}`} line={`What each defense invites, and where each receiver gets the ball. Style, not a forecast.`}>
          <div className="grid grid-cols-1 gap-6 md:grid-cols-2" data-testid="team-attack">
            <AttackColumn side={a.attack.offense} color="var(--accent)" />
            <AttackColumn side={a.attack.defense} color="var(--text-secondary)" />
          </div>
        </Block>
      )}
      {a && a.backups.length > 0 && (
        <Block title="Out, and who steps in" line="His own record since last season against the starter's; a thin record leans on how players from his draft round did in their first starts.">
          <ul className="m-0 list-none p-0" data-testid="team-backups">
            {sortBackups(a.backups).map((b) => (
              <BackupRow key={b.slot} b={b} />
            ))}
          </ul>
        </Block>
      )}
      {usage.length > 0 && (
        <Block title="Who got the ball when he sat" line="For a key receiver, tight end or back out or in doubt this week: the teammates whose targets (touches, for a back) moved by 3 or more a game in the games he missed.">
          <SplitNotes notes={usage.map((s) => ({ s, color: 'var(--accent)' }))} testid="team-usage" />
        </Block>
      )}
      {file.health && <Health file={file} />}
      {leaders && <Leaders leaders={leaders} />}
    </div>
  )
}
