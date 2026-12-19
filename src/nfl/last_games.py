"""Each team's last four results before a game (M39): plain scores from the curated games table.

Point in time: a game counts only if it kicked off before this game's kickoff and has a final
score. This season only (the frame passed in is one season), so Week 1 has none and Week 2 one; a
bye is simply a week with no game. Postseason games count. Display only: nothing here feeds the
model, the lock or the features.
"""

from __future__ import annotations

from datetime import datetime

import polars as pl

N = 4


def _team_rows(games: pl.DataFrame) -> dict[str, list[dict]]:
    """Every finished game from each team's side, oldest first."""
    done = games.filter(
        pl.col("home_score").is_not_null()
        & pl.col("away_score").is_not_null()
        & pl.col("kickoff_utc").is_not_null()
    ).sort("kickoff_utc", "game_id")
    out: dict[str, list[dict]] = {}
    for g in done.iter_rows(named=True):
        neutral = (g.get("location") or "").lower() == "neutral"
        for side, opp, pts, opp_pts in (
            ("home", g["away_team"], g["home_score"], g["away_score"]),
            ("away", g["home_team"], g["away_score"], g["home_score"]),
        ):
            team = g["home_team"] if side == "home" else g["away_team"]
            out.setdefault(team, []).append(
                {
                    "game_id": g["game_id"],
                    "week": int(g["week"]),
                    "game_type": g.get("game_type") or "REG",
                    "opp": opp,
                    "site": "neutral" if neutral else side,
                    "pts": int(pts),
                    "opp_pts": int(opp_pts),
                    "result": "W" if pts > opp_pts else "L" if pts < opp_pts else "T",
                    "_ko": g["kickoff_utc"],
                }
            )
    return out


def _before(rows: list[dict], kickoff: datetime, n: int) -> list[dict]:
    """The team's last `n` finished games that kicked off before `kickoff`, most recent first."""
    prior = [r for r in rows if r["_ko"] < kickoff]
    return [{k: v for k, v in r.items() if k != "_ko"} for r in reversed(prior[-n:])]


def by_game(games: pl.DataFrame, n: int = N) -> dict[str, dict]:
    """{game_id: {"home": [...], "away": [...]}} for every game of `games` with a kickoff."""
    rows = _team_rows(games)
    out: dict[str, dict] = {}
    for g in games.filter(pl.col("kickoff_utc").is_not_null()).iter_rows(named=True):
        ko = g["kickoff_utc"]
        out[g["game_id"]] = {
            "home": _before(rows.get(g["home_team"], []), ko, n),
            "away": _before(rows.get(g["away_team"], []), ko, n),
        }
    return out
