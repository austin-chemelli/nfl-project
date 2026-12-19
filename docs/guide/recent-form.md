---
title: Recent form
summary: Where a team's recent games differ from its season, and how often changes like that lasted. Shown only when something stands out.
group: Inputs
order: 4
---

# Recent form

A team's season numbers can hide a change: a starting quarterback hurt in Week 5, a defense that
fell apart in November. The site shows "Lately" only where recent play differs a lot from the
season, and every line says how often changes like it lasted. It is context: none of it is in the
predictions.

```mermaid
%%{init: {'themeVariables': {'signalColor': '#999', 'signalTextColor': '#999', 'lineColor': '#999'}}}%%
flowchart LR
  P["Each game's numbers<br/>by phase, adjusted<br/>for the opponent"] --> C["Best split of the season<br/>'before' vs 'since Week N'"]
  C --> F{"Big against how much<br/>teams usually bounce?"}
  F -- no --> Q["Nothing shown"]
  F -- yes --> S["A line on the team page"]
  Q2["Starting QB out, gone<br/>or back (from the plays<br/>and the depth chart)"] --> G["A line on the game Preview"]
  R["Record turned,<br/>with the deserved margin"] --> G
  H["History 2006-2025:<br/>how often it lasted"] --> S
  H --> G
```

**What counts.** For each team and each phase (overall, offense, defense, passing and rushing on
both sides, pass protection, pass rush, special teams), every game is adjusted for how good the
opponent was. The season is split where the before and since differ most, with at least three
games on each side, and the change is flagged only when it is large. Turnovers are left out:
history says a turnover swing doesn't carry into the next games at all.

**What history says.** Checked on every team-week from 2006 to 2025:

| Kind of change | What the next four games did |
|---|---|
| A big shift in one phase, no known cause | kept about half of it; shuffled seasons produce as many big shifts, so most are noise-sized |
| Pass protection or run defense | kept a bit more (about 0.56-0.58) |
| Starting QB back after 2+ games out | the passing offense recovered about 73% of the way to its level with him (98 returns) |
| A new starter who keeps the job | about 60% of his first three games' gap carried (131 starters) |
| A record that turned up, won by 5+ points a game | won 59% of the next four (44% when the wins were close) |

So the season number is still the better single guide in most cases, and the site says so; the
stories with a cause (a quarterback) and a record backed by the play are the ones that held up.

**An example (as of Week 14, 2026).** Baltimore went 3-1 with Lamar Jackson, then 1-7 after he went
on injured reserve in Week 5. Its passing offense was +0.24 EPA a dropback with him and −0.09 since,
opponent-adjusted, and its deserved-to-win margin went from +10 to −6 a game. The Preview of TB @ BAL
shows that line with "Watch for Lamar Jackson's return (on injured reserve)" and the 73% from history.
The Rams (2-4, then 5-1 since Week 7, deserved margin +3 to +11 a game) get the record line; a team
whose recent games look like its season, like Green Bay, shows nothing.

## Splits next to the numbers

Since 2026-12-17 a few numbers on the game page carry a second line when a smaller, targeted sample
says something different. Only three kinds, because history says the rest is noise:

| Split | Where | Shown when | What history says |
|---|---|---|---|
| This game's quarterback | under Pass offense (or Offense) in the tale of the tape | the season number sits far from this starter's level | 60-73% of such gaps carried |
| Last four games | under the matching tape row | the gap is 2.5 times the league's usual spread (6-10 teams a week) | they carried nothing beyond the season number (1,158 cases) |
| Who got the ball when he sat | Key absences, and the team's Players tab | a key receiver, tight end or back is out or in doubt, and a teammate's targets (touches, for a back) moved by 3+ a game over 2+ games he missed | 63% of the shift showed again the next time he sat, 82% the same way (374 cases) |

A team's numbers "without" a key lineman, pass rusher or cornerback are never shown: across
2016-2025 the gap lasted just as much in later games he played as in games he missed, so it was
timing, not the player.

**An example (going into Week 15, 2026).** BAL @ PIT: under Pass offense, "PIT without Aaron Rodgers
(3 games since Week 12): +0.11 EPA a dropback; −0.03 in his 10", and under Rush offense "PIT last 4
games: −0.25 EPA a rush; −0.02 for the season", labeled that gaps like it didn't last. DET @ MIN:
under Key absences, T.J. Hockenson (did not practice), "When T.J. Hockenson sat (2 games): Gavin
Bartholomew 5.0 targets a game, 1.8 in the 4 games they played together". CHI @ BUF shows none.
The splits come from `src/nfl/stat_splits.py`; labels from `marts/derived/stat_splits_history.json`.

**Where it lives.** `src/nfl/trends.py` and the SQL model `team_phase_week`; `nfl site` writes
`site/trends.json` and a `form` block on each team file and upcoming game file. The history labels
are measured once into `marts/derived/trends_history.json`.

## Last four games

Before any of that, the Preview opens with the plain results: each team's last four games this
season that finished before kickoff, most recent first, with the record over them. Each row is a
W, L or T letter (filled in the team's color for a win), the week or playoff round, the opponent
(vs at home, @ away) and the score, and opens that game's page. A bye is skipped, playoff games
count, Week 1 shows none. As of Week 15: DAL @ LA lists Dallas's Weeks 13, 12, 11 and 10 (a bye
in Week 14); CHI @ BUF shows Chicago 4–0. Nothing in the model reads it.

**Where it lives.** `src/nfl/last_games.py`; `nfl site` writes `last_games` on every game file.
