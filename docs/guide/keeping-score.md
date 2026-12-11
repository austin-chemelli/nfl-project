---
title: How the predictions are scored
summary: The model graded against the market and naive baselines, live since Week 9 and over 21 past seasons.
group: Results
order: 6
---

# How the predictions are scored

Every locked prediction is graded once the game is final, against two yardsticks: **the market**
(the betting odds with the bookmaker's cut removed, taken at the lock) and a naive
**"home team wins 57%"** line. The market is the bar to beat; the naive line is the floor.

## The measures

- **Picked right**: how often the team given over 50% won. Easy to read, but it ignores confidence.
- **Log loss**: the main score. It punishes confident misses hard and rewards honest confidence.
  Lower is better; a 50/50 guess on every game scores 0.693.
- **Calibration**: when the model says 70%, does that team win about 70% of the time?
- **Spread error**, and on the tracker: paper bets at the lock's odds and whether the line later
  moved toward them.

```mermaid
%%{init: {'themeVariables': {'signalColor': '#999', 'signalTextColor': '#999', 'lineColor': '#999'}}}%%
flowchart LR
  L["Locked prediction"] --> G["Graded after<br/>the final score"]
  M["Market at the lock"] --> G
  R["Result"] --> G
  G --> T["Tracker and scorecard"]
  G --> RE["The game's retrospective"]
  G --> RD["README scorecard"]
```

Past seasons are scored the same way: each season 2005–2025 is predicted by models trained only on
the seasons before it, with a practice lock one hour before each kickoff.

## Where things stand

**Live, Weeks 9–13 of 2026** (70 games):

| | Picked right | Log loss |
|---|---|---|
| Market | 50 of 70 | 0.558 |
| The model | 50 | 0.583 |
| Elo rating alone | 47 | 0.570 |
| Home team 57% | 37 | 0.695 |

**Backtest, 2005–2025** (5,684 games): the market picked 66.7% right with log loss 0.609; the
model 64.8% and 0.624. The model is worse than the market in the backtest, and the gap is larger
than chance.

70 games can't rank lines against each other: the live differences are well within luck. The site
says so beside every scorecard.

**The starting points.** The Traditionalist, the Analyst and the Sharp are locked and graded the
same way every week, and their lines are in every committed lock file; since 2026-12-10 the site
shows their records on the Build page rather than the tracker (ADR 0039). Live through Week 13 the
Analyst (0.576) was a little ahead of the model and the Sharp (0.584) and the Traditionalist
(0.604) behind it, all within luck at this sample size.

## When the model disagrees

The interesting games are the ones where the model picks a different winner than the market.
That has happened four times live; it was right twice. The latest: Houston at Pittsburgh, Week 13,
where the market had Pittsburgh at 45% and the model at 52%. Pittsburgh won 13–10
([How a prediction is made](how-a-prediction-is-made.md) walks through it).

Code: [grade.py](../../src/nfl/grade.py), [ledger.py](../../src/nfl/ledger.py) for the paper bets.
