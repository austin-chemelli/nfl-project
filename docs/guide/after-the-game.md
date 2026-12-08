---
title: After the game
summary: The morning after each game, a retrospective tells the story, says who deserved to win, separates skill from luck, names the players who stood out and grades every call.
group: Results
order: 7
---

# After the game

Every finished 2026 game gets a **retrospective**, built the next morning from the play-by-play.
It is written for someone who didn't watch, and every sentence is a template filled from the
numbers: no AI writes any of it.

## What's in it

```mermaid
%%{init: {'themeVariables': {'signalColor': '#999', 'signalTextColor': '#999', 'lineColor': '#999'}}}%%
flowchart LR
  P["This game's plays"] --> R["Retrospective"]
  E["League expectations<br/>fit on 2015–2025:<br/>3rd-down odds, kick odds,<br/>value of a turnover"] --> R
  S["Each team's season<br/>so far"] --> R
  L["The locked predictions"] --> R
  R --> G["Game page<br/>(Retro tab)"]
  R --> W["Week recap"]
```

- **The story**: the score at the half, lead changes, the runs of scoring, and the plays that
  swung the win chance most, tied to the win-probability chart (hover a stretch to see it there).
- **Deserved to win**: a meter built from three things that are mostly skill: efficiency per play,
  drives that reached the opponent's 40, and points given away by turnovers (fumbles at the
  league's usual recovery odds). Garbage time counts a quarter. Under it, **how it adds up**: the
  plays' margin, then the **bounces** the meter leaves out (fumble recoveries, kicks, return
  plays, against league odds), then everything else, which together make the final score.
- **Drive by drive**: every possession on a field, the score after each, a dashed line where a
  turnover handed the ball over and the return drawn when the defense scored. Hover a drive for
  its key plays; tap or click it for every play.
- **Phase by phase**: 13 side-by-side comparisons (yards per play, success rate, third and fourth
  downs, red zone, field position, penalties, turnovers…); hover a cell for third downs, penalties
  and picks against what the league would expect.
- **Efficiency**: for each offense, this game, its own season and what the defense usually allows,
  as bars from the league average.
- **Players**: who stood out against his own season so far (earlier games only): top performers,
  breakouts, underperformers and defensive plays, then both teams' box score behind a dropdown.
- **The calls**: every approach's pick, whether it was right, and which groups pushed it, folded
  away at the bottom.

A row of section names sticks to the top as you scroll, so you can see where you are and jump.

A week recap rolls the games up: each approach's week, the best call, the costliest miss, the
biggest upsets, the luckiest and unluckiest teams, and the **players of the week**.

## A real example: Houston at Pittsburgh, Week 13

> PIT won 13–10, a game in which the lead changed hands 3 times. PIT led 7–3 at the half.

**Deserved to win: Pittsburgh, 66%.** The plays were worth 1.8 points to Pittsburgh, and Pittsburgh
won by 3, so the result matched the play.

| | Pittsburgh | Houston |
|---|---|---|
| Efficiency (EPA per play, turnovers out) | +0.12 on 54 snaps | +0.11 on 58 snaps |
| Drives reaching the opponent's 40 | 5 of 8 | 4 of 7 |
| Points handed over by turnovers | 3.6 (1 interception) | 4.2 (1 interception) |

The bounces roughly evened out. In the phase table, Pittsburgh converted 8 of 13 third downs where
4.3 were expected (hover the cell). Chris Boswell's 32-yard field goal with
0:03 left sealed it. Every approach picked Pittsburgh; the Sharp, at 64%, scored best.

## Players: Week 12, as of Week 13

On the Week 12 recap, the players of the week start with Dak Prescott (19/28, 291 passing yards,
2 touchdowns, +12.9 expected points added). The breakouts include DeVonta Smith: 11 catches for
200 yards and 2 touchdowns, +11.3 against his usual −0.6 a game. The underperformer was Josh Allen:
10 of 21 for 81 yards and 2 interceptions, −10.0 against his usual +7.4. A player's "usual" counts
only games before this one, and it is quoted only after three of them.

Code: [retro/](../../src/nfl/retro/) (players: [retro/players.py](../../src/nfl/retro/players.py), ADR 0036). It runs daily at 07:00 Eastern and rebuilds a game if
nflverse corrects its plays or its player stats.
