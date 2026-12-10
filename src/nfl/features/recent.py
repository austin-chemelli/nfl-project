"""Recent-form candidates for the strength family (M33, ADR 0038). Built into the store, in no group.

The market-gap study asked whether the Student under-weights how a team has played lately, above all
after a quarterback change (Minnesota with Kirk Cousins, 2026). These are the ledger's versions of
that question; none is a group member (they failed the shadow gate or are waiting on a decision).

Per team-game, from completed games of the same season that kicked off strictly before:
  per-game opponent-adjusted EPA: offense EPA/play minus what the opponent's defense had allowed per
    play before that game (season to date); defense EPA/play allowed minus what the opponent's
    offense had gained before it; net = offense - defense (higher is better)
  strength.net_epa_l4      mean net over the team's last 4 games (fewer early in the season)
  strength.net_epa_l4_gap  that minus the mean over all of this season's games so far
  strength.qb_form_gap     net_epa_l4_gap when the projected starter is not the passer with the most
                           dropbacks so far this season, else 0 (a quarterback change)
Null before a team's first game of the season (league average after standardization).
"""

from __future__ import annotations

import polars as pl

from nfl.features import qb
from nfl.models.elo import TEAM_ALIASES

WINDOW = 4
FEATURES = ("strength.net_epa_l4", "strength.net_epa_l4_gap", "strength.qb_form_gap")


def _canon(col: str) -> pl.Expr:
    return pl.col(col).replace(TEAM_ALIASES)


def compute(
    tg: pl.DataFrame,
    games: pl.DataFrame,
    plays: pl.DataFrame,
    named: pl.DataFrame | None = None,
) -> pl.DataFrame:
    """Long (game_id, team, feature, value). `tg`: game_id, team, ckey, season, kickoff_utc."""
    base = plays.filter(pl.col("play_type").is_in(["pass", "run"]) & pl.col("epa").is_not_null())
    keys = tg.select("game_id", "ckey", "season", "kickoff_utc").unique(["game_id", "ckey"])
    off = base.group_by("game_id", _canon("posteam").alias("ckey")).agg(
        pl.col("epa").sum().alias("o_s"), pl.len().cast(pl.Float64).alias("o_n")
    )
    dfn = base.group_by("game_id", _canon("defteam").alias("ckey")).agg(
        pl.col("epa").sum().alias("d_s"), pl.len().cast(pl.Float64).alias("d_n")
    )
    pg = (
        keys.join(off, on=["game_id", "ckey"], how="inner")
        .join(dfn, on=["game_id", "ckey"], how="inner")
        .sort("ckey", "kickoff_utc")
    )
    # season-to-date raw rates per team, as of strictly before each game (for the opponent)
    std = pg.with_columns(
        (pl.col("o_s").cum_sum() / pl.col("o_n").cum_sum()).over("ckey", "season").alias("o_std"),
        (pl.col("d_s").cum_sum() / pl.col("d_n").cum_sum()).over("ckey", "season").alias("d_std"),
    ).select(pl.col("ckey").alias("opp"), "season", "kickoff_utc", "o_std", "d_std")
    opp = pl.concat(
        [
            games.select(
                "game_id", _canon("home_team").alias("ckey"), _canon("away_team").alias("opp")
            ),
            games.select(
                "game_id", _canon("away_team").alias("ckey"), _canon("home_team").alias("opp")
            ),
        ]
    )
    pg = qb.asof_strictly_before(
        pg.join(opp, on=["game_id", "ckey"], how="left"), std, by=["opp", "season"]
    ).with_columns(
        (
            (pl.col("o_s") / pl.col("o_n") - pl.col("d_std").fill_null(0.0))
            - (pl.col("d_s") / pl.col("d_n") - pl.col("o_std").fill_null(0.0))
        ).alias("net")
    )
    pg = pg.sort("ckey", "kickoff_utc").with_columns(
        pl.col("net").rolling_mean(WINDOW, min_samples=1).over("ckey", "season").alias("_l4"),
        (pl.col("net").cum_sum() / pl.int_range(1, pl.len() + 1))
        .over("ckey", "season")
        .alias("_sea"),
    )
    out = qb.asof_strictly_before(
        tg.select("game_id", "team", "ckey", "season", "kickoff_utc"),
        pg.select("ckey", "season", "kickoff_utc", "_l4", "_sea"),
        by=["ckey", "season"],
    )

    # the season's main passer before each game, against the projected starter
    st = qb.projected_starters(tg, plays, named).select("game_id", "team", "qb")
    db = (
        plays.filter((pl.col("qb_dropback") == 1) & pl.col("passer_player_id").is_not_null())
        .group_by("game_id", _canon("posteam").alias("ckey"), pl.col("passer_player_id").alias("p"))
        .agg(pl.len().alias("n"))
        .join(keys, on=["game_id", "ckey"], how="inner")
    )
    main = (
        tg.select("game_id", "team", "ckey", "season", "kickoff_utc")
        .join(db.rename({"game_id": "_g", "kickoff_utc": "_k"}), on=["ckey", "season"], how="inner")
        .filter(pl.col("_k") < pl.col("kickoff_utc"))
        .group_by("game_id", "team", "p")
        .agg(pl.col("n").sum())
        .sort("n", "p", descending=[True, False])
        .group_by("game_id", "team", maintain_order=True)
        .agg(pl.col("p").first().alias("main"))
    )
    out = (
        out.join(st, on=["game_id", "team"], how="left")
        .join(main, on=["game_id", "team"], how="left")
        .with_columns((pl.col("_l4") - pl.col("_sea")).alias("strength.net_epa_l4_gap"))
        .with_columns(
            pl.col("_l4").alias("strength.net_epa_l4"),
            pl.when(
                pl.col("main").is_not_null()
                & pl.col("qb").is_not_null()
                & (pl.col("qb") != pl.col("main"))
            )
            .then(pl.col("strength.net_epa_l4_gap"))
            .when(pl.col("_l4").is_not_null())
            .then(0.0)
            .otherwise(None)
            .alias("strength.qb_form_gap"),
        )
    )
    return out.select("game_id", "team", *FEATURES).unpivot(
        list(FEATURES), index=["game_id", "team"], variable_name="feature", value_name="value"
    )
