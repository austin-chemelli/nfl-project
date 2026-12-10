"""The site's player analysis (M32): per upcoming game, the matchup claims (`vs_defense`) and who
steps in for the starters out (`backups`); per team, its regulars lately and its backups. Context
only, read by `nfl site`; nothing here reaches a line or the lock.

The two derived tables it reads are built on first use when missing (`ensure`), so a fresh data
root or a new image doesn't need a separate job step; `nfl players vs-defense` and `nfl players
backups` rebuild them by hand (after a season, or a change to the definitions).
"""

from __future__ import annotations

from datetime import datetime

import polars as pl

from nfl.config import Paths
from nfl.players import backups as B
from nfl.players import vs_defense as V

RULED_OUT = ("Out", "Doubtful")


def ensure(paths: Paths) -> tuple[dict, dict]:
    """(vs-defense history, backup priors), building either when its file is missing."""
    hist = V.load_history(paths)
    if not hist:
        V.build(paths)
        hist = V.load_history(paths)
    pri = B.load_priors(paths)
    if not pri:
        B.build(paths)
        pri = B.load_priors(paths)
    return hist, pri


def _alias(team: str) -> str:
    from nfl.retro.players import _alias as a

    return a(team) or team


def ruled_out(injuries: list[dict], week: int, health_now: dict | None) -> set[str]:
    """Players out or doubtful on the game week's report, or a starter on a reserve list."""
    out = {
        i["gsis_id"]
        for i in injuries
        if i.get("week") == week and i.get("status") in RULED_OUT and i.get("gsis_id")
    }
    for s in (health_now or {}).get("starters", []):
        if s.get("reserve") or s.get("p_play", 1) == 0:
            out.add(s["gsis_id"])
    return out


def build(
    paths: Paths,
    games: pl.DataFrame,
    season: int,
    injuries: list[dict],
    health: dict,
    now: datetime,
) -> tuple[dict[str, dict], dict[str, dict]]:
    """(game_id -> {home, away}, team -> {form, backups}) for the season's unplayed games: each
    team's next game only (its health is for that week)."""
    hist, pri = ensure(paths)
    pu = V.with_usual(V.production(paths, (season, season)))
    gf = B.games_frame(paths, (season - 1, season))
    upcoming = games.filter(pl.col("kickoff_utc") > now).sort("kickoff_utc")
    by_game: dict[str, dict] = {}
    by_team: dict[str, dict] = {}
    seen: set[str] = set()
    for g in upcoming.iter_rows(named=True):
        if g["home_team"] in seen or g["away_team"] in seen:
            continue  # only each team's next game: later ones would read the same stale weeks
        seen |= {g["home_team"], g["away_team"]}
        sides = {}
        nows = {}
        for side in ("home", "away"):
            team = g[f"{side}_team"]
            h = health.get(team) or {}
            now_ = h.get("now")
            nows[side] = now_ if now_ and now_.get("week") == g["week"] else None
        out_ids = set().union(*(ruled_out(injuries, g["week"], n) for n in nows.values()))
        claims = V.for_game(pu, g, hist, out_ids) if not pu.is_empty() else None
        for side in ("home", "away"):
            team = g[f"{side}_team"]
            h = health.get(team) or {}
            bk = (
                B.for_starters(
                    nows[side]["starters"], gf, pri, season, g["kickoff_utc"], h.get("rooms")
                )
                if nows[side] and not gf.is_empty()
                else []
            )
            sides[side] = {
                **((claims or {}).get(side) or {"claims": [], "checked": []}),
                "backups": bk,
            }
            by_team[team] = {
                    "week": int(g["week"]),
                    "opponent": g[f"{'away' if side == 'home' else 'home'}_team"],
                    "form": V.form(pu, season, _alias(team), g["kickoff_utc"]) if not pu.is_empty() else [],
                    "claims": sides[side]["claims"],
                "backups": bk,
            }  # fmt: skip
        if any(v["claims"] or v["backups"] or v["checked"] for v in sides.values()):
            by_game[g["game_id"]] = sides
    return by_game, by_team
