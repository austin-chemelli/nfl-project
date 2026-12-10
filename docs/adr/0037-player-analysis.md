# ADR 0037: Player analysis: matchup claims only where history supports them, backups against a draft-band prior

Status: accepted 2026-12-10 (Austin: the recommended options of plan `player-analysis`). Extends ADR 0027 (player data, context only), ADR 0028 (matchups: conditions and rates, never a probability), ADR 0036 (player stats on the site) and ADR 0017 (page layout). Tasks: M32.

## Context
Austin (2026-12-08): the Preview's "Players to watch" (season leaders) "doesn't really add much". He wants analysis: who might have a big game against this defense, what we think of the backup when a starter is hurt, and the same on the team page folded together with Health. The project's rule is to measure before writing a sentence (principle 4, ADR 0028's experience that team situation splits are mostly noise).

## Options
1. **Matchup claims.** (a) Every key player's matchup read, most of them "about average". (b) Claims only where the history supports them, "nothing stands out" otherwise. (c) Projected yards per player.
2. **Backups.** (a) The value model's points (ADR 0027), which Austin stopped trusting on 2026-11-13. (b) His own record against the starter's, shrunk toward how players from his draft band did in their first starts, with a plain read.
3. **Team page.** (a) One Players tab holding Health, the analysis and the season leaders. (b) Health and Players as two tabs.

## Decision
1(b), 2(b), 3(a).

- **What a claim is.** A player's game against his own usual (this season's earlier games, three or more) and the opposing unit's record of giving up more than usual to his kind of player (its earlier games, four or more). A claim shows only when the unit ranks 1-5 (a big game likelier) or 28-32 (a hard game likelier), the band's 2016-2025 rate is 3+ points off all games', and the unit's record repeats above noise (split-half r 0.1+). The page prints both rates and the badge, never a projection.
- **Measured 2016-2025** (`nfl players vs-defense`, `marts/derived/player_vs_defense.parquet`), on the same ranking and the same players the live claim uses (every unit's record carried over its bye, the top players per team-game): pass rushers against protection (pressures; split-half 0.41, big games 22% vs 17%, hard 39% vs 33%), backs against run defense (0.28; 28% vs 23%, hard 33% vs 27%), quarterbacks against pass defense (expected points; 0.18; 26% vs 21%, hard 28% vs 23%). Left out: tight ends (big 21% vs 19%, under the bar), wide receivers (0.05, big games 19% in every band), deep and short-middle targets, backs as receivers. A first pass ranked only the units playing that week against every player over the role floor; the review (2026-12-10) caught that its bands didn't mean what the live claim's do, and the corrected table dropped tight ends. Slot and coverage need the participation file (ADR 0028, D27).
- **Backups** (`nfl players backups`, `marts/derived/backup_priors.parquet`): first four career starts by draft band, 2013-2025, against regular starters. Only quarterbacks drop a lot on average (-0.11 expected points per dropback against +0.06); backs run as well as starters (4.36 vs 4.31 yards a carry). A backup's own earlier rate barely predicts his first starts below about 100 carries or 50 targets (r 0.03, -0.03), so the estimate shrinks it toward the prior by that many opportunities, and the starter's toward regular starters. Reads: a big drop, some drop, about the same, by fixed cut-offs per measure. Linemen, linebackers and the secondary get the room's rank change only.
- **Lately** on the team page is descriptive: a player's last three games against his earlier ones barely carry into the next (r -0.02 to 0.04; backs 0.13).
- **Where it shows.** The Preview's "Players in this matchup" (claims per team, one per kind, skill positions first; a returning full-strength starter is checked ahead of his stand-in), then "Key absences": each team's key players out, on a reserve list or in doubt (Austin, 2026-12-10, after his look: "who steps in" on the Preview was too much; the absence chips left Key news so nothing is listed twice); the game's Health tab lists every replacement; the team page's Players tab leads with lately, this week's claims and who steps in, then everything Health showed, then the season leaders. `?tab=health` opens Players.
- **Context only.** Nothing reaches a line, the lock or the ledger. Sentences are templates over the numbers. No candidate: a few points of big-game rate on one player's box score isn't a team-level signal.

## Consequences
- Two derived tables, built on first use by `nfl site` when missing; rebuild by hand after a season.
- 29 claims over 15 games in Week 14 (one per kind per team). The honest size, 4 to 6 games in 100, is in the help text.
- `nfl site` takes about 8 seconds longer.
- PFR's pressures arrive about a week after the play-by-play, so a rusher's usual lags a game.

## Amendment 2026-12-10: how they'll attack (M32.7)

Austin asked for deeper receiver insight (slot or outside, backs and tight ends catching the ball), then: "any interesting insights found should be shown for sure, even if the data suggests this doesn't have much impact on outcomes". Measured first (2016-2025, about 190,000 targets; `.notes/player-analysis/receivers-findings.md`): a defense's *results* against a position don't repeat (WR yards 0.05), but its *habits* do. Where opponents throw on it, against what those offenses usually do: short middle 0.34, behind the line 0.29, deep 0.25, to backs 0.19. Blitz rate 0.76, pressure 0.30, contested throws 0.27, yards after the catch 0.12. Coverage, past seasons only: man rate 0.88, two-high 0.82. Receivers' styles repeat too (deep share 0.78, short-middle 0.54; a receiver's share against man minus zone 0.25). Pairing a habit with a receiver's style does not move his targets or yards (r 0.01-0.03), coverage included.

- **Shown as style, never as a claim.** `players/styles.py`: per game, each defense's habits in the league's top or bottom five, in template sentences, each paired with the receiver whose style meets it ("That's where X gets 48% of his targets"), with the habit's repeat badge. Each top receiver (three WRs, the TE, the RB; ruled-out players left off) gets a target map: his share behind the line, short outside, short middle and deep. The section's lede and help say "style, not a forecast" and give the measurement.
- **Where.** The Preview's "How they'll attack" (after the matchup claims) and the team page's Players tab (its offense against the next opponent, and how that opponent attacks its defense). Game `player_analysis.attack`, team `analysis.attack`, additive.
- **Data.** `curate` keeps `pass_location`, `run_location` and `run_gap`. Until the season is re-curated, the module reads `pass_location` from the newest raw play-by-play snapshot.
- Coverage stays out in season (D27). It would be the strongest habit, but nflverse publishes it only after the season.
