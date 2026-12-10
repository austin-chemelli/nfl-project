"""When a starter is out, what we think of the man who steps in (M32, player analysis). Context only.

M24.7 already names who steps in (`health.team_week`: the chart's next man the report doesn't rule
out). This adds, in plain terms:

- **his own record** at the position's measure (a quarterback's expected points per dropback, a
  back's yards per carry, a receiver's or tight end's yards per target, a pass rusher's pressures
  per game), this season before the game plus last season, with how many starts he has made;
- **a prior** when the record is thin: how players from his draft band did in their first four
  starts (at least half the unit's snaps), 2013-2025 (`priors`, written by `nfl players backups`);
- **the estimate**: his record shrunk toward that prior by `SAMPLE` opportunities (the measurement
  of 2026-12-10: below about that many, a backup's earlier rate barely predicts his first starts,
  r 0.03 for backs under 25 carries, -0.03 for receivers under 12 targets, 0.36 for quarterbacks
  under 50 dropbacks), and the starter's own record shrunk toward the league's regular starters;
- **the drop**: estimate against the starter's, in words (a big drop, some drop, about the same),
  by `DROP` cut-offs per measure.

Groups without a measure we trust per player (the offensive line, interior line, linebackers,
corners, safeties) get his starts and the room's rank change from M24.7 only.

Point in time: a game's records use only games that kicked off before it.
"""

from __future__ import annotations

from datetime import datetime
from pathlib import Path

import duckdb
import polars as pl

from nfl.config import Paths

# measure per health group: (numerator, denominator, label, unit, starter minimum per season)
MEASURE = {
    "QB": ("passing_epa", "dropbacks", "expected points per dropback", "EPA/dropback", 200),
    "RB": ("rushing_yards", "carries", "yards per carry", "yds/carry", 100),
    "WR": ("receiving_yards", "targets", "yards per target", "yds/target", 50),
    "TE": ("receiving_yards", "targets", "yards per target", "yds/target", 30),
    "EDGE": ("pressures", "games", "pressures per game", "pressures/game", 8),
}
SAMPLE = {"QB": 100, "RB": 100, "WR": 50, "TE": 50, "EDGE": 8}  # shrinkage k, in opportunities
DROP = {
    "QB": (0.10, 0.04),
    "RB": (0.6, 0.25),
    "WR": (1.5, 0.6),
    "TE": (1.5, 0.6),
    "EDGE": (1.0, 0.4),
}
BUCKETS = ("1st round", "2nd-3rd", "4th-7th", "undrafted")
FIRST_STARTS = 4
START_SHARE = 0.5
PRIOR_SEASONS = (2013, 2025)


def out_path(paths: Paths) -> Path:
    return paths.marts / "derived" / "backup_priors.parquet"


def bucket(draft_round) -> str:
    if draft_round is None:
        return "undrafted"
    r = int(draft_round)
    return "1st round" if r == 1 else "2nd-3rd" if r <= 3 else "4th-7th"


def _glob(paths: Paths, table: str, seasons: tuple[int, int]) -> str:
    d = paths.curated_table(table)
    fs = [
        f.as_posix()
        for s in range(seasons[0], seasons[1] + 1)
        for f in sorted((d / f"season={s}").glob("*.parquet"))
    ]
    return "[" + ", ".join(f"'{f}'" for f in fs) + "]" if fs else ""


def games_frame(paths: Paths, seasons: tuple[int, int]) -> pl.DataFrame:
    """Per player and game: season, week, game_id, kickoff, team, the measures' parts, the snap
    share (start = at least half) and the player's draft round and group. Regular season."""
    pw, sc, pf, gm = (
        _glob(paths, t, seasons) for t in ("player_weeks", "snap_counts", "pfr_def", "games")
    )
    people = paths.curated_table("players") / "players.parquet"
    if not (pw and sc and gm) or not people.exists():
        return pl.DataFrame()
    con = duckdb.connect()
    con.execute(
        f"create view pp as select gsis_id, pfr_id, display_name, position, draft_round, "
        f"rookie_season from read_parquet('{people.as_posix()}')"
    )
    pres = (
        f"left join (select pfr_player_id, game_id, coalesce(def_pressures, 0)::double pressures "
        f"from read_parquet({pf}, union_by_name=true) where game_type = 'REG') d "
        f"on d.pfr_player_id = s.pfr_player_id and d.game_id = s.game_id"
        if pf
        else "left join (select null pfr_player_id, null game_id, null::double pressures) d on false"
    )
    df = con.sql(f"""
    select s.season, s.week, s.game_id, g.kickoff_utc, s.team, pp.gsis_id, pp.display_name name,
           pp.position, pp.draft_round, pp.rookie_season,
           greatest(coalesce(s.offense_pct, 0), coalesce(s.defense_pct, 0)) share,
           coalesce(w.attempts, 0) + coalesce(w.sacks_suffered, 0) dropbacks,
           coalesce(w.passing_epa, 0) passing_epa, coalesce(w.carries, 0) carries,
           coalesce(w.rushing_yards, 0) rushing_yards, coalesce(w.targets, 0) targets,
           coalesce(w.receiving_yards, 0) receiving_yards, d.pressures, 1 games
      from read_parquet({sc}, union_by_name=true) s
      join pp on pp.pfr_id = s.pfr_player_id
      join (select game_id, kickoff_utc from read_parquet({gm}, union_by_name=true)
             where game_type = 'REG') g on g.game_id = s.game_id
      left join (select * from read_parquet({pw}, union_by_name=true) where season_type = 'REG') w
        on w.player_id = pp.gsis_id and w.game_id = s.game_id
      {pres}
     where s.game_type = 'REG'
    """).pl()
    return df.with_columns(
        pl.col("kickoff_utc").dt.replace_time_zone(None).cast(pl.Datetime("us")),
        start=pl.col("share") >= START_SHARE,
    )


GROUP_OF_POS = {
    "QB": "QB",
    "RB": "RB",
    "FB": "RB",
    "WR": "WR",
    "TE": "TE",
    "DE": "EDGE",
    "OLB": "EDGE",
}


def priors(gf: pl.DataFrame, seasons: tuple[int, int] = PRIOR_SEASONS) -> pl.DataFrame:
    """Per group and draft band: the rate in players' first `FIRST_STARTS` career starts (rookies
    from the first season on, so a career's first start is in the data), against the league's
    regular starters in the same seasons, weighted alike."""
    g = gf.filter(pl.col("season").is_between(*seasons)).with_columns(
        grp=pl.col("position").replace_strict(GROUP_OF_POS, default=None)
    )
    rows = []
    for grp, (num, den, label, unit, mn) in MEASURE.items():
        d = g.filter((pl.col("grp") == grp) & pl.col(num).is_not_null())
        seas = (
            d.filter(pl.col("start"))
            .group_by("season", "gsis_id")
            .agg(pl.col(num).sum(), pl.col(den).sum())
            .filter(pl.col(den) >= mn)
        )
        lg = seas.group_by("season").agg((pl.col(num).sum() / pl.col(den).sum()).alias("lg"))
        first = (
            d.filter(pl.col("start") & (pl.col("rookie_season") >= seasons[0]))
            .sort("gsis_id", "kickoff_utc")
            .with_columns(k=pl.int_range(pl.len()).over("gsis_id"))
            .filter(pl.col("k") < FIRST_STARTS)
            .join(lg, on="season")
            .with_columns(
                band=pl.col("draft_round").map_elements(
                    bucket, return_dtype=pl.Utf8, skip_nulls=False
                )
            )
        )
        for b in (*BUCKETS, "all"):
            x = first if b == "all" else first.filter(pl.col("band") == b)
            dn = float(x[den].sum()) if x.height else 0.0
            if dn <= 0:
                continue
            rows.append({
                "grp": grp, "band": b, "players": x["gsis_id"].n_unique(), "opps": dn,
                "rate": float(x[num].sum()) / dn,
                "league": float((x["lg"] * x[den]).sum()) / dn,
                "label": label, "unit": unit,
            })  # fmt: skip
    return pl.DataFrame(rows)


def build(paths: Paths, seasons: tuple[int, int] = PRIOR_SEASONS) -> pl.DataFrame:
    """Compute and write `marts/derived/backup_priors.parquet` (derived, a full rewrite)."""
    from nfl.io import write_parquet

    p = priors(games_frame(paths, seasons), seasons)
    write_parquet(p, out_path(paths))
    return p


def load_priors(paths: Paths) -> dict[tuple[str, str], dict]:
    p = out_path(paths)
    if not p.exists():
        return {}
    return {(r["grp"], r["band"]): r for r in pl.read_parquet(p).iter_rows(named=True)}


def draft_info(paths: Paths) -> dict[str, dict]:
    """gsis id -> {draft_round, rookie_season} from `players`: a backup with no snaps in the last
    two seasons (a rookie, a veteran back from injury) still gets his own draft band."""
    people = paths.curated_table("players") / "players.parquet"
    if not people.exists():
        return {}
    df = pl.read_parquet(people, columns=["gsis_id", "draft_round", "rookie_season"]).drop_nulls(
        "gsis_id"
    )
    return {r["gsis_id"]: r for r in df.iter_rows(named=True)}


# ------------------------------------------------------------------------------------- records


def records(gf: pl.DataFrame, season: int, cutoff: datetime, ids: list[str]) -> dict[str, dict]:
    """Per player: each measure's parts over last season and this season's games before `cutoff`,
    his starts this season and in his career so far (in the data), draft band, rookie season."""
    x = gf.filter(
        pl.col("gsis_id").is_in(ids)
        & (pl.col("kickoff_utc") < cutoff)
        & pl.col("season").is_between(season - 1, season)
    )
    if x.is_empty():
        return {}
    parts = sorted({c for m in MEASURE.values() for c in m[:2]} - {"games"})
    agg = x.group_by("gsis_id").agg(
        pl.col("name").last(), pl.col("draft_round").last(), pl.col("rookie_season").last(),
        pl.col("position").last(),
        *[pl.col(c).fill_null(0).sum() for c in parts],
        pl.col("pressures").is_not_null().sum().alias("games"),
        pl.col("start").filter(pl.col("season") == season).sum().alias("starts_now"),
        pl.col("start").sum().alias("starts"),
        pl.len().alias("appearances"),
    )  # fmt: skip
    return {r["gsis_id"]: r for r in agg.iter_rows(named=True)}


def estimate(grp: str, rec: dict | None, prior_rate: float) -> tuple[float, float, float | None]:
    """(estimate, opportunities, own rate or None): own rate shrunk toward `prior_rate` by `SAMPLE`."""
    num, den = MEASURE[grp][:2]
    n = float((rec or {}).get(den) or 0)
    total = float((rec or {}).get(num) or 0)
    k = SAMPLE[grp]
    return (total + k * prior_rate) / (n + k), n, (total / n if n > 0 else None)


def verdict(grp: str, starter: float, sub: float) -> str:
    big, some = DROP[grp]
    d = starter - sub
    return "a big drop" if d >= big else "some drop" if d >= some else "about the same"


def _fmt(grp: str, v: float) -> str:
    return f"{v:+.2f}" if grp == "QB" else f"{v:.1f}"


def _draft_words(rec: dict | None) -> str:
    if not rec:
        return ""
    r, y = rec.get("draft_round"), rec.get("rookie_season")
    yr = f", in the league since {int(y)}" if y else ""
    return (f"{_ord(int(r))}-round pick" if r is not None else "undrafted") + yr


def _ord(n: int) -> str:
    return f"{n}{'th' if 10 <= n % 100 <= 20 else {1: 'st', 2: 'nd', 3: 'rd'}.get(n % 10, 'th')}"


def for_starters(
    starters: list[dict],
    gf: pl.DataFrame,
    pri: dict[tuple[str, str], dict],
    season: int,
    cutoff: datetime,
    rooms: list[dict] | None = None,
    drafts: dict[str, dict] | None = None,
) -> list[dict]:
    """One entry per full-strength starter who is out (reserve list or ruled out) with someone
    stepping in: the starter, the replacement, both records, the prior, the drop, a sentence."""
    out_ = [
        s for s in starters if (s.get("reserve") or s.get("p_play", 1) == 0) and s.get("steps_in")
    ]
    if not out_:
        return []
    sub_ids = {
        s["gsis_id"]: next((d["gsis_id"] for d in s.get("depth", []) if d["player"] == s["steps_in"]), None)
        for s in out_
    }  # fmt: skip
    ids = [s["gsis_id"] for s in out_] + [g for g in sub_ids.values() if g]
    recs = records(gf, season, cutoff, ids)
    room = {r["grp"]: r for r in rooms or []}
    res = []
    for s in out_:
        grp = s.get("grp")
        sub_id = sub_ids[s["gsis_id"]]
        sr, br = recs.get(s["gsis_id"]), recs.get(sub_id) if sub_id else None
        dr = br or (drafts or {}).get(sub_id or "")  # draft band without a recent snap
        e = {
            "slot": s["slot"], "grp": grp, "key": bool(s.get("key")),
            "starter": {"name": s["player"], "gsis_id": s["gsis_id"], "status": s.get("status")},
            "sub": {"name": s["steps_in"], "gsis_id": sub_id,
                    "starts_now": int(br["starts_now"]) if br else 0,
                    "starts": int(br["starts"]) if br else 0, "draft": _draft_words(dr)},
            "measure": None, "verdict": None,
        }  # fmt: skip
        r = room.get(grp)
        if r and r.get("now_rank") is not None:
            e["room"] = {"rank": r["rank"], "now_rank": r["now_rank"]}
        if grp in MEASURE and pri:
            band = bucket(dr.get("draft_round")) if dr else "all"  # no id: no band to claim
            p = pri.get((grp, band))
            if p is None:
                band, p = "all", pri.get((grp, "all"))
            if p:
                league = float(p["league"])
                sub_est, sub_n, sub_own = estimate(grp, br, float(p["rate"]))
                st_est, st_n, st_own = estimate(grp, sr, league)
                small = sub_n < SAMPLE[grp]
                e["measure"] = {
                    "label": MEASURE[grp][2], "unit": MEASURE[grp][3],
                    "sub_rate": _r(sub_own), "sub_n": sub_n, "sub_est": _r(sub_est),
                    "small": small, "starter_rate": _r(st_own), "starter_n": st_n,
                    "starter_est": _r(st_est), "prior_band": band, "prior_rate": _r(float(p["rate"])),
                    "prior_players": int(p["players"]), "league": _r(league),
                }  # fmt: skip
                e["verdict"] = verdict(grp, st_est, sub_est)
        e["sentence"] = sentence(e)
        res.append(e)
    res.sort(key=lambda e: (not e["key"], e["grp"] not in MEASURE))
    return res


def _r(x: float | None) -> float | None:
    return None if x is None else round(float(x), 3)


def _n(grp: str, n: float) -> str:
    unit = {"QB": "dropbacks", "RB": "carries", "WR": "targets", "TE": "targets", "EDGE": "games"}[
        grp
    ]
    return f"{int(n)} {unit}"


def sentence(e: dict) -> str:
    """One or two template lines (no LLM)."""
    sub, st, grp = e["sub"]["name"], e["starter"]["name"], e["grp"]
    starts = e["sub"]["starts_now"]
    lead = f"{sub} steps in for {st}" + (
        f" ({starts} start{'s' if starts != 1 else ''} this season)."
        if starts
        else " (no starts this season)."
    )
    m = e.get("measure")
    if not m:
        r = e.get("room")
        if r and r["now_rank"] != r["rank"]:
            return f"{lead} The room goes from #{r['rank']} to about #{r['now_rank']}."
        return lead
    own = (
        f"{sub}: {_fmt(grp, m['sub_rate'])} {m['label']} on {_n(grp, m['sub_n'])} since last season"
        if m["sub_rate"] is not None
        else f"{sub} has no {m['label'].split(' per ')[0]} on record"
    )
    if m["small"]:
        own += f", too few to judge; {_band(m['prior_band'])} averaged {_fmt(grp, m['prior_rate'])} in their first starts"
    st_part = (
        f"{st}: {_fmt(grp, m['starter_rate'])}"
        if m["starter_rate"] is not None
        else f"{st}: no record"
    )
    return f"{lead} {own}. {st_part}. Our read: {e['verdict']}."


def _band(b: str) -> str:
    return {"1st round": "1st-round picks", "2nd-3rd": "2nd- and 3rd-round picks",
            "4th-7th": "picks from rounds 4-7", "undrafted": "undrafted players",
            "all": "players"}.get(b, b)  # fmt: skip
