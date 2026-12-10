"""Recent form (M34): where a team's recent play differs from its season, and how much that has meant.

Context only: nothing here reaches a line, a feature or the lock. Sentences are templates filled from
computed numbers. Reads the SQL model `team_phase_week` (one row per team-game by phase), `games`,
the retro files (the deserved-to-win margin) and, for the next game, the depth chart.

**Detection.** Per team and phase, each game's value is opponent-adjusted: the opponent's season-to-
date level on the partner phase (what its defense allows against our offense, and so on), from its
other games before the as-of week, shrunk toward the league with `K_SHRINK` games of prior. The best
single change point splits the team's games so far into "before" and "since" (at least `MIN_SEG`
games on each side) by the two-sample t statistic. A shift is flagged when |t| >= `T_FLAG` and the
gap is at least `MIN_GAP_SD` of the league's spread of team-season values. The same search on a
team's games in shuffled order flags about as many (the history study's `noise_rate`), so a flag says
"this is large", not "this is real": every flag carries its phase's history label, what past flagged
shifts did over the next four games.

**Stories.** A quarterback change (the starter from the plays for past games, the next game's from
the depth chart, never the schedule column), a record that turned (wins and losses split the same way,
paired with the deserved-to-win margin before and since), and the flagged phase shifts, with a cause
attached when a quarterback change lines up with the change point. `preview` marks the ones the
game page shows (a cause or a record that turned); plain phase shifts are for the team page.

**Point in time.** `team_form(..., week=w)` reads only games with week < w of the season, and the
history study measures each label on 2006-2025 the same way (as of each week from 8 on, the next four
games as the outcome). Pure apart from `load_*` and `study`/`ensure_history`.
"""

from __future__ import annotations

import json
from dataclasses import dataclass
from pathlib import Path

import numpy as np
import polars as pl

from nfl.config import Paths

K_SHRINK = 4.0  # opponent's season-to-date level shrunk toward the league with 4 games of prior
MIN_SEG = 3  # games on each side of a change point
T_FLAG = 3.0  # |t| of the best split; ~95th percentile of the same search on shuffled seasons
MIN_GAP_SD = 0.5  # and the gap at least half the league's spread of team-season values
RECORD_GAP = 0.5  # a record "turned": win share since minus before, at least this
RECORD_MIN_AFTER = 4  # and at least this many games since
FUTURE = 4  # the history labels' outcome: the next four games
HISTORY_SEASONS = (2006, 2025)
HISTORY_FROM_WEEK = 8
HISTORY_VERSION = 2  # v2: the shuffled search's size rule reads only the shuffled split
MAX_SHIFTS = 3  # per team, biggest first


@dataclass(frozen=True)
class Phase:
    id: str
    label: str
    partner: str  # the opponent's phase that this one is adjusted by
    self_opp: bool  # partner is the same phase seen from the other side (net values)
    higher_better: bool
    unit: str  # epa_play | epa_dropback | epa_rush | rate | points
    noun: str  # in sentences: "passing offense"


PHASES: tuple[Phase, ...] = (
    Phase("overall", "Overall", "overall", True, True, "epa_play", "overall play"),
    Phase("offense", "Offense", "defense", False, True, "epa_play", "offense"),
    Phase("defense", "Defense", "offense", False, False, "epa_play", "defense"),
    Phase("passing", "Passing offense", "pass_defense", False, True, "epa_dropback", "passing offense"),
    Phase("pass_defense", "Pass defense", "passing", False, False, "epa_dropback", "pass defense"),
    Phase("rushing", "Rushing offense", "run_defense", False, True, "epa_rush", "rushing offense"),
    Phase("run_defense", "Run defense", "rushing", False, False, "epa_rush", "run defense"),
    Phase("protection", "Pass protection", "pass_rush", False, False, "rate", "pass protection"),
    Phase("pass_rush", "Pass rush", "protection", False, True, "rate", "pass rush"),
    Phase("special_teams", "Special teams", "special_teams", True, True, "points", "special teams"),
)  # fmt: skip
BY_ID = {p.id: p for p in PHASES}
# Turnovers are not a phase here: in the history study the recent stretch had no weight at all for
# the next four games (below zero), so a turnover swing is never flagged.

UNIT_TEXT = {
    "epa_play": "EPA a play",
    "epa_dropback": "EPA a dropback",
    "epa_rush": "EPA a rush",
    "rate": "sacks a dropback",
    "points": "points a game",
}


# ------------------------------------------------------------------------------------------ values


def game_values(tpw: pl.DataFrame) -> pl.DataFrame:
    """Per team-game phase values (raw) from `team_phase_week`, regular season only."""
    c = pl.col
    return tpw.filter(c("season_type") == "REG").select(
        "season", "week", "game_id", "team", "opp", "qb_id", "qb_name",
        (c("epa_off") / c("plays_off") - c("epa_def") / c("plays_def")).alias("overall"),
        (c("epa_off") / c("plays_off")).alias("offense"),
        (c("epa_def") / c("plays_def")).alias("defense"),
        (c("pass_epa_off") / c("dropbacks_off")).alias("passing"),
        (c("pass_epa_def") / c("dropbacks_def")).alias("pass_defense"),
        (c("rush_epa_off") / c("rushes_off")).alias("rushing"),
        (c("rush_epa_def") / c("rushes_def")).alias("run_defense"),
        (c("sacks_off") / c("dropbacks_off")).alias("protection"),
        (c("sacks_def") / c("dropbacks_def")).alias("pass_rush"),
        c("st_epa").alias("special_teams"),
    ).with_columns(  # 0/0 and x/0 (no dropbacks) are missing, not NaN or inf
        [pl.when(c(p.id).is_finite()).then(c(p.id)).alias(p.id) for p in PHASES]
    )  # fmt: skip


def adjusted(vals: pl.DataFrame, before_week: int) -> pl.DataFrame:
    """One season's games with week < before_week, each phase opponent-adjusted from those games only.

    For team T against O in game g: adj = n/(n+K) x (O's mean of the partner phase over its other
    games - the league's mean), and the adjusted value is v - adj (v + adj for net phases, where a
    strong opponent pulls the value down)."""
    past = vals.filter(pl.col("week") < before_week)
    if past.is_empty():
        return past
    partners = sorted({p.partner for p in PHASES})
    sums = past.group_by("team").agg(
        [pl.col(q).sum().alias(f"s_{q}") for q in partners]
        + [pl.col(q).count().alias(f"n_{q}") for q in partners]
    )
    lg = {q: past[q].mean() for q in partners}
    # the opponent's own row in this game (its value to leave out of its mean)
    own = past.select(
        "game_id", pl.col("team").alias("opp"), *[pl.col(q).alias(f"g_{q}") for q in partners]
    )
    df = past.join(sums.rename({"team": "opp"}), on="opp", how="left").join(
        own, on=["game_id", "opp"], how="left"
    )
    out = []
    for p in PHASES:
        q = p.partner
        g = pl.col(f"g_{q}")
        n = pl.col(f"n_{q}") - g.is_not_null().cast(pl.Int64)
        mean = (pl.col(f"s_{q}") - g.fill_null(0.0)) / n
        shrink = (n / (n + K_SHRINK)) * (mean - (lg[q] if lg[q] is not None else 0.0))
        adj = pl.when(n > 0).then(shrink).otherwise(0.0)
        v = pl.col(p.id) + adj if p.self_opp else pl.col(p.id) - adj
        out.append(v.alias(p.id))
    keep = ["season", "week", "game_id", "team", "opp", "qb_id", "qb_name"]
    return df.select(*keep, *out).sort("team", "week")


# ------------------------------------------------------------------------------------ change point


@dataclass(frozen=True)
class Split:
    t: float
    before: float
    after: float
    start: int  # index of the first game "since"
    n_before: int
    n_after: int


def change_point(v: np.ndarray, min_seg: int = MIN_SEG) -> Split | None:
    """The single split of `v` (games in order, no NaN) with the largest |t| (pooled variance),
    `min_seg` games or more on each side; None when there are too few games or no spread."""
    n = len(v)
    best: Split | None = None
    for t in range(min_seg, n - min_seg + 1):
        a, b = v[:t], v[t:]
        ss = ((a - a.mean()) ** 2).sum() + ((b - b.mean()) ** 2).sum()
        if n <= 2 or ss <= 0:
            continue
        sp = np.sqrt(ss / (n - 2))
        st = (b.mean() - a.mean()) / (sp * np.sqrt(1 / len(a) + 1 / len(b)))
        if best is None or abs(st) > abs(best.t):
            best = Split(float(st), float(a.mean()), float(b.mean()), t, len(a), len(b))
    return best


# ---------------------------------------------------------------------------------------- history


def _wins(games: pl.DataFrame) -> pl.DataFrame:
    """Per team-game (regular season, played): week, margin, win (1, 0.5, 0), on current codes."""
    from nfl.models.elo import TEAM_ALIASES

    g = games.filter((pl.col("game_type") == "REG") & pl.col("result").is_not_null())
    al = lambda c: pl.col(c).replace(TEAM_ALIASES)
    both = pl.concat(
        [
            g.select("season", "week", "game_id", al("home_team").alias("team"),
                     pl.col("result").cast(pl.Float64).alias("margin"), pl.lit(True).alias("is_home")),
            g.select("season", "week", "game_id", al("away_team").alias("team"),
                     (-pl.col("result")).cast(pl.Float64).alias("margin"), pl.lit(False).alias("is_home")),
        ]
    )  # fmt: skip
    win = (
        pl.when(pl.col("margin") > 0).then(1.0).when(pl.col("margin") < 0).then(0.0).otherwise(0.5)
    )
    return both.with_columns(win.alias("win")).sort("season", "team", "week")


def _slope(x: np.ndarray, y: np.ndarray) -> float | None:
    return float((x @ y) / (x @ x)) if len(x) and (x @ x) > 0 else None


def study(vals: pl.DataFrame, wins: pl.DataFrame, seasons=HISTORY_SEASONS, seed: int = 7) -> dict:
    """The history labels, measured on `seasons` (2006-2025): for every team as of every week from
    `HISTORY_FROM_WEEK` with at least `FUTURE - 1` games left, the change point on the adjusted
    values so far, the same search on the games shuffled, and the next `FUTURE` games (adjusted by
    their opponents' full-season level, the truth as best known).

    Per phase: how often a shift is flagged (real) and how often the shuffled search flags one
    (noise); among flagged shifts, the share of the gap the next four games kept (`carry`, the slope
    of next-minus-before on since-minus-before) and how often they were closer to the new level than
    the old (`held`); the league's spread of team-season values (`sd_team`) for the size rule.
    Also: starting quarterbacks back from an absence, new quarterbacks who kept the job, and records
    that turned (next-four win rate by the stretch's point margin)."""
    rng = np.random.default_rng(seed)
    lo, hi = seasons
    acc: dict[str, dict[str, list]] = {p.id: {"real": [], "null": [], "x": [], "y": [], "gapok": []} for p in PHASES}  # fmt: skip
    sd_team: dict[str, list[float]] = {p.id: [] for p in PHASES}
    qb_back: list[tuple[float, float, float]] = []
    qb_new: list[tuple[float, float, float]] = []
    rec: list[tuple[float, float, float, float]] = []  # diff, after margin, future win, sign

    for s in range(lo, hi + 1):
        sv = vals.filter(pl.col("season") == s)
        if sv.is_empty():
            continue
        last = int(sv["week"].max())
        full = adjusted(sv, last + 1)
        for p in PHASES:
            sd_team[p.id].append(float(full.group_by("team").agg(pl.col(p.id).mean())[p.id].std()))
        sd_now = {p.id: float(np.mean(sd_team[p.id][-1:])) for p in PHASES}
        fut_by = {t: d for (t,), d in full.group_by(["team"])}
        for W in range(HISTORY_FROM_WEEK, last - FUTURE + 3):
            adj = adjusted(sv, W)
            for (t,), d in adj.group_by(["team"]):
                f = fut_by[t].filter(pl.col("week") >= W).head(FUTURE)
                if f.height < FUTURE - 1:
                    continue
                for p in PHASES:
                    v = d[p.id].drop_nulls().to_numpy()
                    if len(v) < 2 * MIN_SEG:
                        continue
                    cp = change_point(v)
                    nul = change_point(rng.permutation(v))
                    fut = f[p.id].drop_nulls()
                    if cp is None or nul is None or fut.is_empty():
                        continue
                    a = acc[p.id]
                    a["real"].append(abs(cp.t))
                    a["null"].append(abs(nul.t))
                    big = abs(cp.after - cp.before) >= MIN_GAP_SD * sd_now[p.id]
                    a["gapok"].append(abs(nul.after - nul.before) >= MIN_GAP_SD * sd_now[p.id])
                    if abs(cp.t) >= T_FLAG and big:
                        a["x"].append(cp.after - cp.before)
                        a["y"].append(float(fut.mean()) - cp.before)
        # quarterbacks, on the full-season adjusted passing values
        for (t,), d in full.group_by(["team"]):
            d = d.sort("week")
            runs: list[list] = []
            for i, q in enumerate(d["qb_id"].to_list()):
                if runs and runs[-1][0] == q:
                    runs[-1][2] = i + 1
                else:
                    runs.append([q, i, i + 1])
            pv = d["passing"].to_numpy()
            for i in range(len(runs) - 1):
                A, B = runs[i], runs[i + 1]
                if A[0] is None or A[2] - A[1] < 3:
                    continue
                before = np.nanmean(pv[A[1] : A[2]])
                if i + 2 < len(runs):
                    C = runs[i + 2]
                    if C[0] == A[0] and B[2] - B[1] >= 2 and C[2] - C[1] >= 2:
                        during = np.nanmean(pv[B[1] : B[2]])
                        after = np.nanmean(pv[C[1] : min(C[2], C[1] + FUTURE)])
                        qb_back.append((before, during, after))
                if B[0] is not None and B[2] - B[1] >= 5:
                    early = np.nanmean(pv[B[1] : B[1] + 3])
                    later = np.nanmean(pv[B[1] + 3 : min(B[2], B[1] + 3 + FUTURE)])
                    qb_new.append((before, early, later))
        # records that turned
        for (t,), d in wins.filter(pl.col("season") == s).group_by(["team"]):
            d = d.sort("week")
            w, m = d["win"].to_numpy(), d["margin"].to_numpy()
            for k in range(HISTORY_FROM_WEEK - 1, len(w) - FUTURE + 1):
                r = record_turn(w[:k], m[:k])
                if r is not None:
                    rec.append((r["diff"], r["after_margin"], float(w[k : k + FUTURE].mean()), np.sign(r["diff"])))  # fmt: skip

    phases = {}
    for p in PHASES:
        a = acc[p.id]
        real, nul = np.array(a["real"]), np.array(a["null"])
        x, y = np.array(a["x"]), np.array(a["y"])
        gapok = np.array(a["gapok"], dtype=bool)
        phases[p.id] = {
            "n": len(real),
            "flagged": len(x),
            "flag_rate": _r(len(x) / len(real)) if len(real) else None,
            "noise_rate": _r(float(((nul >= T_FLAG) & gapok).mean())) if len(nul) else None,
            "carry": _r(_slope(x, y)),
            "held": _r(float(np.mean((y / np.where(x == 0, np.nan, x)) > 0.5))) if len(x) else None,
            "sd_team": _r(float(np.nanmean(sd_team[p.id])), 5),
        }
    qa = np.array(qb_back) if qb_back else np.zeros((0, 3))
    qn = np.array(qb_new) if qb_new else np.zeros((0, 3))
    ra = np.array(rec) if rec else np.zeros((0, 4))
    hot, cold = ra[:, 3] > 0, ra[:, 3] < 0
    big_hot, big_cold = ra[:, 1] >= 5, ra[:, 1] <= -5

    def rate(mask) -> dict:
        return {
            "n": int(mask.sum()),
            "next_win": _r(float(ra[mask, 2].mean())) if mask.any() else None,
        }

    return {
        "version": HISTORY_VERSION,
        "seasons": list(seasons),
        "rules": {"t_flag": T_FLAG, "min_gap_sd": MIN_GAP_SD, "min_seg": MIN_SEG, "future": FUTURE,
                  "record_gap": RECORD_GAP, "k_shrink": K_SHRINK},
        "phases": phases,
        "qb_back": {
            "n": len(qa),
            "recovered": _r(_slope(qa[:, 0] - qa[:, 1], qa[:, 2] - qa[:, 1])) if len(qa) else None,
            "closer_to_before": _r(float(np.mean(np.abs(qa[:, 2] - qa[:, 0]) < np.abs(qa[:, 2] - qa[:, 1])))) if len(qa) else None,
        },
        "qb_new": {
            "n": len(qn),
            "carry": _r(_slope(qn[:, 1] - qn[:, 0], qn[:, 2] - qn[:, 0])) if len(qn) else None,
        },
        "record": {
            "hot_big": rate(hot & big_hot), "hot_close": rate(hot & ~big_hot),
            "cold_big": rate(cold & big_cold), "cold_close": rate(cold & ~big_cold),
        },
    }  # fmt: skip


def _r(x: float | None, nd: int = 3) -> float | None:
    return None if x is None or not np.isfinite(x) else round(float(x), nd)


def history_path(paths: Paths) -> Path:
    return paths.marts / "derived" / "trends_history.json"


def load_values(paths: Paths) -> pl.DataFrame:
    from nfl.sql import runner

    f = runner.output_path(paths, "team_phase_week")
    if not f.exists():
        runner.build(paths, "team_phase_week")
    return game_values(pl.read_parquet(f))


def load_games(paths: Paths) -> pl.DataFrame:
    from nfl import catalog

    con = catalog.connect(paths, only=["games"])
    return con.sql(
        "select game_id, season, week, game_type, home_team, away_team, result, kickoff_utc from games"
    ).pl()


def run_study(paths: Paths) -> dict:
    out = study(load_values(paths), _wins(load_games(paths)))
    f = history_path(paths)
    f.parent.mkdir(parents=True, exist_ok=True)
    f.write_text(json.dumps(out, indent=1))
    return out


def ensure_history(paths: Paths) -> dict:
    """The stored history labels, measured first if missing or from another version."""
    f = history_path(paths)
    if f.exists():
        h = json.loads(f.read_text())
        if h.get("version") == HISTORY_VERSION:
            return h
    return run_study(paths)


# ------------------------------------------------------------------------------------------ record


def record_turn(win: np.ndarray, margin: np.ndarray) -> dict | None:
    """A record that turned: the split of the games so far (at least MIN_SEG before and
    RECORD_MIN_AFTER since) with the largest change in win share, kept when it is at least
    RECORD_GAP. Ties go to the latest split (the shortest "since")."""
    n = len(win)
    best = None
    for t in range(MIN_SEG, n - RECORD_MIN_AFTER + 1):
        d = win[t:].mean() - win[:t].mean()
        if best is None or abs(d) >= abs(best[0]):
            best = (d, t)
    if best is None or abs(best[0]) < RECORD_GAP:
        return None
    d, t = best
    return {"diff": float(d), "start": t, "after_margin": float(margin[t:].mean()),
            "before_margin": float(margin[:t].mean())}  # fmt: skip


def wl(w: np.ndarray) -> str:
    wins, ties = int((w == 1).sum()), int((w == 0.5).sum())
    losses = len(w) - wins - ties
    return f"{wins}-{losses}" + (f"-{ties}" if ties else "")


# ----------------------------------------------------------------------------------------- stories


def fmt_value(p: Phase, v: float) -> str:
    if p.unit == "rate":
        return f"{v * 100:.0f}%"
    if p.unit == "points":
        return f"{v:+.1f}"
    return f"{v:+.2f}"


def _better(p: Phase, before: float, after: float) -> bool:
    return (after > before) == p.higher_better


def _carry_text(h: dict | None, noun: str = "") -> str | None:
    """'kept about half' from the phase's history label."""
    if not h or h.get("carry") is None:
        return None
    c = h["carry"]
    words = ("little of it" if c < 0.25 else "about a third" if c < 0.42 else "about half"
             if c < 0.58 else "about two-thirds" if c < 0.72 else "most of it")  # fmt: skip
    what = f"{noun} shifts" if noun else "shifts"
    return f"Past {what} this size kept {words} over the next four games"


def team_form(
    vals: pl.DataFrame,
    wins: pl.DataFrame,
    season: int,
    week: int,
    history: dict | None,
    deserved: dict[str, float] | None = None,
    next_qb: dict[str, str | None] | None = None,
    qb_names: dict[str, str] | None = None,
    qb_status: dict[str, str] | None = None,
    qb_team: dict[str, str] | None = None,
) -> dict[str, dict]:
    """Every team's recent form going into `week` of `season`, from games with week < `week` only.

    `deserved`: game_id -> the home team's deserved-to-win margin (the retro's); `next_qb`: team ->
    the charted starter's id for its next game; `qb_names`: id -> full name; `qb_status`: id -> a
    word for why he isn't playing ("injured reserve", "out"). Teams with nothing to say get
    `stories: []`."""
    hist = (history or {}).get("phases", {})
    sv = vals.filter(pl.col("season") == season)
    adj = adjusted(sv, week)
    if adj.is_empty():
        return {}
    w_s = wins.filter((pl.col("season") == season) & (pl.col("week") < week))
    # league band per phase: team means so far (adjusted), 10th to 90th percentile
    means = adj.group_by("team").agg([pl.col(p.id).mean() for p in PHASES])
    band = {
        p.id: {
            "lo": _r(means[p.id].quantile(0.1), 4), "hi": _r(means[p.id].quantile(0.9), 4),
            "mid": _r(means[p.id].mean(), 4),
        }
        for p in PHASES
    }  # fmt: skip
    names = qb_names or {}
    out: dict[str, dict] = {}
    for (team,), d in adj.group_by(["team"]):
        d = d.sort("week")
        weeks = d["week"].to_list()
        stories: list[dict] = []
        qb = _qb_story(team, d, w_s, deserved or {}, (next_qb or {}).get(team), names, qb_status or {}, history, qb_team)  # fmt: skip
        if qb:
            stories.append(qb)
        rec = _record_story(team, w_s, deserved or {}, history, qb)
        if rec:
            stories.append(rec)
        shifts = []
        for p in PHASES:
            col = d.select("week", p.id).drop_nulls()
            v = col[p.id].to_numpy()
            if len(v) < 2 * MIN_SEG:
                continue
            cp = change_point(v)
            sd = (hist.get(p.id) or {}).get("sd_team") or float(means[p.id].std() or 0)
            if cp is None or abs(cp.t) < T_FLAG or abs(cp.after - cp.before) < MIN_GAP_SD * sd:
                continue
            since = int(col["week"][cp.start])
            cause = None
            if qb and abs(qb["since_week"] - since) <= _gap_weeks(weeks, since):
                cause = "qb"
            better = _better(p, cp.before, cp.after)
            shifts.append({
                "kind": "shift", "phase": p.id, "label": p.label, "unit": UNIT_TEXT[p.unit],
                "since_week": since, "games_before": cp.n_before, "games_since": cp.n_after,
                "before": _r(cp.before, 4), "since": _r(cp.after, 4), "season": _r(float(v.mean()), 4),
                "band": band[p.id], "higher_better": p.higher_better,
                "direction": "better" if better else "worse", "t": _r(abs(cp.t), 2),
                "size_sd": _r(abs(cp.after - cp.before) / sd if sd else None, 2),
                "cause": cause,
                "history": hist.get(p.id),
                "sentence": f"{p.label} {'better' if better else 'worse'} since Week {since}",
                "sub": f"{fmt_value(p, cp.before)} → {fmt_value(p, cp.after)} {UNIT_TEXT[p.unit]}, "
                       f"opponent-adjusted ({cp.n_before} games before, {cp.n_after} since)",
                "label_text": _carry_text(hist.get(p.id), p.noun),
                "preview": cause is not None,
            })  # fmt: skip
        shifts.sort(key=lambda s: -(s["size_sd"] or 0))
        stories += shifts[:MAX_SHIFTS]
        out[team] = {"team": team, "as_of_week": week, "games": len(weeks), "stories": stories}
    return out


def _gap_weeks(weeks: list[int], since: int) -> int:
    """One game either way, in weeks (a bye between counts as the same game)."""
    i = weeks.index(since) if since in weeks else 0
    lo = weeks[max(i - 1, 0)]
    hi = weeks[min(i + 1, len(weeks) - 1)]
    return max(since - lo, hi - since, 1)


def _deserved_for(w: pl.DataFrame, deserved: dict[str, float]) -> list[float | None]:
    """The team's deserved margin per game of `w` (rows of `_wins`), None where no retro has one."""
    out = []
    for g, is_home in w.select("game_id", "is_home").iter_rows():
        m = deserved.get(g)
        out.append(None if m is None else (m if is_home else -m))
    return out


def _segment_margin(margins: list[float | None]) -> float | None:
    xs = [m for m in margins if m is not None]
    return _r(float(np.mean(xs)), 1) if xs else None


def _record_story(team: str, w_s: pl.DataFrame, deserved: dict, history: dict | None, qb: dict | None) -> dict | None:  # fmt: skip
    d = w_s.filter(pl.col("team") == team).sort("week")
    if d.height < MIN_SEG + RECORD_MIN_AFTER:
        return None
    w, m = d["win"].to_numpy(), d["margin"].to_numpy()
    r = record_turn(w, m)
    if r is None:
        return None
    t = r["start"]
    since = int(d["week"][t])
    dm = _deserved_for(d, deserved)
    have = all(x is not None for x in dm)
    before_m = _segment_margin(dm[:t]) if have else _r(r["before_margin"], 1)
    after_m = _segment_margin(dm[t:]) if have else _r(r["after_margin"], 1)
    hot = r["diff"] > 0
    rh = (history or {}).get("record") or {}
    # the history's buckets are on the point margin, so the label is picked on it too
    big = r["after_margin"] >= 5 if hot else r["after_margin"] <= -5
    key = ("hot_" if hot else "cold_") + ("big" if big else "close")
    moved = (after_m or 0) - (before_m or 0)
    play = ("and the play improved too" if hot and moved >= 4
            else "though the play fell off" if hot and moved <= -4
            else "but the play didn't change much" if hot
            else "and the play fell off too" if moved <= -4
            else "though the play improved" if moved >= 4
            else "but the play held up")  # fmt: skip
    by_qb = bool(qb) and abs(qb["since_week"] - since) <= _gap_weeks(d["week"].to_list(), since)
    what = "deserved-to-win margin" if have else "point margin"
    return {
        "kind": "record", "since_week": since, "record": wl(w), "record_before": wl(w[:t]), "record_since": wl(w[t:]),
        "direction": "better" if hot else "worse",
        "margin_kind": "deserved" if have else "points",
        "margin_before": before_m, "margin_since": after_m,
        "cause": "qb" if by_qb else None,
        "history": rh.get(key),
        "sentence": f"{wl(w[t:])} since Week {since} ({wl(w[:t])} before), {play}",
        "sub": f"{what} {before_m:+.0f} → {after_m:+.0f} a game" if before_m is not None and after_m is not None else None,
        "label_text": _record_label(rh, hot, big),
        "preview": not by_qb,  # the QB story says it already
    }  # fmt: skip


def _record_label(rh: dict, hot: bool, big: bool) -> str | None:
    a = rh.get(("hot_" if hot else "cold_") + "big")
    b = rh.get(("hot_" if hot else "cold_") + "close")
    if not a or not b or a.get("next_win") is None or b.get("next_win") is None:
        return None
    kind = "won" if hot else "lost"
    mine, other = (a, b) if big else (b, a)
    how = f"{kind} by 5+ points a game" if big else "played close games"
    alt = "close games" if big else f"{kind} by 5+"
    return (f"Teams whose record turned like this and {how} won {mine['next_win'] * 100:.0f}% of "
            f"their next four ({other['next_win'] * 100:.0f}% with {alt}; 2006-2025)")  # fmt: skip


def _qb_story(team, d, w_s, deserved, next_qb, names, status, history, qb_team=None) -> dict | None:
    """The team's quarterback situation when the starter changed: the usual starter (most starts this
    season) against whoever has started since, with and without, and what to watch for."""
    qbs = d["qb_id"].to_list()
    weeks = d["week"].to_list()
    if not qbs or qbs[-1] is None:
        return None
    counts: dict[str, int] = {}
    for q in qbs:
        if q is not None:
            counts[q] = counts.get(q, 0) + 1
    usual = max(counts, key=lambda q: (counts[q], -qbs.index(q)))
    last = qbs[-1]
    # the stretch at the end without the usual starter
    i = len(qbs)
    while i > 0 and qbs[i - 1] != usual:
        i -= 1
    gone = len(qbs) - i
    if usual == last or gone < 2 or counts[usual] < 3:
        # the usual starter is playing; a return after a stretch away is still worth a line
        return (
            _qb_back(team, d, w_s, deserved, next_qb, names, usual, history)
            if usual == last
            else None
        )
    since = int(weeks[i])
    w_team = w_s.filter(pl.col("team") == team).sort("week")
    with_ids = set(d.filter(pl.col("qb_id") == usual)["game_id"].to_list())
    without_ids = set(d["game_id"][i:].to_list())
    nm = lambda q: names.get(q) or (d.filter(pl.col("qb_id") == q)["qb_name"].first() or "?")
    replacements = list(dict.fromkeys(qbs[i:]))

    def side(ids: set) -> dict:
        sub = d.filter(pl.col("game_id").is_in(list(ids)))
        ww = w_team.filter(pl.col("game_id").is_in(list(ids)))
        dm = _deserved_for(ww, deserved)
        return {
            "games": sub.height, "record": wl(ww["win"].to_numpy()) if ww.height else None,
            "passing": _r(sub["passing"].mean(), 4), "offense": _r(sub["offense"].mean(), 4),
            "deserved": _segment_margin(dm),
        }  # fmt: skip

    w_, wo = side(with_ids), side(without_ids)
    back = next_qb == usual
    st = status.get(usual)
    now_on = (qb_team or {}).get(usual)
    left = now_on is not None and now_on != team
    sd = (((history or {}).get("phases") or {}).get("passing") or {}).get("sd_team") or 0.13
    gap = abs((wo["passing"] or 0) - (w_["passing"] or 0))
    if not (left or st or back or gap >= MIN_GAP_SD * sd):
        return None  # a change that made no difference to the passing game isn't a story
    qh = (history or {}).get("qb_back") or {}
    qn = (history or {}).get("qb_new") or {}
    watch = None
    if back:
        watch = f"{nm(usual)} is listed to start again this week."
    elif not left and st:
        watch = f"Watch for {nm(usual)}'s return ({st})."
    if left:
        sentence = (
            f"{wo['record']} since {nm(usual)} left (Week {since}, now {now_on})"
            f" · {w_['record']} with him"
        )
    else:
        sentence = (
            f"{wo['record']} without {nm(usual)} since Week {since} · {w_['record']} with him"
        )
    if back or (st and not left):
        label = (
            (
                f"Past starting quarterbacks back from 2+ games out took their passing offense about "
                f"{qh['recovered'] * 100:.0f}% of the way back to its level with them "
                f"({qh['n']} returns, 2006-2025)"
            )
            if qh.get("recovered") is not None
            else None
        )
        hist = qh or None
    else:
        label = (
            (
                f"A new starter's first three games carried about {qn['carry'] * 100:.0f}% of their gap "
                f"into the next four ({qn['n']} new starters, 2006-2025)"
            )
            if qn.get("carry") is not None
            else None
        )
        hist = qn or None
    return {
        "kind": "qb", "since_week": since, "usual": nm(usual), "usual_id": usual,
        "starters_since": [nm(q) for q in replacements], "with": w_, "without": wo,
        "back_this_week": back, "status": st, "now_on": now_on if left else None,
        "direction": "worse" if (wo["passing"] or 0) < (w_["passing"] or 0) else "better",
        "history": hist,
        "sentence": sentence,
        "sub": f"Passing offense {w_['passing']:+.2f} with him ({w_['games']} games), "
               f"{wo['passing']:+.2f} since ({wo['games']}) EPA a dropback, opponent-adjusted"
               if w_["passing"] is not None and wo["passing"] is not None else None,
        "watch": watch,
        "label_text": label,
        "preview": True,
    }  # fmt: skip


def _qb_back(team, d, w_s, deserved, next_qb, names, usual, history) -> dict | None:
    """The usual starter returned in his last game(s) after missing 2+: a short 'back' story."""
    qbs = d["qb_id"].to_list()
    i = len(qbs)
    while i > 0 and qbs[i - 1] == usual:
        i -= 1
    j = i
    while j > 0 and qbs[j - 1] != usual:
        j -= 1
    missed = i - j
    if missed < 2 or j == 0 or len(qbs) - i > 2:
        return None  # never away, away from the start, or back for long enough to be the norm
    qh = (history or {}).get("qb_back") or {}
    nm = names.get(usual) or d.filter(pl.col("qb_id") == usual)["qb_name"].first()
    sub = d.filter(pl.col("qb_id") == usual)
    gone = d[j:i]
    return {
        "kind": "qb_back", "since_week": int(d["week"][i]), "usual": nm, "usual_id": usual,
        "missed": missed, "with": {"games": sub.height, "passing": _r(sub["passing"].mean(), 4)},
        "without": {"games": gone.height, "passing": _r(gone["passing"].mean(), 4)},
        "direction": "better", "history": qh or None,
        "sentence": f"{nm} back since Week {int(d['week'][i])} after missing {missed} games",
        "sub": None, "watch": None,
        "label_text": (f"Past starting quarterbacks back from 2+ games out took their passing offense "
                       f"about {qh['recovered'] * 100:.0f}% of the way back ({qh['n']} returns, 2006-2025)")
                       if qh.get("recovered") is not None else None,
        "preview": True,
    }  # fmt: skip


# ------------------------------------------------------------------------------------------- site

ROSTER_WORDS = {"RES": "on injured reserve", "INA": "inactive", "PUP": "on the PUP list"}


def load_deserved(paths: Paths, season: int) -> dict[str, float]:
    """game_id -> the home team's deserved-to-win margin, from the season's retro files."""
    out = {}
    for f in sorted((paths.marts / "retro" / f"season={season}").glob("*.json")):
        try:
            d = json.loads(f.read_text())
            m = (d.get("deserved") or {}).get("margin_home")
        except OSError, ValueError:
            continue
        if m is not None and d.get("game_id"):
            out[d["game_id"]] = float(m)
    return out


def _next_qbs(paths: Paths, games: pl.DataFrame, now) -> dict[str, str | None]:
    """team -> the charted starter's id for its next game not yet kicked off (depth chart)."""
    from nfl.features import availability
    from nfl.models.elo import TEAM_ALIASES

    up = games.filter(pl.col("kickoff_utc").dt.replace_time_zone(None) > now)
    if up.is_empty():
        return {}
    ch = availability.charted_qb1(up, availability.load_depth(paths), now)
    first = (
        up.select("game_id", "kickoff_utc", "home_team", "away_team")
        .unpivot(index=["game_id", "kickoff_utc"], value_name="team")
        .sort("kickoff_utc")
        .unique("team", keep="first")
    )
    nxt = first.join(ch, on=["game_id", "team"], how="left")
    return {TEAM_ALIASES.get(t, t): q for t, q in nxt.select("team", "qb1").iter_rows()}


def _names_and_status(paths: Paths, season: int, week: int) -> tuple[dict, dict, dict]:
    from nfl import catalog
    from nfl.models.elo import TEAM_ALIASES

    con = catalog.connect(paths, only=["players", "rosters_weekly", "injuries"])
    names = dict(
        con.sql("select gsis_id, display_name from players where gsis_id is not null").fetchall()
    )
    status: dict[str, str] = {}
    team: dict[str, str] = {}
    try:
        rows = con.sql(
            f"""select gsis_id, status, team from rosters_weekly where season = {season} and week <= {week}
            and gsis_id is not null
            qualify row_number() over (partition by gsis_id order by week desc, raw_snapshot_ts desc) = 1"""
        ).fetchall()
        status |= {g: ROSTER_WORDS[s] for g, s, _ in rows if s in ROSTER_WORDS}
        team |= {g: TEAM_ALIASES.get(t, t) for g, _, t in rows if t}
        rows = con.sql(
            f"""select gsis_id, report_status from injuries where season = {season} and week = {week}
            and gsis_id is not null and report_status in ('Out', 'Doubtful', 'Questionable')"""
        ).fetchall()
        status |= {g: s.lower() for g, s in rows if g not in status}
    except Exception as e:  # noqa: BLE001  a missing table costs the status words only
        print(f"trends: no roster or injury status: {e!r}")
    return names, status, team


def _optional(fn, default, *args):
    try:
        return fn(*args)
    except (Exception, pl.exceptions.PanicException) as e:  # noqa: BLE001
        print(f"trends: {fn.__name__} failed, continuing without it: {e!r}")
        return default


def site_file(paths: Paths, season: int, week: int, now, games: pl.DataFrame | None = None) -> dict:
    """`site/trends.json`: every team's recent form going into `week`, and the history labels."""
    history = ensure_history(paths)
    vals = load_values(paths)
    allg = load_games(paths)
    sg = allg.filter(pl.col("season") == season) if games is None else games
    # optional inputs: a failure costs that piece (names, statuses, the next starter), not the file
    names, status, on_team = _optional(_names_and_status, ({}, {}, {}), paths, season, week)
    teams = team_form(
        vals, _wins(allg), season, week, history,
        deserved=_optional(load_deserved, {}, paths, season),
        next_qb=_optional(_next_qbs, {}, paths, sg, now),
        qb_names=names, qb_status=status, qb_team=on_team,
    )  # fmt: skip
    return {
        "season": season,
        "as_of_week": week,
        "history": {
            k: history.get(k) for k in ("seasons", "rules", "phases", "qb_back", "qb_new", "record")
        },
        "teams": teams,
    }
