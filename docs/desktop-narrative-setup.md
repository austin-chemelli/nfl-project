# Narrative host setup: passes on Claude Code

Status: current, verified 2026-12-02. Written 2026-11-19 for the switch (ADR 0030, M6.8); the cloud VM path added 2026-12-01 (ADR 0035). Everything here runs on the **narrative host**, in the checkout `~/dev/nfl-project`: today the **desktop's WSL Ubuntu**; after the move, the **cloud VM** (plain Ubuntu, reached over Tailscale SSH; "On the cloud VM" below). The script detects which (`Host:` on its first line; `NARRATIVE_HOST=wsl|linux` overrides). Background and day-to-day operation: [runbook.md](runbook.md), "Narrative on the desktop"; the move itself: runbook, "Moving the narrative host".

**What you end up with:** a systemd timer in WSL that runs a narrative pass on Wednesday 18:00 and Saturday 07:00 Eastern, using Claude Code on your Max login (never an API key). Each pass researches every game not yet kicked off (about 15 minutes), uploads the records and rebuilds the site. The old Windows task `nfl-narrative` (the local model) is switched off.

## Steps

1. **Get the code.**
   ```
   cd ~/dev/nfl-project
   git switch main && git pull --ff-only
   ```
   Check: `ls scripts/desktop-setup.sh` exists. If not, PR #66 isn't merged yet.

2. **Check everything.**
   ```
   bash scripts/desktop-setup.sh
   ```
   It prints `ok`, `note` or `NEED` per item and ends with "All set" or a count of things to fix. Run it again after each fix. It may ask for your Ubuntu password once (to turn on lingering). Fixes for each `NEED`:

   | NEED says | Do |
   |---|---|
   | Claude is not logged in | `claude`, then `/login` and sign in with the Max account; `/exit`; rerun the script |
   | Claude is signed in with an API key or token | remove `ANTHROPIC_API_KEY` / `ANTHROPIC_AUTH_TOKEN` / `CLAUDE_CODE_OAUTH_TOKEN` from `~/.bashrc`, `~/.profile` or `~/.zshrc`, open a new terminal, `claude` then `/login` |
   | Claude Code is not installed | `curl -fsSL https://claude.ai/install.sh \| bash`, open a new terminal, then the login above |
   | gcloud can't read / list the data bucket | desktop: `gcloud auth login` (the account the old pass used), then `gcloud config set project nfl-project-prod`. VM: the VM's service account has no access yet: `narrative_host_sa` in `infra/prod.auto.tfvars`, merged through a PR (CI applies the grants) |
   | gcloud is logged in as another account here (VM only) | the uploads must run as the VM's service account: `gcloud config set account <the VM's account>` and `gcloud auth revoke <the other>` |
   | gcloud is not installed | Ubuntu's cloud images ship it (`/snap/bin/gcloud`); otherwise `sudo snap install google-cloud-cli --classic` |
   | checkout is on '...', not main | `git switch main && git pull --ff-only` |
   | systemd is off | `sudo sh -c 'printf "[boot]\nsystemd=true\n" >> /etc/wsl.conf'`, then in PowerShell `wsl --shutdown`, then open Ubuntu again |
   | nothing keeps WSL running after sign-in (WSL only) | job-search's "JobSearch WSL" task does this; see `~/dev/job-search/docs/runbook.md`, "Start at Windows login" |
   | systemd user units don't answer (plain Linux) | log in over SSH as yourself (not `su`); the VM's startup script turns lingering on for its user |
   | uv is not installed | `curl -LsSf https://astral.sh/uv/install.sh \| sh`, new terminal |

3. **Try one game** (optional, about 3 minutes, nothing stored or published):
   ```
   bash scripts/desktop-setup.sh --test-game 2026_11_LV_DEN
   ```
   Any game id of the coming week works (`uv run nfl narrative slate <season> <week>` lists them). Expect a table with `ok (not stored)`, the pages and searches it used, and how many items the checks dropped.

4. **Switch over and run a pass now.**
   ```
   bash scripts/desktop-setup.sh --enable
   ```
   This turns the timer on, disables the Windows task `nfl-narrative` (WSL only), and starts a pass immediately for every game not yet kicked off. Follow it:
   ```
   journalctl --user -u nfl-narrative -f
   ```
   It ends with `desktop narrative pass done: <season> week <week> (claude)` after about 15 minutes. The site shows the new records a few minutes later, once the `nfl-site` job it starts has published.

## On the cloud VM (ADR 0035)

After the shared host's own setup (its private repo, owned by the `dev` master thread; ADR 0035): the VM exists, it is on the tailnet, and its service account has its access here (`narrative_host_sa`, below):

1. `ssh ops@narrative-host` (Tailscale SSH; the user is `admin_user` in the host's Terraform).
2. Tools: `curl -LsSf https://astral.sh/uv/install.sh | sh` and `curl -fsSL https://claude.ai/install.sh | bash`, then a new shell. gcloud is already there and runs as the VM's service account: don't `gcloud auth login` on the VM.
3. The checkout: a read-only deploy key or HTTPS clone, `git clone https://github.com/austin-chemelli/nfl-project.git ~/dev/nfl-project` (the pass only fetches).
4. `claude`, then `/login` with the Max account (it prints a link to open on the laptop and asks for the code).
5. On 2 GB or less: `bash scripts/desktop-setup.sh --parallel 1` (one game at a time, about 45 minutes a pass). Measured 2026-12-01 on one game: the pass's processes peaked at 0.86 GB (Python 0.11 GB, the `claude` session about 0.73 GB), so three at once can reach about 2.3 GB.
6. Steps 2 to 4 above: `desktop-setup.sh` until "All set", `--test-game`, then `--enable` on the switch-over day (runbook, "Moving the narrative host").

## Optional: the late-status pass and the repeat check (ADR 0032)

**Late-status pass.** A short second pass re-checks only who plays (starting quarterback, injury designations, inactives, starters ruled out) for games that already have a record, so the news adjustment sees Thursday and Saturday-morning news before each lock. About 5 minutes for a full slate; the records are new `claude_max` records with `pass_kind: status`. The units are installed **off** by `desktop-setup.sh`; switch the timer (Thursday 07:30 and Saturday 10:30 Eastern, `STATUS_PASSES`) on or off with:
```
bash scripts/desktop-setup.sh --enable-status
bash scripts/desktop-setup.sh --disable-status
```
Run one by hand (any time, games already status-checked since the last slot are skipped): `systemctl --user start nfl-narrative-status.service`, or `uv run nfl narrative claude <season> <week> --status-only [game_id...]`. Nothing waits for it: the lock takes the latest record before it, and the cloud `narrative check` counts full passes only, so a status pass that doesn't run changes nothing.

**Repeat check (by hand, about 7 minutes).** Researches three games that have a stored record from the latest full pass a second time, stores nothing, and appends the comparison to `marts/narrative_repeat.parquet`:
```
uv run nfl narrative repeat <season> <week> --games 3
uv run nfl narrative repeat --report      # agreement per rating, no research
```

## Checks afterwards

- Next runs: `systemctl --user list-timers nfl-narrative.timer`
- Last pass output: `journalctl --user -u nfl-narrative -n 80`; full log in `data/raw/narrative_claude/passes/`
- Memory: the `pass done` line in the log ends with the pass's memory and swap peak and the host's size (`gcloud logging read 'logName="projects/nfl-project-prod/logs/nfl-desktop-narrative" AND textPayload:"memory peak"' --limit 10`); the VM is sized down on these (ADR 0035)
- One game's session (prompt, transcript, record, what was dropped): `data/raw/narrative_claude/season=<S>/week=<WW>/<game_id>_<time>/`
- Every check without a pass: `bash scripts/desktop-narrative.sh --producer claude --dry-run`
- Run a pass by hand (stored games are skipped): `systemctl --user start nfl-narrative.service`

## When an email comes

| Email | Do |
|---|---|
| Claude is not logged in on the desktop (or the narrative host) | `claude`, `/login`, then `systemctl --user start nfl-narrative.service` |
| the narrative host's Claude login expires soon (alert; the log says "expires in N day(s) at the latest") | the same login, before it runs out. Logins last a few weeks and can end up to 3 days before the date shown; the pass warns from 8 days ahead |
| some games failed | `systemctl --user start nfl-narrative.service` resumes; the game's folder above says why (often the usage limit: wait for it to reset) |

## Stopping this host

```
bash scripts/desktop-setup.sh --disable
```
Both timers off (the full and the late-status pass); nothing else is turned on. Use it on the old host after a move. It no longer turns the Windows task `nfl-narrative` (the local model) back on: that stack is being removed from the desktop (Austin, 2026-12-01). The local pipeline's code stays (`producer: local`, ADR 0014); [desktop-llm-setup.md](desktop-llm-setup.md) rebuilds the stack by hand if it is ever wanted.
