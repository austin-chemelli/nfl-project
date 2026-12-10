/**
 * M32 player analysis, shared by the game's Preview and Health tabs and the team's Players tab: a
 * matchup claim (a player whose opponent ranks at an end of the league for his kind, with the
 * 2016-2025 rates behind it) and who steps in for a starter who is out (his record against the
 * starter's, and our read). Every number is read from the JSON; sentences come from the pipeline.
 */
import type { Backup, PlayerClaim } from '../data/contract'
import { KIND_LABEL, allowedWords, usualWords } from '../lib/playerAnalysis'




const pct = (x: number) => `${Math.round(100 * x)}%`

export function Badge({ badge, r }: { badge: string; r?: number | null }) {
  const tip = `How well a unit's record repeats from week to week (odd against even weeks, 2016-2025)${r != null ? `: r ${r.toFixed(2)}` : ''}. Stable 0.3+, some 0.1+.`
  return (
    <span title={tip} className="whitespace-nowrap rounded-full border border-line px-1.5 text-[10.5px] text-ink-3">
      {badge}
    </span>
  )
}

export function ClaimCard({ c, color }: { c: PlayerClaim; color?: string }) {
  const up = c.direction === 'up'
  return (
    <li data-testid={`claim-${c.gsis_id}`} className="flex min-w-0 flex-col gap-0.5 rounded-md border border-line px-3 py-2 text-[13px] leading-snug" style={color ? { borderLeft: `3px solid ${color}` } : undefined} title={c.sentence}>
      <span className="flex flex-wrap items-baseline gap-x-2">
        <span className="font-semibold" style={{ color: up ? 'var(--good)' : 'var(--critical)' }} aria-label={up ? 'big game likelier' : 'hard game likelier'}>
          {up ? '▲' : '▼'}
        </span>
        <span className="font-semibold text-ink">{c.name}</span>
        <span className="text-ink-3">{KIND_LABEL[c.kind] ?? c.kind}</span>
      </span>
      <span className="text-ink-2">
        {usualWords(c.kind, c.usual)} · {allowedWords(c)} ({c.rank_words})
      </span>
      <span className="flex flex-wrap items-baseline gap-x-2 text-[12px] text-ink-3">
        <span>
          {up ? 'Big' : 'Hard'} games in this spot: <b className="text-ink-2">{pct(c.rate)}</b>, against {pct(c.rate_usual)} in all games
        </span>
        <Badge badge={c.badge} r={c.split_half_r} />
      </span>
    </li>
  )
}

const VERDICT_STYLE: Record<string, string> = {
  'a big drop': 'var(--critical)',
  'some drop': 'var(--warning)',
  'about the same': 'var(--text-secondary)',
}

function fmt(grp: string | null, v: number | null | undefined): string {
  if (v == null) return '–'
  return grp === 'QB' ? `${v >= 0 ? '+' : '−'}${Math.abs(v).toFixed(2)}` : v.toFixed(1)
}

const UNIT_N: Record<string, string> = { QB: 'dropbacks', RB: 'carries', WR: 'targets', TE: 'targets', EDGE: 'games' }

/** One replacement: who for whom, the two records, our read. */
export function BackupRow({ b, color, team }: { b: Backup; color?: string; team?: string }) {
  const m = b.measure
  const v = b.verdict
  const starts = b.sub.starts_now
  return (
    <li data-testid={`backup-${b.slot}`} className="grid grid-cols-1 gap-x-3 gap-y-0.5 border-t border-line py-2 text-[13px] sm:grid-cols-[minmax(0,1.2fr)_minmax(0,1.4fr)_auto] sm:items-center" title={b.sentence}>
      <span className="min-w-0">
        {color && <span className="mr-1.5 inline-block h-2.5 w-2.5 rounded-sm" style={{ background: color }} aria-label={team} />}
        <b className="text-ink">{b.sub.name}</b>
        <span className="text-ink-2"> for {b.starter.name}{b.key ? ' ★' : ''}</span>
        <span className="block text-[11.5px] text-ink-3">
          {b.slot} · {starts ? `${starts} start${starts === 1 ? '' : 's'} this season` : 'no starts this season'}
          {b.sub.draft ? ` · ${b.sub.draft}` : ''}
        </span>
      </span>
      <span className="min-w-0 text-ink-2">
        {m ? (
          <>
            <span className="tabular">{fmt(b.grp, m.sub_rate)}</span> {m.label} on {Math.round(m.sub_n)} {UNIT_N[b.grp ?? ''] ?? ''}
            <span className="text-ink-3"> · {b.starter.name.split(' ').slice(-1)[0]} <span className="tabular">{fmt(b.grp, m.starter_rate)}</span></span>
            {m.small && (
              <span className="block text-[11.5px] text-ink-3">
                Too few to judge: {m.prior_band === 'undrafted' ? 'undrafted players' : `${m.prior_band} picks`} averaged {fmt(b.grp, m.prior_rate)} in their first starts
              </span>
            )}
          </>
        ) : b.room && b.room.now_rank !== b.room.rank ? (
          <span className="text-ink-3">Room #{b.room.rank} at full strength, about #{b.room.now_rank} now</span>
        ) : (
          <span className="text-ink-3">No per-player measure at this position</span>
        )}
      </span>
      <span className="justify-self-start sm:justify-self-end">
        {v ? (
          <span className="whitespace-nowrap rounded-full px-2 py-0.5 text-[11.5px] font-medium" style={{ color: VERDICT_STYLE[v] ?? 'var(--text-secondary)', border: '1px solid currentColor' }}>
            {v}
          </span>
        ) : (
          <span className="text-[11.5px] text-ink-3">no read</span>
        )}
      </span>
    </li>
  )
}

