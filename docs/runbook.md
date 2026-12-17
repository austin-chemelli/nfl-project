# Weekly runbook

Status: current, verified 2026-12-10 (the model-wave cutover; the narrative host sections 2026-12-07; the rest 2026-11-08). The cloud runs the week (§In the cloud); the hand commands are the fallback.

How to operate the live pipeline by hand when a cloud job can't. Every command runs from the repo root. Times are US Eastern (Daylight Time until Nov 1, 2026, then Standard). The Odds API free tier allows 500 credits a month; `nfl odds status` shows usage, and the code refuses past a soft cap of 400.

## The week

| When (ET) | Command | Why | Credits |
|---|---|---|---|
| Tue ~10:00 | `uv run nfl weekly refresh` then `uv run nfl readme` (refresh rebuilds the site JSON; view with `uv run nfl ui`) | Ingest last week's results, grade, settle paper bets, refresh features and the README scorecard; Tuesday opening line | 3 |
| **Wed 18:00** (narrative host: the desktop, the cloud VM after the move) | `scripts/desktop-narrative.sh` (`nfl-narrative.timer`) | Narrative research for every game of the week on Claude Code, uploaded, site rebuilt (~15 min; ~45 min at one game at a time) | 0 |
| Thu 08:30 | `nfl narrative check` (cloud job) | Emails if Wednesday's pass left a game without a record | 0 |
| **Sat 07:00** (narrative host) | `scripts/desktop-narrative.sh` | Narrative research again for the Sunday and Monday games, after Friday's injury designations (~15 min) | 0 |
| Sat 11:30 | `nfl narrative check` (cloud job) | Emails if Saturday's pass left a game without a record | 0 |
| **Thu 09:00** | `uv run nfl lock --slot thu --commit --push` | Lock Thursday-night games (and any Wed/Fri game) | 3 |
| Thu ~20:05 | `uv run nfl odds snapshot` | Closing line for the Thursday game (closing-line value) | 3 |
| **Sat 12:00** | `uv run nfl lock --slot sat --commit --push` | Lock every Saturday–Monday game, after Friday's injury report | 3 |
| Sun ~09:20 (international weeks) | `uv run nfl odds snapshot` | Closing line for the London/Germany game | 3 |
| Sun ~12:50, ~16:00, ~20:10; Mon ~20:05 | `uv run nfl odds snapshot` | Closing lines for each kickoff window | 3 each |

About 24 credits a week, ~105 a month. Closing snapshots only feed closing-line value; skipping one just falls back to nflverse's line for those games.

## What a lock does

`nfl lock --slot thu|sat` (see `src/nfl/lock.py`):
1. Ingests current-season nflverse data (only changed files are written), takes an odds snapshot, rebuilds curated tables, fetches the kickoff forecast for open-air games (Open-Meteo; skipped with a warning if it fails) and rebuilds every feature family stamped with the current time.
2. Scores the slot's games that haven't kicked off with the frozen fits trained through last season: every approach in both flavors, the global fit, the ensemble, and the market, Elo and naive reference lines.
3. Appends the prediction rows (never edits) and opens paper bets at the lock's odds.
4. Writes `public/predictions/<season>/week_<ww>_<slot>_<lock time>.json` and its `.sha256`. Each game carries the Student's total (`student_total`, ADR 0024); if the total fails, the warning says `total skipped` and the lock goes on without it.
5. With `--commit`, commits only those two files (refuses if anything else is staged). With `--push`, pushes only if every unpushed commit is a lock commit. Lock-only pushes are pre-approved; anything else waits for Austin.
6. After the record: strong calls go to `marts/strong_calls.parquet` and the totals to `marts/totals.parquet` (both append-only; a failure warns and never undoes the lock), then the site rebuilds.

Takes about 30 seconds.

## Rules

- **Never lock late.** A lock refuses games that have kicked off, and there is no backfilling the live record. A missed lock is a missed lock; note it in the journal.
- **Re-running is safe.** A second lock of the same slot appends new rows and a new file; grading uses the last lock before each kickoff. Re-lock if something was wrong (e.g. a QB ruled out after the Thursday lock doesn't matter for Sunday games, which the Saturday lock covers anyway).
- **Push code first.** The lock's push guard refuses while code commits are unpushed. Push them (or ask Austin) before Thursday.
- **No refits mid-season.** Fits are frozen at the start of the season (ADR 0005). Persona edits during the season need a new `model_version` and are announced in the journal.

## Rehearsing

`uv run nfl lock --slot sat --dry-run` does steps 1–2 and writes the artifact under `data/marts/dryrun/` only. Use it for the dry-run week and whenever the code changed since the last lock. `--no-refresh` skips step 1 (fast, uses the data on disk); `--no-odds` skips the snapshot.

## Merging job code

Job code is `src/`, `scripts/`, `pyproject.toml`, `uv.lock` and `Dockerfile`. Merging it rebuilds the image, which takes 3 to 4 minutes, and a lock refuses to run while the image is behind `main` (`check_image_matches` in `scripts/cloud-job.sh`).

- **Merge anytime except the last 10 minutes before a lock** (Thu 09:00, Sat 12:00 ET). Web-only and docs-only changes have no limit.
- **If a lock is refused**, it emails. Wait for the image (`gh run list --workflow ci.yml --limit 1`) and rerun the job. Rerunning is safe, and the only hard deadline is kickoff.
- **Dry-run a risky change**, not every merge: `gcloud run jobs execute nfl-lock-thu --region us-central1 --args="lock,thu,--dry-run,--no-odds" --wait`.
- **A merge with job code also rebuilds the site data** (ADR 0023): CI runs `nfl-site` with the new image, checks the web contract against the live files, then deploys the web. If `contract-live` fails, the old page stays up: read the failing file and field in the job log, then fix the contract or the job.
- **Model changes are the exception.** The lock checks each fit against its config, so a change to approach configs has to ship with its refit and upload, in one go.

## If something breaks

- **nflverse download fails:** rerun; ingest is idempotent. If it's still down, `--no-refresh` locks on the data from the last successful ingest (features are stamped with what was actually known).
- **Odds API fails or is out of credits:** `--no-odds`; the market features then come from the latest snapshot on disk, or nflverse's line.
- **Missing fit artifacts:** `uv run nfl fit` (only between seasons, or after an announced persona change).
- **Push refused:** read the listed commits; push code commits yourself, then `git push` the lock.
- **A job waited for the data lock and failed** ("joblock: ... has held the data lock"): another job was still running after 20 minutes. Check it in the Cloud Run console; if nothing is running, the lock is left from a job killed without its exit trap: `gcloud storage rm gs://nfl-project-prod-data/locks/jobs.lock`, then rerun. A lock expires at its job's Cloud Run timeout plus 5 minutes and is then taken over automatically; the lock jobs never wait more than 20 minutes and then run without it (ADR 0025).

## In the cloud (step 5, from 2026-10-28)

The same commands run as Cloud Run jobs in `nfl-project-prod` (`docs/hosting.md`), on the schedule above, with the data root at `gs://nfl-project-prod-data`. The lock schedules are live from 2026 Week 9 (Thursday 2026-11-05): `nfl-lock-thu` and `nfl-lock-sat` lock, commit and push the artifact with the `nfl-jobs` deploy key. To pause them, set `locks_paused = true` in `infra/prod.auto.tfvars` (a PR; merging applies it).

```
gcloud run jobs list --region us-central1                      # the five jobs
gcloud run jobs execute nfl-lock-thu --region us-central1 --args="lock,thu,--dry-run,--no-odds" --wait
gcloud run jobs executions list --job nfl-weekly-refresh --region us-central1
gcloud logging read 'resource.type="cloud_run_job" AND resource.labels.job_name="nfl-lock-thu"' --limit 50 --freshness 1d
gcloud scheduler jobs list --location us-central1               # ENABLED / PAUSED
gcloud storage rsync -r gs://nfl-project-prod-data ./data       # pull the cloud's data root down (never push); on a root that worktrees share, pull only raw/ and curated/ (a full pull overwrites marts/site, which dev servers read)
```

- **Retrospectives** (ADR 0016) run daily at 07:00 ET (`nfl-retro`), followed by `nfl grade` and `nfl site` so the tracker counts finished live games the next morning (paper bets still settle in Tuesday's refresh). By hand, locally: `uv run nfl retro daily` (fetches nflverse, curates the current season only, builds what is missing or stale) or `uv run nfl retro build [--season S] [--week W] [game_id...] [--force]` on the data already on disk (then `uv run nfl publish --bucket nfl-project-prod-site` to ship). In the cloud: `gcloud run jobs execute nfl-retro --region us-central1 --wait`. If it says the expectations file is missing, `uv run nfl retro expectations` (the daily job builds it itself when absent). Retros are derived and safe to rebuild; only 2026 is published.
- A failed execution emails Austin (alert policy). Fix the cause, rerun the job by hand.
- `nfl readme` is laptop-only (a README commit from the cloud would be a non-lock commit).
- `uv run nfl publish --bucket nfl-project-prod-site` pushes the laptop's `marts/site/*.json` and `public/predictions/` to the public bucket (5-minute cache); the cloud jobs do this themselves.
- Infra changes: edit `infra/*.tf`, open a PR (the `infra` workflow posts the plan in the run summary), merge to apply.
- Locks run in the cloud; don't also lock from the laptop. If a cloud lock fails, rerun the job by hand (`gcloud run jobs execute nfl-lock-thu --region us-central1 --wait`) before kickoff, or lock from the laptop as a fallback. Pull `main` in the primary checkout afterwards: the lock commit lands from the cloud.

## Narrative on the desktop (M6.2u from Week 9; on Claude Code from the switch-over, ADR 0030)

### On headless Claude Code (`nfl-narrative.timer`)

From the switch-over the passes run on Claude Code on Austin's Max login, from a systemd user timer on the narrative host (the cloud VM `home-host` since 2026-12-02, ADR 0035; the desktop's WSL before), instead of the Windows task below. Same times, same script, same upload, log and email; only the research step differs (`nfl narrative claude`, about 3.5 minutes a game, three at once, so about 15 minutes a pass). Nothing heavy runs on the desktop.

**Setup, once, in the desktop's WSL Ubuntu.** Step by step with a fix for every NEED: [desktop-narrative-setup.md](desktop-narrative-setup.md). In short (`scripts/desktop-setup.sh` is idempotent: it says NEED for anything missing and installs what it can):
```
cd ~/dev/nfl-project && git switch main && git pull --ff-only
bash scripts/desktop-setup.sh                     # until it says "All set"
bash scripts/desktop-setup.sh --test-game <a game id of the coming week>   # one real game, not stored, ~3 min
bash scripts/desktop-setup.sh --enable            # the switch: timer on, Windows task nfl-narrative off, and a pass now
```
It checks: systemd and lingering, on WSL also the "JobSearch WSL" Windows task that keeps WSL running from sign-in, the checkout on `main`, uv, gcloud reading `curated/` and listing `marts/narrative/` (on the cloud VM: as the VM's service account), Claude Code logged in to claude.ai (not an API key) and when the login ends, and the games at once (`--parallel N`). If Claude isn't logged in: on that host, run `claude`, then `/login` with the Max account. `--disable` turns both of this host's timers off and nothing on (until 2026-12-01 it turned the Windows task back on).

**Each pass:** `scripts/desktop-narrative.sh` with `NARRATIVE_PRODUCER=claude` unsets every API-key variable, refuses unless `claude auth status` reports a claude.ai login (ERROR, email) and logs a WARNING when the login's latest end date is 8 days away or less (it can end up to 3 days earlier; the alert `narrative_login_expiring` emails it, ADR 0035), then runs `nfl narrative claude` (`NARRATIVE_PARALLEL` games at once, default 3). A pass missed while the PC was off runs when WSL next starts (`Persistent=true`); games already kicked off are skipped. Check: `systemctl --user list-timers nfl-narrative.timer`; run one now: `systemctl --user start nfl-narrative.service`; output: `journalctl --user -u nfl-narrative -n 80` and `data/raw/narrative_claude/passes/`; each game's session (prompt, transcript, record, what the checks dropped) is in `data/raw/narrative_claude/season=S/week=WW/`. `bash scripts/desktop-narrative.sh --producer claude --dry-run` runs every check without researching.

| Email | What to do |
|---|---|
| Claude is not logged in on the desktop | Open Ubuntu there, `claude`, `/login` with the Max account, then `systemctl --user start nfl-narrative.service` |
| the narrative host's Claude login expires soon | Same, before it happens (logins last a few weeks) |
| Claude is signed in with '...', not the claude.ai Max login | An API key or token is set: remove it from the environment and `~/.claude/settings.json`, then `claude /login` |
| some games failed (usage limit, a page loop, a timeout) | `systemctl --user start nfl-narrative.service` resumes (stored games are skipped); the game's folder under `raw/narrative_claude/` says why |

### Moving the narrative host (ADR 0035; matches the migration runbook's Phase 3.1)

The pass moves from the desktop's WSL to the cloud VM (ADR 0035; the VM is defined in the private shared-host repo). Do it between passes: Sunday to Tuesday, or Thursday to Friday. Nothing is lost if both hosts run a pass: games stored in the pass window are skipped.

Before the day: the VM exists and is on the tailnet (the shared-host repo's setup), `narrative_host_sa` is merged in `infra/prod.auto.tfvars` (CI applied the four grants), and the VM is set up as in desktop-narrative-setup.md, "On the cloud VM".

1. **VM:** `bash scripts/desktop-setup.sh` until "All set". The header says `plain Linux, a Compute Engine VM`; gcloud runs as the VM's service account; both bucket lines are `ok`; the dry run names the coming week.
2. **VM:** `bash scripts/desktop-setup.sh --test-game <a game id of the coming week>`: one real game, not stored (about 3 minutes; `uv run nfl narrative slate <season> <week>` lists ids).
3. **VM:** `bash scripts/desktop-setup.sh --enable`: timer on and a pass now. Follow it with `journalctl --user -u nfl-narrative -f`; it ends with `desktop narrative pass done`. That pass is the first real upload and `nfl-site` start from the VM's account: an ERROR email names the step if a grant is missing.
4. **Desktop, same day:** `bash scripts/desktop-setup.sh --disable` (from 2026-12-01 it only turns both timers off; before the desktop's checkout has this change, use `systemctl --user disable --now nfl-narrative.timer nfl-narrative-status.timer`). Then `systemctl --user list-timers 'nfl*' --no-legend` lists nothing.
5. **If the late-status pass or the repeat check were on at the desktop:** `--enable-status` / `--enable-repeat` on the VM.
6. **Check:** the next scheduled pass shows done on the hub's Status page (`uv run nfl status`), and the 08:30 / 11:30 `nfl-narrative-check` doesn't email.

**Way back:** on the desktop `systemctl --user enable --now nfl-narrative.timer`, and `--disable` on the VM.

### Late-status pass and repeat check (ADR 0032, optional)

`nfl-narrative-status.timer` (Thu 07:30 and Sat 10:30 ET, `STATUS_PASSES`; installed off, `bash scripts/desktop-setup.sh --enable-status` / `--disable-status`) runs `scripts/desktop-narrative.sh --status` = `nfl narrative claude <season> <week> --status-only`: a short session per game that already has a record, re-checking the starting QB, injury designations, inactives and starters ruled out (prompt `claude_status_v1`, checked like a full record), merged onto a copy of the latest record as a new one (`pass_kind: status`, new `known_as_of`), then the usual upload and `nfl-site`. It is not in `PASSES`: the cloud `nfl-narrative-check` counts full passes only (`stored_since` ignores status records) and the lock reads no desktop state, only the latest record stamped before it, so a missed status pass changes nothing. Run one now: `systemctl --user start nfl-narrative-status.service`; logs `journalctl --user -u nfl-narrative-status`.

`uv run nfl narrative repeat <season> <week> [--games 3]` researches games with a stored full record again (nothing stored) and appends rating-by-rating comparisons to `marts/narrative_repeat.parquet`; `--report` prints the agreement per rating. A rating that agrees within one step on under 70% of at least 12 pairs gets weight 0 in the news adjustment. By hand, once a week, after the Wednesday pass.

### On the local model (Windows task `nfl-narrative`, until the switch-over; retired)

Historical: the local stack (Ollama, SearXNG, this Windows task) is being removed from the desktop (Austin, 2026-12-01) and has no host after the move (ADR 0035). The code stays (`producer: local`); docs/desktop-llm-setup.md rebuilds the stack.

Two passes a week on the desktop, which has the models (docs/desktop-llm-setup.md): Wednesday 18:00 ET for every game (the Thursday game's final reports are out by then; the rest get an early preview) and Saturday 07:00 ET for the Sunday and Monday games (after Friday's injury designations, done before the 12:00 lock). Each pass stores new records; nothing is overwritten. The site shows a game's newest record, and features and locks use the newest one from before their own time (`known_as_of`). The pass times are `PASSES` in `src/nfl/llm/narrative.py`; the cloud check uses them, so change both together.

`scripts/desktop-narrative.sh` does one pass:
1. Reset the checkout to `origin/main` and `uv sync`. This clone only runs passes: a local edit is saved as `local-edits-*.patch` in the pass log folder, logged as a WARNING, and dropped.
2. Download `curated/games`, `curated/lines`, `curated/rosters_weekly` and this season's `curated/depth_charts` from the bucket (the schedule, lines, rosters, and the projected QB: the depth chart's QB1, else the schedule's).
3. `nfl narrative run <season> <week>` for every game not yet kicked off and not already stored in this pass. It prints one line per game, so `tail -f` on the pass log shows progress. If every search engine is blocked it waits 10 minutes and retries, up to 80 minutes per pass.
4. Upload `marts/narrative/season=S/week=WW/` to the bucket (rsync, never deletes) and start `nfl-site` (rebuild and publish).

Failures go to Cloud Logging (log `nfl-desktop-narrative`, ERROR) and email Austin, with each failed game and its error. To finish a failed pass, run it again (`Start-ScheduledTask nfl-narrative`): stored games are skipped. Naming games (`nfl narrative run 2026 9 <game_id>...`) redoes them even if stored, and uploads nothing. A pass that never runs (desktop off, asleep, signed out) is caught by `nfl-narrative-check` at 08:30 Thursday and 11:30 Saturday, which fails, and so emails, if an upcoming game has no `local` or `claude_max` record since the last pass started. The check never touches the locks.

**One-time desktop setup** (WSL Ubuntu on the desktop):
```
curl -LsSf https://astral.sh/uv/install.sh | sh                    # uv, if missing
git clone https://github.com/austin-chemelli/nfl-project.git ~/dev/nfl-project   # public repo: pulls need no key
cd ~/dev/nfl-project && uv sync
# .env: LLM_BASE_URL=http://<desktop-tailscale-ip>:11434/v1, SEARX_URL=http://<desktop-tailscale-ip>:8080, LLM_MODEL=qwen3.5:9b, TAVILY_API_KEY=<key from app.tavily.com>
# gcloud CLI (https://cloud.google.com/sdk/docs/install#deb), then:
gcloud auth login && gcloud config set project nfl-project-prod
uv run nfl llm ping                                                # model reachable
for t in games lines; do gcloud storage rsync -r gs://nfl-project-prod-data/curated/$t data/curated/$t -q; done
uv run nfl narrative week                                          # prints "<season> <week>"
```
Then register the task from an admin PowerShell. Times are the desktop's local time (`Get-TimeZone`): 18:00 and 07:00 ET are 17:00 and 06:00 Central. Set `$distro` to the Ubuntu distro's name from `wsl -l -v`.
```
$distro = "Ubuntu"
$a = New-ScheduledTaskAction -Execute "wsl.exe" -Argument "-d $distro -- bash -lc 'bash ~/dev/nfl-project/scripts/desktop-narrative.sh'"
$t = @((New-ScheduledTaskTrigger -Weekly -DaysOfWeek Wednesday -At 5:00PM), (New-ScheduledTaskTrigger -Weekly -DaysOfWeek Saturday -At 6:00AM))
$s = New-ScheduledTaskSettingsSet -StartWhenAvailable -ExecutionTimeLimit (New-TimeSpan -Hours 8)
Register-ScheduledTask -TaskName "nfl-narrative" -Action $a -Trigger $t -Settings $s
```
The task runs when Austin is signed in, which Ollama needs anyway (docs/desktop-llm-setup.md §6). Check the task's environment without a full pass (uv and gcloud on the login shell's PATH): `wsl -d <distro> -- bash -lc "cd ~/dev/nfl-project && uv run nfl narrative week && echo OK"`. Run a pass by hand: `Start-ScheduledTask nfl-narrative`, or `bash scripts/desktop-narrative.sh` in WSL. Logs: `data/raw/narrative_local/passes/` on the desktop, and `gcloud logging read 'logName="projects/nfl-project-prod/logs/nfl-desktop-narrative"' --limit 20`.

## Adding an approach mid-season (ADR 0026; first used for `student_v2`, folded into the Student in wave 3)

A new YAML changes no existing config hash (a test pins the live four), so the other fits stay frozen. The site job needs the new approach's fit files the moment the new image runs, and the backfill rows go in a quiet window right after:

1. Before merging: on a fresh copy of the bucket (`.data-cutover`, as below), `nfl fit --only <id>`, then upload only `marts/fits/<id>/` (the old image never reads it). Check with `--dry-run` that nothing else would upload.
2. Merge. CI builds the image and runs `nfl-site`: the new approach scores upcoming games, with no history yet.
3. Straight after, in a gap with no job due: take the job lock (`NFL_DATA_BUCKET=nfl-project-prod-data uv run nfl joblock acquire manual`), pull `marts/` fresh, `nfl predict --backfill --only <id> && nfl grade`, upload `marts/` with the checksum pass twice, release the lock (`nfl joblock release <generation>`), rerun `nfl-site`. Then `nfl readme` from the primary checkout.

## Model wave cutover (ADR 0018; any change to approach configs or groups)

`nfl lock` and `nfl site` both refuse a fit whose config hash differs from the YAML, so the code and the fits have to change together. Any job that builds previews between the two fails loudly and emails. Do it when nothing is scheduled to write `marts/`: Tuesday after the 10:00 refresh is the widest gap, and any evening with no job due works. A desktop pass ending mid-cutover only fails its `nfl-site` step; rerun that job. `marts/predictions.parquet` must be pulled and pushed inside that gap, or a live row could be lost.

Before starting: the web changes the wave depends on are deployed, including `web/src/diy/` for a new group.

```
export NFL_DATA_ROOT=$PWD/.data-cutover                     # never data/
gcloud storage rsync -r gs://nfl-project-prod-data/curated $NFL_DATA_ROOT/curated
gcloud storage rsync -r gs://nfl-project-prod-data/marts $NFL_DATA_ROOT/marts
uv run nfl features --seasons 1999-2026 --families strength # the families that changed
uv run nfl fit && uv run nfl predict --backfill && uv run nfl grade
uv run nfl hypotheses && uv run nfl diy-matrix
uv run nfl candidates run --only <id>                       # a new member's ledger row (and any new candidates), once per id
```

Then merge the PR, wait for the image (`gh run list --workflow ci.yml --limit 1`), and upload straight away:

```
gcloud storage rsync -r --checksums-only $NFL_DATA_ROOT/marts gs://nfl-project-prod-data/marts
gcloud storage rsync -r --checksums-only --dry-run $NFL_DATA_ROOT/marts gs://nfl-project-prod-data/marts   # must list nothing
gcloud run jobs execute nfl-site --region us-central1 --wait
gcloud run jobs execute nfl-lock-thu --region us-central1 --args="lock,thu,--dry-run,--no-odds" --wait
```

Don't pipe the upload through anything that hides its exit status, and don't skip the second pass: the first cutover left 28 fits at their old versions with no visible error, and the site job failed on the hash check. Back up `marts/` first. The dry run must pass before the wave counts as done. Then `uv run nfl readme` from the primary checkout.
