---
title: How a prediction is made
summary: From about 90 measurements per game to a win chance and a spread, followed through one real game.
group: The model
order: 4
---

# How a prediction is made

Each game gets a win chance for the home team and a spread from **the model**. The site shows it
beside the market's and, once a reader has built one, their own (three lines, ADR 0039). Three
starting points on the Build page, the Traditionalist, the Analyst and the Sharp, go through the
same steps with different weights; they are locked and graded too, but shown only on Build.

## The steps

```mermaid
%%{init: {'themeVariables': {'signalColor': '#999', 'signalTextColor': '#999', 'lineColor': '#999'}}}%%
flowchart TD
  M["Measurements for each team<br/>(EPA, Elo, rest, injuries, ...)"] --> D["Home minus away,<br/>scaled against the league"]
  D --> G["Rolled up into groups:<br/>Quality, Offense, Defense,<br/>Quarterback, Health, Form, ..."]
  G --> W["The model weighs the groups<br/>(learned from past results)"]
  H["Home field<br/>(zero at a neutral site)"] --> W
  NW["News adjustment<br/>at most 1.5 points"] --> W
  W --> P["Win chance and spread"]
  P --> L["Locked and committed<br/>before kickoff"]
```

1. **Measurements.** About 90 numbers per game, each known before kickoff: efficiency per play
   (EPA, short for expected points added), Elo rating, the quarterback's form, who is injured, rest
   and travel, recent results, what the game means for the standings, and how the betting line has
   moved. Most are season-to-date and use only games already played. Because a team's season
   numbers carry whoever threw for it, one measure compares this week's starter with the
   quarterbacks behind those numbers: when a backup takes over (New England with Tommy DeVito after
   Drake Maye's eight games, Week 14), the team's season stops flattering it. Since 2026-12-10
   ([How a new idea gets in](testing-new-ideas.md)).
2. **Home minus away.** Each team number becomes a gap between the two teams, scaled so that every
   measurement is on the same footing (1 = a typical gap between two teams). A missing value
   counts as league average.
3. **Groups.** The gaps roll up into 16 groups, such as Offense or Health. Inside a group, history
   decides how much each measurement counts. Four groups (coaching and scheme) are shown on the
   site but never weighted.
4. **Weights.** The model starts with every group equal and lets past results set the weights,
   then calibrates its confidence, using only seasons before the one being predicted. (Its id in
   the code is `student`.) The starting points on Build put their own weights on the same groups,
   adjusted lightly toward history:
   - **The Traditionalist** trusts the record, momentum, rest and travel, and the home crowd.
   - **The Analyst** trusts efficiency per play and quarterback play, and treats streaks as noise.
   - **The Sharp** thinks like a professional bettor: quarterback play, efficiency, and where the
     line is moving, while fading streaks and hype.

   A reader's own line on Build uses the same groups with weights they choose, scored in their
   browser and never part of the record.
5. **Home field and news.** Home field is learned from the last ten seasons and is zero at a
   neutral site. The week's news adds at most 1.5 points either way
   ([How the week's news is gathered](the-weeks-news.md)).
6. **Win chance and spread.** The total becomes a probability, and the probability becomes a spread
   (a 52% favorite is about a 1-point favorite; a 75% favorite about 9).

The market's own prediction (the line and the moneyline odds) is never an input. Only its
*movement* is, and that is capped at a small share of each line. If the market were an input,
comparing against it would mean nothing.

## A real example: Houston at Pittsburgh, Week 13

Locked Saturday 2026-12-05 at 12:08 ET. The market had Houston favored, with Pittsburgh's chance at
45% (a 2-point underdog). The model gave Pittsburgh **52%**, a 1-point favorite. Here is where the
model's 52% came from, in rough percentage points:

| Group | Toward | Points | Why |
|---|---|---|---|
| Home field | PIT | +5.5 | Pittsburgh at home |
| Health | PIT | +3.1 | Houston missing more starters (edge rusher Danielle Hunter out) |
| Line movement | PIT | +2.7 | The line had moved 2.5 points toward Pittsburgh since it was first seen |
| Quarterback | HOU | −2.8 | C.J. Stroud against Mason Rudolph, starting after Aaron Rodgers was released |
| Offense | HOU | −2.6 | Houston's passing game more efficient this season |
| Defense, form, stakes | HOU | −4.0 | Smaller edges, all Houston's way |
| News | HOU | −0.9 | Two Pittsburgh role players hurt; a must-win for Houston |
| Everything else | PIT | +1.3 | Rest, special teams, overall quality |

That nets out to about +2.4 points above even: 52%. The starting points on Build ranged from 53%
(the Analyst) to 64% (the Sharp). Pittsburgh won 13–10.

The file that was committed to GitHub at the lock holds every game's numbers from every model, and
a SHA-256 fingerprint beside it proves it hasn't been edited:
[week_13_sat_20261205T170843Z.json](../../public/predictions/2026/week_13_sat_20261205T170843Z.json).

## Where it lives

The model's and the starting points' weights and the reasons for them are short files, one each, in
[approaches/configs](../../src/nfl/approaches/configs/). The lock is
[lock.py](../../src/nfl/lock.py). New measurements get into a group only by passing the tests in
[How a new idea gets in](testing-new-ideas.md).
