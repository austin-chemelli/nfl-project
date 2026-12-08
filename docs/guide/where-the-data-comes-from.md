---
title: Where the data comes from
summary: Free, public sources only, saved as untouchable snapshots and stamped with when each fact was known.
group: Inputs
order: 1
---

# Where the data comes from

Everything comes from three free sources. Nothing is scraped from a paid service, so all of it can
be republished.

| Source | What it gives | How often |
|---|---|---|
| **nflverse** | Every play since 1999, schedules and results, injury reports, depth charts, player stats and snap counts, rosters, contracts, draft picks, and FTN's charting of every snap since 2022 (blitzes, motion, play action) | Each job downloads the current season again |
| **The Odds API** | Moneylines, spreads and totals from many sportsbooks, with the time each price was seen | About a dozen snapshots a week, within the free plan |
| **Open-Meteo** | Weather forecasts for outdoor games | At each daily pass and lock |

The week's news is the one input that isn't a data file; it has its own page:
[How the week's news is gathered](the-weeks-news.md).

## Three layers

```mermaid
%%{init: {'themeVariables': {'signalColor': '#999', 'signalTextColor': '#999', 'lineColor': '#999'}}}%%
flowchart LR
  S["nflverse<br/>Odds API<br/>Open-Meteo"] --> R["raw/<br/>exact downloads,<br/>never changed"]
  R --> C["curated/<br/>clean tables:<br/>games, plays, lines,<br/>injuries, depth charts"]
  C --> M["marts/<br/>measurements, fits,<br/>predictions, site files"]
```

- **Raw**: each download is saved as it arrived, in a folder named by the time it was taken, and
  never edited. The play-by-play history alone is about 650 MB.
- **Curated**: the same data cleaned into a handful of tables. These can always be rebuilt from raw.
- **Marts**: what the project computes: the per-game measurements, the fitted models, the
  predictions and the files the site reads.

All of it lives in a private cloud bucket. The site reads only a small public copy of the finished
files. Code and the locked predictions live in GitHub; data never does.

## "Known as of"

Every measurement carries the time it became known. A prediction may only use what was known before
it was locked. For past seasons, where the exact time isn't recorded, each value is stamped two
hours before kickoff and the practice lock happens one hour before. Tests check this on every
change, because a model that peeks at the future looks brilliant in a backtest and is useless live.

## A real example

Houston at Pittsburgh, Week 13 (Sunday 2026-12-07). The Odds API first saw the game on November 26
with Pittsburgh a 4.5-point underdog and a total around 42. By the Saturday lock, 16 snapshots
later, Pittsburgh was a 2-point underdog and the total was 36.5. That 2.5-point move toward
Pittsburgh is itself a measurement the Student uses (see
[How a prediction is made](how-a-prediction-is-made.md)); the line itself is not.

The site's freshness file shows when each source was last downloaded. On 2026-12-07 it read
play-by-play 12:02 UTC that morning, depth charts and injuries from Saturday's lock, odds from
01:10 UTC.

Code: [ingest.py](../../src/nfl/ingest.py), [odds.py](../../src/nfl/odds.py),
[curate.py](../../src/nfl/curate.py).
