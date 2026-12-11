# I Suck at Sports Betting

A weekly NFL preview and prediction tool (this repo: `nfl-project`), built to be educational first and market-aware second. Site: <https://nfl-project-prod.web.app>.

Every game is shown through three predictions: **the market** (the betting line, the reference everything is scored against and never an input), **the model** (group weights learned from past results, walk-forward and calibrated), and **your own**, which a reader builds on the site's Build page by weighing the same evidence, scored in their browser and never part of the public record. Build also keeps three starting points, the **Traditionalist** (records, momentum, rest, home crowds), the **Analyst** (EPA and quarterback play) and the **Sharp** (line movement), with how each has done and where history disagrees with its beliefs.

Every week, predictions for every game are locked before kickoff and committed to this repository with a SHA-256 hash, then scored publicly against the betting market: forecast quality, odds-weighted paper bets, closing-line value, and how often the model was right when it disagreed with the market.

## Scorecard

<!-- scorecard:start -->

### Live record

| Model | Games | Log loss | Brier |
|---|---|---|---|
| Market (vig-free moneyline) | 71 | 0.5543 | 0.1874 |
| The model | 71 | 0.5824 | 0.2001 |
| Elo (reference) | 71 | 0.5656 | 0.1940 |
| Home team 57% (reference) | 71 | 0.6931 | 0.2500 |

Lower is better. A season of live games cannot rank models; see the backtest for intervals.

### Backtest, 2005–2025 (walk-forward: each season scored by models trained only on earlier seasons)

| Model | Games | Log loss | Δ vs market (90% CI) |
|---|---|---|---|
| Market (vig-free moneyline) | 5,876 | 0.6088 |  |
| The model | 5,876 | 0.6227 | +0.0139 (+0.0106 to +0.0175) |
| Elo (reference) | 5,876 | 0.6286 | +0.0198 (+0.0161 to +0.0239) |
| Home team 57% (reference) | 5,876 | 0.6866 | +0.0778 (+0.0712 to +0.0847) |

The Traditionalist, the Analyst and the Sharp, the starting points on the site's Build page, are still locked, graded and committed in the lock files every week; their records are on Build.

<!-- scorecard:end -->

## How it works

- **Data:** nflverse play-by-play (1999–), schedules, FTN charting (2022–), injuries and depth charts; The Odds API for timestamped lines. Raw files are kept as immutable snapshots.
- **Features:** about 60 point-in-time features (team strength, quarterback, health, form, rest and travel, venue, coaching, scheme, market), grouped into 15 higher-level groups whose inner weights are fitted from history.
- **The model:** weights on the groups learned from results only, refitted each season on the seasons before, then calibrated. The starting points are the same machinery with a persona's weights, lightly fitted; they keep locking so their record stays continuous.
- **Honesty rules:** every input carries a "known as of" timestamp, and a prediction may only use what was known before its lock. Leakage guards run as tests in CI. When results look too good, the first assumption is leakage; two leaks found that way are documented in [docs/journal.md](docs/journal.md).

Design: [docs/architecture.md](docs/architecture.md) · decisions: [docs/adr/](docs/adr/) · feature groups: [docs/feature-groups.md](docs/feature-groups.md) · weekly operation: [docs/runbook.md](docs/runbook.md) · plan: [docs/tasks.md](docs/tasks.md).

## Running it

```
uv sync --group dev
uv run nfl run-all          # full historical build (first run downloads ~2 GB)
uv run nfl lock --slot sat --dry-run
uv run pytest -q
```

## Limits

Observational data, small samples, and an efficient market: a single season of live games can't rank models, and nothing here, the model included, beats the betting line in the backtest. That is a result, not a bug. No real-money betting.

## Credits and license

Data from [nflverse](https://github.com/nflverse) (CC-BY 4.0), including FTN Data charting (CC-BY-SA 4.0). Lines from [The Odds API](https://the-odds-api.com). Code is MIT-licensed ([LICENSE](LICENSE)); published derived data (predictions, features, scorecards) is CC-BY-SA 4.0.

Fan-made and not affiliated with the NFL or any team.
