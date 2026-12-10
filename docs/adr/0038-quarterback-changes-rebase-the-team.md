# ADR 0038: A quarterback change re-bases the team's numbers

Status: accepted 2026-12-10 (M33, the market-gap study; Austin asked to investigate where the market and our lines differ and fix what the evidence supports). Extends ADR 0031 (one Student, the ledger's shadow gate, mid-season registry bumps) and ADR 0032 (the news adjustment). Measurement: `.notes/hub/plans/market-gap.md`, script `scripts/market_gap_study.py`.

## Context
Austin's question (2026-12-10, Minnesota at New England): when our line and the market's differ a lot, is it information we under-weigh, such as key injuries, a missing star quarterback, or a team playing much better under a new one? The study measured each on 2016-2025 against the market's line and the results:

- **Quarterback changes, yes.** The quarterback features follow the projected starter, but every other team number (offense and defense EPA, record, Elo) is season to date with last season as a prior, so it carries whoever threw for the team. New England's offense still carried Drake Maye's eight games with Tommy DeVito starting; Minnesota's still carried Kyler Murray's and Carson Wentz's with Kirk Cousins starting. Games where the starter's rating differs from the quarterbacks behind the team's numbers by 0.10 EPA per dropback are 22% of games and 42% of the Student's log-loss gap to the market. Controlling for the starter's own rating, the market moves about 7 points per unit of that difference beyond the Student, and the results move the same 7: the rating is weighted about right, the re-basing is missing.
- **Other key injuries, no.** Player value lost (ADR 0027) by position: the market moves no more than the Student for receivers, pass rushers or the secondary, and *less* than the Student for offensive linemen (+1.4 points per point of value lost). The news adjustment's 1.5-point cap never bound in 42 live games (3 reached 1.0).
- **Recent form, no.** Opponent-adjusted last four or six games, faster fading of early weeks, last four against the season: none beats season to date in the shadow backtest; the levels are worse (+0.0004 to +0.0006).

## Options
1. **A re-based member:** one number per team-game, the starter's `qb_epa` minus the dropback-weighted rating of the starters behind the team's numbers (each earlier game this season credited to its starter as rated going into it, plus last season's mix at 126 dropbacks, the weight `strength.py`'s prior gives last season), in the Quarterback group. The fit decides how far it re-bases everything else.
2. **Rebuild the team numbers per quarterback:** offense EPA split by passer, shrunk toward the team. Closer to the football, but it changes a dozen members, every composite and the site's explanations, and the "offense in this starter's games" version measured nothing (−0.0001, ns).
3. **Raise the news cap or the declared quarterback weights.** Live-only and unmeasurable on history; the cap never binds anyway.

## Decision
Option 1.
- **`strength.qb_delta`** (`nfl.features.qb`) joins Quarterback (+). Registry v9. Its ledger row passes the market-residual gate (+0.49 points per SD [+0.16, +0.81]) and the shadow gate (−0.0011 [−0.0017, −0.0005] since 2016): verdict `model`. (The split-half and future gates don't apply to feature-store candidates; the residual against the Student is computed on the new Student and spans zero.)
- **A registry bump is a new model version.** `fit.config_hash` now also hashes the registry version for grouped approaches, so `model_version` changes and the tracker marks the switch even though no YAML changed.
- The last season's weight was set from the prior's structure before testing; 0, 60, 126 and 300 dropbacks give −0.0009 to −0.0011. Downgrade-only and upgrade-only versions each do worse than both together (−0.0008, −0.0007), so the member is symmetric. In Offense instead of Quarterback it gives −0.0009.
- **Recent-form candidates** are built into the store and kept in the ledger, in no group (`nfl.features.recent`): `strength.net_epa_l4` (verdict `none`, shadow +0.0004), `net_epa_l4_gap` (`none`, 0.0000) and `qb_form_gap`, the last four against the season counted only after a quarterback change (Austin's Minnesota case: shadow −0.0002 [−0.0004, −0.0000] but no residual against the market or the Student, verdict `none`; it was also found by looking at a subset). Re-test after the season.
- The quarterback what-if (`swings.py`) moves the new member with the named starter, since it calls `qb.compute`.

## Consequences
- Every config hash changes (the Quarterback composite changed): refit, backfill and the model-wave cutover (`docs/runbook.md`). Backfill since 2016, paired against today's: Student 0.6258 → 0.6246 (−0.0011 [−0.0018, −0.0005], 9 of 11 seasons), Analyst −0.0012, Sharp −0.0013, Traditionalist −0.0006, all with CIs below 0; 2005 on, the Student −0.0010 (17 of 22 seasons). The Student goes public with it at the first lock after the cutover (ADR 0031's rule).
- It closes 6% of the gap to the market overall and 15% of it in games where a backup starts. Minnesota at New England: New England 47.5% → 44.0% in the football-only line (market 32.6%). The rest of that gap is information none of our measures carry.
- Upgrades are the weak spot: when a better starter returns the member raises the team and the market doesn't follow (130 team-games, 6% of the gap, made worse). Small; the total wins.
- About ten tests ran in this study at 90%: one chance pass is plausible, which is why `qb_form_gap` stays out on the residual gate. `qb_delta` passed two independent gates.
- **The backtest knows who started; a lock knows the depth chart.** For played games the starter is the game's first passer (the convention since 2026-10-27); a live lock uses the charted QB1. The member's value is concentrated in backup weeks, when the chart is least reliable (late scratches, surprise starts), so the backtest gain is an upper bound for the live line.
- The availability flags (`qb_change`, `qb1_out`) stay: they cover the first week of a change and a charted starter who sits; the new member covers every week after.
