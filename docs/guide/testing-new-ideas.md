---
title: How a new idea gets in
summary: Every proposed measurement goes through four tests and stays on record whether it passes or not. Three of 59 have passed.
group: The model
order: 5
---

# How a new idea gets in

Most clever-sounding football measurements turn out to be noise. So a new idea doesn't go straight
into the model: it becomes a **candidate**, runs through four tests in order, and its result is
recorded for good. Failures are kept and shown on the site's History page under "Tested, not used",
so the same idea isn't tried twice and the site can say what doesn't work.

## The four tests

```mermaid
%%{init: {'themeVariables': {'signalColor': '#999', 'signalTextColor': '#999', 'lineColor': '#999'}}}%%
flowchart TD
  C["Candidate"] --> S{"1. Stable?<br/>Does a team's first half<br/>of the season match its second?"}
  S -->|no| L["Luck: shown as luck,<br/>never a predictor"]
  S -->|yes| F{"2. Does it predict the<br/>second half beyond<br/>what we already have?"}
  F -->|no| X["Context only"]
  F -->|yes| R{"3. Does it explain what<br/>the Student and the market<br/>both get wrong?"}
  R -->|no| X
  R -->|yes| G{"4. Run the Student with it<br/>over every past season:<br/>is it more accurate?"}
  G -->|no| X
  G -->|yes| M["Joins its group<br/>in the public Student"]
```

The first three tests use team-seasons and are quick. The last one replays every season since 2016
with and without the candidate, scoring each season with models trained only on earlier ones, and
requires a clear improvement, not just a lucky one. A candidate that passes joins the public Student
at the next update, mid-season if needed.

## Results so far

59 candidates tested (as of 2026-12-10):

| Outcome | Count | Example |
|---|---|---|
| In the model | 3 | The starting quarterback against the quarterbacks behind the team's season numbers, the net matchup edge (how this offense's habits meet this defense) and offensive success rate |
| Leans against the market | 3 | Small edges the market may miss; kept in the data with their own live record, not on the site |
| Context only | 11 | Single-situation matchup edges, e.g. against the blitz |
| Luck | 2 | Fumble luck: a team's first and second halves don't match at all (r = −0.07) |
| No signal | 40 | Most of the rest, including "value of players missing" and recent form (the last four games) |

Even the winners are small: adding the net matchup edge improved the Student's accuracy by about
0.0003 in log loss, the quarterback comparison by 0.0011 (the scoring measure on [How the predictions are scored](keeping-score.md)).
Real improvements are this small: most of what decides a football game can't be known before it.

Code: every candidate is defined in [candidates.py](../../src/nfl/candidates.py); the replay is
[shadow.py](../../src/nfl/approaches/shadow.py).
