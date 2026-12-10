"""A player against this defense (M32, player analysis): who might have a big game, or a hard one,
because of what the opponent gives up. Context only: nothing here reaches a line or the lock.

For each **kind** (a quarterback's passing, a back's running, a tight end's receiving, an edge
rusher's pressures), on every regular-season game:

- `y` is the player's output in the game (expected points added on his dropbacks, rushing yards,
  receiving yards, pressures);
- `usual` is his mean over this season's earlier games (at least `MIN_GAMES`);
- `over = y - usual`;
- the opponent's **allowed** is the mean, over its own earlier games (at least `MIN_OPP_GAMES`),
  of the summed `over` of the players of that kind who faced it: how much more than their usual it
  gives up (for the pass rush, the "opponent" is the offense and its protection);
- the opponent's **rank** is 1 for the unit that gives up the most, among the league's units with
  an `allowed` at the same moment.

A **big game** is far above the player's own usual (half again and `BIG` more; a quarterback 8
expected points more), a **hard game** as far below. The history (`history`, written by
`nfl players vs-defense`) counts how often each happened by the opponent's rank band on 2016-2025;
a game shows a claim only at the ends (ranks 1-5 and 28-32), and only where that band's rate
differs from all games' by `MIN_LIFT` or more and the unit's record repeats (badge above noise;
measured 2026-12-10, journal). A tight end against a top-five defense fails it, so is never named. Wide receivers, backs as receivers, deep and short-middle targets
were measured too and are left out: a defense's record against them barely repeats and the
big-game rate doesn't move (the plan `player-analysis`). Slot and coverage splits need the
participation file (offseason only).

Point in time: `usual` and `allowed` use only games that kicked off before the one they describe;
tests plant a later game and check nothing moves.
"""

from __future__ import annotations

import math
from dataclasses import dataclass
from datetime import datetime
from pathlib import Path

import duckdb
import numpy as np
import polars as pl

from nfl.config import Paths

MIN_GAMES = 3  # earlier games before a player has a usual
MIN_OPP_GAMES = 4  # earlier games before a unit has an allowed
BANDS = (("1-5", 1, 5), ("6-10", 6, 10), ("middle", 11, 22), ("23-27", 23, 27), ("28-32", 28, 32))
UP_BAND, DOWN_BAND = "1-5", "28-32"
MIN_LIFT = 0.03  # a band's rate must differ from all games' by this much for its claims to show
HISTORY_SEASONS = (2016, 2025)
STABLE_R, SOME_R = 0.3, 0.1  # the badge thresholds of `nfl.matchups.reliability`


@dataclass(frozen=True)
class Kind:
    id: str
    label: str  # what the player does
    unit: str  # the stat, in words
    against: str  # the opponent's unit, in words
    role: float  # a usual at least this large to be checked
    big: float  # the margin over (under) his usual for a big (hard) game
    mult: float | None  # and at least this multiple (at most 1/this), None for EPA


KINDS: dict[str, Kind] = {
    "qb": Kind("qb", "passing", "expected points on his dropbacks", "pass defense", -1e9, 8.0, None),
    "rb": Kind("rb", "running", "rushing yards", "run defense", 15.0, 20.0, 1.5),
    "te": Kind("te", "receiving", "receiving yards", "defense against tight ends", 15.0, 20.0, 1.5),
    "edge": Kind("edge", "pass rush", "pressures", "protection", 1.0, 1.0, 1.5),
}  # fmt: skip
ORDER = {"rb": 0, "wr": 1, "te": 2, "qb": 3, "edge": 4}  # how a team's claims are listed
PER_TEAM = {"qb": 1, "rb": 1, "te": 1, "edge": 2}  # players checked per team and kind
# the team page's "lately" view: players per kind, and the words for each kind's stat ('wr' is
# descriptive only: no claims, see the module docstring)
FORM_PER_TEAM = {"qb": 1, "rb": 2, "wr": 3, "te": 1, "edge": 3}
FORM_ROLE = {"qb": -1e9, "rb": 15.0, "wr": 15.0, "te": 15.0, "edge": 1.0}
FORM_UNIT = {"qb": "expected points", "rb": "rushing yards", "wr": "receiving yards",
             "te": "receiving yards", "edge": "pressures"}  # fmt: skip
FORM_LAST = 3  # "lately": his last three games, against his games before them


def out_path(paths: Paths) -> Path:
    return paths.marts / "derived" / "player_vs_defense.parquet"


# ---------------------------------------------------------------------------------- production


def _read(paths: Paths, table: str, seasons: tuple[int, int]) -> str:
    d = paths.curated_table(table)
    files = [
        f.as_posix()
        for s in range(seasons[0], seasons[1] + 1)
        for f in sorted((d / f"season={s}").glob("*.parquet"))
    ]
    if not files:
        return ""
    lst = "[" + ", ".join(f"'{f}'" for f in files) + "]"
    return f"read_parquet({lst}, union_by_name=true)"


def production(paths: Paths, seasons: tuple[int, int]) -> pl.DataFrame:
    """One row per (kind, player, game): season, week, game_id, kickoff, team, opp, pid, name, y.
    Regular season only. Teams are the canonical franchise codes."""
    from nfl.retro.players import _alias

    plays = _read(paths, "plays", seasons)
    pfr = _read(paths, "pfr_def", seasons)
    people = paths.curated_table("players") / "players.parquet"
    games = _read(paths, "games", seasons)
    if not plays or not games or not people.exists():
        return _empty()
    con = duckdb.connect()
    con.execute(
        f"create view g as select game_id, kickoff_utc from {games} where game_type = 'REG'"
    )
    con.execute(
        f"create view pp as select gsis_id, pfr_id, display_name, position from read_parquet('{people.as_posix()}')"
    )
    con.execute(
        f"create view p as select * from {plays} where season_type = 'REG' and down is not null"
    )
    q = """
    select 'qb' kind, season, week, game_id, posteam team, defteam opp, passer_player_id pid,
           sum(coalesce(epa, 0)) y, count(*) n
      from p where qb_dropback = 1 and passer_player_id is not null group by all having count(*) >= 10
    union all
    select 'rb', p.season, p.week, p.game_id, p.posteam, p.defteam, p.rusher_player_id,
           sum(coalesce(p.yards_gained, 0)), count(*)
      from p join pp on pp.gsis_id = p.rusher_player_id
     where p.rush = 1 and p.play_type = 'run' and pp.position in ('RB', 'FB') group by all
    union all
    select 'te', p.season, p.week, p.game_id, p.posteam, p.defteam, p.receiver_player_id,
           sum(case when p.complete_pass = 1 then coalesce(p.yards_gained, 0) else 0 end), count(*)
      from p join pp on pp.gsis_id = p.receiver_player_id
     where p.pass = 1 and pp.position = 'TE' group by all
    union all
    select 'wr', p.season, p.week, p.game_id, p.posteam, p.defteam, p.receiver_player_id,
           sum(case when p.complete_pass = 1 then coalesce(p.yards_gained, 0) else 0 end), count(*)
      from p join pp on pp.gsis_id = p.receiver_player_id
     where p.pass = 1 and pp.position = 'WR' group by all
    """
    if pfr:
        q += f"""
    union all
    select 'edge', d.season, d.week, d.game_id, d.team, d.opponent, pp.gsis_id,
           coalesce(d.def_pressures, 0)::double, 1
      from {pfr} d join pp on pp.pfr_id = d.pfr_player_id
     where d.game_type = 'REG' and pp.gsis_id is not null
    """
    df = con.sql(
        f"select x.*, g.kickoff_utc, coalesce(pp.display_name, x.pid) name from ({q}) x "
        "join g using (game_id) left join pp on pp.gsis_id = x.pid"
    ).pl()
    if df.is_empty():
        return _empty()
    alias = {t: _alias(t) for t in set(df["team"].to_list()) | set(df["opp"].to_list())}
    return df.with_columns(
        pl.col("team").replace_strict(alias, default=pl.col("team")),
        pl.col("opp").replace_strict(alias, default=pl.col("opp")),
        pl.col("y").cast(pl.Float64),
        pl.col("kickoff_utc").dt.replace_time_zone(None).cast(pl.Datetime("us")),
    ).select(
        "kind", "season", "week", "game_id", "kickoff_utc", "team", "opp", "pid", "name", "y", "n"
    )


def _empty() -> pl.DataFrame:
    return pl.DataFrame(
        schema={"kind": pl.Utf8, "season": pl.Int64, "week": pl.Int64, "game_id": pl.Utf8,
                "kickoff_utc": pl.Datetime("us"), "team": pl.Utf8, "opp": pl.Utf8, "pid": pl.Utf8,
                "name": pl.Utf8, "y": pl.Float64, "n": pl.Int64}
    )  # fmt: skip


# ------------------------------------------------------------------------------- usual, allowed


def with_usual(prod: pl.DataFrame) -> pl.DataFrame:
    """Each row with `k` (his earlier games this season), `usual` (their mean, from `MIN_GAMES`)
    and `over` (y - usual). Earlier = kicked off before, so a row never sees itself or later."""
    return (
        prod.sort("kind", "season", "pid", "kickoff_utc")
        .with_columns(
            k=pl.int_range(pl.len()).over("kind", "season", "pid"),
            _cum=pl.col("y").cum_sum().over("kind", "season", "pid") - pl.col("y"),
        )
        .with_columns(usual=pl.when(pl.col("k") >= MIN_GAMES).then(pl.col("_cum") / pl.col("k")))
        .with_columns(over=pl.col("y") - pl.col("usual"))
        .drop("_cum")
    )


def unit_games(pu: pl.DataFrame) -> pl.DataFrame:
    """Per (kind, opposing unit, game): the summed `over` of the players with a usual who faced it,
    and `allowed`, the unit's mean of that over its earlier games (from `MIN_OPP_GAMES`)."""
    g = (
        pu.filter(pl.col("usual").is_not_null())
        .group_by("kind", "season", "opp", "game_id", "week", "kickoff_utc")
        .agg(pl.col("over").sum().alias("og"))
        .sort("kind", "season", "opp", "kickoff_utc")
    )
    return (
        g.with_columns(
            j=pl.int_range(pl.len()).over("kind", "season", "opp"),
            _cum=pl.col("og").cum_sum().over("kind", "season", "opp") - pl.col("og"),
        )
        .with_columns(
            allowed=pl.when(pl.col("j") >= MIN_OPP_GAMES).then(pl.col("_cum") / pl.col("j"))
        )
        .drop("_cum")
    )


def allowed_at(pu: pl.DataFrame, season: int, cutoff: datetime) -> pl.DataFrame:
    """Every unit's `allowed` from its games that kicked off before `cutoff`, with its rank per
    kind (1 = gives up the most) and `units`, how many were ranked."""
    before = pu.filter((pl.col("season") == season) & (pl.col("kickoff_utc") < cutoff))
    if before.is_empty():
        return pl.DataFrame(
            schema={"kind": pl.Utf8, "opp": pl.Utf8, "allowed": pl.Float64, "games": pl.Int64,
                    "rank": pl.Int64, "units": pl.Int64}
        )  # fmt: skip
    # usual as of each earlier game is already point in time; the unit's mean over all its
    # earlier games is the allowed it carries into `cutoff`
    g = (
        unit_games(before)
        .group_by("kind", "opp")
        .agg(pl.col("og").mean().alias("allowed"), pl.len().alias("games"))
        .filter(pl.col("games") >= MIN_OPP_GAMES)
    )
    # ties broken by team code, so a rerun ranks the same
    return g.sort("kind", "allowed", "opp", descending=[False, True, False]).with_columns(
        rank=(pl.int_range(pl.len()).over("kind") + 1).cast(pl.Int64),
        units=pl.len().over("kind").cast(pl.Int64),
    )


def band(rank: int, units: int) -> str:
    """The rank band, counted from the top for the givers and from the bottom for the stingy, so a
    week with fewer ranked units still has five at each end."""
    if rank <= 5:
        return "1-5"
    if rank <= 10:
        return "6-10"
    if rank > units - 5:
        return "28-32"
    if rank > units - 10:
        return "23-27"
    return "middle"


def band_expr(rank: pl.Expr, units: pl.Expr) -> pl.Expr:
    """`band` as an expression."""
    return (
        pl.when(rank <= 5).then(pl.lit("1-5"))
        .when(rank <= 10).then(pl.lit("6-10"))
        .when(rank > units - 5).then(pl.lit("28-32"))
        .when(rank > units - 10).then(pl.lit("23-27"))
        .otherwise(pl.lit("middle"))
    )  # fmt: skip


def weekly_ranks(ug: pl.DataFrame) -> pl.DataFrame:
    """Per season and week, every unit's `allowed` from its games in earlier weeks (carried over a
    bye) and its rank among all units that have one: the same ranking a live claim reads
    (`allowed_at`), so the history's bands mean what the page's do."""
    if ug.is_empty():
        return pl.DataFrame(schema={"season": pl.Int64, "week": pl.Int64, "opp": pl.Utf8,
                                    "rank": pl.Int64, "units": pl.Int64})  # fmt: skip
    after = (
        ug.sort("season", "opp", "week")
        .with_columns(
            _n=pl.int_range(1, pl.len() + 1).over("season", "opp"),
            _cum=pl.col("og").cum_sum().over("season", "opp"),
        )
        .with_columns(
            after=pl.when(pl.col("_n") >= MIN_OPP_GAMES).then(pl.col("_cum") / pl.col("_n"))
        )
        .select("season", "opp", pl.col("week").cast(pl.Int64).alias("w_after"), "after")
    )
    grid = (
        ug.select("season", pl.col("week").cast(pl.Int64))
        .unique()
        .join(ug.select("season", "opp").unique(), on="season")
        .with_columns(w_before=pl.col("week") - 1)
        .sort("w_before")
    )
    g = grid.join_asof(
        after.sort("w_after"), left_on="w_before", right_on="w_after", by=["season", "opp"],
        strategy="backward", check_sortedness=False,
    ).filter(pl.col("after").is_not_null())  # fmt: skip
    return g.sort("season", "week", "after", "opp", descending=[False, False, True, False]).select(
        "season",
        "week",
        "opp",
        rank=(pl.int_range(pl.len()).over("season", "week") + 1).cast(pl.Int64),
        units=pl.len().over("season", "week").cast(pl.Int64),
    )


# ------------------------------------------------------------------------------------- history


def _big(kind: Kind, y: pl.Expr, usual: pl.Expr, up: bool) -> pl.Expr:
    if up:
        e = y >= usual + kind.big
        return e & (y >= usual * kind.mult) if kind.mult else e
    e = y <= usual - kind.big
    return e & (y <= usual / kind.mult) if kind.mult else e


def history(prod: pl.DataFrame, seasons: tuple[int, int] = HISTORY_SEASONS) -> pl.DataFrame:
    """Per kind and band: player-games, the big-game and hard-game rates, the mean `over`; with
    each kind's split-half r (a unit's allowed in odd against even weeks of the same season) and
    year-to-year r, and the badge they earn."""
    pu = with_usual(prod)
    ug = unit_games(pu)
    rows = []
    for kid, kind in KINDS.items():
        u = ug.filter(pl.col("kind") == kid)
        ranked = weekly_ranks(u)
        # the players the live claim checks: per team-game, the top `PER_TEAM` over the role floor
        # (a quarterback by that game's dropbacks)
        t = (
            pu.filter(
                (pl.col("kind") == kid)
                & pl.col("usual").is_not_null()
                & (pl.col("usual") >= kind.role)
                & pl.col("season").is_between(*seasons)
            )
            .sort("n" if kid == "qb" else "usual", "pid", descending=[True, False])
            .with_columns(_i=pl.int_range(pl.len()).over("game_id", "team"))
            .filter(pl.col("_i") < PER_TEAM[kid])
            .drop("_i")
            .join(ranked, on=["season", "week", "opp"])
            .with_columns(
                band=band_expr(pl.col("rank"), pl.col("units")),
                big=_big(kind, pl.col("y"), pl.col("usual"), True),
                hard=_big(kind, pl.col("y"), pl.col("usual"), False),
            )
        )
        sh, yy = _stability(u.filter(pl.col("season").is_between(*seasons)), u)
        badge = "stable" if sh >= STABLE_R else "some" if sh >= SOME_R else "noise"
        for name in [b[0] for b in BANDS] + ["all"]:
            b = t if name == "all" else t.filter(pl.col("band") == name)
            rows.append({
                "kind": kid, "band": name, "n": b.height,
                "big": float(b["big"].mean()) if b.height else None,
                "hard": float(b["hard"].mean()) if b.height else None,
                "mean_over": float(b["over"].mean()) if b.height else None,
                "split_half_r": sh, "year_to_year_r": yy, "badge": badge,
                "seasons": f"{seasons[0]}-{seasons[1]}",
            })  # fmt: skip
    return pl.DataFrame(rows)


def _stability(u: pl.DataFrame, all_u: pl.DataFrame) -> tuple[float, float]:
    sh = (
        u.with_columns(odd=(pl.col("week") % 2).cast(pl.Utf8))
        .group_by("season", "opp", "odd")
        .agg(pl.col("og").mean())
        .pivot(on="odd", index=["season", "opp"], values="og")
        .drop_nulls()
    )
    r_sh = _r(sh["0"], sh["1"]) if {"0", "1"} <= set(sh.columns) else float("nan")
    ys = all_u.group_by("season", "opp").agg(pl.col("og").mean())
    yy = ys.join(ys.with_columns(season=pl.col("season") + 1), on=["season", "opp"], suffix="_p")
    return r_sh, _r(yy["og"], yy["og_p"])


def _r(a: pl.Series, b: pl.Series) -> float:
    if len(a) < 3:
        return float("nan")
    return round(float(np.corrcoef(a.to_numpy(), b.to_numpy())[0, 1]), 3)


def build(paths: Paths, seasons: tuple[int, int] = HISTORY_SEASONS) -> pl.DataFrame:
    """Compute and write the history (`marts/derived/player_vs_defense.parquet`; derived, a full
    rewrite)."""
    from nfl.io import write_parquet

    h = history(production(paths, seasons), seasons)
    if h.is_empty() or h.filter(pl.col("band") == "all")["n"].sum() == 0:
        raise RuntimeError("vs-defense history is empty: not written (missing plays or players?)")
    write_parquet(h, out_path(paths))
    return h


def load_history(paths: Paths) -> dict[tuple[str, str], dict]:
    """{(kind, band): row}; empty when the history hasn't been built (no claims are shown)."""
    p = out_path(paths)
    if not p.exists():
        return {}
    return {(r["kind"], r["band"]): r for r in pl.read_parquet(p).iter_rows(named=True)}


# ----------------------------------------------------------------------------------- the claims


def _num(kind: Kind, v: float) -> str:
    return f"{v:+.1f}" if kind.id == "qb" else f"{v:.0f}" if kind.id != "edge" else f"{v:.1f}"


def _pct(x: float) -> str:
    return f"{round(100 * x)}%"


def sentence(kind: Kind, c: dict) -> str:
    """One line from the claim's numbers (no LLM; principle 1)."""
    who, opp = c["name"], c["opp"]
    if kind.id == "edge":
        usual = f"{c['usual']:.1f} pressures a game"
        what = (
            f"{opp}'s protection allows {abs(c['allowed']):.1f} pressures a game "
            + ("more" if c["allowed"] > 0 else "fewer")
            + " than its opponents' rushers usually get"
        )
    elif kind.id == "qb":
        usual = f"{c['usual']:+.1f} expected points a game"
        what = (
            f"{opp}'s pass defense gives quarterbacks {abs(c['allowed']):.1f} "
            + ("more" if c["allowed"] > 0 else "fewer")
            + " than their usual"
        )
    else:
        usual = f"{c['usual']:.0f} {kind.unit} a game"
        what = (
            f"{opp}'s {kind.against} gives {abs(c['allowed']):.0f} yards "
            + ("more" if c["allowed"] > 0 else "fewer")
            + " than usual"
        )
    return f"{who} ({usual}): {what}, {c['rank_words']}."


def _rank_words(rank: int, units: int, up: bool) -> str:
    if up:
        return "the most in the league" if rank == 1 else f"{_ord(rank)} most of {units}"
    k = units - rank + 1
    return "the fewest in the league" if k == 1 else f"{_ord(k)} fewest of {units}"


def _ord(n: int) -> str:
    return f"{n}{'th' if 10 <= n % 100 <= 20 else {1: 'st', 2: 'nd', 3: 'rd'}.get(n % 10, 'th')}"


def team_players(
    pu: pl.DataFrame,
    season: int,
    team: str,
    cutoff: datetime,
    per_team: dict[str, int] | None = None,
    role: dict[str, float] | None = None,
    starters: set[str] | None = None,
    ruled_out: set[str] | None = None,
) -> dict[str, list[dict]]:
    """The players checked for `team` going into a game at `cutoff`, per kind: those whose latest
    game before it was with this team and in the team's latest game of that kind, with a usual over the role
    floor, the top `PER_TEAM` by usual (a quarterback by his latest game's dropbacks). A
    full-strength starter (`starters`, from the depth chart) who missed the latest game counts too,
    so a quarterback back from injury is checked rather than his stand-in, and he comes first at
    quarterback. Players `ruled_out` are dropped before the top is taken."""
    rows = pu.filter((pl.col("season") == season) & (pl.col("kickoff_utc") < cutoff))
    if rows.is_empty():
        return {}
    # the team's latest game per kind: PFR's pressures arrive about a week after the play-by-play
    last = (
        rows.filter(pl.col("team") == team)
        .sort("kickoff_utc")
        .group_by("kind")
        .agg(pl.col("game_id").last().alias("team_last"))
    )
    # this season's usual as of cutoff: all his earlier games, including the latest
    agg = (
        rows.sort("kickoff_utc")
        .group_by("kind", "pid")
        .agg(
            pl.col("team").last().alias("now"),
            pl.col("game_id").last().alias("last"),
            pl.col("name").last(),
            pl.col("y").mean().alias("usual"),
            pl.len().alias("games"),
            pl.col("n").last().alias("n_last"),
            pl.col("y").tail(FORM_LAST).mean().alias("last3"),
            pl.col("y").head(pl.len() - FORM_LAST).mean().alias("before3"),
        )
        .join(last, on="kind")
        .with_columns(_starter=pl.col("pid").is_in(list(starters or ())))
        .filter(
            (pl.col("now") == team)
            & ((pl.col("last") == pl.col("team_last")) | pl.col("_starter"))
            & (pl.col("games") >= MIN_GAMES)
            & ~pl.col("pid").is_in(list(ruled_out or ()))
        )
    )
    per_team = per_team or PER_TEAM
    role = role or {k: v.role for k, v in KINDS.items()}
    out: dict[str, list[dict]] = {}
    for kid, n in per_team.items():
        k = agg.filter((pl.col("kind") == kid) & (pl.col("usual") >= role[kid]))
        by = ["_starter", "n_last"] if kid == "qb" else ["usual"]
        k = k.sort(by, descending=True).head(n)
        out[kid] = list(k.iter_rows(named=True))
    return out


def form(
    pu: pl.DataFrame, season: int, team: str, cutoff: datetime, starters: set[str] | None = None
) -> list[dict]:
    """The team's regulars going into `cutoff` with how their last `FORM_LAST` games went against
    their games before those (at least `MIN_GAMES` before). Descriptive: on 2016-2025 a player's
    last three games against his earlier usual barely carry into the next game (r -0.02 to 0.04;
    backs 0.13, mostly a changed workload), so the page says what happened, not what will."""
    out = []
    rows = team_players(pu, season, team, cutoff, FORM_PER_TEAM, FORM_ROLE, starters=starters)
    for kid, players in rows.items():
        for p in players:
            enough = p["games"] >= FORM_LAST + MIN_GAMES
            out.append({
                "kind": kid, "gsis_id": p["pid"], "name": p["name"], "games": int(p["games"]),
                "unit": FORM_UNIT[kid], "usual": round(float(p["usual"]), 2),
                "last3": round(float(p["last3"]), 2) if enough else None,
                "before": round(float(p["before3"]), 2) if enough else None,
                "lately": round(float(p["last3"] - p["before3"]), 2) if enough else None,
            })  # fmt: skip
    return out


def for_game(
    pu: pl.DataFrame,
    g: dict,
    hist: dict[tuple[str, str], dict],
    ruled_out: set[str] | None = None,
    starters: set[str] | None = None,
) -> dict | None:
    """Both sides' claims going into game `g` (unplayed): {home: {claims, checked}, away: ...}.
    A claim: a checked player whose opponent unit ranks in the top or bottom five for his kind,
    when that band's big (hard) rate is at least `MIN_LIFT` above all games'.
    `ruled_out`: gsis ids out or doubtful this week (not checked); `starters`: full-strength
    starters available this week (checked even if they missed the latest game)."""
    if g.get("result") is not None or not hist:
        return None
    from nfl.retro.players import _alias

    season, cutoff = int(g["season"]), g["kickoff_utc"]
    ranks = allowed_at(pu, season, cutoff)
    if ranks.is_empty():
        return None
    by = {(r["kind"], r["opp"]): r for r in ranks.iter_rows(named=True)}
    ruled_out = ruled_out or set()
    out = {}
    for side, other in (("home", "away"), ("away", "home")):
        team, opp = _alias(g[f"{side}_team"]), _alias(g[f"{other}_team"])
        checked, claims = [], []
        for kid, players in team_players(
            pu, season, team, cutoff, starters=starters, ruled_out=ruled_out
        ).items():
            kind = KINDS[kid]
            r = by.get((kid, opp))
            for p in players:
                checked.append({"name": p["name"], "kind": kid})
                if r is None:
                    continue
                b = band(r["rank"], r["units"])
                up = b == UP_BAND
                if b not in (UP_BAND, DOWN_BAND):
                    continue
                h, mid = hist.get((kid, b)), hist.get((kid, "all"))
                rate_key = "big" if up else "hard"
                if not h or not mid or h.get("badge") == "noise" or h[rate_key] is None:
                    continue
                if h[rate_key] - mid[rate_key] < MIN_LIFT:
                    continue
                c = {
                    "kind": kid, "direction": "up" if up else "down", "gsis_id": p["pid"],
                    "name": p["name"], "team": team, "opp": opp, "games": int(p["games"]),
                    "usual": round(float(p["usual"]), 2), "allowed": round(float(r["allowed"]), 2),
                    "rank": int(r["rank"]), "units": int(r["units"]),
                    "rank_words": _rank_words(int(r["rank"]), int(r["units"]), up),
                    "rate": round(float(h["big" if up else "hard"]), 3),
                    "rate_usual": round(float(mid["big" if up else "hard"]), 3),
                    "history_n": int(h["n"]), "badge": h["badge"],
                    "split_half_r": _finite(h.get("split_half_r")),
                }  # fmt: skip
                c["sentence"] = sentence(kind, c)
                c["history"] = (
                    f"{'Big' if up else 'Hard'} games against a {_band_words(b, kind)}: "
                    f"{_pct(c['rate'])}, against {_pct(c['rate_usual'])} in all games"
                )
                claims.append(c)
        # one claim per kind: two rushers against the same line say the same thing twice
        claims = [
            c for i, c in enumerate(claims) if c["kind"] not in {x["kind"] for x in claims[:i]}
        ]
        # skill positions first (Austin, 2026-12-10), then by how much the band moves the odds
        claims.sort(key=lambda c: (ORDER.get(c["kind"], 9), -abs(c["rate"] - c["rate_usual"])))
        out[side] = {"claims": claims, "checked": checked}
    return out if any(v["checked"] for v in out.values()) else None


def _band_words(b: str, kind: Kind) -> str:
    return f"bottom-five {kind.against}" if b == UP_BAND else f"top-five {kind.against}"


def _finite(x) -> float | None:
    return None if x is None or (isinstance(x, float) and math.isnan(x)) else float(x)
