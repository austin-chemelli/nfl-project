---
title: Unit ranks
summary: How "pass defense 21st of 32" is worked out, the same way on every page. Per play, never yardage or volume.
group: Inputs
order: 3.8
---

# Unit ranks

When the site says a team's pass defense is 21st of 32, that rank comes from one calculation,
used everywhere: on the game page's "Who's stronger where", the Preview's edge cards, the League
page and the team page. A unit is a team's offense or defense, overall or in one phase: passing or
running.

```mermaid
%%{init: {'themeVariables': {'signalColor': '#999', 'signalTextColor': '#999', 'lineColor': '#999'}}}%%
flowchart LR
  P["This season's plays<br/>before the game"] --> G["Drop garbage time<br/>(win probability under 10%<br/>or over 90%)"]
  G --> E["Expected points<br/>per play"]
  G --> S["Success rate"]
  G --> X["Explosive-play rate<br/>passes 20+ yds, runs 10+"]
  E -- half --> B["Blend, on the<br/>league's spread"]
  S -- a quarter --> B
  X -- a quarter --> B
  B --> R["Rank 1-32"]
  G --> A["Against average opponents<br/>(shown beside, not in it)"]
  G --> H["Schedule toughness<br/>(said only when extreme)"]
```

**Per play, never volume.** Every measure is a rate: a defense that faces 45 passes a game isn't
punished for the count, only for what happened on each one. Every play counts once, so a game where
the team barely threw doesn't weigh as much as one where it threw 40 times.

**Three measures, blended.** Expected points per play counts how much a unit gains or gives up.
Success rate counts how often a play keeps the offense on schedule. Explosive-play rate counts the
big plays. Each is put on the league's spread, then blended half, a quarter and a quarter. The score
is 50 for the league's middle team, and every 10 points is one spread of teams. A defense's measures
are what it allowed, so lower allowed means a better score.

**Why this blend.** Checked on 2016-2025: rank each unit on the first half of a season, then see
how well that matches its second half. The blend matched best or tied on all four pass and run
units. Expected points alone did slightly better for pass offenses and worse for the run game. The
game page's old measure did worst for pass units.

**Opponents are shown, not mixed in.** Adjusting each unit for the teams it played didn't predict
the rest of the season any better at mid-season, so it isn't in the rank. Two figures sit beside it:
the rank against average opponents, and a line when the schedule was among the five toughest or
easiest.

**Before Week 4** a team has too few games, so the League and team pages show last season's ranks,
and the game page shows none.

## A real example: Week 15, 2026

| Unit | Rank | EPA a play allowed | Success allowed | Explosive allowed | Against average opponents | Schedule |
|---|---|---|---|---|---|---|
| Seattle pass defense | 2nd | −0.036 (3rd) | 41.7% (6th) | 5.3% (2nd) | 2nd | 4th-toughest |
| Cincinnati pass defense | 21st | +0.059 (15th) | 48.4% (25th) | 8.8% (24th) | 24th | the easiest |
| Green Bay run defense | 17th | −0.061 (12th) | 44.9% (25th) | 9.9% (21st) | 8th | the toughest |
| Dallas run defense | 32nd | +0.041 (32nd) | 45.6% (27th) | 10.4% (24th) | 32nd | 3rd-easiest |

Before this, the game page and the League page disagreed. Cincinnati's pass defense was 3rd on its
game page and 17th on League; Green Bay's run defense was 1st on one and 15th on the other. Green
Bay stops a lot of runs short but gives up long ones, and the old game-page rank counted only the
short ones.

**What isn't a unit rank.** Habits (how often a team blitzes or throws to backs) are places among
32 for how often, not how well. Player analysis ("gives backs 37 yards more than usual") is a
player's output against his own usual. Position rooms on the Health tab grade the players.

Code: `src/nfl/units.py` and the SQL model `src/nfl/sql/models/unit_game.sql`.
