# State of the project

Where the project is right now. Chats keep it current as they work ([state-maintenance.md](state-maintenance.md)); `scripts/state_check.py` checks the mechanical parts at every session start, before every PR and in CI. How we got here: [journal.md](journal.md). What's next: [tasks.md](tasks.md). Why: [adr/](adr/). How we work: [../CLAUDE.md](../CLAUDE.md).

## Bottom line (as of 2026-11-18)

The pipeline, the public site and the desktop narrative passes run on schedules; the first public lock landed Thursday 2026-11-05 at 09:07 ET (`c8d8103`), on model wave 2 (ADR 0018). Wave 2 is football features only, line moves capped at 4.5 points, special teams as a group, the Student as the headline line and the ensemble retired. UI round 2 finished 2026-11-05 (#17), and the site walk fixes followed (#18). The League page is finished and live (M14, #20, #23, #24): playoff odds on two variants, standings, leverage, team charts, similar seasons and slate stakes lines. The retro's win-probability chart, motion, drives and pinned result are live too (M15, #19, #21, #22). Coaches and Build are hidden from the live site until they're better (M16): nothing removed, both still in `npm run dev`. Team pages are live (M18, #27): staff with sources, coach profiles, and tendencies against the caller's confirmed past and last season. M20, the predictions against the market, is live (#29, 2026-11-08; ADR 0024): the Student's spread beside every pick, an expected score from the new total, "The line" tab with the movement and where the sportsbooks disagree, the quarterback what-if and swing list, live readings on the Preview, and a strong-calls ledger on the tracker; its first daily pass and first lock with calls and totals are still to check. Then the narrative's previews and evals (M6.3, M6.4). The retro opens with a deserved-to-win meter instead of "played like" (#65, 2026-11-17; ADR 0016 amendment). Narrative research runs on headless Claude Code on Austin's Max login on the desktop (ADR 0030, M6.8, #66, switched 2026-11-18 evening): a systemd timer in WSL, Wed 18:00 and Sat 07:00 Eastern; the catch-up pass stored `claude_max` records for all 13 Week 11 games and they are on the live game pages. The first lock using them is Thursday 2026-11-19's. Previews, evals and the league note are evaluated next (D38).

## What runs where

```mermaid
%%{init: {'themeVariables': {'signalColor': '#999', 'signalTextColor': '#999', 'lineColor': '#999'}}}%%
flowchart LR
    subgraph GH[GitHub]
        REPO[(main)]
        ACT[Actions<br/>ci · image · site · infra]
    end
    subgraph GCP[GCP nfl-project-prod, us-central1]
        SCHED[Cloud Scheduler]
        JOBS[Cloud Run Jobs<br/>refresh · lock-thu · lock-sat · odds<br/>daily · retro · site · narrative-check]
        DATA[(nfl-project-prod-data<br/>private: raw · curated · marts)]
        PUB[(nfl-project-prod-site<br/>public: site/*.json · predictions/)]
        SM[Secret Manager<br/>Odds key · deploy key]
    end
    FB[Firebase Hosting<br/>nfl-project-prod.web.app]
    DESK[Desktop, Windows + WSL<br/>Claude Code headless, Max login<br/>systemd timer: narrative passes Wed 18:00, Sat 07:00]
    LAP[Laptop<br/>dev · worktrees · nfl readme]
    V((Visitor))

    SCHED --> JOBS
    JOBS <--> DATA
    JOBS -- publish --> PUB
    SM --> JOBS
    JOBS -- lock commits --> REPO
    REPO --> ACT
    ACT -- image --> JOBS
    ACT -- deploy --> FB
    DESK -- records, then starts nfl-site --> DATA
    LAP -. rsync down, never up .-> DATA
    LAP -- PRs --> REPO
    V --> FB
    V -. JSON .-> PUB
```

| Machine | Runs | Never runs |
|---|---|---|
| Cloud Run Jobs | refresh, odds snapshots, locks, retros, site rebuilds, the narrative check; `nfl publish` after each | anything LLM; `nfl readme` |
| Narrative host: the cloud VM `home-host` since 2026-12-02 (ADR 0035; the desktop until then) | narrative research on headless Claude Code on the Max login (ADR 0030; the local stack of ADR 0014 is being removed, its code stays), uploads to the data bucket | locks, grading, the site |
| Laptop | development in worktrees, `nfl readme`, hand reruns, `rsync` of the bucket down | odds snapshots (credits), locks (cloud is primary; laptop is the fallback) |
| Firebase | the static React app | data (the app reads the public bucket, 5-minute cache) |

### Schedule (ET)

The cloud rows are checked against `infra/jobs.tf` by `scripts/state_check.py`; the desktop rows against `PASSES` in `src/nfl/llm/narrative.py`. `uv run nfl status` shows the last run of every row at once (the hub's Status tab runs `nfl status --json`).

| When | What | Where | Cron | Writes | Check it ran |
|---|---|---|---|---|---|
| Tue 10:00 | `nfl-weekly-refresh`: ingest, odds, curate, features, score unscored finished games, grade, ledger, site, publish | cloud | `0 10 * * 2` | marts, site JSON | `gcloud run jobs executions list --job nfl-weekly-refresh --region us-central1` |
| Wed 18:00 | `desktop-narrative-wed`: desktop narrative pass, every game of the week; uploads records, starts `nfl-site` | desktop | `wed 18:00` | `marts/narrative/` | `gcloud logging read 'logName="projects/nfl-project-prod/logs/nfl-desktop-narrative"' --limit 5` |
| Thu 07:30 | `desktop-narrative-status-thu`: late-status pass (who plays; games with a record; ADR 0032). Optional: timer installed off, `desktop-setup.sh --enable-status`; nothing waits for it | desktop | `thu 07:30` | `marts/narrative/` | desktop log |
| Thu 08:30 | `nfl-narrative-check`: fails (emails) if an upcoming game has no pass record (`claude_max` or `local`) since the last pass | cloud | `30 8 * * 4` | nothing | executions list |
| Thu 09:00 | `nfl-lock-thu`: lock the Thursday games, commit + push the artifact | cloud | `0 9 * * 4` | predictions, bets, `public/predictions/` on `main`, site | `git log origin/main -1`; executions list |
| Thu 20:05 | `nfl-odds-snapshot`: closing lines for CLV, publish | cloud | `5 20 * * 4` | `curated/lines`, site | executions list |
| Wed, Fri, Sat 20:05 | `nfl-daily`: this season's ingest, an odds snapshot, curate, tendencies, features, site, publish (ADR 0024) | cloud | `5 20 * * 3`, `5 20 * * 5`, `5 20 * * 6` | lines, features, site | executions list |
| Sat 07:00 | `desktop-narrative-sat`: desktop narrative pass, Sunday and Monday games (after Friday's designations) | desktop | `sat 07:00` | `marts/narrative/` | desktop log |
| Sat 10:30 | `desktop-narrative-status-sat`: late-status pass again, after Friday's designations and the 07:00 pass (optional, as Thursday's) | desktop | `sat 10:30` | `marts/narrative/` | desktop log |
| Sat 11:30 | `nfl-narrative-check` | cloud | `30 11 * * 6` | nothing | executions list |
| Sat 12:00 | `nfl-lock-sat`: lock every Saturday to Monday game | cloud | `0 12 * * 6` | as Thursday | as Thursday |
| Sun 09:20, 12:50, 16:00, 20:10 | `nfl-odds-snapshot` | cloud | `20 9 * * 0`, `50 12 * * 0`, `0 16 * * 0`, `10 20 * * 0` | lines, site | executions list |
| Mon 20:05 | `nfl-odds-snapshot` | cloud | `5 20 * * 1` | lines, site | executions list |
| Daily 07:00 | `nfl-retro`: ingest the current season, build missing or stale retros and week recaps, publish | cloud | `0 7 * * *` | `marts/retro/`, `site/retro/`, `site/recap_*` | executions list |
| On demand | `nfl-site`: rebuild and publish the site JSON (started by the desktop after an upload) | cloud | none | site JSON | executions list |
| Push to `main` | `ci` (ruff, pytest, web typecheck/lint/test/build), then `image` when job code changed and `site` when `web/` changed; `infra` plans on PRs and applies on `main` | GitHub | none | Artifact Registry, Firebase, GCP | [Actions](https://github.com/austin-chemelli/nfl-project/actions) |

About 33 Odds API credits a week (daily snapshots from M20, ADR 0024). A failed cloud execution and a failed desktop pass each email Austin; nothing retries by itself. The lock job refuses to run if `main` has job-code commits newer than its image. An image builds in 3 to 4 minutes, so job code can merge anytime except the last 10 minutes before Thu 09:00 and Sat 12:00; a refused lock emails and can be rerun by hand (`docs/runbook.md`, Merging job code).

### Links

- Site: <https://nfl-project-prod.web.app>. Data freshness: <https://storage.googleapis.com/nfl-project-prod-site/site/meta.json>.
- GitHub: [repo](https://github.com/austin-chemelli/nfl-project), [PRs](https://github.com/austin-chemelli/nfl-project/pulls), [Actions](https://github.com/austin-chemelli/nfl-project/actions).
- GCP (`nfl-project-prod`): [Cloud Run jobs](https://console.cloud.google.com/run/jobs?project=nfl-project-prod), [Scheduler](https://console.cloud.google.com/cloudscheduler?project=nfl-project-prod), [Logs](https://console.cloud.google.com/logs/query?project=nfl-project-prod), [data bucket](https://console.cloud.google.com/storage/browser/nfl-project-prod-data?project=nfl-project-prod), [site bucket](https://console.cloud.google.com/storage/browser/nfl-project-prod-site?project=nfl-project-prod), [Artifact Registry](https://console.cloud.google.com/artifacts?project=nfl-project-prod), [Secret Manager](https://console.cloud.google.com/security/secret-manager?project=nfl-project-prod), [Alerts](https://console.cloud.google.com/monitoring/alerting?project=nfl-project-prod), [Billing](https://console.cloud.google.com/billing?project=nfl-project-prod).
- Firebase: [Hosting](https://console.firebase.google.com/project/nfl-project-prod/hosting).
- Odds API: `uv run nfl odds status` (credits used); account at <https://the-odds-api.com/>.
- Narrative host (the VM `home-host` since 2026-12-02, `ssh ops@home-host` over Tailscale; the desktop's WSL before): `docs/desktop-narrative-setup.md`; systemd user timer `nfl-narrative.timer` (`journalctl --user -u nfl-narrative`), the Windows task `nfl-narrative` (local model) disabled; logs in `data/raw/narrative_claude/passes/` (formerly `data/raw/narrative_local/passes/` on the desktop.

## Workstreams

Live view, with the areas each chat has claimed: `.notes/hub/tracks/` (uncommitted, shared by every worktree), shown by the project hub at <http://localhost:8765/nfl-project/>. This table is the durable version: one row per track, updated when a track starts, opens a PR and finishes.

| Track | Branch | Worktree | Goal | Status (date) | PR |
|---|---|---|---|---|---|
| dark-mode | `dark-mode` | `~/.t3-fork/worktrees/nfl-project/dark-mode-97c07b8ca21e0993` | Softer dark mode (Austin, 2026-12-08): the dark theme reads as too dark; lift and separate the surfaces, ease the text contrast, make muted text, borders and chart marks readable, recheck team colors; light mode unchanged. One PR | started 2026-12-08 | none yet |
| guide | removed | removed | The project's first Guide (Austin, 2026-12-08): `docs/guide/`, pages that explain the project to a person, shown by the hub's Guide tab in place of Architecture (hub #18). Docs only | merged 2026-12-08 (#80): index plus eight pages (data, news, team health, a prediction, new ideas, scoring, the retro, the schedule), each with a diagram and a real Week 13 example; live in the hub's Guide tab; worktree and branch removed, track archived | #80 |
| retro-round-2 | `retro-round-2` | `~/.t3-fork/worktrees/nfl-project/retro-round-2-aef9e85b23bba8f1` | Retro round 2 (Austin, 2026-12-07): a story of the game on top for readers who did not watch, deserved-to-win made clear with the swing plays folded in, drives with plays on hover and clear turnovers and defensive scores, more phase stats, efficiency as one two-team view; then player stats (box score, standouts against a player's own baseline) on the retro, the recap and elsewhere. Two large PRs | PR 1 merged and live 2026-12-08 (#77): retro schema 9, `nfl-retro` run by hand after the image built, every 2026 retro and recap rebuilt, live contract check passes. PR 2 (player stats) next on branch `retro-players`, same worktree | #77, #79 |
| narrative-vm | `narrative-vm` | `~/.t3-fork/worktrees/nfl-project/narrative-vm-79d0f4b45a748050` | The narrative timer moves from the retiring desktop to one small GCP VM in its own project (ADR 0035; Austin's migration plan of 2026-12-01): its four grants here (`infra/narrative_host.tf`, off until `narrative_host_sa` is set), host scripts that run on plain Linux, `NARRATIVE_PARALLEL`, the login warning that never emailed, docs and a switch-over checklist | merged 2026-12-02 (#73): the login-expiry alert is live; passes log their memory peak. Decided 2026-12-02 (Austin): browser login only, 4 GB first then measured down, the VM's Terraform in a private shared-host repo (Austin creates the VM in another thread). VM created 2026-12-02 (`home-host`, e2-medium, project `home-host-56adba`, Terraform in the private `home-host` repo); `narrative_host_sa` set (the four grants). Switched 2026-12-02 evening: Claude login on the VM, `--test-game`, `--enable`, first VM pass 14 games in 20 min (memory peak 931 MB at 3 games at once; Saturday 12-05's 1257 MB, no swap); the desktop ran no pass since. Setup fixes #75, #76. Status and repeat timers off on the VM (optional, as on the desktop). Left: the VM's sizing (2 GB about 2026-12-21, a 1 GB trial in January), carried by this track | #73, #74, #75, #76 |
| your-approach | removed | removed | Model round 3: Build comes back (M16.2), a custom weighting saved in the browser appears as "You" wherever approaches are compared and can be the reader's default line; scored in the browser from group composites in the site data, never in the public record; `diy.py` brought in line with registry v7 and the neutral-site rule | merged 2026-11-21 (#70); live data rebuilt by CI (`custom.key` 8-2025-fc0043e0, `custom_2026.json`), checked on the live site 2026-12-01; worktree and branch removed, track archived | #70 |
| approaches-3 | removed | removed | Model round 3 (plan `model-round-3`): an audit of the approach machinery and the gap to the market; one Student (`student_v2` folded in), the 27 unstored registry members fixed or dropped, ledger candidates, player value and matchup edges through the gates into registry v7, persona weights re-argued (PR 1); then a capped news adjustment with a football-only twin, rating repeatability, countable facts and a late-status pass (PR 2). Goes public mid-season when it beats today's Student (Austin, 2026-11-20) | PR 1 merged and live 2026-11-20 (#69); PR 2 merged and live 2026-11-20 (#71), cut over the same night (refit, backfill with `student.core`, upload, site, dry-run lock); worktree and branches removed, track archived. Desktop: `desktop-setup.sh --enable-repeat` and `--enable-status` are Austin's to switch on | #69, #71 |
| betting-guide | removed | removed | Model round 3: a study on our own history (return by price, by model-market gap, singles vs parlays, stake sizing, spreads and totals), research on established betting practice and on what is available in Texas (Underdog, Kalshi, Polymarket US), and a guide page: weekly "worth a look" card, stake from a typed bankroll, theory cards, a private log of Austin's real bets. Manual bets only; nothing is placed or automated | merged and live 2026-11-21 (#68, ADR 0033, M29): study rerun on the wave-3 Student; the weekly card (five ranked targets the Student backs, stay-aways, a visual slate) unlisted at `/betting`, the math a public tab of How it works; the next `nfl site` writes both betting files; worktree and branch removed, track archived. Weekly page made public with a "Bets" nav link 2026-12-01 (#72) | #68, #72 |
| hub-cleanup | removed | removed | the hub's records in its new format (Austin, 2026-11-19): plan summaries, short titles and status words; open decisions checked against what was built and closed where the code or a measurement already answered them (D2, D3, D11, D12) | merged 2026-11-19 (#67); worktree and branch removed, track archived | #67 |
| narrative-claude | removed | removed | narrative research on headless Claude Code on Austin's Max login on the desktop (ADR 0030, M6.8): producer `claude_max`, code checks (opened URLs, page dates, rosters, standings, line), systemd timer, setup script; the earlier LLM ideas re-judged (D35-D38) | merged 2026-11-18 (#66); Austin switched the desktop the same evening, catch-up pass stored all 13 Week 11 games; worktree and branch removed, track archived | #66 |
| game-nav | removed | removed | previous / next game on the game page, same week, keeps the tab (Austin, 2026-11-17) | merged 2026-11-17 (#64); worktree and branch removed, track archived | #64 |
| bracket-fix | removed | removed | the League bracket's projected field: one winner per division in seeds 1-4, wild cards by playoff chance (Austin's NYG and DAL report) | merged 2026-11-15 (#59); worktree and branch removed, track archived | #59 |
| site-checks | `site-checks`, `retro-market-lock` | removed | Site round (plan `site-round-2026-11-15`): walk the live site, number audit and cross-page checks (report `site-checks-2026-11-15`), then fixes: similar seasons on the team page, recap ranking, records from the standings, bracket labels, backlog items; retros grade the market at the lock | #60 merged 2026-11-16; #62 merged 2026-11-16 (retro schema 7), `nfl-retro` run by hand on 28fed3b: 149 retros on schema 7, audit clean of recap and retro flags. Sharp neutral-site fix deferred to the offseason refit (Austin; `tasks.md`). Worktree and branches removed, track archived | #60, #62 |
| picks | removed | removed | M26 (ADR 0029): your own picks on the slate (browser-only), then the playoff what-if as a mode of the Playoff odds tab, fed by the same picks (plan `m26-playoff-whatif`) | M26.1 merged 2026-11-12 (#53); M26.2-M26.4 merged 2026-11-13 (#54: played results and ratings in `league.json`, the simulation in TypeScript, the What if mode, the face-off bracket as the Playoff odds default, market by default); worktrees and branches removed; the main CI run reran `nfl-site`. M26.5 site walk dropped 2026-11-13 (Austin); track closed | #53, #54 |
| status-check-resolved | `status-check-resolved` | removed | `nfl status` shows a failed `nfl-narrative-check` as resolved once a later desktop pass in the same window logs done (the Sat 2026-11-07 failure stayed red for days) | merged 2026-11-11; worktree and branch removed, track archived | #45 |
| status-feed | `status-feed`, `status-desktop-ids` | removed | Hub v2 track N1 (plan in `~/dev/t3code/.notes/hub/plans/hub-v2.md`, Contract B): `nfl status --json` reports the last run of every cloud job, the desktop passes, site freshness, the last lock commit and Odds API credits for the hub's Status tab; `hub.toml` gains `[[status.source]]` | merged 2026-11-11. Follow-up PR: the two desktop rows of the schedule table start with their ids (`desktop-narrative-wed`, `-sat`) so the hub's This week strip ticks them (merged 2026-11-11). Worktree and branches removed, track archived. The hub's Status page (thread "Hub: Status") consumes it | #43, #44 |
| league | `league-teams`, `league-playoffs`, `league-context` | removed | M14 league page in three phases (ADR 0019): Teams tab with scatter charts and the `feature_bands` fix; standings, simulated playoff odds, leverage, slate stakes line; similar seasons, compare, ranks | merged 2026-11-06, all three phases live and checked in production. The first real snapshot lands with Saturday's lock: check the job log for `SNAPSHOT NOT SAVED` | #20, #23, #24 |
| pop | `retro-wp`, `retro-drives`, `retro-story` | removed | M15 (ADR 0020): win-probability chart with turning points, motion tokens and kit motion, skeletons, touch tips; drives; pinned result | merged 2026-11-05, all three phases live; `nfl-retro` run by hand on d969ab3, retros on schema 6 (7 from 2026-11-16); worktree and branches removed. M15.10 route crossfades optional, not built | #19, #21, #22 |
| ui | `ui-copy`, now `ui-next` (idle) | `~/dev/nfl-project-ui` | M21 copy pass: shorter ledes, explanations behind hover and fine print, parallel sentences as tables, team codes in sentences (ADR 0017 amendment); earlier: site walk fixes and the approach-free Preview (#30), Coaches and Build hidden (#25), M13 (#18), round 2 | merged 2026-11-09 (#31); worktree kept for the next UI round | #31 |
| game-page | `game-page-round`, `game-page-health` (both merged, deleted) | removed | Austin's game-page comments of 2026-11-15 (plan `site-round-2026-11-15`) plus five site-checks findings: PR 1 fixes (who steps in for an injured starter, folded injury reports on The line, matchup numbers and the edge rule, labels, header QB, spread labels, lock time); PR 2 Health and News tabs (room-against-room board, cleaner report) | finished: PR 1 merged 2026-11-16 (#61), PR 2 merged 2026-11-16 (#63); branches and worktree removed | #61, #63 |
| retro-deserved | removed | removed | Deserved-to-win meter replacing the retro's "played like": efficiency, scoring chances and giveaways in points (picks shrunk toward the league rate, turnovers priced at their EPA cost), garbage time at a quarter weight, at the top of the retro; Efficiency weighs garbage time the same way and gains third-down share (Austin, 2026-11-17/18; ADR 0016 amendment) | merged 2026-11-17 (#65); `nfl-retro` run by hand after the merge (expectations v3, retro schema 8); worktree and branch removed, track archived | #65 |
| players | merged on `main` (track closed 2026-11-14) | `~/dev/nfl-project-players` | M24.0 sources, M24.1 status-to-play rates, M24.2 value model, M24.4 scored claims, M24.5 pages, M24.6 docs (ADR 0027) | M24.0/M24.1 merged 2026-11-09 (#33), M24.2 2026-11-10 (#34), M24.4 2026-11-12 (#40), M24.5 2026-11-12 (#49); M24.6 merged 2026-11-12 (#50): docs as built, How it works section, site-walk fixes (team panel from the report, starters moved off the chart). First claims come from Friday 2026-11-13's daily pass. M24.7 team health (Austin, 2026-11-13): PR 1 data merged 2026-11-13 (#55); PR 2 team page Health tab merged 2026-11-13 (#56); round 3 (`.notes/hub/plans/team-health-round-3.md`): PR A key players, spot weights, the field view on the team page and the offense-vs-defense matchup on the game's Injuries tab merged 2026-11-13 (#57); PR B position-room grades (full strength and now, players graded on their own snaps) merged 2026-11-14 (#58). Track closed 2026-11-14; M24.3 parked until the M23 ledger (handed to the master) | #33, #34, #40, #49, #50, #55, #56, #57, #58 |
| market | `market-swings` | removed | M20: line history, daily pass, previews, what-ifs, strong calls, weather, the total | merged 2026-11-08, worktree and branches removed. Check the first daily pass and the next lock (strong calls, `student_total` in the lock file). Follow-ups: prediction-market prices (waiting on Austin's legal check), strong calls checked against the books' range | #29 |
| data | `data-catalog`, `data-writes`, `calibration`, `candidates`, `matchups-*` | `~/dev/nfl-project-data` | M25 done 2026-11-12 (Austin): #41, #42, #46, #47, #48, #51, #52 merged (split model, upset conditions, splits in the ledger, matchup engine, face-off and habits, both teams' edge cards, the Preview hub, market leans kept in the data only). M25.7 dropped and M25.8-M25.12 parked, plans kept in tasks.md; worktree removed. No lock code | M23.0-M23.3 live 2026-11-09 (#35, #37); `student_v2` live record starts Week 10 | #35, #37 |
| model-wave2 | `model-wave2`, `qb-charted-starter` | removed | `.notes/ui-round2.md` §6: line-move cap, scheme groups zeroed, pressure rate into Defense, special-teams group, ensemble demoted (the QB fix ships ahead on its own branch); one `model_version`, live before the first public lock | merged and cut over 2026-11-04; worktree kept until the first lock passes (rollback backup) | #12 |
| project-state | `project-state` | removed | this hub, the board, the maintenance checklist, hooks and CI guard | merged 2026-11-04, hooks registered in `.claude/settings.json` | #7 |
| hub | `hub-setup`, `hub-next` | removed | the project hub (`~/dev/hub`, its own repo): `hub.toml`, `.notes/hub/` replaces `.notes/board.md` as the live layer, the session hook injects the thread's own track file and the hub rules, `state_check` reads track files | merged 2026-11-10; worktree and branches removed, track archived. Further hub and T3 fork work belongs to `~/dev/hub` and `~/dev/t3code` (the `dev` master thread) | #39 |
| harness | `harness-concise` | removed | shorter session-start digest (~37 KB to ~5 KB) and Writing for Austin rules in CLAUDE.md | merged 2026-11-09, worktree and branch removed | #38 |
| hooks | `hooks-dev-folder`, `hooks-log` | removed | the state hooks at the `~/dev` level, executable bit, run log | merged 2026-11-04; hooks verified firing on resume | #8, #9 |
| narrative-sources | `narrative-sources` | removed | fix the 2026-11-04 pass failures: feeds and Tavily before search, resumable passes, failure detail, reset instead of pull | merged 2026-11-05, image `c12c6a5`; worktree and branch removed; first desktop pass on it finished 2026-11-05 06:32Z with 15 of 15 games | #15 |
| narrative | `narrative-m6.2u`, `desktop-task-fix`, `locks-live` | removed | desktop narrative schedule, the desktop task fixes, locks live | merged 2026-11-04; worktrees and branches removed; task registered on the desktop, first pass 2026-11-04 18:00 ET | #1, #5, #6 |

## Milestones

| Milestone | Status |
|---|---|
| M0–M3 hygiene, feature store, approaches, odds + ledger | done 2026-10-27 |
| M4 first public lock (`nfl lock`, refresh, runbook) | built 2026-10-27; first live cloud lock Thu 2026-11-05 |
| M5 Streamlit pages, hypotheses, DIY, coaches | done 2026-10-28 (local explorer only) |
| M6 LLM layer | M6.1, M6.1b, M6.2L (v1–v5), M6.2e, M6.2u done by 2026-11-03; desktop task registered 2026-11-04; **next: M6.3 previews + faithfulness, M6.4 evals, M6.5 Narrative approach in shadow**. After Week 9's passes: recompose the 9B-only matchup on the same facts to compare with v5; parked: M6.6 follow-up searches, M6.7 hosted agent (D3) |
| M7 hosting (container, Terraform, buckets, cloud locks, React site) | done 2026-10-29; locks live from Week 9 |
| M8 observability | alerts done; uptime check on `meta.json` and a data-freshness alert still open |
| M9 game retrospective (ADR 0016) | done 2026-11-02 |
| M10 site v2, one answer first (ADR 0017) | done 2026-11-04 (PR #4) |
| M11 model wave 2 (ADR 0018) | done 2026-11-04 (PR #12), live before the first public lock |
| M13 site walk fixes (review §10) | done 2026-11-05 (PR #18), live; retros on schema 5 |
| M14 league page (ADR 0019) | done 2026-11-06 (#20, #23, #24), live; odds history starts with Tuesday's refresh |
| M15 retro win probability, motion, drives, story (ADR 0020) | done 2026-11-05 (#19, #21, #22), live; retros on schema 6; M15.10 route crossfades optional, not built |
| M16 Coaches and Build back on the site | Coaches picked up 2026-11-06 as M17 (ADR 0021): staff table, study and team data files merged (#26), 2026 verified; team page next (M18); Coaches still hidden. Build: back and live with M30 (#70, M16.2 closed into it) |
| M18 Team page | done 2026-11-07 (#27, ADR 0022): `/team` in the nav, staff with sources, coach profiles, tendencies vs the caller's confirmed past |
| M19 site name and custom domain | parked 2026-11-07: researched, waiting on Austin's calls (domain, display name, repo rename). Plan: `.notes/plans/rename-and-domain.md` |
| M20 spreads and totals, market movement, swing factors, strong calls | live 2026-11-08 (#29, ADR 0024): movement, where the books disagree, previews, what-ifs, strong calls, spread beside the pick, weather, the total |
| M21 copy pass | live 2026-11-09 (#31): web only; pipeline sentences (M21.8) wait on Austin (D30) |
| M22 data catalog and safe writes | phases 0-2 live 2026-11-08 (#32, ADR 0025): fixtures collapsed in diffs, `nfl sql` over every table, safe writes and a job lock; M22.3 SQL models moved to M23.3 |
| M23 second-level features | planned 2026-11-08 (ADR 0026): calibration study first (the Student carries a home shift from pooling 2002+: favorites at 0.55-0.75 win 3-5 points less than it says), a candidates ledger that keeps every tested feature on the History page, EPA without turnovers / takeaways / fumble luck into the existing groups via a shadow `student_v2`, `DecompBar` and `ReliabilityBadge`, the context splits; player-level data is another chat's flight |
| M24 Player value and scored impact claims | M24.0–M24.2 live (#33, #34); M24.4 scored claims live 2026-11-12 (#40); M24.5 pages live 2026-11-12 (#49); M24.6 docs and site-walk fixes live 2026-11-12 (#50); M24.7 team health in progress; screening (M24.3) waits on M23 phase 0 |
| M25 Matchups and paths to an upset | planned 2026-11-09 (ADR 0028): situation splits as a SQL model and a matchup engine (edges in points, shrunk toward the league effect, badged), paths to an upset as conditions and plausibility (pre-game rates predict a game's turnover margin with r 0.00, so never a probability), market leans from the ledger, a Matchups tab, `UpsetPaths` and `MatchupGrid`; phases 0-2 are site work in season, phase 3 (a `matchup` approach beside the Student) is offseason and gated; **done 2026-11-12** (Austin): M25.0-M25.6 merged (#41, #42, #46, #47, #48, #51, #52; the lean stays in the data, not on a page). M25.7 dropped (situation gaps shrink to the league: within 0.01 EPA/play on 13 of 17 splits in 2026) and M25.8-M25.12 parked; plans kept in tasks.md to revisit |
| M26 Your picks and the playoff what-if | live 2026-11-13 (ADR 0029): picks on the slate and game pages (#53), the playoff what-if and projected bracket on the League page (#54); finished (M26.5 site walk dropped); accounts and leaderboard later |
| M31 Retro round 2 (ADR 0016 amendment 2026-12-08) | PR 1 live 2026-12-08 (#77): the story of the game, deserved-to-win that adds up, drives with their plays, 13 phase rows, efficiency as three bars from the league average; PR 2 player stats next |
| M30 Your own approach (ADR 0034) | Live 2026-11-21 (#70): Build back on registry v8 with save, the held-out check and group contents; "You" on the slate, game, tracker, recap and Season view, optionally the reader's default line; scored in the browser from `composites` in the site data and `custom_<season>.json`, exact parity with the engine; takes the same capped news points as every line (ADR 0032); never locked, graded or in the ledger |
| M27 Model wave 3 (ADR 0031, 0032) | live 2026-11-20: one Student (Student v2 folded in), neutral sites level, registry v8, the net matchup edge in Offense, the ledger's shadow gate (#69); news as one capped adjustment with a `student.core` twin, schema v3 countable facts, the repeat check and an optional status pass (#71). Student 2016+ 0.6286 → 0.6270 |
| M29 Betting guide (ADR 0033) | live 2026-11-21 (#68): study (`nfl betting study`), the weekly card (targets: the week's five best sides the Student backs, ranked by history; stay away: −120 to −185, +185 or longer, 6+ point disagreements) and its record; the math a public tab of How it works, the weekly page and bet log at `/betting`, public and in the nav as "Bets" since 2026-11-29 |
| Feature wave (M1.13 FTN extras and matchup interactions, Matchup approach) | parked for the offseason |

## Open decisions

| Id | Question | Options | Waiting on | Raised |
|---|---|---|---|---|
| D1 | Automate the site number audit? `.notes/audit_site.py` (uncommitted) checks every number on the live site; it was last run by hand for the site checks of 2026-11-15 | (a) a step after `nfl publish` that fails the job; (b) a CI check against the public bucket; (c) leave it manual | Austin's call; a chat can build (a) in a day | 2026-11-03 |
| D2 | Tendencies on the league band too (`RangeRow` over `tendencies.parquet`), the follow-up ADR 0017 left out? | (a) next UI round; (b) not worth it | **decided 2026-11-07: built another way.** The team page shows every tendency on the league's scale (`TendencyRow`, ADR 0022 revision, M18 #27) | 2026-11-03 |
| D3 | How should narrative research get smarter? Plans in `docs/tasks.md` (M6.6, M6.7) | follow-up searches / hosted agent | **dropped 2026-11-18: superseded by Claude Code on the Max login (ADR 0030, M6.8, #66), which replaces both** | 2026-11-05 |
| D35 | Narrative on Claude: which login runs the job (plan `narrative-claude`, decision 1) | **decided 2026-11-19: (a) the Max login via `claude -p`, as job-search (ADR 0030)** | Austin | 2026-11-18 |
| D36 | When the Claude login is out or the usage limit is hit (decision 2) | **decided 2026-11-19: (a) fail and email, as today; no fallback to the local model** | Austin | 2026-11-18 |
| D37 | When the Claude producer reaches the public lines (decision 3; narrative ratings feed every line) | **decided 2026-11-19: switch for Week 11, with a catch-up pass for every remaining game as soon as the desktop is set up, published even though it's off schedule** | Austin | 2026-11-18 |
| D38 | What the narrative-claude track builds after the switch (decision 4) | **decided 2026-11-19: the switch only; the new additions (previews, evals, league note) are evaluated afterwards** | Austin | 2026-11-18 |
| D34 | A better knowledge-base tool for cross-chat tracking than `.notes/board.md`? (was listed as a second D3) | **decided 2026-11-10: the project hub (`~/dev/hub`, `.notes/hub/`), `.notes/project-hub-plan.md` in `~/dev`** | Austin | 2026-11-04 |
| D10 | Betting integration (§5): which venue is lawful where Austin lives; then read-only prices only, or execution with a fixed small stake? | legal check first; read-only / execute | **dropped 2026-11-11 (Austin)**: researched (Odds API `us_ex` carries Kalshi and Polymarket US prices; Kalshi's own API bans sharing its data; every line loses money in the backtest), not building | 2026-11-05 |
| D11 | GPU for the desktop (§6): a 24 GB card to run 27–32B models, or stay on the 1070 with prompts and evals only? | buy / stay | **dropped 2026-11-18: moot once narrative research moved to Claude Code (ADR 0030, #66); the desktop model is no longer the producer (journal 2026-11-18)** | 2026-11-05 |
| D12 | Learned Student (§3.1): a fifth line in shadow (recommended) or a replacement for the Student? | shadow / replace | **dropped 2026-11-05: measured first. A boosted model lost to the Student by 0.0033 log loss (15 of 22 seasons) and "Student plus trees" tied, so no learned line (journal 2026-11-05; ADR 0026 lists it out of scope)** | 2026-11-05 |
| D13 | Player-level data (§2.2) | **decided 2026-11-08: scored impact (ADR 0027, M24); context-only until a shadow line earns it; props parked; QB, WR/TE, RB, OL, EDGE, CB/S in v1** | Austin | 2026-11-08 |
| D14 | Backup lock run? A second run 30 minutes after each lock that acts only if the first didn't, so a badly timed merge fixes itself | (a) build it, about an hour, plus an "already locked?" check; (b) leave reruns manual | Austin; public locks have run since 2026-11-05 | 2026-11-04 |
| D15 | Coaches refinement (ADR 0021): where the per-team view lives | **decided 2026-11-06: a team page `/team/:code`, linked from game previews and wherever a team is named** | Austin | 2026-11-06 |
| D16 | Staff verification depth | **decided 2026-11-06: 2016–2026 (where scheme data exists), full bar 2022+, light bar before; five research agents launched 2026-11-06** | Austin | 2026-11-06 |
| D17 | Team page (ADR 0022): nav and slate cards | **decided 2026-11-06: in the top nav as Teams, with `/team` listing all 32; no links on slate cards, links on the game page** | Austin | 2026-11-06 |
| D18 | Daily odds snapshots (ADR 0024): add Wed, Fri, Sat 20:05, about 33 credits a week? | **decided 2026-11-07: yes** | Austin | 2026-11-07 |
| D19 | A totals line (ADR 0024): scored from its first lock in its own block, labelled context, or unscored? | **decided 2026-11-07: scored, as context and for fun; never the headline** | Austin | 2026-11-07 |
| D20 | A daily preview score of upcoming games between locks, labelled and never graded? | **decided 2026-11-07: yes, with the label** | Austin | 2026-11-07 |
| D21 | Explanations of disagreements: templates now, LLM later? | **decided 2026-11-07: no LLM in this flight** | Austin | 2026-11-07 |
| D22 | Second-level features (ADR 0026): fix the Student's calibration before judging any feature against it? | **decided 2026-11-08: yes, M23.0 first** | Austin | 2026-11-08 |
| D23 | When a recalibrated or extended Student beats the public one in shadow: swap mid-season (a second `model_version` in the public record from that week) or at the offseason refit? | **decided 2026-11-08: neither for now. The new line is its own approach (`student_v2`), shown beside the Student; the Student stays the headline; superseded 2026-11-20 (Austin, model round 3): one Student, swapped mid-season when it beats today's in the backtest (ADR 0031)** | Austin | 2026-11-08 |
| D24 | New features join the existing groups, or a new "luck" group? | **decided 2026-11-08: existing groups** | Austin | 2026-11-08 |
| D25 | Keep failed candidates visible (ledger + History page "Tested, not used") and build `DecompBar` + `ReliabilityBadge`? | **decided 2026-11-08: yes to both; player-level data stays in its own chat** | Austin | 2026-11-08 |
| D26 | Paths to an upset: the lead of M25, or one part of it beside the split library and the matchup engine? | **decided 2026-11-09: one part of it** | Austin | 2026-11-09 |
| D27 | Coverage and personnel splits in season: last season's numbers labeled "2025", or out until the 2026 participation file lands? | **decided 2026-11-09: out until February** | Austin | 2026-11-09 |
| D28 | Matchup edges into the Student, or only a separate `matchup` approach beside it? | **decided 2026-11-09: separate approach only; the Student never carries them; superseded 2026-11-20 (round 3 decision 2, recommendation (a)): the net edge passed every ledger gate and joined Offense (ADR 0031)** | Austin | 2026-11-09 |
| D29 | Paths as conditions and plausibility (never a probability; the headline chance doesn't move) and a per-game market lean from the ledger's `use` candidates, shown as context with a live record? | **decided by default 2026-11-09 (ADR 0028), Austin to object** | Austin | 2026-11-09 |
| D30 | M21.8: shorter pipeline sentences (needs a measured `SCHEMA_VERSION` rebuild), and the phone injury-table overflow as its own small PR? | do both / sentences only / leave | **dropped 2026-11-09 (Austin)** | 2026-11-08 |
| D31 | A weekly league-wide note from the desktop model (firings, benchings, major injuries, headlines) on This Week, also feeding the staff table (M17.4; `.notes/project-review-2026-11.md`, `coaches-refinement.md` §7)? Austin: "id like to maybe look into that soon" | plan it / later | **dropped 2026-11-09 (Austin)** | 2026-11-06 |
| D32 | Desktop pass hardening: lock push retries, "wake the computer to run this task" (`WakeToRun`), a pre-flight memory and restarting-container warning in `scripts/desktop-narrative.sh` | build / drop each | **dropped 2026-11-09 (Austin)** | 2026-11-07 |
| D33 | Start M24.4 now (M24.3 waits on the M23 ledger)? | go / wait for #34 to merge | **decided 2026-11-10: after #34 merges (Austin)** | 2026-11-09 |

**Recently closed** (kept two weeks; the ADR or journal entry holds the record):

- D9 League page tiebreaks: the real procedure through strength of schedule, then a seeded coin flip (Austin, 2026-11-05, ADR 0019). A scratch engine reproduced 48 of 48 conference-seasons' seeds, so it is M, not L.
- D4 Preview bars are scaled by the Global fit (Austin, 2026-11-04).
- D5 The Student stays as the data-only public line; the ensemble is demoted to a diagnostic like Global and leaves the site, README and tiles (Austin, 2026-11-04). Its lock rows keep being written until wave 2 drops it.
- D6 Model wave 2 scoped (Austin, 2026-11-04; `.notes/ui-round2.md` §6): quarterback-group fix, line move winsorized and given to the Student and Analyst, coaching and both scheme groups zeroed in every line, special teams promoted to its own group, ensemble stops locking. One `model_version` at the Week 10 Thursday lock.
- D7 folded into D6.
- D8 Retro names: "Swing plays" and "Pure luck" (Austin, 2026-11-04).

- Who locks Week 9: the cloud (`locks_paused = false`, PR #6, merged 2026-11-04), without the planned shadow week, to find the problems on the first live weekend. The laptop is the fallback.
- Narrative timing: two passes, Wednesday evening for every game and Saturday morning for the Sunday and Monday games; the newer record supersedes with no reconciliation code (journal 2026-11-03).
- Narrative models: `qwen3.5:9b` plus `qwen3:14b` for the matchup job, thinking off; gemma4 and gpt-oss dropped (journal 2026-11-03).
- Site layout: tabs plus a summary strip, thin team-color accent, matchup cards, retro as the default tab (ADR 0017, 2026-11-03).
- Branch and worktree cleanup after a merge happens without asking (CLAUDE.md, 2026-11-04).
- The live coordination layer stays uncommitted in `.notes/` (journal 2026-11-04); since 2026-11-10 it is `.notes/hub/` (one track file per thread), shown by the project hub.
- Docs maintenance is automatic at boundaries, not a weekly audit (journal 2026-11-04).

## Known issues and risks

- **Narrative login warning never emailed** (found 2026-12-01): the pass logged "expires in 1 day" as a WARNING on Wed 2026-11-25, which the alert (ERROR only) ignored, and counted days to `loginExpiresAt`, the login's latest end date; Saturday 2026-11-28's pass failed logged out. Fixed by #73, merged 2026-12-02: the pass warns 8 days ahead and the alert `narrative_login_expiring` (live) emails it; the desktop picks the script up at its next pass.
- **Narrative memory** (measured 2026-12-01): one game's research peaks at 0.86 GB for the pass (the `claude` session about 0.73 GB), so the default three at once can reach about 2.3 GB. A host under 4 GB needs `desktop-setup.sh --parallel 1` (ADR 0035).
- **Week 11 narrative**: the local pass of 2026-11-18 froze the desktop and was stopped after two games (ARI @ KC, IND @ HOU, `local` records at 23:22 and 23:48Z); the Claude catch-up pass stored all 13 games by 02:51Z on 2026-11-19, superseding those two. Watch the first weeks: plan use (`/usage`, about $0.6 a game API-equivalent), the login's expiry email, and the flagged-not-dropped numbers check (ADR 0030).
- **Site checks 2026-11-15** (`.notes/hub/plans/site-checks-2026-11-15.md`): the Sharp's neutral-site home field is fixed in model wave 3 (ADR 0031: home field is zero at neutral sites for every approach), live from the first lock after the PR 1 cutover. The narrative names players on the wrong team (2 of 93 in Week 10; NYG listed WAS's Payne and Kinlaw; Romeo Doubs under DET on 2026-11-12): needs a team check in the research pipeline, its own track after this round.
- **A league build failure is silent** (M14): `site.build` prints and carries on, so the job stays green with no email, and a lost snapshot can't be backfilled. Grep `league.json failed` or `SNAPSHOT NOT SAVED` in the job logs until there is a log-based alert. Snapshots are one read-modify-write file, so a manual run overlapping a scheduled one can lose rows.
- **Baltimore's Week 9 starter is uncertain.** Tyler Huntley missed Wednesday's practice and Joe Fagnano took full reps. The lock uses the depth chart nflverse has at 09:00.
- **First live locks** Thu 2026-11-05 09:00 and Sat 2026-11-07 12:00: watch the executions and the lock commits; the laptop fallback is `uv run nfl lock --slot thu` in the primary checkout. Thursday's is the first push from the cloud: dry runs don't push, so the deploy key's write access is confirmed but the push itself is untested.
- **Desktop passes** 2026-11-05: the pass on #15 stored the 7 missing games (15 of 15 in the bucket, 06:32Z), Tavily served its queries (51 credits used), the 08:30 check passed and the first public lock landed (`c8d8103`, JAX @ BAL). Open: (1) games took 26.5 minutes each, against about 16 for full games on the search-only pass. Feed pages take about 32 seconds each against 21 in Week 8 (n=8, one game), because they yield more facts, which accounts for about 6 of the 10 extra minutes. At that rate Saturday's 14 games end about 13:10 ET, after the 11:30 check, which would email a false failure because uploads come last; the lock doesn't depend on it, and Saturday's fewer queries won't shorten the model time. (2) `push_locks` tries once and the job has no retries, so a GitHub push error fails the lock job; rerun it before kickoff. A docs push failed that way twice on 2026-11-05 (`fatal error in commit_refs_rules`) and passed 28 minutes later. (3) LA @ WAS (14 claims, 2 pages) and NYG @ PHI (4 pages) are thin leftovers from the blocked run; Saturday's pass replaces them. 2026-11-07: the Saturday pass started at 11:22 ET and stalled before loading a model, because the desktop was out of memory: two unrelated Docker containers had been restart-looping for 9 days after a file they load was moved. The 11:30 check failed (14 games, correctly); Austin restarted the pass at 12:34 ET; it finished at 16:02 ET with 14 of 14 records (about 15 minutes a game) and the site rebuilt at 16:08. The Saturday lock landed on time (`d4980f7`).
- Game page, from the League site walk (`.notes/site-walk/2026-11-05-4/report.md`): "JAX, 48th pct" is the size of the edge among matchups, and reads as a contradiction beside a rank-3 offense; a scheme label loses its closing parenthesis; Details rows print equal rounded values with dots far apart. Small; the pop track owns those files.
- The learned-Student experiment (2026-11-05, `.notes/plans/learned-student.md`): a GBM on the same matrix loses to the Student by 0.0033; "Student + trees" ties. Not building it now. Also found: `.data-prod` in the UI worktree is stale (features from Oct 28); `schema.py` defines a `shadow` flag no code reads.
- Follow-up to wave 2: the retro's kicking luck should read against the kicker's own season rate (`src/nfl/retro/game.py`, after the UI retro PR).
- A correction to an earlier game doesn't mark later retros stale (accepted 2026-11-03; the daily job only rehashes each game's own inputs).
- NO @ NYG Week 6: the books' spread and moneyline disagree on the favorite at a coin flip. Real market data, not a bug.
- The GCP free trial ends about late January 2027: upgrade the billing account before then (`docs/hosting.md` §3.1).
- M8 leftovers: no uptime check on `meta.json`, no data-freshness alert; bucket object versioning is off (review §7).
- Coach profiles go stale when a coach moves or a new one arrives; the research has to be rerun by hand (2026-11-07).
- Wednesday 2026-11-11 desktop pass tests whether Saturday's speed-up (about 15 min a game against 26.5) came from removing stale Docker containers rather than from feed pages.
- README scorecard CIs change between `nfl readme` runs: on 2026-11-03 only the bootstrap CI digits moved (point estimates and counts identical), although `grade.py` seeds its RNG. Cause unverified; that run's README change was discarded.
- `tests/test_ui.py` fails on the Streamlit Build page (`diy`): `KeyError: 'special_teams'` in `src/nfl/ui/pages/diy.py` `donut` (line 133), since wave 2 made special teams a group the page's heading map lacks. Local data only, so CI stays green. Build is hidden from the live site (M16); fix when Build comes back (Austin, 2026-11-11).
- gcsfuse logs ERROR `BufferedWriteHandler.OutOfOrderError` on curated parquet writes in cloud jobs (seen in dry run `nfl-lock-thu-5mqhw`, 2026-11-04). The job succeeded; the effect on the written files wasn't checked.

## Docs map

Current docs, what each is for, and when it was last verified against the code or the console (`scripts/state_check.py` warns when a doc changed after its verified date or the date is older than 30 days).

| Doc | Read it when | Verified |
|---|---|---|
| [architecture.md](architecture.md) | changing components, the data model, flows or point-in-time rules | 2026-11-20 |
| [adr/](adr/) | before re-opening a decision; ADR 0036 is the newest (player stats on the site; 0030 narrative on Claude Code, 0031 model wave 3, 0032 the news adjustment, 0033 the betting guide, 0034 your own approach, 0035 the narrative host on a cloud VM) | 2026-12-01 |
| [tasks.md](tasks.md) | picking up planned work; progress lives in the journal and here, not in its frozen table | 2026-11-20 |
| [journal.md](journal.md) | understanding why something is the way it is | 2026-12-02 |
| [hosting.md](hosting.md) | touching `infra/`, the buckets, deploys or the narrative host's upload path and grants (the VM itself lives in the private shared-host repo) | 2026-12-07 |
| [runbook.md](runbook.md) | operating the week by hand, rerunning a job, the narrative host and moving it | 2026-12-07 |
| [site.md](site.md) | working in `web/`: pages, the design language, the kit, deploy | 2026-12-08 |
| [state-maintenance.md](state-maintenance.md) | updating this file, the journal or your hub track file (every chat, at track boundaries) | 2026-11-10 |
| [desktop-narrative-setup.md](desktop-narrative-setup.md) | setting up or fixing the narrative timer on Claude Code, on the desktop or the cloud VM (ADR 0030, 0035): steps, NEED fixes, emails | 2026-12-02 |
| [desktop-llm-setup.md](desktop-llm-setup.md) | the desktop's models, Ollama, SearXNG, Tailscale | 2026-11-05 |
| [local-llm-narrative.md](local-llm-narrative.md) | what the local model can and can't do; prompt and model experiments | 2026-11-05 |
| [feature-groups.md](feature-groups.md) | adding a feature to a group or a group to a persona (registry v7, ADR 0031) | 2026-11-20 |
| [guide/](guide/) | explaining the project to a person (the hub's Guide tab); a track updates its area's page at Close | 2026-12-08 |
| [PROJECT_BRIEF.md](PROJECT_BRIEF.md) | the original scope; historical, ADRs win on conflict | 2026-10-27 |
| `.notes/` (uncommitted) | `hub/` live tracks, plans and briefs (the project hub reads it; `board.md` is retired); `audit_site.py` the production number audit; `backtest-2025.md`, `feature-dictionary.md`, `data-walkthrough.md`, `local-llm-limits.md` reference; `project-state-plan.md` this system's plan; `project-review-2026-11.md` the 2026-11-05 review and next directions (D9–D13); `plans/` one research plan per enhancement (2026-11-05: interaction features, learned Student, boldness view, league page, team scatter, WP chart and motion), each ending in decisions for Austin; `plans/pop-chat-prompt.md` starts the M15 chat; `archive/` notes that were true once | 2026-11-04 |

## Maintenance

- Chats update this file at track boundaries and whenever a decision or finding changes direction; the checklist is [state-maintenance.md](state-maintenance.md). Austin never has to edit it by hand.
- Each hook run appends a line to `~/.claude/nfl-hooks.log` (when it ran, from which cwd). Check it when a session seems to have started without the digest.
- `scripts/state_check.py` runs at session start (`scripts/hooks/session-start.sh`, which also injects a digest: this file's bottom line and open decisions, the hub tracks and the session's own track file, the latest journal headings), before `gh pr create` / `git push` (`scripts/hooks/pr-guard.sh`) and in CI (`docs` job). The hooks are registered in the repo's `.claude/settings.json` only (the `~/dev` copy was removed on 2026-12-08; sessions start in the checkout or a worktree): links, the schedule table, workstream rows vs worktrees and PRs, docs-map dates, the bottom line's age.
- A code PR that changes neither this file nor the journal is blocked by the hook and by CI (label `docs-not-needed` to override).
