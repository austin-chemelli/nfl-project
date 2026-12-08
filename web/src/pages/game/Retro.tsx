/**
 * Game retrospective (ADR 0016): what happened, how the forecasts did, and how much was luck.
 * Descriptive, not causal; every number comes from the RetroGame record.
 */
import { FinePrint } from '../../components/FinePrint'
import type { RetroGame } from '../../data/contract'
import type { YouPick } from './helpers'
import { DriveByDrive } from './retro/Drives'
import { EfficiencySection } from './retro/Efficiency'
import { Forecasts, Groups } from './retro/Forecasts'
import { Phases } from './retro/Phases'
import { Players } from './retro/Players'
import { SwingSection } from './retro/Swing'
import { Unfolded } from './retro/Unfolded'
import { Headlines, PlayedLike, WhatHappened } from './retro/WhatHappened'

export function Retro({ r, you }: { r: RetroGame; you?: YouPick }) {
  return (
    <div className="flex flex-col gap-8">
      {/* schema 9 (retro round 2): the story first, then the verdict that adds up to the score;
          older records keep their old order */}
      {r.story ? (
        <>
          <Unfolded r={r} />
          {r.deserved && <WhatHappened r={r} />}
        </>
      ) : (
        <>
          {r.deserved ? <WhatHappened r={r} /> : <Headlines r={r} />}
          <Unfolded r={r} />
        </>
      )}
      <Players r={r} />
      <DriveByDrive r={r} />
      {!r.deserved && <PlayedLike r={r} />}
      <Phases r={r} />
      <EfficiencySection r={r} />
      {/* the swing plays live on in the deserved ladder (luck) and the phase hovers (the rest) */}
      {!r.deserved && <SwingSection r={r} />}
      <Forecasts r={r} you={you} />
      <Groups key={r.game_id} r={r} />
      <FinePrint>
        {r.deserved && (
          <p>Deserved to win adds up three things in points, and How it adds up carries them on to the final score: the plays' margin, then the bounces the meter leaves out (fumble recoveries, kicks, return plays, priced against league rates), then everything else, which is what's left of the final margin.</p>
        )}
        {r.deserved && (
          <p>The meter itself adds up three things in points. Efficiency (EPA per play, turnover plays left out) and scoring chances (the share of drives that reached the opponent's 40) are weighted by a fit on the 2015–2025 regular seasons. Giveaways are the points a team handed over, at what a turnover costs on average: fumbles at the league's odds of losing one, so who fell on the ball doesn't count, and interceptions at a bit under half, the rest spread as risk over every dropback, because some picks are tips and some bad throws aren't caught. A snap counts in full while the offense's win chance is between 5% and 95%, and its weight fades to a quarter at 1% or 99%: that is garbage time, which still says a little about a team. The meter is how often teams with that margin in points won. It leaves out home field, kicks, return plays and fumble bounces; success rate and the share of snaps on third down add nothing once these are in, so they are under Efficiency instead. One game is a small sample: as a forecast of a team's next games, the meter does no better than the final score.</p>
        )}
        <p>The retrospective describes the game; it does not prove why it went that way. Every number is computed from play-by-play, and every sentence is filled in from those numbers.</p>
        <p>"Expected" comes from league rates in the same situations (2015–2025; for 3rd and 4th downs, adjusted for both teams' form this season), priced in points by what such events are worth on average. Fumble recoveries, kicks and return plays are mostly luck; conversions, interceptions and penalties also reflect how the team played, so their gap to expected is in the phase rows' hover, not in the luck. Efficiency compares each offense with its own season and the defense's season before this game, the band being the middle 80% of teams.</p>
        {r.story && <p>The story's stretches come from the scoring: a run of 10 or more unanswered points is its own stretch, smaller scores are grouped as traded, split at the half. "Sealed it" is the play after which the winner's win chance stayed at 90% or more. Drive plays are nflverse's play text, shortened.</p>}
        <p>In the forecast table, dimmed rows are references (the market and simple baselines), not entrants, and cannot be "best". One game is a very noisy score for any model.</p>
        <p>Phases are a count, not a score: they aren't worth the same as each other, and none of them feeds the deserved-to-win meter.</p>
        <p>The win probability curve is nflfastR's model with the pregame spread, not one of this site's approaches. Its quirks, such as the step at the end of a tied regulation and blowouts flattening at 99.9%, are the model's. The band under the chart shows who had the ball, with a line at each score. Its kickoff number differs from this site's forecasts. Play text is from nflverse.</p>
        <p>Group values overlap and do not add up to anything: read their order, not their size.</p>
      </FinePrint>
    </div>
  )
}

