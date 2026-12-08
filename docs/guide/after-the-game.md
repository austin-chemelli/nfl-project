---
title: After the game
summary: The morning after each game, a retrospective tells the story, says who deserved to win, separates skill from luck and grades every call.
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
  swung the win chance most.
- **Deserved to win**: a meter built from three things that are mostly skill: efficiency per play,
  drives that reached the opponent's 40, and points given away by turnovers (fumbles at the
  league's usual recovery odds). Garbage time counts a quarter.
- **Swing plays and pure luck**: third downs, kicks and turnovers compared with what the league
  would expect from the same situations, in points.
- **Efficiency and phase stats** against the team's own season and the league average.
- **The calls**: every approach's pick, whether it was right, and which groups pushed it.

A week recap rolls the games up: each approach's week, the best call, the costliest miss, the
biggest upsets and the luckiest and unluckiest teams.

## A real example: Houston at Pittsburgh, Week 13

> PIT won 13–10, a game in which the lead changed hands 3 times. PIT led 7–3 at the half.

**Deserved to win: Pittsburgh, 66%.** The plays were worth 1.8 points to Pittsburgh, and Pittsburgh
won by 3, so the result matched the play.

| | Pittsburgh | Houston |
|---|---|---|
| Efficiency (EPA per play, turnovers out) | +0.12 on 54 snaps | +0.11 on 58 snaps |
| Drives reaching the opponent's 40 | 5 of 8 | 4 of 7 |
| Points handed over by turnovers | 3.6 (1 interception) | 4.2 (1 interception) |

Swing plays roughly evened out (+3.8 for Pittsburgh, +4.1 for Houston). The standout: Pittsburgh
converted 8 of 13 third downs where 4.3 were expected. Chris Boswell's 32-yard field goal with
0:03 left sealed it. Every approach picked Pittsburgh; the Sharp, at 64%, scored best.

Code: [retro/](../../src/nfl/retro/). It runs daily at 07:00 Eastern and rebuilds a game if
nflverse corrects its plays.
