#!/usr/bin/env bash
# Set up a host for narrative passes on headless Claude Code (ADR 0030, ADR 0035). Two kinds of
# host, detected (or NARRATIVE_HOST=wsl|linux): the desktop's WSL Ubuntu, and a plain Linux machine
# such as the cloud VM (ADR 0035). Run it in ~/dev/nfl-project on that host. Idempotent: rerun it
# any time; it only says what is missing and installs what it can.
#
#   scripts/desktop-setup.sh                 check everything, install the systemd units (timer off)
#   scripts/desktop-setup.sh --test-game ID  also research one game now, without storing it
#   scripts/desktop-setup.sh --enable        the switch: timer on (on WSL also the old Windows task off), and a
#                                            pass now (every game not yet kicked off; ~15 min; uploads, rebuilds the site)
#   scripts/desktop-setup.sh --disable       this host stops: both timers off (the full and the late-status
#                                            pass). Use it on the old host after a move. Nothing else is turned on.
#   scripts/desktop-setup.sh --parallel N    games researched at once from now on (default 3, up to about 2.3 GB;
#                                            1 peaks at 0.9 GB and fits a 1-2 GB host, about 45 min a pass);
#                                            in ~/.config/nfl-narrative/env
#   scripts/desktop-setup.sh --enable-status  the late-status timer on (Thu 07:30, Sat 10:30 ET; ADR 0032);
#                                            installed off by default. --disable-status turns it off.
#   scripts/desktop-setup.sh --enable-repeat  after each full pass, research three games again and upload
#                                            the rating agreement (ADR 0032); --disable-repeat turns it off.
#
# What it can't do for you (it says so when it finds them missing): log in to Claude Code
# (`claude`, then /login with the Max account), give gcloud access (WSL: your login; a cloud VM: its
# own service account, ADR 0035), turn on systemd in WSL.
set -u
cd "$(dirname "$0")/.."
repo=$(pwd)
mode=check
game=""
parallel=""
case "${1:-}" in
  --enable) mode=enable ;;
  --disable) mode=disable ;;
  --parallel) mode=parallel; parallel=${2:?--parallel needs a number of games, e.g. 1} ;;
  --enable-status) mode=enable-status ;;
  --disable-status) mode=disable-status ;;
  --enable-repeat) mode=enable-repeat ;;
  --disable-repeat) mode=disable-repeat ;;
  --test-game) mode=test; game=${2:?--test-game needs a game id, e.g. 2026_12_BUF_KC} ;;
  "") ;;
  *) echo "usage: desktop-setup.sh [--test-game <game_id> | --enable | --disable | --parallel <n> | --enable-status | --disable-status | --enable-repeat | --disable-repeat]"; exit 2 ;;
esac
[ "$mode" != parallel ] || [[ "$parallel" =~ ^[1-9]$ ]] || { echo "--parallel takes 1 to 9"; exit 2; }

missing=0
ok() { echo "  ok    $*"; }
need() { echo "  NEED  $*"; missing=$((missing + 1)); }
note() { echo "  note  $*"; }
step() { echo; echo "$*"; }
schtasks=/mnt/c/Windows/System32/schtasks.exe
confdir=${XDG_CONFIG_HOME:-$HOME/.config}/nfl-narrative
host=${NARRATIVE_HOST:-}
if [ -z "$host" ]; then  # WSL = a WSL kernel and Windows reachable (a container on WSL is plain Linux)
  grep -qi microsoft /proc/sys/kernel/osrelease 2>/dev/null && [ -d /mnt/c/Windows/System32 ] && host=wsl || host=linux
fi
USER=${USER:-$(id -un)}
case "$host" in wsl|linux) ;; *) echo "NARRATIVE_HOST is wsl or linux, not '$host'"; exit 2 ;; esac
# A Compute Engine VM answers on its metadata server; gcloud then runs as the VM's service account.
vm_sa=""
if [ "$host" = linux ]; then
  vm_sa=$(curl -sf -m 2 -H 'Metadata-Flavor: Google' \
    http://metadata.google.internal/computeMetadata/v1/instance/service-accounts/default/email 2>/dev/null)
fi
echo "Host: $([ "$host" = wsl ] && echo "WSL" || echo "plain Linux${vm_sa:+, a Compute Engine VM}") ($(hostname))"

step "1. systemd"
if [ -d /run/systemd/system ] && systemctl --user show-environment >/dev/null 2>&1; then
  ok "systemd is running (user units work)"
elif [ "$host" = wsl ]; then
  need "systemd is off. Run: sudo sh -c 'printf \"[boot]\\nsystemd=true\\n\" >> /etc/wsl.conf', then in PowerShell: wsl --shutdown, then open Ubuntu again"
else
  need "systemd user units don't answer (log in over ssh as yourself, not with su; a container needs systemd as PID 1)"
fi
if [ "$(loginctl show-user "$USER" -p Linger --value 2>/dev/null)" = yes ]; then
  ok "lingering on (timers run with no terminal open)"
else
  note "turning on lingering (asks for your Ubuntu password)"
  sudo loginctl enable-linger "$USER" && ok "lingering on" || need "sudo loginctl enable-linger $USER failed"
fi
if [ "$host" = wsl ]; then
  if [ -x "$schtasks" ] && "$schtasks" /query /tn "JobSearch WSL" >/dev/null 2>&1; then
    ok "Windows task 'JobSearch WSL' keeps WSL running from sign-in (job-search's; shared)"
  else
    need "nothing keeps WSL running after sign-in: see docs/runbook.md, 'Narrative on the desktop', step 2"
  fi
else
  ok "plain Linux: the timers start at boot with lingering (no Windows task needed)"
fi

step "2. The checkout and its tools"
branch=$(git rev-parse --abbrev-ref HEAD 2>/dev/null)
[ "$branch" = main ] && ok "checkout $repo on main" || need "checkout is on '${branch:-?}', not main (git switch main)"
command -v uv >/dev/null && ok "uv $(uv --version 2>/dev/null | cut -d' ' -f2)" || need "uv is not installed"
bucket="gs://${GCP_PROJECT:-nfl-project-prod}-data"
if ! command -v gcloud >/dev/null; then
  need "gcloud is not installed (https://cloud.google.com/sdk/docs/install; Ubuntu cloud images ship it as a snap)"
else
  account=$(gcloud config get-value account 2>/dev/null)
  if [ -n "$vm_sa" ]; then
    if [ "$account" = "$vm_sa" ]; then ok "gcloud runs as the VM's service account (no personal login on this host)"
    else need "gcloud is logged in as another account here; the VM's service account should do the uploads: gcloud config set account $vm_sa (and gcloud auth revoke the other)"; fi
  fi
  hint=$([ -n "$vm_sa" ] && echo "grant the VM's service account access: narrative_host_sa in infra/prod.auto.tfvars, docs/hosting.md" || echo "gcloud auth login; the same account the old pass used")
  # the reads the pass makes (the schedule, lines, rosters, depth charts) and the prefix it writes;
  # listing is all this checks: a write is only tried by a real pass. curated/games/, not curated/:
  # `ls curated/` also lists the bare prefix "curated", which the VM's grant (curated/ only) refuses
  if gcloud storage ls "$bucket/curated/games/" >/dev/null 2>&1; then ok "gcloud can read $bucket/curated/"
  else need "gcloud can't read $bucket/curated/ ($hint)"; fi
  if gcloud storage ls "$bucket/marts/narrative/" >/dev/null 2>&1; then ok "gcloud can list $bucket/marts/narrative/ (where passes upload)"
  else need "gcloud can't list $bucket/marts/narrative/ ($hint)"; fi
fi

step "3. Claude Code on the Max login (never an API key)"
for v in ANTHROPIC_API_KEY ANTHROPIC_AUTH_TOKEN CLAUDE_CODE_OAUTH_TOKEN; do
  [ -n "${!v:-}" ] && note "$v is set in this shell; the pass unsets it, but remove it from your profile"
done
if ! command -v claude >/dev/null; then
  need "Claude Code is not installed: curl -fsSL https://claude.ai/install.sh | bash, then claude and /login"
else
  ok "claude $(claude --version 2>/dev/null | cut -d' ' -f1)"
  st=$(env -u ANTHROPIC_API_KEY -u ANTHROPIC_AUTH_TOKEN -u CLAUDE_CODE_OAUTH_TOKEN timeout 60 claude auth status --json 2>/dev/null)
  login=$(printf '%s' "$st" | python3 -c 'import json,sys
try: d=json.load(sys.stdin)
except ValueError: print("bad"); sys.exit()
if not d.get("loggedIn"): print("out")
elif d.get("authMethod")!="claude.ai": print("method")
else: print("ok", (d.get("loginExpiresAt") or "")[:10])')
  case "$login" in
    ok*) ok "logged in to claude.ai"
      ends=${login#ok }; ends=${ends# }
      [ -n "$ends" ] && note "the login ends by $ends at the latest, possibly 3 days earlier; a pass warns (email) 8 days ahead: renew with claude, /login" ;;
    out) need "Claude is not logged in: run claude, then /login with the Max account" ;;
    method) need "Claude is signed in with an API key or token, not claude.ai: remove it, then claude /login" ;;
    *) need "claude auth status did not answer (update Claude Code: claude update)" ;;
  esac
fi

step "4. The systemd units"
unitdir=${XDG_CONFIG_HOME:-$HOME/.config}/systemd/user
if [ "$missing" = 0 ]; then  # only on a machine that passed every check above
  mkdir -p "$unitdir"
  changed=0
  for u in nfl-narrative.service nfl-narrative.timer nfl-narrative-status.service nfl-narrative-status.timer; do
    if ! cmp -s "deploy/$u" "$unitdir/$u"; then cp "deploy/$u" "$unitdir/$u"; changed=1; fi
  done
  [ "$changed" = 1 ] && systemctl --user daemon-reload 2>/dev/null
  ok "units installed in $unitdir"
else
  note "units not installed: fix the NEED lines first"
fi
if systemctl --user is-enabled nfl-narrative.timer >/dev/null 2>&1; then
  ok "timer on: $(systemctl --user list-timers nfl-narrative.timer --no-legend 2>/dev/null | awk '{print $1, $2, $3}') next"
else
  note "timer off (scripts/desktop-setup.sh --enable turns it on)"
fi
if systemctl --user is-enabled nfl-narrative-status.timer >/dev/null 2>&1; then
  ok "status timer on: $(systemctl --user list-timers nfl-narrative-status.timer --no-legend 2>/dev/null | awk '{print $1, $2, $3}') next"
else
  note "late-status timer off (optional; scripts/desktop-setup.sh --enable-status turns it on)"
fi
if [ "$host" = wsl ] && [ -x "$schtasks" ] && "$schtasks" /query /tn nfl-narrative >/dev/null 2>&1; then
  state=$("$schtasks" /query /tn nfl-narrative /fo csv /nh 2>/dev/null | tr -d '\r' | awk -F'","' '{print $3}' | tr -d '"')
  note "Windows task nfl-narrative (the local model) is ${state:-present}"
fi
if [ "$mode" = parallel ]; then
  mkdir -p "$confdir"
  { grep -v '^NARRATIVE_PARALLEL=' "$confdir/env" 2>/dev/null; echo "NARRATIVE_PARALLEL=$parallel"; } >"$confdir/env.new" &&
    mv "$confdir/env.new" "$confdir/env"
fi
games=$(sed -n 's/^NARRATIVE_PARALLEL=//p' "$confdir/env" 2>/dev/null | tail -1)
note "games at once: ${games:-3}$([ -z "$games" ] && echo " (default)") (--parallel N changes it; $confdir/env)"

step "5. A dry run of the pass (checks only, nothing researched or uploaded)"
if [ "$missing" = 0 ]; then
  NARRATIVE_PRODUCER=claude bash scripts/desktop-narrative.sh --dry-run | sed 's/^/  /'
  [ "${PIPESTATUS[0]}" = 0 ] || { missing=$((missing + 1)); echo "  NEED  the dry run failed (above)"; }
else
  note "skipped: fix the NEED lines first"
fi

case "$mode" in
  test)
    step "6. One game researched now, not stored (about 3 minutes)"
    [ "$missing" = 0 ] || { echo "  fix the NEED lines first"; exit 1; }
    season=$(cut -d_ -f1 <<<"$game"); week=$((10#$(cut -d_ -f2 <<<"$game")))
    env -u ANTHROPIC_API_KEY -u ANTHROPIC_AUTH_TOKEN -u CLAUDE_CODE_OAUTH_TOKEN \
      uv run nfl narrative claude "$season" "$week" "$game" --no-store | sed 's/^/  /'
    ;;
  enable)
    step "6. Switch: the timer on$([ "$host" = wsl ] && echo ", the Windows task off")"
    [ "$missing" = 0 ] || { echo "  fix the NEED lines first"; exit 1; }
    systemctl --user enable --now nfl-narrative.timer && ok "timer on"
    if [ "$host" = wsl ] && [ -x "$schtasks" ] && "$schtasks" /query /tn nfl-narrative >/dev/null 2>&1; then
      "$schtasks" /change /tn nfl-narrative /disable >/dev/null && ok "Windows task nfl-narrative disabled" ||
        need "could not disable the Windows task: in PowerShell, Disable-ScheduledTask -TaskName nfl-narrative"
    fi
    systemctl --user list-timers nfl-narrative.timer --no-legend | sed 's/^/  next: /'
    # a pass now, off schedule: every game not yet kicked off (games stored in this pass window are
    # skipped), then the upload and the site rebuild
    systemctl --user start --no-block nfl-narrative.service && ok "a pass started now (about 15 minutes)"
    echo "  follow it: journalctl --user -u nfl-narrative -f"
    ;;
  enable-status)
    step "6. The late-status timer on (Thu 07:30 and Sat 10:30 ET)"
    [ "$missing" = 0 ] || { echo "  fix the NEED lines first"; exit 1; }
    systemctl --user enable --now nfl-narrative-status.timer && ok "status timer on"
    systemctl --user list-timers nfl-narrative-status.timer --no-legend | sed 's/^/  next: /'
    echo "  try one now: systemctl --user start nfl-narrative-status.service (journalctl --user -u nfl-narrative-status -f)"
    ;;
  enable-repeat)
    step "6. Repeatability on: after each full pass, three games researched again (ADR 0032)"
    mkdir -p "${XDG_CONFIG_HOME:-$HOME/.config}/nfl-narrative" &&
      touch "${XDG_CONFIG_HOME:-$HOME/.config}/nfl-narrative/repeat" && ok "repeat on (about 10 extra minutes a pass)"
    ;;
  disable-repeat)
    step "6. Repeatability off"
    rm -f "${XDG_CONFIG_HOME:-$HOME/.config}/nfl-narrative/repeat"; ok "repeat off"
    ;;
  disable-status)
    step "6. The late-status timer off"
    systemctl --user disable --now nfl-narrative-status.timer 2>/dev/null; ok "status timer off"
    ;;
  disable)
    # Stops this host only. It used to turn the Windows task (the local model, ADR 0014) back on;
    # that stack is gone from the desktop, so nothing is turned on here (docs/desktop-llm-setup.md
    # rebuilds it by hand if it is ever wanted).
    step "6. This host stops: both timers off"
    systemctl --user disable --now nfl-narrative.timer nfl-narrative-status.timer 2>/dev/null
    ok "timers off; passes run only on the host where --enable was run last"
    systemctl --user list-timers 'nfl*' --no-legend 2>/dev/null | sed 's/^/  still listed: /'
    ;;
  parallel)
    step "6. Games at once: $parallel"
    ok "from the next pass ($confdir/env; the units read it)"
    ;;
esac

echo
if [ "$missing" = 0 ]; then echo "All set."; else echo "$missing thing(s) to fix (NEED lines above); then run this again."; exit 1; fi
