"""Stat splits (M37): a team's season number next to the same number over a smaller sample, only
where the two clearly differ and history says such a split is worth reading.

Context only: nothing here reaches a feature, a line or the lock. Sentences are templates filled from
computed numbers. Three kinds, each attached to a tale-of-the-tape feature or a player:

- **qb**: the passing (and offense) level with the quarterback who starts this game, when it isn't the
  one behind most of the season. Read from Recent form's quarterback story (`trends`), never a second
  detector; shown when the gap is at least `trends.MIN_GAP_SD` of the league's spread.
- **last4**: the last `LAST_N` games against the season, opponent-adjusted, when the gap is at least
  `LAST_GAP_SD` of the league's spread of team-season values (Austin, 2026-12-17, decision 1 (b)).
  History says such gaps don't carry beyond the season number; the label says so.
- **usage**: a key receiver, tight end or back out or in doubt for this game, and a teammate's targets
  (touches for a back) in the games the key player sat against the games they played together, when
  the gap is at least `USAGE_GAP` a game over `USAGE_MIN_WITHOUT`+ games without (decision 3 (a)).
  About 60% of such a shift showed again the next time he sat, 2016-2025.

Team numbers "without a key non-quarterback player" are never shown: on 2016-2025 that gap lasted as
much in later games he played as in games he missed (timing, not the player; plan `stat-splits`).

**Point in time.** Everything going into week w reads only games with week < w of the season: the
adjusted phase values (`trends.adjusted`), snap counts and player stats of past games. This game's
availability comes from the health read the Preview already shows. `study` measures the labels on
2006-2025 (last4) and 2016-2025 (usage) the same way, as of each week from 8.
"""

from __future__ import annotations

import json
from pathlib import Path

import numpy as np
import polars as pl

from nfl import trends
from nfl.config import Paths

LAST_N = 4  # the recent window
LAST_MIN_GAMES = 7  # games so far before a last-4 split can show (3 or more outside the window)
LAST_GAP_SD = (
    2.5  # last-4 minus season, in the league's spread of team-season values: 6-10 teams a week
)
MAX_LAST = 2  # last-4 lines per team, biggest first
USAGE_GROUPS = ("WR", "TE", "RB")  # whose absence moves the ball to someone else
USAGE_GAP = 3.0  # targets (touches for a back) a game, without minus with
USAGE_MIN_WITHOUT = 2  # games the key player sat that the teammate played
USAGE_MIN_WITH = 3  # games they played together
OUT_SHARE = 0.05  # snap share under this: he sat
IN_SHARE = 0.30  # snap share at least this: he played
MAX_MATES = 2  # teammates per absent player, biggest shift first
RECENT_TEAM_GAMES = 3  # a teammate must have played in one of the team's last three games
HISTORY_SEASONS = (2006, 2025)
USAGE_SEASONS = (2016, 2025)  # player values and snap counts
HISTORY_FROM_WEEK = 8
FUTURE = 4
HISTORY_VERSION = 2  # v2: a receiver's absence moves targets only

# trends phase -> the tale-of-the-tape feature it sits under
PHASE_FEATURE = {
    "offense": "strength.epa_off",
    "defense": "strength.epa_def",
    "passing": "strength.epa_pass_off",
    "pass_defense": "strength.epa_pass_def",
    "rushing": "strength.epa_rush_off",
    "run_defense": "strength.epa_rush_def",
    "protection": "strength.sack_rate_off",
    "pass_rush": "strength.sack_rate_def",
    "special_teams": "strength.st_epa_pg",
}

_r = trends._r


# ------------------------------------------------------------------------------------- quarterback


def qb_splits(team: str, stories: list[dict], history: dict | None) -> list[dict]:
    """The passing (and offense) level with this game's starter, from Recent form's quarterback
    story, when the season number mostly belongs to someone else."""
    s = next((x for x in stories if x.get("kind") in ("qb", "qb_back")), None)
    if not s:
        return []
    w, wo = s.get("with") or {}, s.get("without") or {}
    if (wo.get("games") or 0) < 2 or (w.get("games") or 0) < 2:
        return []
    usual = s.get("usual") or "the usual starter"
    # whose level this game is: the usual starter when he's back, else the stretch without him
    his = s["kind"] == "qb_back" or bool(s.get("back_this_week"))
    mine, other = (w, wo) if his else (wo, w)
    phases = (history or {}).get("phases") or {}
    out = []
    for phase, unit in (("passing", "a dropback"), ("offense", "a play")):
        a, b = mine.get(phase), other.get(phase)
        sd = (phases.get(phase) or {}).get("sd_team")
        if a is None or b is None or not sd:
            continue
        # how far the season number (both stretches) sits from this starter's level
        off = abs(b - a) * other["games"] / (mine["games"] + other["games"])
        if off < trends.MIN_GAP_SD * sd:
            continue
        if his:
            head = f"{team} with {usual} ({mine['games']} games)"
            tail = f"{b:+.2f} in the {other['games']} without him"
        else:
            since = s.get("since_week")
            head = f"{team} without {usual} ({mine['games']} games since Week {since})"
            tail = f"{b:+.2f} in his {other['games']}"
        out.append({
            "kind": "qb", "team": team, "phase": phase, "feature": PHASE_FEATURE[phase],
            "value": _r(a, 4), "other": _r(b, 4), "games": mine["games"], "games_other": other["games"],
            "player": usual, "player_id": s.get("usual_id"),
            "sentence": f"{head}: {a:+.2f} EPA {unit}; {tail}.",
            "sub": "Opponent-adjusted." + (" A small sample." if mine["games"] < 4 else ""),
            "label_text": s.get("label_text"),
        })  # fmt: skip
        break  # one line a team: passing when it qualifies, else offense
    return out


# ------------------------------------------------------------------------------------------ last 4


def last_n_gap(v: np.ndarray, n: int = LAST_N) -> tuple[float, float] | None:
    """(last-n mean, season mean) of a team's games so far, None when too few."""
    v = v[np.isfinite(v)]
    if len(v) < LAST_MIN_GAMES:
        return None
    return float(v[-n:].mean()), float(v.mean())


def last4_splits(team: str, d: pl.DataFrame, history: dict | None, skip: set[str]) -> list[dict]:
    """A team's phases (adjusted rows `d`, games before the week) whose last four games differ from
    the season by at least `LAST_GAP_SD` of the league's spread; `skip`: features already covered."""
    tph = ((history or {}).get("trends") or {}).get("phases") or {}
    lab = (history or {}).get("last4") or {}
    d = d.sort("week")
    out = []
    for phase, feat in PHASE_FEATURE.items():
        if feat in skip or phase not in d.columns:
            continue
        p = trends.BY_ID[phase]
        g = last_n_gap(d[phase].drop_nulls().to_numpy())
        sd = (tph.get(phase) or {}).get("sd_team")
        if g is None or not sd:
            continue
        last, season = g
        z = (last - season) / sd
        if abs(z) < LAST_GAP_SD:
            continue
        better = trends._better(p, season, last)
        unit = trends.UNIT_TEXT[p.unit]
        out.append({
            "kind": "last4", "team": team, "phase": phase, "feature": feat,
            "value": _r(last, 4), "other": _r(season, 4), "games": LAST_N,
            "games_other": int(d[phase].drop_nulls().len()), "size_sd": _r(abs(z), 2),
            "direction": "better" if better else "worse",
            "sentence": f"{team} last {LAST_N} games: {trends.fmt_value(p, last)} {unit}; "
                        f"{trends.fmt_value(p, season)} for the season.",
            "sub": "Opponent-adjusted.",
            "label_text": last4_label(lab),
        })  # fmt: skip
    out.sort(key=lambda x: -(x["size_sd"] or 0))
    return out[:MAX_LAST]


def last4_label(h: dict) -> str | None:
    if not h or h.get("carry") is None or not h.get("n"):
        return None
    c = h["carry"]
    kept = "none of it" if c < 0.1 else f"about {c * 100:.0f}% of it"
    return (
        f"Gaps this size over the last four games kept {kept} beyond the season number over the "
        f"next four ({h['n']:,} cases, 2006-2025): the season number is the better guide."
    )


# ------------------------------------------------------------------------------------------- usage


def usage_frames(paths: Paths, lo: int, hi: int) -> tuple[pl.DataFrame, pl.DataFrame]:
    """(snaps, usage) for regular-season games of seasons lo..hi, team codes canonical.
    snaps: season, week, game_id, team, gsis_id, share. usage: season, week, game_id, team, gsis_id,
    name, grp (WR/TE/RB), targets, carries."""
    from nfl import catalog

    con = catalog.connect(paths, only=["snap_counts", "players", "player_weeks"])
    snaps = con.sql(f"""
        select s.season::bigint as season, s.week::bigint as week, s.game_id, s.team, p.gsis_id,
            max(greatest(coalesce(s.offense_pct, 0), coalesce(s.defense_pct, 0))) as share
        from snap_counts s join players p on p.pfr_id = s.pfr_player_id
        where s.game_type = 'REG' and s.season between {lo} and {hi}
        group by all
    """).pl()  # fmt: skip
    usage = con.sql(f"""
        select season::bigint as season, week::bigint as week, game_id, team, player_id as gsis_id,
            coalesce(player_display_name, player_name) as name, position_group as grp,
            coalesce(targets, 0) as targets, coalesce(carries, 0) as carries
        from player_weeks
        where season_type = 'REG' and season between {lo} and {hi}
            and position_group in ('WR', 'TE', 'RB') and game_id is not null
    """).pl()  # fmt: skip
    canon = lambda df: df.with_columns(pl.col("team").replace(_aliases()))
    return canon(snaps), canon(usage)


def _aliases() -> dict[str, str]:
    from nfl.models.elo import TEAM_ALIASES

    return TEAM_ALIASES


def use_expr(key_grp: str | None) -> pl.Expr:
    """What moves when he sits: a back's touches (carries and targets) go to the others; a receiver's
    or tight end's targets do (carries there are game script, not his share)."""
    if key_grp == "RB":
        return pl.col("targets") + pl.col("carries")
    return pl.col("targets").cast(pl.Float64)


def shifts(
    key_id: str,
    games: list[str],
    snaps: pl.DataFrame,
    usage: pl.DataFrame,
    team: str,
    key_grp: str | None = None,
) -> tuple[list[dict], int, int]:
    """Teammates' usage (`use_expr`) in `games` (the team's games so far) without vs with the key
    player. Returns (rows, games without, games with); rows unfiltered by size."""
    share = dict(
        snaps.filter((pl.col("gsis_id") == key_id) & pl.col("game_id").is_in(games))
        .select("game_id", "share").iter_rows()
    )  # fmt: skip
    out_g = [g for g in games if share.get(g, 0.0) < OUT_SHARE]
    in_g = [g for g in games if share.get(g, 0.0) >= IN_SHARE]
    if len(out_g) < USAGE_MIN_WITHOUT or len(in_g) < USAGE_MIN_WITH:
        return [], len(out_g), len(in_g)
    mates = usage.filter(
        (pl.col("team") == team) & (pl.col("gsis_id") != key_id) & pl.col("game_id").is_in(games)
    ).with_columns(use_expr(key_grp).alias("use"))
    rows = []
    for (mid,), m in mates.group_by(["gsis_id"]):
        u = dict(m.select("game_id", "use").iter_rows())
        a = [u[g] for g in in_g if g in u]
        b = [u[g] for g in out_g if g in u]
        if len(a) < USAGE_MIN_WITH or len(b) < USAGE_MIN_WITHOUT:
            continue
        rows.append({
            "gsis_id": mid, "name": m["name"][0], "grp": m["grp"][0],
            "with": float(np.mean(a)), "without": float(np.mean(b)), "n_with": len(a), "n_without": len(b),
            "games": [g for g in games if g in u],
        })  # fmt: skip
    return rows, len(out_g), len(in_g)


def absent(s: dict) -> bool:
    """Out or in doubt for this game, as the Preview's Key absences reads it (`absenceWords`)."""
    return bool(
        s.get("reserve") or s.get("status") in ("Out", "Doubtful", "Questionable") or s.get("doubt")
    )


def usage_splits(
    team: str,
    starters: list[dict],
    games: list[str],
    snaps: pl.DataFrame,
    usage: pl.DataFrame,
    unavailable: set[str],
    history: dict | None,
) -> list[dict]:
    """For each key WR/TE/RB out or in doubt this game: the teammates whose targets (touches for a
    back) moved by `USAGE_GAP`+ a game in the games he sat. `games`: the team's games so far, in
    order; `unavailable`: players not playing this week (never named as the one who gains)."""
    lab = usage_label((history or {}).get("usage") or {})
    recent = set(games[-RECENT_TEAM_GAMES:])
    out: list[dict] = []
    named: set[str] = set()
    for s in starters:
        if not (s.get("key") and s.get("grp") in USAGE_GROUPS and absent(s)):
            continue
        rows, _, _ = shifts(s["gsis_id"], games, snaps, usage, team, s.get("grp"))
        keep = [
            r for r in rows
            if abs(r["without"] - r["with"]) >= USAGE_GAP and r["gsis_id"] not in unavailable
            and recent & set(r["games"])
        ]  # fmt: skip
        keep.sort(key=lambda r: -abs(r["without"] - r["with"]))
        for r in keep[:MAX_MATES]:
            if r["gsis_id"] in named:
                continue  # two key players sat the same games: name the teammate once
            named.add(r["gsis_id"])
            what = "touches" if s.get("grp") == "RB" else "targets"
            out.append({
                "kind": "usage", "team": team, "player": s.get("player"), "player_id": s["gsis_id"],
                "player_grp": s.get("grp"), "mate": r["name"], "mate_id": r["gsis_id"], "mate_grp": r["grp"],
                "unit": what, "value": _r(r["without"], 1), "other": _r(r["with"], 1),
                "games": r["n_without"], "games_other": r["n_with"],
                "direction": "up" if r["without"] > r["with"] else "down",
                "sentence": f"When {s.get('player')} sat ({r['n_without']} games): {r['name']} "
                            f"{r['without']:.1f} {what} a game, {r['with']:.1f} in the "
                            f"{r['n_with']} games they played together.",
                "sub": None,
                "label_text": lab,
            })  # fmt: skip
    return out


def usage_label(h: dict) -> str | None:
    if not h or h.get("carry") is None or not h.get("n"):
        return None
    return (
        f"Shifts like this held about {h['carry'] * 100:.0f}% the next time a key player sat, and "
        f"{h['same_way'] * 100:.0f}% went the same way ({h['n']:,} cases, 2016-2025)."
    )


# ------------------------------------------------------------------------------------------ history


def _slope(x, y) -> float | None:
    x, y = np.asarray(x, float), np.asarray(y, float)
    return float(np.polyfit(x, y, 1)[0]) if len(x) > 10 and np.ptp(x) > 0 else None


def study_last4(
    vals: pl.DataFrame, sd: dict[str, float], seasons=HISTORY_SEASONS, seed: int = 11
) -> dict:
    """As of every week from 8 with four games left: each team-phase's last-4 gap, the same on the
    games shuffled, and the next four games (adjusted by the opponents' full-season level)."""
    rng = np.random.default_rng(seed)
    x, y, real, nul = [], [], [], []
    for s in range(seasons[0], seasons[1] + 1):
        sv = vals.filter(pl.col("season") == s)
        if sv.is_empty():
            continue
        last = int(sv["week"].max())
        full = trends.adjusted(sv, last + 1)
        fut_by = {t: d for (t,), d in full.group_by(["team"])}
        for W in range(HISTORY_FROM_WEEK, last - FUTURE + 3):
            for (t,), d in trends.adjusted(sv, W).group_by(["team"]):
                f = fut_by[t].filter(pl.col("week") >= W).head(FUTURE)
                if f.height < FUTURE - 1:
                    continue
                d = d.sort("week")
                for phase in PHASE_FEATURE:
                    v = d[phase].drop_nulls().to_numpy()
                    g = last_n_gap(v)
                    fut = f[phase].drop_nulls()
                    if g is None or fut.is_empty() or not sd.get(phase):
                        continue
                    z = (g[0] - g[1]) / sd[phase]
                    pv = rng.permutation(v[np.isfinite(v)])
                    real.append(abs(z) >= LAST_GAP_SD)
                    nul.append(abs(pv[-LAST_N:].mean() - pv.mean()) / sd[phase] >= LAST_GAP_SD)
                    if abs(z) >= LAST_GAP_SD:
                        x.append(z)
                        y.append((float(fut.mean()) - g[1]) / sd[phase])
    return {
        "n": len(x),
        "cases": len(real),
        "fire_rate": _r(float(np.mean(real))) if real else None,
        "noise_rate": _r(float(np.mean(nul))) if nul else None,
        "carry": _r(_slope(x, y)),
    }


def study_usage(
    snaps: pl.DataFrame, usage: pl.DataFrame, value: pl.DataFrame, seasons=USAGE_SEASONS
) -> dict:
    """As of every other week from 8: each team's most valuable WR, TE and RB (player value as of
    the week), teammates' shifts of `USAGE_GAP`+ over `USAGE_MIN_WITHOUT`+ games he sat, and their
    next four games: how much of the shift showed when he sat again (`carry`), when he was back
    (`back`), and how often it went the same way (`same_way`)."""
    xo, yo, xi, yi = [], [], [], []
    for s in range(seasons[0], seasons[1] + 1):
        sn, us = snaps.filter(pl.col("season") == s), usage.filter(pl.col("season") == s)
        vs = value.filter((pl.col("season") == s) & pl.col("grp").is_in(list(USAGE_GROUPS)))
        if us.is_empty() or vs.is_empty():
            continue
        tg = us.select("week", "game_id", "team").unique().sort("week")
        last = int(tg["week"].max())
        for W in range(HISTORY_FROM_WEEK, last - 2, 2):
            lw = vs.filter(pl.col("week") < W)
            if lw.is_empty():
                continue
            lw = lw.filter((pl.col("week") == lw["week"].max()) & (pl.col("value_pts") > 0))
            keys = lw.sort("value_pts", descending=True).group_by(["team", "grp"]).head(1)
            for kr in keys.iter_rows(named=True):
                t, k = kr["team"], kr["gsis_id"]
                games_t = tg.filter(pl.col("team") == t)
                past = games_t.filter(pl.col("week") < W)["game_id"].to_list()
                fut = games_t.filter(pl.col("week") >= W).head(FUTURE)["game_id"].to_list()
                rows, _, _ = shifts(k, past, sn, us, t, kr["grp"])
                rows = [r for r in rows if abs(r["without"] - r["with"]) >= USAGE_GAP]
                if not rows:
                    continue
                ks = dict(sn.filter(pl.col("gsis_id") == k).select("game_id", "share").iter_rows())
                fo = [g for g in fut if ks.get(g, 0.0) < OUT_SHARE]
                fi = [g for g in fut if ks.get(g, 0.0) >= IN_SHARE]
                for r in rows:
                    u = dict(us.filter((pl.col("gsis_id") == r["gsis_id"]) & pl.col("game_id").is_in(fut)).select("game_id", use_expr(kr["grp"])).iter_rows())  # fmt: skip
                    a = [u[g] for g in fo if g in u]
                    b = [u[g] for g in fi if g in u]
                    gap = r["without"] - r["with"]
                    if a:
                        xo.append(gap)
                        yo.append(float(np.mean(a)) - r["with"])
                    if b:
                        xi.append(gap)
                        yi.append(float(np.mean(b)) - r["with"])
    xo_, yo_ = np.array(xo), np.array(yo)
    return {
        "n": len(xo),
        "carry": _r(_slope(xo, yo)),
        "back": _r(_slope(xi, yi)),
        "same_way": _r(float(np.mean(xo_ * yo_ > 0))) if len(xo) else None,
    }


def history_path(paths: Paths) -> Path:
    return paths.marts / "derived" / "stat_splits_history.json"


def run_study(paths: Paths) -> dict:
    th = trends.ensure_history(paths)
    sd = {k: v.get("sd_team") for k, v in (th.get("phases") or {}).items()}
    out: dict = {"version": HISTORY_VERSION,
                 "rules": {"last_n": LAST_N, "last_gap_sd": LAST_GAP_SD, "usage_gap": USAGE_GAP,
                           "usage_min_without": USAGE_MIN_WITHOUT, "usage_min_with": USAGE_MIN_WITH}}  # fmt: skip
    out["last4"] = study_last4(trends.load_values(paths), sd)
    vf = paths.marts / "derived" / "player_value.parquet"
    if vf.exists():
        snaps, usage = usage_frames(paths, *USAGE_SEASONS)
        value = pl.read_parquet(vf).with_columns(pl.col("team").replace(_aliases()))
        out["usage"] = study_usage(snaps, usage, value)
    f = history_path(paths)
    f.parent.mkdir(parents=True, exist_ok=True)
    f.write_text(json.dumps(out, indent=1))
    return out


def ensure_history(paths: Paths) -> dict:
    """The stored labels, measured first if missing or from another version (a few minutes)."""
    f = history_path(paths)
    if f.exists():
        h = json.loads(f.read_text())
        if h.get("version") == HISTORY_VERSION:
            return h
    return run_study(paths)


# --------------------------------------------------------------------------------------------- site


def team_splits(
    vals: pl.DataFrame,
    season: int,
    week: int,
    stories: dict[str, list[dict]],
    starters: dict[str, list[dict]],
    snaps: pl.DataFrame,
    usage: pl.DataFrame,
    unavailable: set[str],
    history: dict,
) -> dict[str, list[dict]]:
    """Every team's splits going into `week` of `season`, from games with week < `week` only.
    `stories`: team -> Recent form's stories; `starters`: team -> this week's health starters."""
    adj = trends.adjusted(vals.filter(pl.col("season") == season), week)
    if adj.is_empty():
        return {}
    sn = snaps.filter((pl.col("season") == season) & (pl.col("week") < week))
    us = usage.filter((pl.col("season") == season) & (pl.col("week") < week))
    th = {"phases": ((history or {}).get("trends") or {}).get("phases") or {}}
    out: dict[str, list[dict]] = {}
    for (team,), d in adj.group_by(["team"]):
        d = d.sort("week")
        q = qb_splits(team, stories.get(team, []), th)
        lst = last4_splits(team, d, history, {x["feature"] for x in q})
        u = usage_splits(team, starters.get(team, []), d["game_id"].to_list(), sn, us, unavailable, history)  # fmt: skip
        if q or lst or u:
            out[team] = q + lst + u
    return out


def site_file(
    paths: Paths,
    season: int,
    week: int,
    form_teams: dict[str, dict],
    health: dict[str, dict],
    injuries: list[dict],
) -> dict:
    """team -> its splits going into `week` (teams with none are left out)."""
    hist = dict(ensure_history(paths))
    hist["trends"] = trends.ensure_history(paths)
    canon = lambda t: _aliases().get(t, t)
    stories = {canon(t): (f or {}).get("stories", []) for t, f in (form_teams or {}).items()}
    starters = {
        canon(t): (h.get("now") or {}).get("starters", [])
        for t, h in (health or {}).items()
        if (h.get("now") or {}).get("week") == week
    }
    unavailable = {
        s["gsis_id"] for st in starters.values() for s in st
        if s.get("reserve") or s.get("status") in ("Out", "Doubtful")
    } | {
        r["gsis_id"] for r in injuries or []
        if r.get("week") == week and r.get("status") in ("Out", "Doubtful") and r.get("gsis_id")
    }  # fmt: skip
    snaps, usage = usage_frames(paths, season, season)
    return team_splits(
        trends.load_values(paths), season, week, stories, starters, snaps, usage, unavailable, hist
    )
