"""The story of a game and the plays of each drive (retro schema 9, Austin 2026-12-07).

A reader who didn't watch gets the game's shape first: who led at the half, whether the winner
came back, and the stretches the scoring came in (a run of 10 or more unanswered points, traded
scores, the finish), each with the plays that turned it. Every sentence is a template over the
numbers in the same record (ADR 0016: no LLM in the retro).

`drive_snaps` gives each drive its plays in order, with the play text cleaned of formation tags
and jersey numbers, so the page can show a drive's plays on hover.

Inputs are one game's curated plays after `game._timeline` (columns `_t`, `_gsr`); team codes in
the plays are canonical (`game._canon`), the record's codes are the games table's.
"""

from __future__ import annotations

import re

import polars as pl

from nfl.retro.schema import DrivePlay, GameStory, StoryPlay, Stretch, WpSeries

TEXT_MAX = 120
RUN_MIN = 10  # a run of at least this many unanswered points is its own stretch
MAX_STRETCHES = 6
STRETCH_PLAYS = 2
FINISH_MIN_S = 60  # the time after the last score is a stretch only if at least this long
SEALED_AT = 0.9  # the winner's win chance from which the game counted as decided
SCRIMMAGE = ("pass", "run")
KICKS = ("punt", "field_goal", "extra_point", "kickoff")
SNAP_TYPES = (*SCRIMMAGE, *KICKS, "no_play", "qb_kneel", "qb_spike")
KEY_PER_DRIVE = 4

_TAGS = re.compile(
    r"^\(\d*:\d\d\)\s*|\((?:Shotgun|No Huddle|No Huddle, Shotgun|Shotgun, No Huddle|Punt formation|Field Goal formation)\)\s*",
    re.IGNORECASE,
)
_JERSEY = re.compile(r"\b\d{1,2}-(?=[A-Z])")
_ELIGIBLE = re.compile(r"^(?:[A-Z][\w.'-]* )*?[A-Z][\w.'-]* reported in as eligible\.\s*")
_TAIL = re.compile(r"\s*(\*\*|The Replay Official|Replay Official|Officially|\[).*$")


def clean_text(desc: str | None, limit: int = TEXT_MAX) -> str:
    """nflverse's play text without the clock, formation tags, jersey numbers, assisting-tackler
    brackets and injury or replay notes, trimmed at a word boundary."""
    if not desc:
        return ""
    t = desc
    for _ in range(3):  # tags can repeat: "(8:13) (Shotgun) ..."
        t = _TAGS.sub("", t).lstrip()
    t = _JERSEY.sub("", t)
    t = _ELIGIBLE.sub("", t)
    t = _TAIL.sub("", t).strip()
    t = re.sub(r"\s+", " ", t)
    if len(t) <= limit:
        return t
    cut = t[:limit]
    if t[limit] != " " and " " in cut:
        cut = cut.rsplit(" ", 1)[0]
    return cut.rstrip(" ,;(") + "…"


def _clock(qtr: int | None, gsr: float | None) -> str:
    left = 0 if gsr is None else round(gsr)
    if qtr is not None and qtr < 5:
        left -= 900 * (4 - qtr)
    left = max(left, 0)
    return f"{left // 60}:{left % 60:02d}"


def _f(v) -> float:
    return 0.0 if v is None else float(v)


def _kind(r: dict) -> str:
    pt = r["play_type"]
    desc = (r.get("desc") or "").upper()
    if "TWO-POINT CONVERSION" in desc:
        return "two_point"
    if pt == "pass" and _f(r.get("sack")) == 1:
        return "sack"
    if pt == "no_play":
        return "penalty"
    return {"qb_kneel": "kneel", "qb_spike": "spike"}.get(pt, pt)


def _tags(r: dict) -> list[str]:
    """What happened on the play, from the offense's (posteam's) view."""
    tags: list[str] = []
    pos, de = r.get("posteam"), r.get("defteam")
    if _f(r.get("touchdown")) == 1 and r.get("td_team") is not None:
        tags.append("td" if r["td_team"] == pos else "def_td" if r["td_team"] == de else "td")
    if _f(r.get("interception")) == 1:
        tags.append("int")
    if _f(r.get("fumble_lost")) == 1:
        tags.append("fumble_lost")
    if _f(r.get("fourth_down_failed")) == 1:
        tags.append("downs")
    fg = r.get("field_goal_result")
    if fg == "made":
        tags.append("fg_good")
    elif fg == "missed":
        tags.append("fg_miss")
    elif fg == "blocked":
        tags.append("fg_blocked")
    if _f(r.get("punt_blocked")) == 1:
        tags.append("blocked")
    if "SAFETY" in (r.get("desc") or "").upper():
        tags.append("safety")
    if _f(r.get("penalty")) == 1:
        tags.append("penalty")
    down, togo, yds = r.get("down"), r.get("ydstogo"), r.get("yards_gained")
    if (
        r["play_type"] in SCRIMMAGE
        and down is not None
        and togo is not None
        and yds is not None
        and yds >= togo
        and not {"int", "fumble_lost", "td"} & set(tags)
    ):
        tags.append("first_down")
    return tags


def scores(df: pl.DataFrame, home: str, away: str) -> pl.DataFrame:
    """`df` with `_home`, `_away`: the score after each row (forward filled; 0-0 before any).
    `home`/`away` are the canonical codes the plays print."""
    ps, ds = pl.col("posteam_score_post"), pl.col("defteam_score_post")
    pos = pl.col("posteam")
    h = pl.when(pos == home).then(ps).when(pos == away).then(ds).otherwise(None)
    a = pl.when(pos == away).then(ps).when(pos == home).then(ds).otherwise(None)
    return df.with_columns(
        h.forward_fill().fill_null(0).cast(pl.Int64).alias("_home"),
        a.forward_fill().fill_null(0).cast(pl.Int64).alias("_away"),
    )


# ------------------------------------------------------------------------------------------ drives


def drive_snaps(
    d: pl.DataFrame, code_of, result: str | None = None
) -> tuple[list[DrivePlay], str | None, bool]:
    """The plays of one drive (rows of `_timeline`, one `fixed_drive`), the way it was lost
    (interception, fumble, downs, punt or kick return, blocked kick) and whether the defense
    scored on it. `code_of(posteam)` maps a canonical code to the record's; `result` is
    nflverse's `fixed_drive_result`."""
    rows = [r for r in d.iter_rows(named=True) if r["play_type"] in SNAP_TYPES]
    snaps: list[DrivePlay] = []
    for r in rows:
        qtr = None if r["qtr"] is None else int(r["qtr"])
        wpa = r.get("vegas_home_wpa")
        down = r.get("down")
        snaps.append(
            DrivePlay(
                play_id=int(r["play_id"]), t=int(r["_t"]), qtr=qtr or 1,
                clock=_clock(qtr, r["_gsr"]), team=code_of(r["posteam"]),
                down=None if down is None else int(down),
                togo=None if r.get("ydstogo") is None or down is None else int(r["ydstogo"]),
                yl=None if r.get("yardline_100") is None else int(100 - r["yardline_100"]),
                kind=_kind(r),  # type: ignore[arg-type]
                yards=None if r.get("yards_gained") is None or r["play_type"] in ("no_play", "extra_point") else int(r["yards_gained"]),
                text=clean_text(r.get("desc")), tags=_tags(r),  # type: ignore[arg-type]
                wpa=None if wpa is None else round(float(wpa), 3), key=False,
            )
        )  # fmt: skip
    lost, def_td = _lost(snaps, result)
    _mark_key(snaps)
    return snaps, lost, def_td


LOST_RESULTS = ("Turnover", "Opp touchdown", "Turnover on downs")


def _lost(snaps: list[DrivePlay], result: str | None) -> tuple[str | None, bool]:
    """How the drive was lost, from its result and its last real play only: a kickoff fumble at
    the start or a muffed punt the kicking team kept is not this drive's loss (review 2026-12-08).
    A blocked punt or field goal counts whatever the result."""
    real = [s for s in snaps if s.kind not in ("penalty", "extra_point", "two_point", "kickoff")]
    if not real:
        return None, False
    last = real[-1]
    tags = set(last.tags)
    def_td = result == "Opp touchdown"
    if {"fg_blocked", "blocked"} & tags:
        return "blocked_kick", def_td
    if result == "Turnover on downs":
        return "downs", False
    if result not in LOST_RESULTS:
        return None, False
    if "int" in tags:
        return "interception", def_td
    if "fumble_lost" in tags:
        return "fumble", def_td
    if last.kind == "punt":
        return "punt_return", def_td
    return ("fumble" if result == "Turnover" else None), def_td


def _mark_key(snaps: list[DrivePlay]) -> None:
    """At most four key plays a drive: scores and turnovers, the last real play, then the
    biggest win-probability swings."""
    real = [s for s in snaps if s.kind not in ("penalty", "extra_point", "two_point")]
    keys: list[DrivePlay] = []
    for s in real:
        if {"td", "def_td", "int", "fumble_lost", "downs", "fg_good", "fg_miss", "fg_blocked", "safety"} & set(s.tags):  # fmt: skip
            keys.append(s)
    if real and real[-1] not in keys:
        keys.append(real[-1])
    for s in sorted(real, key=lambda s: -abs(s.wpa or 0)):
        if len(keys) >= KEY_PER_DRIVE:
            break
        if s not in keys and abs(s.wpa or 0) >= 0.03:
            keys.append(s)
    for s in keys[:KEY_PER_DRIVE]:
        s.key = True


# ------------------------------------------------------------------------------------------ story


def _period(qtr: int) -> str:
    return "overtime" if qtr >= 5 else ("the first", "the second", "the third", "the fourth")[max(qtr, 1) - 1] + " quarter"  # fmt: skip


def _events(df: pl.DataFrame, code_of) -> list[dict]:
    """Every scoring play: who scored, the points, the score after; an extra point or two-point
    try is folded into the touchdown before it."""
    out: list[dict] = []
    prev = (0, 0)
    for r in df.iter_rows(named=True):
        now = (r["_away"], r["_home"])
        if now == prev:
            continue
        da, dh = now[0] - prev[0], now[1] - prev[1]
        prev = now
        if da < 0 or dh < 0 or (da and dh):
            continue  # a correction in the data; the next row carries the new score
        side = "home" if dh else "away"
        pts = dh or da
        team = r["_home_code"] if side == "home" else r["_away_code"]
        try_ = r["play_type"] == "extra_point" or "TWO-POINT" in (r.get("desc") or "").upper()
        if try_ and out and out[-1]["team"] == team and out[-1]["pts"] >= 6:
            out[-1].update(pts=out[-1]["pts"] + pts, away=now[0], home=now[1])
            continue
        other = r["posteam"] is not None and code_of(r["posteam"]) != team
        if try_:
            kind = "try_return"  # the defense returned a try (2 points); never folded
        else:
            kind = "safety" if pts == 2 else "fg" if pts == 3 else "td"
        # who scored a touchdown with the ball in the other team's hands: the defense on a
        # scrimmage play, special teams on a kick (a muffed kickoff or punt return)
        how = None
        if kind == "td" and other:
            how = "defense" if r["play_type"] in SCRIMMAGE else "kicking team"
        qtr = int(r["qtr"]) if r["qtr"] is not None else min(int(r["_t"]) // 900 + 1, 4)
        out.append({
            "t": int(r["_t"]), "qtr": qtr, "team": team, "pts": pts, "away": now[0],
            "home": now[1], "kind": kind, "defense": how == "defense", "how": how,
            "play_id": int(r["play_id"]),
        })  # fmt: skip
    return out


def _what(evs: list[dict]) -> str:
    tds = sum(e["kind"] == "td" for e in evs)
    fgs = sum(e["kind"] == "fg" for e in evs)
    sfs = sum(e["kind"] == "safety" for e in evs)
    trs = sum(e["kind"] == "try_return" for e in evs)
    words = {1: "a", 2: "two", 3: "three", 4: "four", 5: "five"}
    parts = []
    for n, one, many in ((tds, "touchdown", "touchdowns"), (fgs, "field goal", "field goals"), (sfs, "safety", "safeties"), (trs, "two-point return", "two-point returns")):  # fmt: skip
        if n:
            parts.append(f"{words.get(n, str(n))} {one if n == 1 else many}")
    return " and ".join(parts) if len(parts) <= 2 else ", ".join(parts[:-1]) + " and " + parts[-1]


def _lead(team: str, opp: str, s_team: int, s_opp: int) -> str:
    if s_team == s_opp:
        return f"tied {s_team}–{s_opp}"
    lead = team if s_team > s_opp else opp
    hi, lo = max(s_team, s_opp), min(s_team, s_opp)
    return f"{lead} led {hi}–{lo}"


def _effect(team: str, before: tuple[int, int], after: tuple[int, int]) -> str:
    """What a run did for `team`; scores are (team, opponent)."""
    d0, d1 = before[0] - before[1], after[0] - after[1]
    sc = f"{after[0]}–{after[1]}"
    if d1 == 0:
        return f"tie it {sc}"
    if d1 < 0:
        if -d1 > 16:
            return f"make it {after[1]}–{after[0]}"
        return f"pull within {-d1}, {after[1]}–{after[0]}"
    if d0 < 0:
        return f"take a {sc} lead"
    if d0 == 0:
        return f"go ahead {sc}"
    return f"stretch the lead to {sc}"


def _story_play(r: dict, code_of) -> StoryPlay:
    qtr = None if r["qtr"] is None else int(r["qtr"])
    return StoryPlay(
        play_id=int(r["play_id"]), t=int(r["_t"]), qtr=qtr or 1, clock=_clock(qtr, r["_gsr"]),
        team=code_of(r["posteam"]) if r["posteam"] is not None else None,
        text=clean_text(r.get("desc"), 140), wpa=round(float(r["vegas_home_wpa"] or 0), 3),
    )  # fmt: skip


def story(
    df: pl.DataFrame, g: dict, home: str, away: str, code_of, wp: WpSeries | None
) -> GameStory | None:
    """The game in stretches. `df` is the game's `_timeline` frame; `home`/`away` canonical
    codes; `g` the games row (record codes, final score)."""
    if g["home_score"] is None or "posteam_score_post" not in df.columns:
        return None
    hc, ac = g["home_team"], g["away_team"]
    df = scores(df, home, away).with_columns(
        pl.lit(hc).alias("_home_code"), pl.lit(ac).alias("_away_code")
    )
    evs = _events(df, code_of)
    hs, as_ = int(g["home_score"]), int(g["away_score"])
    last = (evs[-1]["away"], evs[-1]["home"]) if evs else (0, 0)
    if last != (as_, hs):
        return None  # partial or missing scores in the plays: no story rather than a wrong one
    end_t = wp.end_t if wp else int(df["_t"].max() or 3600)

    # the lede: half-time, comebacks and lead changes, from the scoring alone
    half = (0, 0)
    for e in evs:
        if e["qtr"] <= 2:
            half = (e["away"], e["home"])
    margin = hs - as_
    winner = hc if margin > 0 else ac if margin < 0 else None
    changes, sign, worst, worst_t = 0, 0, 0, 0
    for e in evs:
        m = e["home"] - e["away"]
        s = (m > 0) - (m < 0)
        if s and sign and s != sign:
            changes += 1
        if s:
            sign = s
        if winner:
            behind = (e["away"] - e["home"]) if winner == hc else (e["home"] - e["away"])
            if behind > worst:
                worst, worst_t = behind, e["qtr"]
    lo, hi = min(hs, as_), max(hs, as_)
    if winner is None:
        lede = f"{ac} and {hc} tied {as_}–{hs}{' after overtime' if end_t > 3600 else ''}."
    else:
        lede = f"{winner} won {hi}–{lo}"
        if end_t > 3600:
            lede += " in overtime"
        if worst >= 8:
            lede += f" after trailing by {worst} in {_period(worst_t)}"
        elif worst == 0 and evs:
            lede += " without trailing"
        if changes >= 3:
            lede += f", a game in which the lead changed hands {changes} times"
        lede += "."
    if evs:
        lede += " " + (
            f"It was {half[0]}–{half[1]} at the half."
            if half[0] == half[1]
            else f"{ac if half[0] > half[1] else hc} led {max(half)}–{min(half)} at the half."
        )
    else:
        lede = f"Neither team scored: {ac} and {hc} tied 0–0."

    # stretches: big runs alone, smaller scores grouped as traded, then the finish
    runs: list[list[dict]] = []
    for e in evs:
        if runs and runs[-1][-1]["team"] == e["team"]:
            runs[-1].append(e)
        else:
            runs.append([e])
    groups: list[list[list[dict]]] = []
    pending: list[list[dict]] = []
    for run in runs:
        if sum(e["pts"] for e in run) >= RUN_MIN:
            if pending:
                groups.append(pending)
                pending = []
            groups.append([run])
        else:
            pending.append(run)
    if pending:
        groups.append(pending)
    # a run of traded scores that spans the half is split there, so a game of small scores still
    # reads in more than one stretch
    split: list[list[list[dict]]] = []
    for grp in groups:
        first = [r for r in grp if r[-1]["qtr"] <= 2]
        second = [r for r in grp if r[-1]["qtr"] > 2]
        is_traded = len({e["team"] for r in grp for e in r}) > 1
        split.extend([first, second] if is_traded and first and second else [grp])
    groups = split
    while len(groups) > MAX_STRETCHES - 1:  # leave room for the finish
        i = min(
            range(len(groups) - 1),
            key=lambda i: sum(e["pts"] for r in groups[i] + groups[i + 1] for e in r),
        )
        groups[i : i + 2] = [groups[i] + groups[i + 1]]

    turning = {p.play_id for p in (wp.plays if wp else [])}
    real = df.filter(pl.col("play_type").is_in([*SCRIMMAGE, *KICKS]))
    sealed = _sealed(df, g, winner, code_of)

    def plays_in(t0: int, t1: int, must: list[int]) -> list[StoryPlay]:
        part = real.filter((pl.col("_t") > t0) & (pl.col("_t") <= t1)) if t0 else real.filter(pl.col("_t") <= t1)  # fmt: skip
        if part.is_empty():
            return []
        rows = {int(r["play_id"]): r for r in part.iter_rows(named=True)}
        # the must plays (a defensive score, the sealing play) always, then the turning points
        # by size, then the biggest swing if nothing else
        keep = [pid for pid in must if pid in rows]
        turns = sorted(
            (pid for pid in rows if pid in turning and pid not in keep),
            key=lambda pid: -abs(rows[pid]["vegas_home_wpa"] or 0),
        )
        pick = (keep + turns)[: max(STRETCH_PLAYS, len(keep))]
        if not pick:
            best = max(rows.values(), key=lambda r: abs(r["vegas_home_wpa"] or 0))
            pick = [int(best["play_id"])]
        return [
            _story_play(rows[pid], code_of) for pid in sorted(pick, key=lambda p: rows[p]["_t"])
        ]

    out: list[Stretch] = []
    t0, before = 0, (0, 0)  # (away, home)
    for grp in groups:
        evs_g = [e for r in grp for e in r]
        t1 = evs_g[-1]["t"]
        after = (evs_g[-1]["away"], evs_g[-1]["home"])
        pa, ph = after[0] - before[0], after[1] - before[1]
        teams = {e["team"] for e in evs_g}
        if len(teams) == 1:
            team = evs_g[0]["team"]
            mine = (lambda s: (s[1], s[0])) if team == hc else (lambda s: s)
            pts = ph if team == hc else pa
            label = (
                f"{team} {pts}–0" if len(evs_g) > 1 else f"{team} {_what(evs_g).removeprefix('a ')}"
            )
            if len(evs_g) > 1:
                sent = f"{team} scored {pts} straight ({_what(evs_g)}) to {_effect(team, mine(before), mine(after))}."
            else:
                sent = (
                    f"{team} scored {_what(evs_g)} to {_effect(team, mine(before), mine(after))}."
                )
            hows = [e["how"] for e in evs_g if e["how"]]
            if hows and len(evs_g) > 1:
                sent = sent[:-1] + f", the {hows[0]} scoring one of them."
            elif hows:
                sent = sent.replace(
                    f"{team} scored a touchdown", f"{team} scored a touchdown on {hows[0]}", 1
                )
            kind = "run"
        else:
            team = None
            label = "Traded scores"
            n = len(evs_g)
            sent = f"The teams traded {n} scores ({ac} {pa}, {hc} {ph}); {_lead(ac, hc, after[0], after[1])}."
            kind = "traded"
        must = [e["play_id"] for e in evs_g if e["how"]]
        if sealed and t0 < sealed.t <= t1:
            must.append(sealed.play_id)
        out.append(Stretch(
            kind=kind, label=label, team=team, t0=t0, t1=t1, away_pts=pa, home_pts=ph,  # type: ignore[arg-type]
            away_score=after[0], home_score=after[1], sentence=sent, plays=plays_in(t0, t1, must),
        ))  # fmt: skip
        t0, before = t1, after
    close = abs(margin) <= 8
    late_seal = sealed is not None and sealed.t > t0
    if not out or late_seal or (end_t - t0 >= FINISH_MIN_S and close):
        must = [sealed.play_id] if late_seal else []
        if not evs:
            sent = "Neither team scored."
        elif winner is None:
            sent = "Neither team scored again; the game ended tied."
        else:
            sent = (
                f"Neither team scored again: {winner} held on."
                if close
                else "Neither team scored again."
            )
        out.append(Stretch(
            kind="finish", label="The finish", team=winner, t0=t0, t1=end_t, away_pts=0,
            home_pts=0, away_score=as_, home_score=hs, sentence=sent,
            plays=plays_in(t0, end_t, must),
        ))  # fmt: skip
    return GameStory(
        lede=lede, half_away=half[0], half_home=half[1], lead_changes=changes,
        winner_max_deficit=worst, stretches=out, sealed=sealed,
    )  # fmt: skip


def _sealed(df: pl.DataFrame, g: dict, winner: str | None, code_of) -> StoryPlay | None:
    """The play after which the winner's spread-adjusted win chance stayed at 90% or more for
    good; None for a tie, without the probabilities, or when it never dropped below 90%."""
    if winner is None or "vegas_home_wpa" not in df.columns:
        return None
    home = winner == g["home_team"]
    rows = [
        r
        for r in df.iter_rows(named=True)
        if r["vegas_home_wpa"] not in (None, 0) and r["vegas_home_wp"] is not None
        and r["play_type"] in (*SCRIMMAGE, *KICKS)  # a kneel never "seals" it
    ]  # fmt: skip
    after = [(r, min(max(r["vegas_home_wp"] + r["vegas_home_wpa"], 0), 1)) for r in rows]
    view = [(r, p if home else 1 - p) for r, p in after]
    last_low = max((i for i, (_, p) in enumerate(view) if p < SEALED_AT), default=None)
    if last_low is None or last_low + 1 >= len(view):
        return None  # never in doubt after a play, or never decided before the end
    return _story_play(view[last_low + 1][0], code_of)
