---
title: Player analysis
summary: Which players this matchup should help or hurt, only where history says it matters, and what we think of each backup stepping in.
group: Inputs
order: 3.5
---

# Player analysis

Two questions about players, answered on each game's Preview and on every team's Players tab:
*who might have a big (or hard) game because of this opponent*, and *when a starter is out, how
much worse is the man who steps in*. Both were measured on past seasons before any sentence was
written, and both are context only: no prediction uses them.

## Big and hard games

```mermaid
%%{init: {'themeVariables': {'signalColor': '#999', 'signalTextColor': '#999', 'lineColor': '#999'}}}%%
flowchart LR
  P["His usual:<br/>this season's<br/>earlier games"] --> C{"Opponent in the<br/>league's top or<br/>bottom five?"}
  O["Opponent's record:<br/>how much more than usual<br/>it gives up to his kind"] --> C
  C -- yes, and 2016-2025<br/>says it matters --> S["A claim, with the<br/>two historical rates"]
  C -- no --> N["Nothing stands out"]
```

A player's usual is his average over this season's earlier games. An opponent's record is how much
more (or less) than usual the players it faced produced against it. When the opponent ranks among
the five most generous units against his kind of player, a big game (half again his usual and 20
more yards) is a little likelier; among the five stingiest, a hard game is.

How much likelier, 2016-2025: 4 to 6 games in 100. Pass rushers against a leaky line have a big
game 22% of the time against 17% overall, backs against a bad run defense 28% against 23%,
quarterbacks against a bad pass defense 26% against 21%. Wide receivers and tight ends get no
claims: a defense's record against receivers doesn't repeat from week to week, tight ends' odds
move too little, and which receivers line up in the slot is only published after the season.

## How they'll attack

Some things about a defense repeat from week to week: where offenses throw on it compared with
their own habits (short over the middle, behind the line, deep, to running backs), how often it
blitzes or gets pressure, how many throws it contests. Each receiver has a style too: where his
targets come from. The Preview shows each defense's standouts as short rows (the value and a dot
for where it ranks in the league; e.g. MIA, Week 14: throws to running backs +4 points over what
offenses usually do, the most in the league), and under them a grid of each top receiver's share
of targets by area. A ▲ or ▼ marks the areas the defense gives up more or less, and the receiver
who lives there is outlined; the full sentence is in the tooltip. Players ruled out are left off.
In 2016-2025 these pairings didn't change a receiver's targets or yards,
so the section reads as style, not a forecast.

## Key absences and who steps in

Under the matchup claims, the Preview lists each team's key players who are out or in doubt.
The game's Health tab and the team's Players tab go further:


For each starter who is out, the man the depth chart has playing instead, his own record since last
season against the starter's, and a plain read: a big drop, some drop, about the same. A backup
with only a few carries or targets is judged mostly on how players from his draft round did in
their first starts, because his own small sample barely predicts anything. Only a backup
quarterback is a big drop on average; a backup running back runs about as well as the starter.

## A real example: TEN @ DET, Week 14

As of Week 14 (games through Week 13):

| Player | What the page says | History behind it |
|---|---|---|
| Jared Goff (DET) | ▲ TEN's pass defense gives QBs the most over their usual | 26% big games against 21% |
| Tony Pollard (TEN) | ▼ DET's run defense gives backs 34 yards fewer than usual, fewest in the league | 33% hard games against 27% |
| Derrick Moore for Aidan Hutchinson (DET) | 1.3 pressures a game against Hutchinson's 3.1 | a big drop |

On the team page, the Players tab starts with how each regular has gone over his last three games
against his earlier ones (what happened, not a forecast: recent form barely carries over), then
this week's claims and who steps in, then [team health](team-health.md) and the season leaders.

Code: [players/vs_defense.py](../../src/nfl/players/vs_defense.py),
[players/backups.py](../../src/nfl/players/backups.py).
