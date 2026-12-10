"""The site's player analysis (M32): per upcoming game, the matchup claims (`vs_defense`) and who
steps in for the starters out (`backups`); per team, its regulars lately and its backups. Context
only, read by `nfl site`; nothing here reaches a line or the lock.

The two derived tables it reads are built on first use when missing (`ensure`), so a fresh data
root or a new image doesn't need a separate job step; `nfl players vs-defense` and `nfl players
backups` rebuild them by hand (after a season, or a change to the definitions). Each part runs
under its own guard: a failure in one (the backup priors, say) costs that part, not the claims.
"""

from __future__ import annotations

from datetime import datetime

import polars as pl

from nfl.config import Paths
from nfl.players import backups as B
from nfl.players import styles as St
from nfl.players import vs_defense as V

RULED_OUT = ("Out", "Doubtful")
FAILS = (Exception, pl.exceptions.PanicException)  # a polars panic isn't an Exception


def _guard(what: str, fn, default, *args):
    try:
        return fn(*args)
    except FAILS as e:  # context data: a failure costs this part only
        print(f"site: player analysis {what} failed, continuing: {e!r}")
        return default


def _hist(paths: Paths) -> dict:
    h = V.load_history(paths)
    if not h:
        V.build(paths)
        h = V.load_history(paths)
    return h


def _priors(paths: Paths) -> dict:
    p = B.load_priors(paths)
    if not p:
        B.build(paths)
        p = B.load_priors(paths)
    return p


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


def next_games(games: pl.DataFrame, now: datetime) -> dict[str, dict]:
    """Each team's next unplayed game (a team on a bye: the game after it)."""
    out: dict[str, dict] = {}
    for g in games.filter(pl.col("kickoff_utc") > now).sort("kickoff_utc").iter_rows(named=True):
        for side in ("home", "away"):
            out.setdefault(g[f"{side}_team"], g)
    return out


def build(
    paths: Paths,
    games: pl.DataFrame,
    season: int,
    injuries: list[dict],
    health: dict,
    now: datetime,
) -> tuple[dict[str, dict], dict[str, dict]]:
    """(game_id -> {home, away}, team -> {form, claims, backups}). Every team gets its next game's
    entry; a game file gets the section only when the game is the next one for both teams."""
    hist = _guard("history", _hist, {}, paths)
    pri = _guard("backup priors", _priors, {}, paths)
    pu = _guard(
        "production", lambda: V.with_usual(V.production(paths, (season, season))), V._empty()
    )
    gf = _guard("backup records", B.games_frame, pl.DataFrame(), paths, (season - 1, season))
    drafts = _guard("draft info", B.draft_info, {}, paths)
    st_t = _guard("styles targets", St.targets, pl.DataFrame(), paths, season)
    st_d = _guard("styles dropbacks", St.dropbacks, pl.DataFrame(), paths, season)
    nexts = next_games(games, now)
    by_game: dict[str, dict] = {}
    by_team: dict[str, dict] = {}
    for gid in dict.fromkeys(g["game_id"] for g in nexts.values()):
        g = next(x for x in nexts.values() if x["game_id"] == gid)
        nows, starters = {}, set()
        for side in ("home", "away"):
            h = (health.get(g[f"{side}_team"]) or {}).get("now")
            nows[side] = h if h and h.get("week") == g["week"] else None
            starters |= {s["gsis_id"] for s in (nows[side] or {}).get("starters", [])}
        out_ids = set().union(*(ruled_out(injuries, g["week"], n) for n in nows.values()))
        claims = (
            _guard(f"claims {gid}", V.for_game, None, pu, g, hist, out_ids, starters - out_ids)
            if not pu.is_empty()
            else None
        )
        attack = (
            _guard(f"styles {gid}", St.for_game, None, st_t, st_d, g, out_ids)
            if not st_t.is_empty()
            else None
        )
        sides = {}
        for side, other in (("home", "away"), ("away", "home")):
            team = g[f"{side}_team"]
            h = health.get(team) or {}
            bk = (
                _guard(f"backups {gid}", B.for_starters, [], nows[side]["starters"], gf, pri,
                       season, g["kickoff_utc"], h.get("rooms"), drafts)
                if nows[side] and not gf.is_empty()
                else []
            )  # fmt: skip
            sides[side] = {
                **((claims or {}).get(side) or {"claims": [], "checked": []}),
                "backups": bk,
            }
            if nexts.get(team, {}).get("game_id") == gid:
                form = (
                    _guard(f"form {team}", V.form, [], pu, season, _alias(team), g["kickoff_utc"],
                           starters - out_ids)
                    if not pu.is_empty()
                    else []
                )  # fmt: skip
                by_team[team] = {
                    "week": int(g["week"]),
                    "opponent": g[f"{other}_team"],
                    "form": form,
                    "claims": sides[side]["claims"],
                    "backups": bk,
                    # its offense against this opponent, and how the opponent attacks its
                    # defense (M32.7)
                    "attack": {"offense": attack[side], "defense": attack[other]}
                    if attack
                    else None,
                }
        both_next = all(
            nexts.get(g[f"{s}_team"], {}).get("game_id") == gid for s in ("home", "away")
        )
        if both_next and (
            attack or any(v["claims"] or v["backups"] or v["checked"] for v in sides.values())
        ):
            by_game[gid] = {**sides, "attack": attack}
    return by_game, by_team
