---
title: How the NFL project works
---

A weekly NFL preview site, "NFL Forecasts" ([nfl-project-prod.web.app](https://nfl-project-prod.web.app)),
that predicts every game, explains why, and keeps score in public. Every game is shown through
three lines: **the market** (the yardstick: never fed into a prediction), **the model** (which
learns its weights only from past results) and **your own**, which a reader builds on the Build
page from the same evidence. The model is graded against the market after every game. Three
starting points on Build (the Traditionalist, the Analyst and the Sharp) read the evidence the way
different kinds of fans would; they are locked and graded too, and shown with their records there.

Predictions are locked before kickoff (Thursday morning and Saturday noon, Eastern) and committed
to GitHub with a fingerprint, so nothing can be changed after the fact. After each game, a
retrospective explains what happened and grades every call. An AI model reads the week's news and
turns it into a few ratings and cited notes, but it never produces a number on its own: the
numbers come from code and data.

```mermaid
%%{init: {'themeVariables': {'signalColor': '#999', 'signalTextColor': '#999', 'lineColor': '#999'}}}%%
flowchart LR
  D["Free data<br/>play-by-play, injuries,<br/>depth charts, odds, weather"] --> F["About 90 measurements<br/>per game, in 16 groups"]
  N["The week's news<br/>read by Claude, checked by code"] --> F
  F --> A["The model<br/>weighs the groups"]
  A --> L["Locked prediction<br/>Thu 09:00 · Sat 12:00 ET<br/>committed to GitHub"]
  L --> S["Graded against the market<br/>after every game"]
  L --> W["The site"]
  S --> W
```

Where to start:

- [How a prediction is made](how-a-prediction-is-made.md): one real game, from the data to the 52%.
- [How the predictions are scored](keeping-score.md): the record so far, live and over 21 past seasons.
- [Team health](team-health.md): who is missing and how much it matters.
- [Player analysis](player-analysis.md): who this matchup should help or hurt, and the backups stepping in.
- [Unit ranks](unit-ranks.md): how "pass defense 21st of 32" is worked out, the same on every page.
- [Recent form](recent-form.md): where a team's recent games differ from its season, and how often that lasted.
- [What runs when](what-runs-when.md): the weekly schedule and where each job runs.

The short answer to "does it beat the market?" is no, and the project says so on every page: the
market has been more accurate in every test so far. The point is to show *why* each approach sees
a game the way it does, and to measure that honestly.
