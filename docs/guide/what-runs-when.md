---
title: What runs when
summary: The weekly schedule, the machines it runs on, and what to check when something fails.
group: Running it
order: 8
---

# What runs when

Everything runs on a schedule without anyone touching it. Cloud jobs do the data, the locks and the
site; a small cloud VM does the news research; GitHub builds and deploys the code. A failed job
emails Austin; nothing retries by itself.

## Where things run

```mermaid
%%{init: {'themeVariables': {'signalColor': '#999', 'signalTextColor': '#999', 'lineColor': '#999'}}}%%
flowchart LR
  SC["Google Cloud Scheduler"] --> J["Cloud Run jobs<br/>refresh · daily · locks<br/>odds · retro · site"]
  VM["Small VM<br/>news research<br/>(Claude Code)"] --> B[("Private data bucket")]
  J <--> B
  J -->|"lock files"| GH["GitHub"]
  J -->|"site files"| PB[("Public bucket")]
  GH -->|"on merge: build and deploy"| FB["Firebase<br/>the website"]
  V(("Visitor")) --> FB
  V -.->|"reads data from"| PB
```

The website and its data are deployed separately: new numbers reach the site within minutes of a
job finishing, without a code deploy.

## The week (Eastern time)

| When | What happens |
|---|---|
| Tue 10:00 | **Weekly refresh**: download the new week's data, grade last week, settle paper bets, rebuild the site |
| Wed 18:00 | **News pass** for every game of the week ([details](the-weeks-news.md)) |
| Wed, Fri, Sat 20:05 | **Daily pass**: fresh data and odds, a preview score for upcoming games (labelled, never graded), the line's movement |
| Thu 08:30 | Check that every game has a fresh news record; email if not |
| **Thu 09:00** | **Thursday lock**: predict Thursday's (and Friday's) games, commit the file to GitHub |
| Sat 07:00 | **News pass** for the Sunday and Monday games |
| Sat 11:30 | News check again |
| **Sat 12:00** | **Saturday lock**: every game from Saturday to Monday |
| Thu, Sun, Mon | Extra odds snapshots: closing lines, and in-game lines that never count as movement |
| Daily 07:00 | **Retrospectives** for games finished since yesterday ([details](after-the-game.md)) |

## A real example: the Week 13 Saturday lock

The lock ran at 12:08 ET on 2026-12-05 and predicted 13 games. It used data downloaded at 12:02 and
an odds snapshot from 12:03, then committed
[week_13_sat_20261205T170843Z.json](../../public/predictions/2026/week_13_sat_20261205T170843Z.json)
to GitHub with its SHA-256 fingerprint (`c14163dc…`). Grading uses the last lock before each
kickoff, so a rerun adds a new file rather than editing the old one.

## When something goes wrong

- A failed cloud job or news pass sends an email. Most are fixed by rerunning the job by hand; the
  steps are in the [runbook](../runbook.md).
- The Status tab of this hub shows the last run of every scheduled job, the freshness of the site's
  data and the odds credits left.
- Code can be merged any time except the last 10 minutes before a lock, since a merge rebuilds the
  job image and a lock refuses to run on an old one.

Code: the schedule is defined in [infra/jobs.tf](../../infra/jobs.tf); every job is a command of
[cli.py](../../src/nfl/cli.py).
