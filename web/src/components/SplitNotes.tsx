/**
 * Stat splits (M37, Austin 2026-12-17): a season number beside the same number over a smaller sample,
 * shown only where the two clearly differ. Each note is one sentence with its game counts, then what
 * history says about splits like it. Context only; nothing here is in the predictions.
 */
import type { SplitNote } from '../lib/statSplits'

export function SplitNotes({ notes, testid }: { notes: SplitNote[]; testid?: string }) {
  if (notes.length === 0) return null
  return (
    <ul className="m-0 mt-2 flex list-none flex-col gap-1.5 p-0" data-testid={testid ?? 'split-notes'}>
      {notes.map(({ s, color }) => (
        <li
          key={`${s.team}-${s.kind}-${s.feature ?? ''}-${s.mate_id ?? ''}`}
          className="rounded-md border-l-[3px] bg-[var(--surface-2)] px-2.5 py-1.5 text-[12.5px] leading-snug"
          style={{ borderLeftColor: color }}
          data-kind={s.kind}
        >
          <span className="text-ink">{s.sentence}</span>
          {(s.sub || s.label_text) && (
            <span className="text-ink-3"> {[s.sub, s.label_text].filter(Boolean).join(' ')}</span>
          )}
        </li>
      ))}
    </ul>
  )
}
