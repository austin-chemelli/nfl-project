"""Unit ranks (M36): one rank per unit, the same on every page.

A unit is a team's offense or defense, overall or in one phase (passing, running). Its rank is a
blend of three per-play measures over this season's plays before the game:

- expected points (EPA) per play, 50%: how much the unit gains (or allows) on a play;
- success rate, 25%: how often a play keeps the offense on schedule;
- explosive-play rate, 25%: passes of 20+ yards and runs of 10+.

Each measure is put on the league's spread (a z-score across the teams), the three are blended with
those weights, and the blend is put on the spread again: `score` = 50 + 10 x that, so 50 is the
league's middle team and every 10 points is one spread of teams. Higher is better on both sides of the
ball (a defense's measures are what it allowed, so they count the other way). Rank 1 is the best.

Plays at win probability 10-90% only (garbage time out), every play counted once however many a game
had. No opponent adjustment in the rank (Austin, 2026-12-17: it didn't help at mid-season, see
`.notes/hub/plans/unit-rankings.md`); two separate figures say who the unit played:

- `adj_epa_pp`: EPA per play against average opponents (each play's EPA less what the opponent's
  matching unit gives or makes over the league, solved together for every team), with its own rank;
- `sched_rank`: 1 = the toughest set of matching opponent units faced (the mean score of the
  opponents' partner unit over the unit's games).

Pure functions over the `unit_game` SQL model (src/nfl/sql/models/unit_game.sql). Point in time: a
table for week `w` of season `S` reads only season `S` rows with week < `w`; empty before
`MIN_RANK_WEEK`.
"""

from __future__ import annotations

from dataclasses import asdict, dataclass
from typing import Any

import numpy as np
import polars as pl

from nfl.models.elo import TEAM_ALIASES

MIN_RANK_WEEK = 4  # ranks need three games
WEIGHTS = {"epa": 0.5, "succ": 0.25, "expl": 0.25}
ADJ_ITERS = 25


@dataclass(frozen=True)
class Unit:
    id: str
    label: str  # "Pass defense"
    phase: str  # all | pass | run (the unit_game column suffix)
    side: str  # off | def
    noun: str  # in sentences: "pass defense"
    partner: str  # the opponent's unit it meets


UNITS: tuple[Unit, ...] = (
    Unit("off", "Offense", "all", "off", "offense", "def"),
    Unit("def", "Defense", "all", "def", "defense", "off"),
    Unit("pass_off", "Pass offense", "pass", "off", "passing offense", "pass_def"),
    Unit("pass_def", "Pass defense", "pass", "def", "pass defense", "pass_off"),
    Unit("run_off", "Run offense", "run", "off", "run game", "run_def"),
    Unit("run_def", "Run defense", "run", "def", "run defense", "run_off"),
)
BY_ID = {u.id: u for u in UNITS}


@dataclass(frozen=True)
class UnitRow:
    team: str
    unit: str
    rank: int
    of: int
    score: float  # 50 = league middle, 10 = one spread of teams, higher is better
    plays: int
    epa_pp: float  # per play (a defense: allowed)
    success: float  # share 0-1
    explosive: float  # share 0-1
    epa_rank: int
    success_rank: int
    explosive_rank: int
    adj_epa_pp: float | None  # against average opponents
    adj_rank: int | None
    sched_rank: int | None  # 1 = toughest opponents faced

    def to_dict(self) -> dict[str, Any]:
        return asdict(self)


def load(con) -> pl.DataFrame:
    """The `unit_game` model from a catalog connection."""
    return con.sql("select * from unit_game").pl()


def _code(team: str) -> str:
    return TEAM_ALIASES.get(team, team)


def season_rows(df: pl.DataFrame, season: int, as_of_week: int) -> pl.DataFrame:
    """Season `season`, weeks before `as_of_week`: the only rows a table for that week may read."""
    return df.filter((pl.col("season") == season) & (pl.col("week") < as_of_week))


def pooled(rows: pl.DataFrame, num: str, den: str, by: str) -> dict[str, tuple[float, int]]:
    """team -> (sum num / sum den, sum den) grouped on `by` ('team': the offense; 'opp': the defense
    that faced it). Teams with no denominator are left out."""
    g = rows.group_by(by).agg(pl.col(num).sum().alias("x"), pl.col(den).sum().alias("n"))
    return {t: (float(x) / float(n), int(n)) for t, x, n in g.iter_rows() if n}


def rank_of(values: dict[str, float], best_high: bool) -> dict[str, int]:
    """1 = best; ties share the better rank ('min')."""
    order = sorted(values.values(), reverse=best_high)
    return {t: order.index(v) + 1 for t, v in values.items()}


def _z(values: dict[str, float]) -> dict[str, float]:
    a = np.array(list(values.values()), dtype=float)
    sd = float(a.std())
    m = float(a.mean())
    return {k: 0.0 if sd == 0 else (v - m) / sd for k, v in values.items()}


def _adjusted(rows: pl.DataFrame, phase: str) -> tuple[dict[str, float], dict[str, float]]:
    """EPA per play against average opponents, offense and defense, solved together: an offense's
    value is its plays' EPA less the defenses' allowed-over-league, and the other way round."""
    x = rows.select(
        "team", "opp", pl.col(f"n_{phase}").cast(pl.Float64).alias("n"),
        pl.col(f"epa_{phase}").cast(pl.Float64).alias("e"),
    ).filter(pl.col("n") > 0)  # fmt: skip
    if x.is_empty():
        return {}, {}
    lg = float(x["e"].sum() / x["n"].sum())
    teams = sorted(set(x["team"]) | set(x["opp"]))
    off = dict.fromkeys(teams, 0.0)
    dfn = dict.fromkeys(teams, 0.0)
    t, o, n, e = (x[c].to_list() for c in ("team", "opp", "n", "e"))
    for _ in range(ADJ_ITERS):
        so, no, sd, nd = {}, {}, {}, {}
        for ti, oi, ni, ei in zip(t, o, n, e, strict=True):
            so[ti] = so.get(ti, 0.0) + ei - ni * (lg + dfn[oi])
            no[ti] = no.get(ti, 0.0) + ni
            sd[oi] = sd.get(oi, 0.0) + ei - ni * (lg + off[ti])
            nd[oi] = nd.get(oi, 0.0) + ni
        off = {k: so[k] / no[k] if no.get(k) else 0.0 for k in teams}
        dfn = {k: sd[k] / nd[k] if nd.get(k) else 0.0 for k in teams}
    return {k: lg + v for k, v in off.items() if k in set(t)}, {
        k: lg + v for k, v in dfn.items() if k in set(o)
    }


def table(df: pl.DataFrame, season: int, as_of_week: int) -> dict[str, dict[str, UnitRow]]:
    """team -> unit id -> UnitRow, from season `season`'s games before `as_of_week`. Empty before
    MIN_RANK_WEEK. Teams are play codes (LA, LAC, LV)."""
    if as_of_week < MIN_RANK_WEEK:
        return {}
    rows = season_rows(df, season, as_of_week)
    if rows.is_empty():
        return {}
    scores: dict[str, dict[str, float]] = {}
    parts: dict[str, dict] = {}
    adj: dict[str, dict[str, float]] = {}
    adj_cache: dict[str, tuple[dict, dict]] = {}
    for u in UNITS:
        by = "team" if u.side == "off" else "opp"
        ph = u.phase
        epa = pooled(rows, f"epa_{ph}", f"n_{ph}", by)
        succ = pooled(rows, f"succ_{ph}", f"n_{ph}", by)
        expl = pooled(rows, f"expl_{ph}", f"n_{ph}", by)
        sign = 1.0 if u.side == "off" else -1.0  # a defense: less allowed is better
        ze = _z({t: v for t, (v, _) in epa.items()})
        zs = _z({t: v for t, (v, _) in succ.items()})
        zx = _z({t: v for t, (v, _) in expl.items()})
        blend = {
            t: sign * (WEIGHTS["epa"] * ze[t] + WEIGHTS["succ"] * zs[t] + WEIGHTS["expl"] * zx[t])
            for t in ze
        }
        scores[u.id] = {t: 50.0 + 10.0 * z for t, z in _z(blend).items()}
        hb = u.side == "off"
        parts[u.id] = {
            "epa": epa, "succ": succ, "expl": expl,
            "epa_rank": rank_of({t: v for t, (v, _) in epa.items()}, hb),
            "succ_rank": rank_of({t: v for t, (v, _) in succ.items()}, hb),
            "expl_rank": rank_of({t: v for t, (v, _) in expl.items()}, hb),
        }  # fmt: skip
        if ph not in adj_cache:
            adj_cache[ph] = _adjusted(rows, ph)
        adj[u.id] = adj_cache[ph][0 if u.side == "off" else 1]
    out: dict[str, dict[str, UnitRow]] = {}
    for u in UNITS:
        sc = scores[u.id]
        rk = rank_of(sc, True)
        p = parts[u.id]
        a = adj[u.id]
        a_rank = rank_of(a, u.side == "off") if a else {}
        sched = _schedule(rows, u, scores[u.partner])
        s_rank = rank_of(sched, True) if sched else {}
        for t in sc:
            out.setdefault(t, {})[u.id] = UnitRow(
                t, u.id, rk[t], len(sc), round(sc[t], 1), p["epa"][t][1],
                round(p["epa"][t][0], 3), round(p["succ"][t][0], 3), round(p["expl"][t][0], 3),
                p["epa_rank"][t], p["succ_rank"][t], p["expl_rank"][t],
                round(a[t], 3) if t in a else None, a_rank.get(t), s_rank.get(t),
            )  # fmt: skip
    return out


def _schedule(rows: pl.DataFrame, u: Unit, partner_scores: dict[str, float]) -> dict[str, float]:
    """team -> mean score of the opposing units this unit met, one per game."""
    me, them = ("team", "opp") if u.side == "off" else ("opp", "team")
    acc: dict[str, list[float]] = {}
    for t, o in rows.select(me, them).iter_rows():
        if o in partner_scores:
            acc.setdefault(t, []).append(partner_scores[o])
    return {t: float(np.mean(v)) for t, v in acc.items() if v}


def latest(df: pl.DataFrame, season: int, week: int) -> tuple[dict[str, dict[str, UnitRow]], str]:
    """The table a page shows going into `week`: this season's from MIN_RANK_WEEK, else last
    season's whole season. Returns (table, basis) with basis 'season' or 'last_season'."""
    t = table(df, season, week)
    if t:
        return t, "season"
    return table(df, season - 1, 99), "last_season"


def for_team(tbl: dict[str, dict[str, UnitRow]], team: str) -> dict[str, UnitRow] | None:
    return tbl.get(_code(team))
