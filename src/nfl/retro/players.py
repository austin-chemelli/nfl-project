"""Player stats in the retro (M31.7, ADR 0036): a box score per team and the game's standouts.

Source: curated `player_weeks` (nflverse `stats_player_week`, CC-BY 4.0 with credit, ADR 0011;
no headshots). The box score is the game's own rows. Standouts compare a player's game with his
own season to date, using only games that kicked off before this one (principle 2):

- **value** is a player's expected points added from the plays he was charged with: passing +
  rushing + receiving EPA (nflverse's per-player sums). It is the one number that puts a 300-yard
  passer, a 120-yard back and a 9-catch receiver on one scale; yards are printed beside it.
- **breakout** is decided first, so a game far above the player's own average is named as one
  even when it is also among the game's best.
- **top**: the game's three biggest values of the rest (at least `TOP_MIN`), and any 300-yard passer or
  100-yard rusher or receiver (readers look for those; the EPA beside them says how much it was
  worth).
- **breakout**: far above his own usual, `(value - usual) / scale >= SWING_Z` with at least
  `MIN_PRIOR` earlier games; **out of nowhere** when he had little role before (fewer than
  `MIN_PRIOR` earlier games with `ROLE_TOUCHES` touches) and still reached `NOWHERE_MIN`.
- **off day**: a usually productive player (`usual >= PRODUCTIVE[group]`) far below it, with at
  least half his usual touches (an injury exit or a benching isn't an off day).
- **defense**: two or more sacks, an interception, a forced fumble or a defensive touchdown.

`scale` is per position group (QB 10, others 5 EPA): on 2025's regular season the 2nd-98th
percentile of a game against the player's own prior average was about +-14 EPA across groups,
quarterbacks' spread about twice the others'. Sentences are templates over these numbers.
"""

from __future__ import annotations

import hashlib
import math

import duckdb
import polars as pl

from nfl.config import Paths
from nfl.retro.schema import BoxLine, Standout, TeamBox

OFFENSE = ("QB", "RB", "WR", "TE")
SCALE = {"QB": 10.0, "RB": 5.0, "WR": 5.0, "TE": 5.0}
PRODUCTIVE = {"QB": 3.0, "RB": 1.0, "WR": 1.5, "TE": 1.0}
TOP_N, TOP_MIN = 3, 4.0
MILESTONES = {"passing_yards": 300, "rushing_yards": 100, "receiving_yards": 100}
DEFENSE_N = 3
SWING_Z = 1.5
MIN_PRIOR = 3
# touches (dropbacks + carries + targets) in a game that count as a real role, by group: a
# starting tight end can see four targets (review 2026-12-08)
ROLE_TOUCHES = {"QB": 10, "RB": 5, "WR": 4, "TE": 3}
NOWHERE_MIN = 5.0
CAPS = {"passing": 3, "rushing": 6, "receiving": 8, "defense": 8, "kicking": 2}

COLS = [
    "player_id", "player_display_name", "position", "position_group", "team", "game_id", "week",
    "season_type", "completions", "attempts", "passing_yards", "passing_tds",
    "passing_interceptions", "sacks_suffered", "passing_epa", "carries", "rushing_yards",
    "rushing_tds", "rushing_epa", "receptions", "targets", "receiving_yards", "receiving_tds",
    "receiving_epa", "rushing_fumbles_lost", "receiving_fumbles_lost", "sack_fumbles_lost",
    "def_tackles_solo", "def_tackle_assists", "def_tackles_for_loss", "def_sacks",
    "def_qb_hits", "def_interceptions", "def_pass_defended", "def_fumbles_forced", "def_tds",
    "fg_made", "fg_att", "fg_long", "pat_made", "pat_att", "special_teams_tds",
]  # fmt: skip


def _alias(team: str | None) -> str | None:
    from nfl.models.elo import TEAM_ALIASES

    return None if team is None else TEAM_ALIASES.get(team, team)


def load(paths: Paths, season: int) -> pl.DataFrame:
    """The season's player rows with `value` and `touches`; empty with the columns when absent."""
    d = paths.curated_table("player_weeks") / f"season={int(season)}"
    files = list(d.glob("*.parquet")) if d.exists() else []
    if not files:
        return pl.DataFrame(
            schema={c: pl.Utf8 for c in COLS[:8]} | {c: pl.Float64 for c in COLS[8:]}
        )
    src = f"read_parquet('{d.as_posix()}/*.parquet', hive_partitioning=false, union_by_name=true)"
    have = set(duckdb.sql(f"select * from {src} limit 0").columns)
    sel = ", ".join(
        f'"{c}"' if c in have else f'cast(null as {"varchar" if i < 8 else "double"}) as "{c}"'
        for i, c in enumerate(COLS)
    )
    # team rows (penalties, safeties) carry no player: left out
    df = duckdb.sql(
        f"select {sel} from {src} where game_id is not null and player_id is not null"
    ).pl()
    num = [c for c in COLS[8:]]
    return df.with_columns([pl.col(c).cast(pl.Float64) for c in num]).with_columns(
        (pl.col("passing_epa").fill_null(0) + pl.col("rushing_epa").fill_null(0) + pl.col("receiving_epa").fill_null(0)).alias("value"),
        (pl.col("attempts").fill_null(0) + pl.col("carries").fill_null(0) + pl.col("targets").fill_null(0)).alias("touches"),
    )  # fmt: skip


def players_hash(rows: pl.DataFrame) -> str | None:
    """A hash of one game's player rows (nflverse corrects stats for days): a change rebuilds."""
    if rows.is_empty():
        return None
    cols = [c for c in COLS if c in rows.columns]
    csv = rows.sort("player_id").select(cols).write_csv()
    return hashlib.sha256(csv.encode()).hexdigest()[:32]


# ------------------------------------------------------------------------------------- box score


def _i(v) -> int:
    return 0 if v is None or (isinstance(v, float) and math.isnan(v)) else round(v)


def _f(v) -> float:
    return 0.0 if v is None or (isinstance(v, float) and math.isnan(v)) else float(v)


def _line(r: dict, code: str, stats: dict[str, float | int | None]) -> BoxLine:
    return BoxLine(
        player_id=r["player_id"], name=r["player_display_name"] or r["player_id"],
        pos=r["position"] or r["position_group"] or "", team=code, stats=stats,
        epa=None if r["position_group"] not in OFFENSE else round(_f(r["value"]), 1),
    )  # fmt: skip


def box(rows: pl.DataFrame, code: str) -> TeamBox:
    """One team's box score from its rows of the game; `code` is the games table's code."""
    rs = list(rows.iter_rows(named=True))
    passing = sorted((r for r in rs if _i(r["attempts"]) > 0), key=lambda r: -_i(r["attempts"]))
    rushing = sorted(
        (r for r in rs if _i(r["carries"]) > 0),
        key=lambda r: (-_i(r["rushing_yards"]), -_i(r["carries"])),
    )
    receiving = sorted(
        (r for r in rs if _i(r["targets"]) > 0),
        key=lambda r: (-_i(r["receiving_yards"]), -_i(r["receptions"])),
    )

    def tackles(r):
        return _i(r["def_tackles_solo"]) + _i(r["def_tackle_assists"])

    def impact(r):
        return (3 * (_f(r["def_sacks"]) + _i(r["def_interceptions"]) + _i(r["def_fumbles_forced"]) + _i(r["def_tds"]))
                + _f(r["def_tackles_for_loss"]) + _i(r["def_pass_defended"]) + 0.25 * tackles(r))  # fmt: skip

    defense = sorted((r for r in rs if impact(r) > 0), key=lambda r: -impact(r))
    kicking = [r for r in rs if _i(r["fg_att"]) + _i(r["pat_att"]) > 0]
    return TeamBox(
        team=code,
        passing=[_line(r, code, {"cmp": _i(r["completions"]), "att": _i(r["attempts"]), "yds": _i(r["passing_yards"]), "td": _i(r["passing_tds"]), "int": _i(r["passing_interceptions"]), "sk": _i(r["sacks_suffered"])}) for r in passing[: CAPS["passing"]]],
        rushing=[_line(r, code, {"car": _i(r["carries"]), "yds": _i(r["rushing_yards"]), "td": _i(r["rushing_tds"])}) for r in rushing[: CAPS["rushing"]]],
        receiving=[_line(r, code, {"rec": _i(r["receptions"]), "tgt": _i(r["targets"]), "yds": _i(r["receiving_yards"]), "td": _i(r["receiving_tds"])}) for r in receiving[: CAPS["receiving"]]],
        defense=[_line(r, code, {"tkl": tackles(r), "sk": round(_f(r["def_sacks"]), 1), "tfl": round(_f(r["def_tackles_for_loss"]), 1), "int": _i(r["def_interceptions"]), "pd": _i(r["def_pass_defended"]), "ff": _i(r["def_fumbles_forced"]), "td": _i(r["def_tds"])}) for r in defense[: CAPS["defense"]]],
        kicking=[_line(r, code, {"fgm": _i(r["fg_made"]), "fga": _i(r["fg_att"]), "lng": _i(r["fg_long"]), "xpm": _i(r["pat_made"]), "xpa": _i(r["pat_att"])}) for r in kicking[: CAPS["kicking"]]],
    )  # fmt: skip


# ------------------------------------------------------------------------------------- standouts


def _plural(n: int, one: str, many: str | None = None) -> str:
    return f"{n} {one if n == 1 else (many or one + 's')}"


def stat_line(r: dict) -> str:
    """The player's game in box-score words, his biggest part first."""
    parts: list[str] = []
    if _i(r.get("attempts")) > 0:
        p = f"{_i(r['completions'])}/{_i(r['attempts'])}, {_i(r['passing_yards'])} pass yds"
        if _i(r["passing_tds"]):
            p += f", {_plural(_i(r['passing_tds']), 'TD')}"
        if _i(r["passing_interceptions"]):
            p += f", {_plural(_i(r['passing_interceptions']), 'INT')}"
        parts.append(p)
    rush = (
        _i(r.get("rushing_yards")),
        f"{_plural(_i(r.get('carries')), 'carry', 'carries')} for {_i(r.get('rushing_yards'))} yds"
        + (f", {_plural(_i(r['rushing_tds']), 'TD')}" if _i(r.get("rushing_tds")) else ""),
    )
    rec = (
        _i(r.get("receiving_yards")),
        f"{_plural(_i(r.get('receptions')), 'catch', 'catches')} for {_i(r.get('receiving_yards'))} yds"
        + (f", {_plural(_i(r['receiving_tds']), 'TD')}" if _i(r.get("receiving_tds")) else ""),
    )
    others = [
        x
        for x in (rush if _i(r.get("carries")) else None, rec if _i(r.get("targets")) else None)
        if x
    ]
    for yds, text in sorted(others, key=lambda x: -x[0]):
        if not parts or yds > 15 or "TD" in text:  # a second part only when it mattered
            parts.append(text)
    return "; ".join(parts) if parts else "no touches"  # fmt: skip


def def_line(r: dict) -> str:
    parts = []
    sk = _f(r.get("def_sacks"))
    if sk:
        parts.append(f"{sk:g} {'sack' if sk == 1 else 'sacks'}")
    for col, one in (("def_interceptions", "interception"), ("def_fumbles_forced", "forced fumble"), ("def_tds", "touchdown")):  # fmt: skip
        if _i(r.get(col)):
            parts.append(_plural(_i(r[col]), one))
    t = _i(r.get("def_tackles_solo")) + _i(r.get("def_tackle_assists"))
    if t:
        parts.append(_plural(t, "tackle"))
    return ", ".join(parts)


def _epa(v: float) -> str:
    return f"{v:+.1f}".replace("-", "−")


def standouts(
    game_rows: pl.DataFrame, prior: pl.DataFrame, code_of: dict[str, str]
) -> list[Standout]:
    """The game's standouts. `prior` is the season's rows of games that kicked off before this
    one; `code_of` maps a row's canonical team to the record's code."""
    base = (
        prior.filter(pl.col("position_group").is_in(OFFENSE))
        .group_by("player_id")
        .agg(
            pl.col("value").mean().alias("usual"),
            pl.len().alias("n"),
            pl.col("touches").mean().alias("usual_touches"),
            (pl.col("touches") >= pl.col("position_group").replace_strict(ROLE_TOUCHES, default=5))
            .sum()
            .alias("n_role"),
        )
    )
    off = game_rows.filter(pl.col("position_group").is_in(OFFENSE)).join(
        base, on="player_id", how="left"
    )
    out: list[Standout] = []
    seen: set[str] = set()

    def add(kind: str, r: dict, sentence: str) -> None:
        seen.add(r["player_id"])
        usual = r.get("usual")
        out.append(Standout(
            kind=kind, player_id=r["player_id"], name=r["player_display_name"] or r["player_id"],
            pos=r["position"] or r["position_group"] or "", team=code_of.get(_alias(r["team"]) or "", r["team"] or ""),
            line=stat_line(r) if kind != "defense" else def_line(r),
            value=None if kind == "defense" else round(_f(r["value"]), 1),
            usual=None if usual is None or kind == "defense" else round(float(usual), 1),
            n_prior=int(r.get("n") or 0), sentence=sentence,
            score=_impact(r) if kind == "defense" else None,
        ))  # fmt: skip

    rows = list(off.sort("value", descending=True).iter_rows(named=True))

    def jump(r: dict) -> float | None:
        usual = r.get("usual")
        if usual is None or (r.get("n") or 0) < MIN_PRIOR:
            return None
        return (_f(r["value"]) - usual) / SCALE[r["position_group"]]

    # breakouts first: a game far above the player's own average is the unexpected story, even
    # when it is also one of the game's best (Austin asked for standouts nobody expected; with
    # top first, one breakout in 13 weeks survived)
    for r in rows:
        z = jump(r)
        if z is not None and z >= SWING_Z:
            add("breakout", r, f"{_epa(r['value'])} EPA against his usual {_epa(r['usual'])}.")
    rest = [r for r in rows if r["player_id"] not in seen]
    best = [r for r in rest[:TOP_N] if _f(r["value"]) >= TOP_MIN]
    best += [
        r for r in rest if r not in best and any(_f(r.get(c)) >= v for c, v in MILESTONES.items())
    ]
    for r in best:
        usual = r.get("usual")
        tail = (
            ""
            if usual is None or (r.get("n") or 0) < MIN_PRIOR
            else f"; he averages {_epa(usual)} a game"
        )
        add("top", r, f"{_epa(r['value'])} EPA{tail}.")
    # how many games each team had played: early in the season nobody has a role history, so
    # "out of nowhere" waits until the team has MIN_PRIOR games (review 2026-12-08)
    team_games = {
        _alias(t): n
        for t, n in prior.group_by("team").agg(pl.col("game_id").n_unique()).iter_rows()
        if t is not None
    }
    for r in rows:
        if r["player_id"] in seen:
            continue
        g = r["position_group"]
        n, n_role, usual = r.get("n") or 0, r.get("n_role") or 0, r.get("usual")
        swing = None if usual is None else (_f(r["value"]) - usual) / SCALE[g]
        if (
            team_games.get(_alias(r["team"]), 0) >= MIN_PRIOR
            and n_role < MIN_PRIOR
            and _f(r["value"]) >= NOWHERE_MIN
            and _f(r["touches"]) >= ROLE_TOUCHES[g]
            and (swing is None or swing >= SWING_Z)
        ):
            before = (
                "his first game this season"
                if n == 0
                else f"{_plural(int(n_role), 'game')} with a real role before this"
            )
            add("nowhere", r, f"{_epa(r['value'])} EPA, out of nowhere: {before}.")
    for r in sorted(rows, key=lambda r: _f(r["value"]) - _f(r.get("usual"))):
        g = r["position_group"]
        n, usual, ut = r.get("n") or 0, r.get("usual"), r.get("usual_touches") or 0
        if r["player_id"] in seen or n < MIN_PRIOR or usual is None or usual < PRODUCTIVE[g]:
            continue
        if (_f(r["value"]) - usual) / SCALE[g] <= -SWING_Z and _f(r["touches"]) >= 0.5 * ut:
            add("off_day", r, f"{_epa(r['value'])} EPA against his usual {_epa(usual)}.")

    dfn = game_rows.filter(
        (pl.col("def_sacks").fill_null(0) >= 2) | (pl.col("def_interceptions").fill_null(0) >= 1)
        | (pl.col("def_fumbles_forced").fill_null(0) >= 1) | (pl.col("def_tds").fill_null(0) >= 1)
    )  # fmt: skip
    for r in sorted(dfn.iter_rows(named=True), key=lambda r: -_impact(r))[:DEFENSE_N]:
        add("defense", r, "")  # the line says it all
    return out


def _impact(r: dict) -> float:
    """How much a defender's game stands out: sacks, picks, forced fumbles and scores first."""
    return round(
        3 * (_f(r.get("def_sacks")) + _i(r.get("def_interceptions")) + _i(r.get("def_fumbles_forced")))
        + 6 * _i(r.get("def_tds")) + _f(r.get("def_tackles_for_loss")) + _i(r.get("def_pass_defended")),
        1,
    )  # fmt: skip
