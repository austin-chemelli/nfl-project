import type { Game, Meta } from '../../data/contract'
import { newsLine, newsRecord, NEWS_NAME } from './news'

/** One line under the Student's pick: the football-only spread, what the capped news adjustment
 * moved it, and how those moves have done this season (M38). */
export function NewsLine({ g, meta }: { g: Game; meta?: Meta }) {
  const l = newsLine(g)
  if (!l) return null
  const rec = meta ? newsRecord(meta.news_record) : null
  return (
    <p className="mb-3 max-w-3xl text-[13px] text-ink-2" data-testid="news-line">
      <span className="text-ink-3">{NEWS_NAME}:</span> Football only {l.football} · news {l.news}
      {l.why && <> ({l.why})</>}
      {rec && <span className="text-ink-3" data-testid="news-record"> · {rec}</span>}
    </p>
  )
}
