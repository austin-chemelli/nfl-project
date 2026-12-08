"""Season-to-date leaders per team (M31.7, ADR 0036): the preview's "players to watch" and the
team page's leaders. Context only: nothing here reaches a forecast.

Point in time: a leader table for a game counts only that season's games that kicked off before
it (`before`), the same rule as the retro's standouts; the team page's counts every game played.
Rows come from `nfl.retro.players.load` (curated `player_weeks`, nflverse, CC-BY 4.0).
"""

from __future__ import annotations

from datetime import datetime

import polars as pl

from nfl.retro.players import _alias

# category -> (stat columns summed, the column ranked by, minimum to be listed, players listed)
CATEGORIES: dict[str, tuple[tuple[str, ...], str, float, int]] = {
    "passing": (("completions", "attempts", "passing_yards", "passing_tds", "passing_interceptions", "passing_epa"), "passing_yards", 1, 1),
    "rushing": (("carries", "rushing_yards", "rushing_tds", "rushing_epa"), "rushing_yards", 1, 2),
    "receiving": (("receptions", "targets", "receiving_yards", "receiving_tds", "receiving_epa"), "receiving_yards", 1, 3),
    "sacks": (("def_sacks", "def_qb_hits", "def_tackles_for_loss"), "def_sacks", 1, 2),
    "interceptions": (("def_interceptions", "def_pass_defended"), "def_interceptions", 1, 2),
    "tackles": (("def_tackles_solo", "def_tackle_assists"), "tackles", 1, 1),
}  # fmt: skip


def leaders(
    pw: pl.DataFrame, game_ids: list[str] | None = None, current_only: bool = False
) -> dict[str, dict]:
    """{canonical team: {category: [entries]}} over the rows of `game_ids` (None: every row).
    An entry: player_id, name, pos, games, the summed stats, and `per_game` of the ranked stat.
    A player traded mid-season is counted for each team with that team's games only; with
    `current_only` (a game's players to watch) only for the team of his latest row."""
    if pw.is_empty():
        return {}
    rows = pw if game_ids is None else pw.filter(pl.col("game_id").is_in(game_ids))
    if rows.is_empty():
        return {}
    rows = rows.with_columns(
        pl.col("team").map_elements(_alias, return_dtype=pl.Utf8).alias("_team"),
        (pl.col("def_tackles_solo").fill_null(0) + pl.col("def_tackle_assists").fill_null(0)).alias("tackles"),
    )  # fmt: skip
    if current_only:
        last = rows.sort("week").group_by("player_id").agg(pl.col("_team").last().alias("_now"))
        rows = (
            rows.join(last, on="player_id").filter(pl.col("_team") == pl.col("_now")).drop("_now")
        )
    out: dict[str, dict] = {}
    for cat, (cols, rank, floor, n) in CATEGORIES.items():
        keep = list(dict.fromkeys([*cols, rank]))
        agg = (
            rows.group_by("_team", "player_id")
            .agg(
                pl.col("player_display_name").last().alias("name"),
                pl.col("position").last().alias("pos"),
                pl.col("game_id").n_unique().alias("games"),
                *[pl.col(c).fill_null(0).sum().alias(c) for c in keep],
            )
            .filter(pl.col(rank) >= floor)
            .sort("_team", rank, "player_id", descending=[False, True, False])
        )
        for r in agg.group_by("_team", maintain_order=True).head(n).iter_rows(named=True):
            stats = {c: round(float(r[c]), 1) for c in keep}
            out.setdefault(r["_team"], {}).setdefault(cat, []).append(
                {
                    "player_id": r["player_id"],
                    "name": r["name"] or r["player_id"],
                    "pos": r["pos"] or "",
                    "games": int(r["games"]),
                    "stats": stats,
                    "per_game": round(float(r[rank]) / max(1, int(r["games"])), 1),
                }
            )
    return out


def before(games: pl.DataFrame, kickoff: datetime) -> list[str]:
    """The season's games that kicked off before `kickoff` (`games`: game_id, kickoff_utc)."""
    return games.filter(pl.col("kickoff_utc") < kickoff)["game_id"].to_list()


def for_game(pw: pl.DataFrame, games: pl.DataFrame, g: dict) -> dict | None:
    """Both teams' leaders going into game `g` (record codes as keys); None once it has a result
    (the retro's box score takes over) or without player stats."""
    if g.get("result") is not None:
        return None
    lead = leaders(pw, before(games, g["kickoff_utc"]), current_only=True)
    home, away = g["home_team"], g["away_team"]
    h, a = lead.get(_alias(home) or ""), lead.get(_alias(away) or "")
    if not h and not a:
        return None
    return {"home": h or {}, "away": a or {}}
