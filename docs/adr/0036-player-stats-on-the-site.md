# ADR 0036: Player stats on the site: box scores, standouts against a player's own season, leaders

Status: accepted 2026-12-08 (retro round 2, M31.7; Austin asked for it 2026-12-07). Extends ADR 0016 (the retro), ADR 0027 (player data; context only), ADR 0005 (point in time) and ADR 0011 (licensing).

## Context
Austin reads the retros every week and still opens another site for the box score. He asked for player stats "in multiple places but especially for the recap page for each game": top performers, underperformers, and standouts nobody expected, so a reader who didn't watch knows who did what. The data has been curated since M24.0: `player_weeks` (nflverse `stats_player_week`, one row per player per game with passing, rushing, receiving, defense and kicking stats and nflverse's per-player EPA sums). It was ingested by the evening daily pass and the Tuesday refresh, not by the 07:00 retro job, so a Sunday game's stats reached our data only on Wednesday evening.

## Options
1. **Box score only.** Every number a box score has, no judgment. Cheap, but it leaves "who stood out" to the reader, which is the part Austin asked for.
2. **Box score plus standouts against the league.** Top games by yards or EPA league-wide. Names the obvious stars every week and misses the backup who had the game of his life.
3. **Box score plus standouts against the player's own season (chosen).** A game is compared with the same player's average over the season's earlier games, so a breakout, an off day and a player out of nowhere can be named, with top performers beside them.

## Decision
- **The measure is EPA** (passing + rushing + receiving, nflverse's sums), the one number that puts a passer, a back and a receiver on one scale; yards and touchdowns are printed beside it in box-score words. Top performers are the game's three biggest values (at least +4) plus any 300-yard passer or 100-yard rusher or receiver, because readers look for those. Breakouts and off days are scaled per position group (10 EPA for quarterbacks, 5 for the others: on 2025 a game against the player's own prior average spanned about ±14 EPA at the 2nd-98th percentile, quarterbacks' twice the others'), at 1.5 scales and with at least three earlier games. An off day needs a usually productive player and at least half his usual touches, so an injury exit or a benching isn't called one. "Out of nowhere" is a big game from a player with fewer than three earlier games with a real role (10 dropbacks for a quarterback, 5 touches for a back, 4 targets for a receiver, 3 for a tight end), named only once his team has played three games and only when the game is also far above any average he has (review 2026-12-08: in Weeks 1-4 the first rule alone named established starters, Zay Flowers among them below his own average). Defensive plays: two sacks, an interception, a forced fumble or a defensive touchdown, ranked by those (sacks, picks and forced fumbles 3 each, a touchdown 6), then tackles for loss and passes defended.
- **Point in time.** Standouts use only the season's games that kicked off before this one; a preview's leaders the same; the team page's leaders every finished game. Tests plant a later game and check nothing moves.
- **Players to watch list a player for his current team only** (the team of his latest row before kickoff); the team page's season totals count each team's games, so a traded player appears under both.
- **Where it shows.** The retro (`players`: a box score for both teams and the standouts; retro schema 10), the week recap (`standouts`: the week's top five, breakouts, out of nowhere, off days, defensive plays, each linking to its game), the game's Preview for unplayed games (`leaders`: each team's season leaders before kickoff), and the team page (`leaders`, a Players tab). All additive.
- **Freshness.** The 07:00 `nfl-retro` job now ingests and curates the current season's player stats too, and a retro carries a hash of its game's player rows: when nflverse publishes or corrects them, only that game rebuilds.
- **Context only.** Nothing here reaches a forecast, a lock or the ledger. Every sentence is a template over the record; no LLM.
- **Licensing.** nflverse data under CC-BY 4.0 with the credit the site already gives; no headshots (the table has `headshot_url`; ADR 0011 keeps logos and photos off the site).

## Consequences
- The morning retro job downloads one more file (the season's player stats, a few MB) and a retro grows by about 3 KB gzipped.
- A correction to an earlier game's player rows changes a later game's "usual" without rebuilding that later game (only its own rows are hashed); corrections usually land before the next game's retro, so it is accepted, as ADR 0016 accepts it for plays.
- A failed player-stats curate leaves the box scores already built in place: an empty table is never read as "every game changed".
- A game's retro appears in the morning without players if nflverse's stats lag the play-by-play, and fills in at the next run.
- EPA sums put a receiver's dropped targets on the receiver and a sack on the passer, as nflverse charges them; the page says "expected points added" and prints the yards, so a reader can see both.
- Later, with their triggers: player pages (when someone asks for a player's season view), fantasy-style lines (never; not the site's job), and props (ADR 0027 keeps them parked).
