/** "Who has changed" (M34): the teams whose recent games differ most from their season, from site/trends.json. */
import { FinePrint } from '../../components/FinePrint'
import { TeamLink } from '../../components/TeamLink'
import { TableScroll, td, th } from '../../components/ui'
import type { FormStory, TrendsFile } from '../../data/contract'

type Row = { team: string; story: FormStory }

const order = (s: FormStory) => (s.kind === 'qb' || s.kind === 'qb_back' ? 0 : s.kind === 'record' ? 1 : 2)
const byCause = (s: FormStory) => (s.cause === 'qb' || s.kind === 'qb' || s.kind === 'qb_back' ? 'Quarterback' : '–')

function changedRows(file: TrendsFile): Row[] {
  const rows: Row[] = []
  for (const [team, f] of Object.entries(file.teams)) {
    const shown = f.stories.filter((s) => s.preview)
    if (shown.length === 0) {
      const shift = f.stories.find((s) => s.kind === 'shift')
      if (shift) shown.push(shift)
    }
    for (const story of shown) rows.push({ team, story })
  }
  return rows.sort((a, b) => order(a.story) - order(b.story) || a.story.since_week - b.story.since_week || a.team.localeCompare(b.team))
}

export function Changed({ file }: { file: TrendsFile }) {
  const rows = changedRows(file)
  return (
    <div className="flex min-w-0 flex-col gap-3">
      <p className="m-0 text-ink-2">Teams whose recent games differ most from their season, going into Week {file.as_of_week}.</p>
      {rows.length === 0 ? (
        <p className="m-0 text-ink">No team's recent games stand out from its season.</p>
      ) : (
        <TableScroll>
          <table className="w-full text-[14px]">
            <thead>
              <tr>
                <th className={th}>Team</th>
                <th className={th}>Since</th>
                <th className={th}>What changed</th>
                <th className={th}>Likely cause</th>
              </tr>
            </thead>
            <tbody>
              {rows.map(({ team, story }, i) => (
                <tr key={`${team}-${story.kind}-${i}`}>
                  <td className={`${td} font-medium`}><TeamLink team={team} /></td>
                  <td className={`${td} tabular whitespace-nowrap`}>Wk {story.since_week}</td>
                  <td className={td}>{story.sentence}</td>
                  <td className={`${td} whitespace-nowrap`}>{byCause(story)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </TableScroll>
      )}
      <FinePrint>
        <p className="m-0">
          A change is flagged when the best split of a team's games so far is large against how much teams usually bounce around. Shuffled seasons produce about as many flags, so most say 'this is large', not 'this is real'; the line under each story says how often past ones lasted.
        </p>
      </FinePrint>
    </div>
  )
}
