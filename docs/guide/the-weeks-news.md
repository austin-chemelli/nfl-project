---
title: How the week's news is gathered
summary: Claude reads the week's coverage of each game twice a week; code checks every claim before it is stored, and the news can move a line by 1.5 points at most.
group: Inputs
order: 2
---

# How the week's news is gathered

Box scores don't say that a team just cut its quarterback or that a game is a must-win. For that,
Claude reads the week's coverage of every game and writes down what is *different this week*, with
sources. Code then checks the record, and turns a few of its ratings into one small adjustment.

## How it works

```mermaid
%%{init: {'themeVariables': {'signalColor': '#999', 'signalTextColor': '#999', 'lineColor': '#999'}}}%%
flowchart LR
  B["Brief from our data:<br/>record, injury report,<br/>starters, unit standings"] --> C
  T["Timer on a small cloud VM<br/>Wed 18:00 · Sat 07:00 ET"] --> C["Claude Code<br/>searches and reads<br/>pages per game"]
  C --> R["Draft record:<br/>what's new, ratings,<br/>claims with sources"]
  R --> K{"Code checks"}
  K -->|"passes"| S["Stored, stamped with<br/>the time it was known"]
  K -->|"fails"| X["Claim dropped"]
  S --> N["News adjustment<br/>at most 1.5 points"]
  S --> G["Preview: What's new<br/>This Week: What changed"]
```

- **When.** Wednesday 18:00 Eastern for every game of the week, and Saturday 07:00 for the Sunday
  and Monday games, after Friday's injury designations. Three games run at once; a full week takes
  about 20 minutes.
- **Who.** Claude Code, run without a screen on Austin's Claude subscription, on a small cloud
  machine. It may only search the web, read pages and write in its own folder. No paid AI service
  is used anywhere: if the login lapses, the pass fails and sends an email instead of falling back.
- **What it starts from.** A brief of what the site already shows: each team's record and last
  results, last game's quarterback, the official injury report, the reserve lists, the regular
  starters (from snap counts) and where each unit stands. Its job is what the brief doesn't say.
- **What it writes.** First, **what's new**: at most four items a game that a beat reporter would
  lead the preview with (who plays quarterback, a starter out or back, a coaching change, a clinch
  at stake), each with why it matters against this opponent only when that isn't obvious. Then for
  each team: the quarterback's status (or "not confirmed", which counts as healthy), how much
  injuries hurt (0 to 3), motivation, key absences, a short summary and a list of claims, each with
  the page it came from and that page's date.
- **What code checks.** That every cited page was actually opened and is dated before the record;
  that each player named is on that team's roster; that any win-loss record matches the standings;
  and that no betting line was copied in. Anything that fails is dropped.
- **Where it shows.** The Preview's Key news lists the game's what's-new items; This Week's
  "What changed this week" gathers the week's biggest across the league (quarterback changes,
  coaching, suspensions, key starters), each linked to its game and source.
- **Before each lock**, a cloud check (Thursday 08:30, Saturday 11:30) emails if any game has no
  fresh record. The lock itself never waits for one.

## What it can change

Not much, on purpose. The ratings become one **news adjustment** per game, in points, capped at
1.5 either way (about 5 percentage points of win chance). It covers what the football numbers can't
know yet: a quarterback ruled out, a run of starters hurt, a must-win. Every approach takes the same
adjustment. The site also shows a "football only" spread, the model's number without the news, and
the news's record so far: on the first 56 live games it moved 49 lines, and the forecast scored
better in 35 of them and worse in 14 than the football-only twin.

## A real example

Houston at Pittsburgh, Week 13. The Saturday pass stored this game's record at 07:18 ET, five hours
before the lock. Among its claims:

> Mason Rudolph will make his 21st career start against the Houston Texans after the Steelers
> released Aaron Rodgers. *(Pittsburgh Post-Gazette, 2026-12-01)*

It listed Danielle Hunter, Kayshon Boutte, Nikko Remigio and Jake Hansen out for Houston, and called
the game one Houston very likely needed to stay in the playoff race. The adjustment came to
**0.3 points toward Houston**: two Pittsburgh role players hurt (−0.2), a must-win for Houston
(−0.18), a smaller must-win for Pittsburgh (+0.09).

Code: [claude_research.py](../../src/nfl/llm/claude_research.py) runs the research,
[checks.py](../../src/nfl/llm/checks.py) the checks, [news.py](../../src/nfl/approaches/news.py)
the adjustment.
