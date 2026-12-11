# ADR 0039: Three lines: the market, the model and yours; the personas become starting points on Build

Status: accepted 2026-12-10 (Austin; plan `three-lines`, three decisions). Amends ADR 0004 (one public line per approach) and ADR 0018 (the Student is the headline). Builds on ADR 0034 (your own approach). Milestone M35.

## Context
Austin, 2026-12-10: the site should be about three predictions: the market, the model we built, and the reader's own. Showing the Traditionalist, the Analyst and the Sharp beside the model on every slate card, game, tracker chart and recap "doesn't fit exactly what I want this to be". He didn't want them deleted: Build, where readers make their own approach, is the place for them, as starting points with their insights and visualizations.

Constraints: the personas' lock rows, lock files, strong calls and paper bets are append-only public record with a continuous history (ADR 0005, 0006); the site's data publishes independently of the web, and a field the live page reads can't be removed in the same step (ADR 0015, 0023); the record must stay honest. In the live record at the change (71 games) the Analyst (log loss 0.576) and Elo (0.566) were both ahead of the model (0.582).

## Options
1. **The model's name.** (a) Keep "the Student"; (b) "the model"; (c) "our line".
2. **What the public record lists.** (a) The model, the market, Elo and home 57% on the tracker and in the README, with one line saying the personas are still locked and graded and pointing to Build; (b) as (a), but the README keeps a second table of the personas; (c) the tracker keeps the personas behind a toggle.
3. **The site's name** ("NFL approaches" names the framing being left). (a) Keep it until M19; (b) an interim plain name; (c) M19's candidate display name now.

## Decision
1(b), 2(a), 3(c) then 3(b) on 2026-12-11 with "NFL Forecasts" (Austin).

- **Three lines** wherever lines are shown or compared: Market, the model (the `student` id, shown as "the model" / "Model"), and You when the reader has saved one (ADR 0034). Elo and the home-57% line stay as references on the tracker, the retro and the recap. The reader's default line (ADR 0034) chooses between the model and You.
- **The personas are starting points on Build.** One card each: who it is, its weights with the reason for each, how it has done this season and in the backtest, its strong calls and paper-bet return, and "Start from" to load its weights. "What history would change" (persona vs history, from the tracker) and "where they split this week" live there too. The tracker says in one line that they are still locked and graded every week and links to their records on Build; the README says the same under its tables.
- **Nothing is deleted and no model changes.** Every persona keeps locking, grading and committing exactly as before; `src/nfl/approaches/`, the features and the candidates are untouched. The site data still carries every line: this is a change of what the pages read, not of what is published. Strong-call sentences recorded at a lock keep their wording ("The Student has…"); recap sentences built from this change on say "The model gave…".
- **The site is called "NFL Forecasts"** for now (display name; the domain and the repo stay as they are, M19). Austin first took M19's candidate "I Suck at Sports Betting" (3c) and changed it on 2026-12-11 to a plain interim name, as in 3(b), until the final name is decided. The description says the model mostly loses to the market.
- The Season view (`/season/:year`) is part of building and keeps the personas as weight sets. The Streamlit explorer is untouched (local, disposable).

## Consequences
- The public tables no longer show that a persona can be ahead of the model; the README sentence and the tracker line point to where they are, and every lock file still lists them.
- ADR 0004's "one public line per approach" now reads: one line per approach is still locked, scored and published in the data, but only the model is a public line on the pages. ADR 0018's headline line is the only model line.
- Pruning the personas from the site data would be a later, separate change (stop reading first, ADR 0023); nothing plans it.
- CLAUDE.md's "What this is", the Method page, the README and the Guide's "how a prediction is made" and "keeping score" describe the three lines.
