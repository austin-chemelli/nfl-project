import { Link, useParams } from 'react-router'
import { Help } from '../components/Help'
import { Loaded, Page } from '../components/ui'
import { useMeta } from '../data/api'
import { WeekView } from './slate/WeekView'

export default function SlatePage() {
  const params = useParams()
  const meta = useMeta()
  return (
    <Page
      title="Slate"
      docTitle={params.season && params.week ? `Week ${params.week}, ${params.season}` : 'This week'}
      lede={
        <>
          Our model picks every NFL game before kickoff, scored in public against the betting market.{' '}
          <Help text="The model learns how much each part of the game is worth from past results, refitting every season. The market is the reference it is scored against, never an input." />{' '}
          <Link to="/build" className="text-accent hover:underline">Build your own line</Link> to join it.
        </>
      }
    >
      <Loaded q={meta} what="slate" shape="slate">
        {(m) => {
          const season = params.season ? Number(params.season) : m.season
          const week = params.week ? Number(params.week) : m.current_week
          if (!Number.isInteger(season) || !Number.isInteger(week) || week < 1 || week > 22) return <p className="text-ink-2">That isn't a valid week.</p>
          return <WeekView meta={m} season={season} week={week} />
        }}
      </Loaded>
    </Page>
  )
}
