"""What the site already knows about a game, handed to the research session (M38, `claude_v3`).

The research used to report what the injury table and last week's box score already show (Weeks
9-15: 271 of 272 key absences were on the official report or a reserve list; 29% of claims were
about the team's last game). The brief gives the session that picture up front so it can look for
what is *different this week* and why it matters against this opponent:

- the record, the last three results and who started at quarterback in the last game;
- the official injury report as code last read it, and the reserve lists (IR, PUP, ...);
- each team's regular starters (70%+ of snaps in at least half of its last four games), so the
  session can tell a starter's absence from a reserve's;
- where each unit stands this season, as words ("among the best", "among the worst"), from opponent-unadjusted EPA
  per play on the plays before this week: a pointer for where to look, never a number to quote.

Point in time: only games and plays of earlier weeks, the latest report and roster at or before the
week. Pure reads of curated tables; any table that is missing just leaves its part out.
"""

from __future__ import annotations

from pathlib import Path

import polars as pl

from nfl.config import Paths

REPORT_STATUSES = ("Out", "Doubtful", "Questionable")
RESERVE = "RES"
UNITS = {  # unit -> (side, play filter)
    "pass offense": ("posteam", "pass"),
    "run offense": ("posteam", "rush"),
    "pass defense": ("defteam", "pass"),
    "run defense": ("defteam", "rush"),
}


def _read(root: Path) -> pl.DataFrame | None:
    if not root.exists() or not any(root.rglob("*.parquet")):
        return None
    return pl.read_parquet(root, hive_partitioning=False)


def results(games: pl.DataFrame, season: int, week: int, team: str, n: int = 3) -> tuple[str, list[str]]:  # fmt: skip
    """('W-L[-T]', ['W 24-22 vs NYJ (week 14)', ...]) from regular-season games before `week`."""
    g = games.filter((pl.col("season") == season) & (pl.col("week") < week)
                     & pl.col("result").is_not_null() & (pl.col("game_type") == "REG")
                     & ((pl.col("home_team") == team) | (pl.col("away_team") == team))).sort("week")  # fmt: skip
    w = l = t = 0
    lines = []
    for r in g.iter_rows(named=True):
        home = r["home_team"] == team
        margin = r["result"] if home else -r["result"]
        opp = r["away_team"] if home else r["home_team"]
        res = "W" if margin > 0 else "L" if margin < 0 else "T"
        w, l, t = w + (res == "W"), l + (res == "L"), t + (res == "T")
        hs, as_ = r.get("home_score"), r.get("away_score")
        score = (
            f" {hs if home else as_}-{as_ if home else hs}"
            if hs is not None and as_ is not None
            else ""
        )
        lines.append(f"{res}{score} {'vs' if home else 'at'} {opp} (week {r['week']})")
    return (f"{w}-{l}-{t}" if t else f"{w}-{l}"), lines[-n:]


def unit_standing(plays: pl.DataFrame, week: int, team: str) -> dict[str, str]:
    """unit -> "among the best" / "middle of the league" / "among the worst" (top or bottom 8) of the league in EPA per play (defense: allowed),
    regular season before `week`. Empty without plays."""
    p = plays.filter((pl.col("week") < week) & pl.col("epa").is_not_null())
    if "season_type" in p.columns:
        p = p.filter(pl.col("season_type") == "REG")
    out = {}
    for unit, (side, kind) in UNITS.items():
        u = p.filter(pl.col(kind) == 1).group_by(side).agg(pl.col("epa").mean().alias("v"))
        if u.height < 24 or team not in u[side].to_list():
            continue
        best_high = side == "posteam"  # an offense wants high EPA, a defense low
        u = u.sort("v", descending=best_high).with_row_index("rank", offset=1)
        rank = int(u.filter(pl.col(side) == team)["rank"][0])
        out[unit] = (
            "among the best"
            if rank <= 8
            else "among the worst"
            if rank > u.height - 8
            else "middle of the league"
        )
    return out


def last_starter(plays: pl.DataFrame, week: int, team: str) -> str | None:
    """The passer on the team's first dropback of its last game before `week` ('D.Maye' style)."""
    col = "passer_player_name"
    if col not in plays.columns:
        return None
    p = plays.filter(
        (pl.col("week") < week) & (pl.col("posteam") == team) & pl.col(col).is_not_null()
    )
    if p.is_empty():
        return None
    p = p.filter(pl.col("week") == p["week"].max())
    return p.sort("play_id")[col][0] if "play_id" in p.columns else p[col][0]


def injury_report(inj: pl.DataFrame, week: int, team: str) -> list[str]:
    """'Name (POS): Out; practice: Did Not Participate' for this week's report, worst first."""
    r = inj.filter((pl.col("week") == week) & (pl.col("team") == team))
    if r.is_empty():
        return []
    order = {s: i for i, s in enumerate(REPORT_STATUSES)}
    rows = sorted(r.select("full_name", "position", "report_status", "practice_status").unique().iter_rows(),
                  key=lambda x: (order.get(x[2], 9), x[0] or ""))  # fmt: skip
    out = []
    for name, pos, status, practice in rows:
        bits = [status or "no game status yet"] + ([f"practice: {practice}"] if practice else [])
        out.append(f"{name} ({pos}): {'; '.join(bits)}")
    return out


def reserve_list(ros: pl.DataFrame, week: int, team: str) -> list[str]:
    """'Name (POS)' on a reserve list (IR, PUP, ...) on the latest weekly roster at or before `week`."""
    r = ros.filter(pl.col("week") <= week)
    if r.is_empty():
        return []
    r = r.filter((pl.col("week") == r["week"].max()) & (pl.col("team") == team) & (pl.col("status") == RESERVE))  # fmt: skip
    return [f"{n} ({p})" for n, p in r.sort("position", "full_name").select("full_name", "position").iter_rows()]  # fmt: skip


def starters(snaps: pl.DataFrame, week: int, team: str, games: int = 4, share: float = 0.7) -> dict[str, list[str]]:  # fmt: skip
    """{'offense': ['Name (POS)', ...], 'defense': [...]}: players at `share`+ of the unit's snaps in
    at least half of the team's last `games` games before `week`, most snaps first."""
    s = snaps.filter((pl.col("week") < week) & (pl.col("team") == team))
    if s.is_empty():
        return {}
    weeks = sorted(s["week"].unique().to_list())[-games:]
    s = s.filter(pl.col("week").is_in(weeks)).unique(["week", "player", "position"])
    out = {}
    for unit in ("offense", "defense"):
        k = (
            s.filter(pl.col(f"{unit}_pct") >= share)
            .group_by("player", "position")
            .agg(pl.len().alias("n"), pl.col(f"{unit}_snaps").sum().alias("snaps"))
            .filter(pl.col("n") * 2 >= len(weeks))
            .sort("snaps", "player", descending=[True, False])
        )
        out[unit] = [f"{p} ({pos})" for p, pos in k.select("player", "position").iter_rows()]
    return out


def build(paths: Paths, season: int, week: int, home: str, away: str) -> dict:
    """The brief for one game: {team: {record, last_results, injury_report, reserve_list,
    last_game_qb, starters, units}}."""
    from nfl.features.store import games_frame

    games = games_frame(paths)
    plays = _read(paths.curated / "plays" / f"season={season}")
    inj = _read(paths.curated / "injuries" / f"season={season}")
    ros = _read(paths.curated / "rosters_weekly" / f"season={season}")
    snaps = _read(paths.curated / "snap_counts" / f"season={season}")
    out = {}
    for team in (away, home):
        rec, last = results(games, season, week, team)
        out[team] = {
            "record": rec,
            "last_results": last,
            "injury_report": injury_report(inj, week, team) if inj is not None else None,
            "reserve_list": reserve_list(ros, week, team) if ros is not None else None,
            "last_game_qb": last_starter(plays, week, team) if plays is not None else None,
            "starters": starters(snaps, week, team) if snaps is not None else {},
            "units": unit_standing(plays, week, team) if plays is not None else {},
        }
    return out
