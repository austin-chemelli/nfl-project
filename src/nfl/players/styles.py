"""How they'll attack (M32.7, Austin 2026-12-10): a defense's habits next to each top receiver's
style. Context, not a forecast.

Measured on 2016-2025 (journal 2026-12-10, `.notes/player-analysis/receivers-findings.md`): a
defense's habits repeat (where opponents throw on it, opponent-adjusted: short middle split-half
0.34, behind the line 0.29, deep 0.25, to backs 0.19; blitz rate 0.76; pressure rate 0.30;
contested throws 0.27; yards after the catch 0.12), and so do receivers' styles (his share of
targets short-middle 0.54, deep 0.78). Pairing the two does **not** move a receiver's targets or
yards in that game (r 0.01-0.03), so every line here describes style, and the page says so. Austin
asked for them anyway: "any interesting insights should be shown, even if the data suggests this
doesn't have much impact on outcomes".

Point in time: everything for a game reads only games that kicked off before it.
"""

from __future__ import annotations

from datetime import datetime
from pathlib import Path

import duckdb
import polars as pl

from nfl.config import Paths

MIN_OPP_GAMES = 4
MIN_GAMES = 3
NOTABLE = 5  # a habit is named when the defense ranks in the top or bottom five
AREAS = ("behind", "middle_short", "outside_short", "deep")
AREA_WORDS = {
    "behind": "behind the line (screens, flats)",
    "middle_short": "short over the middle",
    "outside_short": "short to the outside",
    "deep": "deep (15+ yards downfield)",
}
# split-half r of each habit, 2016-2025 (blitz and contested 2022+, pressure 2018+): the badge
REPEAT = {
    "area_behind": 0.29, "area_middle_short": 0.34, "area_outside_short": 0.19, "area_deep": 0.25,
    "to_rb": 0.19, "blitz": 0.76, "pressure": 0.30, "contested": 0.27, "yac": 0.12,
}  # fmt: skip
RECEIVERS = {"WR": 3, "TE": 1, "RB": 1}  # top receivers per team, by targets a game


def badge(r: float) -> str:
    return "stable" if r >= 0.3 else "some" if r >= 0.1 else "noise"


# ------------------------------------------------------------------------------------- loading


def _files(d: Path, season: int) -> list[str]:
    return [f.as_posix() for f in sorted((d / f"season={season}").glob("*.parquet"))]


def _raw_locations(paths: Paths, season: int) -> pl.DataFrame | None:
    """pass_location from the newest raw play-by-play snapshot of the season, for curated plays
    built before the column was kept (the first daily pass after the merge re-curates)."""
    snaps = sorted(paths.raw_dataset("pbp").glob(f"snapshot_ts=*/play_by_play_{season}.parquet"))
    if not snaps:
        return None
    return duckdb.sql(
        f"select game_id, cast(play_id as double) play_id, pass_location "
        f"from read_parquet('{snaps[-1].as_posix()}', hive_partitioning=false)"
    ).pl()


def targets(paths: Paths, season: int) -> pl.DataFrame:
    """Every regular-season target of the season with its area, receiver, group and kickoff."""
    pf = _files(paths.curated_table("plays"), season)
    gf = _files(paths.curated_table("games"), season)
    people = paths.curated_table("players") / "players.parquet"
    if not pf or not gf or not people.exists():
        return pl.DataFrame()
    lst = lambda fs: "[" + ", ".join(f"'{f}'" for f in fs) + "]"
    con = duckdb.connect()
    cols = {
        r[0]
        for r in con.sql(
            f"describe select * from read_parquet({lst(pf)}, union_by_name=true)"
        ).fetchall()
    }
    has_loc = "pass_location" in cols
    q = f"""
    select p.game_id, p.play_id, p.week, p.posteam, p.defteam, p.receiver_player_id pid,
           coalesce(pp.display_name, p.receiver_player_id) name, pp.position pos, p.air_yards,
           p.complete_pass, coalesce(p.yards_after_catch, 0) yac, p.is_contested_ball, p.has_ftn,
           {"p.pass_location" if has_loc else "null::varchar pass_location"}, g.kickoff_utc
      from read_parquet({lst(pf)}, union_by_name=true) p
      join (select game_id, kickoff_utc from read_parquet({lst(gf)}, union_by_name=true)
             where game_type = 'REG') g using (game_id)
      left join read_parquet('{people.as_posix()}') pp on pp.gsis_id = p.receiver_player_id
     where p.season_type = 'REG' and p.pass = 1 and p.receiver_player_id is not null
       and p.down is not null
    """
    t = con.sql(q).pl()
    if not has_loc:
        raw = _raw_locations(paths, season)
        if raw is not None:
            t = t.drop("pass_location").join(raw, on=["game_id", "play_id"], how="left")
    return _with_area(t)


def _with_area(t: pl.DataFrame) -> pl.DataFrame:
    from nfl.retro.players import _alias

    alias = {x: _alias(x) for x in set(t["posteam"].to_list()) | set(t["defteam"].to_list())}
    return t.with_columns(
        pl.col("posteam").replace_strict(alias, default=pl.col("posteam")),
        pl.col("defteam").replace_strict(alias, default=pl.col("defteam")),
        pl.col("kickoff_utc").dt.replace_time_zone(None).cast(pl.Datetime("us")),
        grp=pl.when(pl.col("pos").is_in(["RB", "FB"])).then(pl.lit("RB"))
        .when(pl.col("pos") == "TE").then(pl.lit("TE"))
        .when(pl.col("pos") == "WR").then(pl.lit("WR")).otherwise(pl.lit("other")),
        area=pl.when(pl.col("air_yards") <= 0).then(pl.lit("behind"))
        .when(pl.col("air_yards") >= 15).then(pl.lit("deep"))
        .when(pl.col("pass_location").is_null()).then(pl.lit(None))
        .when(pl.col("pass_location") == "middle").then(pl.lit("middle_short"))
        .otherwise(pl.lit("outside_short")),
    )  # fmt: skip


def dropbacks(paths: Paths, season: int) -> pl.DataFrame:
    """Per defense and game: dropbacks, blitzed dropbacks (FTN), pressures (PFR), kickoff."""
    pf = _files(paths.curated_table("plays"), season)
    gf = _files(paths.curated_table("games"), season)
    df_ = _files(paths.curated_table("pfr_def"), season)
    if not pf or not gf:
        return pl.DataFrame()
    lst = lambda fs: "[" + ", ".join(f"'{f}'" for f in fs) + "]"
    pres = (
        f"left join (select game_id, team defteam, sum(coalesce(def_pressures, 0))::double pr "
        f"from read_parquet({lst(df_)}, union_by_name=true) where game_type = 'REG' group by all) "
        f"d using (game_id, defteam)"
        if df_
        else "left join (select null game_id, null defteam, null::double pr) d on false"
    )
    d = duckdb.sql(f"""
    select x.*, d.pr, g.kickoff_utc from (
      select game_id, defteam, count(*)::double dbk,
             sum(case when has_ftn and n_blitzers is not null then 1 else 0 end)::double charted,
             sum(case when has_ftn and n_blitzers >= 1 then 1 else 0 end)::double blitzed
        from read_parquet({lst(pf)}, union_by_name=true)
       where season_type = 'REG' and qb_dropback = 1 group by all) x
    join (select game_id, kickoff_utc from read_parquet({lst(gf)}, union_by_name=true)) g using (game_id)
    {pres}
    """).pl()
    from nfl.retro.players import _alias

    alias = {x: _alias(x) for x in set(d["defteam"].to_list())}
    return d.with_columns(
        pl.col("defteam").replace_strict(alias, default=pl.col("defteam")),
        pl.col("kickoff_utc").dt.replace_time_zone(None).cast(pl.Datetime("us")),
    )


# -------------------------------------------------------------------------------------- habits


def _tilts(t: pl.DataFrame) -> pl.DataFrame:
    """Per offense-game: its share of targets in each area and to backs, minus that offense's
    share over its other games before this one (opponent-adjusted, as measured)."""
    team = t.group_by("game_id", "kickoff_utc", "posteam", "defteam").agg(pl.len().alias("tt"))
    parts = [
        *[(f"area_{a}", pl.col("area") == a) for a in AREAS],
        ("to_rb", pl.col("grp") == "RB"),
    ]
    g = t.group_by("game_id", "kickoff_utc", "posteam", "defteam").agg(
        *[e.sum().alias(k) for k, e in parts]
    )
    g = g.join(team, on=["game_id", "kickoff_utc", "posteam", "defteam"]).sort(
        "posteam", "kickoff_utc"
    )
    out = g.with_columns(_k=pl.int_range(pl.len()).over("posteam"))
    for k, _ in parts:
        share = pl.col(k) / pl.col("tt")
        out = out.with_columns(share.alias(f"s_{k}"))
        out = out.with_columns(
            (pl.col(f"s_{k}").cum_sum().over("posteam") - pl.col(f"s_{k}")).alias("_c")
        ).with_columns(
            pl.when(pl.col("_k") >= MIN_GAMES)
            .then(pl.col(f"s_{k}") - pl.col("_c") / pl.col("_k"))
            .alias(k)
        )
    return out.select("game_id", "kickoff_utc", "posteam", "defteam", *[k for k, _ in parts])


def habits_at(t: pl.DataFrame, db: pl.DataFrame, cutoff: datetime) -> dict[str, dict[str, dict]]:
    """{defense: {habit: {value, league, rank, units}}} from games before `cutoff`. Rank 1 = the
    most (opponents throw there the most, blitzes the most ...)."""
    out: dict[str, dict[str, dict]] = {}
    tb = t.filter(pl.col("kickoff_utc") < cutoff)
    vals: dict[str, pl.DataFrame] = {}
    if not tb.is_empty():
        tl = _tilts(tb)
        for k in (*[f"area_{a}" for a in AREAS], "to_rb"):
            vals[k] = (
                tl.drop_nulls(k)
                .group_by("defteam")
                .agg(pl.col(k).mean().alias("v"), pl.len().alias("n"))
            )
        c = tb.filter(
            pl.col("has_ftn").fill_null(False) & pl.col("is_contested_ball").is_not_null()
        )
        if not c.is_empty():
            vals["contested"] = c.group_by("defteam").agg(
                pl.col("is_contested_ball").cast(pl.Float64).mean().alias("v"),
                pl.col("game_id").n_unique().alias("n"),
            )
        # yards after the catch over each receiver's usual (his other catches before the cutoff)
        cat = (
            tb.filter(pl.col("complete_pass") == 1)
            .sort("pid", "kickoff_utc")
            .with_columns(
                _k=pl.int_range(pl.len()).over("pid"),
                _c=pl.col("yac").cum_sum().over("pid") - pl.col("yac"),
            )
            .filter(pl.col("_k") >= 10)
            .with_columns(over=pl.col("yac") - pl.col("_c") / pl.col("_k"))
        )
        if not cat.is_empty():
            vals["yac"] = cat.group_by("defteam").agg(
                pl.col("over").mean().alias("v"), pl.col("game_id").n_unique().alias("n")
            )
    dbb = db.filter(pl.col("kickoff_utc") < cutoff) if not db.is_empty() else db
    if not dbb.is_empty():
        vals["blitz"] = dbb.group_by("defteam").agg(
            (pl.col("blitzed").sum() / pl.col("charted").sum()).alias("v"),
            (pl.col("charted") > 0).sum().alias("n"),
        )
        vals["pressure"] = (
            dbb.drop_nulls("pr")
            .group_by("defteam")
            .agg((pl.col("pr").sum() / pl.col("dbk").sum()).alias("v"), pl.len().alias("n"))
        )
    for k, v in vals.items():
        v = v.filter((pl.col("n") >= MIN_OPP_GAMES) & pl.col("v").is_not_nan())
        if v.is_empty():
            continue
        league = float(v["v"].mean())
        v = v.sort("v", "defteam", descending=[True, False]).with_columns(
            rank=pl.int_range(1, pl.len() + 1), units=pl.lit(v.height)
        )
        for r in v.iter_rows(named=True):
            out.setdefault(r["defteam"], {})[k] = {
                "value": round(float(r["v"]), 4), "league": round(league, 4),
                "rank": int(r["rank"]), "units": int(r["units"]),
            }  # fmt: skip
    return out


# ------------------------------------------------------------------------------------ receivers


def receivers_at(t: pl.DataFrame, team: str, cutoff: datetime) -> list[dict]:
    """The team's top receivers going into `cutoff` (current team only), with their style: targets
    a game, the share of his targets in each area, average depth of target, yards after catch."""
    tb = t.filter(pl.col("kickoff_utc") < cutoff)
    if tb.is_empty():
        return []
    last_team = tb.sort("kickoff_utc").group_by("pid").agg(pl.col("posteam").last().alias("now"))
    team_tg = max(1, tb.filter(pl.col("posteam") == team).height)
    p = (
        tb.filter(pl.col("posteam") == team)
        .join(last_team, on="pid")
        .filter(pl.col("now") == team)
        .group_by("pid", "grp")
        .agg(
            pl.col("name").last(),
            pl.len().alias("tg"),
            pl.col("game_id").n_unique().alias("games"),
            *[(pl.col("area") == a).sum().alias(a) for a in AREAS],
            pl.col("area").is_not_null().sum().alias("located"),
            pl.col("air_yards").mean().alias("adot"),
            pl.col("yac").filter(pl.col("complete_pass") == 1).mean().alias("yac"),
        )
        .filter(pl.col("games") >= MIN_GAMES)
        .with_columns(per_game=pl.col("tg") / pl.col("games"))
    )
    out = []
    for grp, n in RECEIVERS.items():
        for r in (
            p.filter(pl.col("grp") == grp)
            .sort("per_game", descending=True)
            .head(n)
            .iter_rows(named=True)
        ):
            loc = max(1, r["located"])
            out.append({
                "gsis_id": r["pid"], "name": r["name"], "grp": grp, "games": int(r["games"]),
                "targets_pg": round(float(r["per_game"]), 1),
                "team_share": round(float(r["tg"]) / team_tg, 3),
                "areas": {a: round(float(r[a]) / loc, 3) for a in AREAS},
                "adot": round(float(r["adot"]), 1) if r["adot"] is not None else None,
                "yac": round(float(r["yac"]), 1) if r["yac"] is not None else None,
            })  # fmt: skip
    return out


# -------------------------------------------------------------------------------------- the card


def _ord(n: int) -> str:
    return f"{n}{'th' if 10 <= n % 100 <= 20 else {1: 'st', 2: 'nd', 3: 'rd'}.get(n % 10, 'th')}"


def _rank_words(h: dict, most: bool) -> str:
    if most:
        return "the most in the league" if h["rank"] == 1 else f"{_ord(h['rank'])} most"
    k = h["units"] - h["rank"] + 1
    return "the fewest in the league" if k == 1 else f"{_ord(k)} fewest"


def _pts(x: float) -> str:
    return f"{abs(x) * 100:.0f} points"


def lines(off: str, dfn: str, hab: dict[str, dict], recs: list[dict]) -> list[dict]:
    """Template lines for one offense against one defense: each notable habit (top or bottom
    five), paired with the receiver whose style meets it where one does. Ordered by how well the
    habit repeats."""
    out = []
    for k, h in hab.items():
        most = h["rank"] <= NOTABLE
        least = h["rank"] > h["units"] - NOTABLE
        if not (most or least):
            continue
        rw = _rank_words(h, most)
        pair = None
        if k.startswith("area_"):
            a = k[5:]
            more = "more" if h["value"] > 0 else "less"
            text = f"Offenses throw {AREA_WORDS[a]} against {dfn} {_pts(h['value'])} {more} often than they usually do ({rw})."
            cands = [r for r in recs if r["areas"].get(a, 0) >= (0.30 if a != "deep" else 0.25)]
            if cands:
                r = max(cands, key=lambda r: r["areas"][a] * r["targets_pg"])
                pair = r
                share = round(100 * r["areas"][a])
                text += (
                    f" That's where {r['name']} gets {share}% of his targets."
                    if most
                    else f" It's {r['name']}'s usual spot: {share}% of his targets."
                )
        elif k == "to_rb":
            more = "more" if h["value"] > 0 else "less"
            text = f"Offenses throw to running backs against {dfn} {_pts(h['value'])} {more} often than they usually do ({rw})."
            rb = next((r for r in recs if r["grp"] == "RB"), None)
            if rb:
                pair = rb
                text += f" {rb['name']} sees {rb['targets_pg']} targets a game."
        elif k == "blitz":
            text = f"{dfn} blitzes on {round(100 * h['value'])}% of dropbacks ({rw}; league {round(100 * h['league'])}%)."
        elif k == "pressure":
            text = f"{dfn} pressures the quarterback on {round(100 * h['value'])}% of dropbacks ({rw}; league {round(100 * h['league'])}%)."
        elif k == "contested":
            text = f"{round(100 * h['value'])}% of throws against {dfn} are contested ({rw}; league {round(100 * h['league'])}%)."
        elif k == "yac":
            more = "more" if h["value"] > 0 else "fewer"
            text = f"Receivers get {abs(h['value']):.1f} yards {more} after the catch against {dfn} than they usually do ({rw})."
            cands = [r for r in recs if r["yac"] is not None and r["grp"] != "RB"]
            if cands and h["value"] > 0:
                r = max(cands, key=lambda r: r["yac"])
                pair = r
                text += f" {r['name']} averages {r['yac']} after the catch."
        else:
            continue
        rep = REPEAT.get(k, 0.0)
        out.append({
            "habit": k, "value": h["value"], "league": h["league"], "rank": h["rank"],
            "units": h["units"], "direction": "most" if most else "least", "badge": badge(rep),
            "repeat_r": rep, "player": pair["name"] if pair else None,
            "gsis_id": pair["gsis_id"] if pair else None, "sentence": text,
        })  # fmt: skip
    out.sort(key=lambda x: (x["player"] is None, -x["repeat_r"]))
    return out


def for_game(
    t: pl.DataFrame, db: pl.DataFrame, g: dict, ruled_out: set[str] | None = None
) -> dict | None:
    """{home: {offense, defense, lines, receivers}, away: ...}: `home` is the home offense against
    the away defense. None when nothing is known yet. Receivers `ruled_out` this week (out,
    doubtful, a reserve list) are left off the maps and the pairings."""
    from nfl.retro.players import _alias

    if g.get("result") is not None or t.is_empty():
        return None
    cutoff = g["kickoff_utc"]
    hab = habits_at(t, db, cutoff)
    out = {}
    for side, other in (("home", "away"), ("away", "home")):
        off, dfn = _alias(g[f"{side}_team"]), _alias(g[f"{other}_team"])
        recs = [r for r in receivers_at(t, off, cutoff) if r["gsis_id"] not in (ruled_out or ())]
        ls = lines(off, dfn, hab.get(dfn, {}), recs)
        out[side] = {"offense": off, "defense": dfn, "lines": ls, "receivers": recs}
    return out if any(v["lines"] or v["receivers"] for v in out.values()) else None
