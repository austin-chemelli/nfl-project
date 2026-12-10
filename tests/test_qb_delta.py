"""M33 (ADR 0038): the starter against the quarterbacks behind the team's numbers, and the recent-form
candidates. Hand-checked values and leakage guards."""

import polars as pl
import pytest

from nfl.features import qb, recent, strength
from tests.test_strength import feat, toy_adjusted_inputs


def _qb_rows(games: pl.DataFrame, change_from_week: int = 7) -> pl.DataFrame:
    """Toy season(s): every team's passer is '<team>1'; team A's is 'A2' (a worse passer) from
    `change_from_week` on. Two dropbacks per team-game, EPA from the toy's known effects."""
    _, plays, *_ = toy_adjusted_inputs(seasons=tuple(sorted(set(games["season"].to_list()))))
    wk = pl.col("game_id").str.split("_").list.get(1).cast(pl.Int64)
    p = plays.with_columns(
        pl.when((pl.col("posteam") == "A") & (wk >= change_from_week))
        .then(pl.lit("A2"))
        .otherwise(pl.col("posteam") + "1")
        .alias("passer_player_id"),
    ).with_columns(
        pl.when(pl.col("passer_player_id") == "A2")
        .then(pl.col("epa") - 0.3)
        .otherwise(pl.col("epa"))
        .alias("epa")
    )
    p = p.with_columns(
        pl.col("epa").alias("qb_epa"), pl.col("passer_player_id").alias("passer_player_name")
    )
    return pl.concat([p] * 40)  # 40 dropbacks a team-game, so ratings move off replacement


def _tg(games):
    return strength.team_games(games).with_columns(strength._canon().alias("ckey"))


def test_qb_delta_is_the_starter_minus_the_dropback_weighted_mix():
    games, *_ = toy_adjusted_inputs(seasons=(2024,))
    plays = _qb_rows(games)
    vals = qb.compute(_tg(games), plays)

    def r(gid, team="A"):
        return feat(vals, gid, team, "strength.qb_epa")

    # first season, week 1: nothing behind the numbers yet
    assert feat(vals, "2024_1_0", "A", "strength.qb_delta") is None
    # week 9 (A2's third start): A's earlier games are weeks 1-8, 40 dropbacks each, each game's
    # credited to its starter as rated going into it
    games_a = [f"2024_{w}_{k}" for w in range(1, 9) for k in range(2)]
    games_a = [g for g in games_a if feat_or_none(vals, g, "A") is not None]
    num = sum(r(g) for g in games_a)
    target = next(
        g for g in (f"2024_9_{k}" for k in range(2)) if feat_or_none(vals, g, "A") is not None
    )
    assert feat(vals, target, "A", "strength.qb_delta") == pytest.approx(
        r(target) - num / len(games_a)
    )
    # a worse passer in: negative, and further from zero than a team whose passer never changed
    assert feat(vals, target, "A", "strength.qb_delta") < -0.05
    b9 = next(
        g for g in (f"2024_9_{k}" for k in range(2)) if feat_or_none(vals, g, "B") is not None
    )
    assert abs(feat(vals, b9, "B", "strength.qb_delta")) < abs(
        feat(vals, target, "A", "strength.qb_delta")
    )


def feat_or_none(vals, gid, team, name="strength.qb_epa"):
    r = vals.filter(
        (pl.col("game_id") == gid) & (pl.col("team") == team) & (pl.col("feature") == name)
    )
    return None if r.is_empty() else r["value"][0]


def test_qb_delta_carries_last_seasons_mix_into_week_1():
    games, *_ = toy_adjusted_inputs(seasons=(2024, 2025))
    plays = _qb_rows(games, change_from_week=13)  # A2 never starts in a played game
    vals = qb.compute(_tg(games), plays)
    w1 = next(
        g for g in (f"2025_1_{k}" for k in range(2)) if feat_or_none(vals, g, "A") is not None
    )
    d = feat(vals, w1, "A", "strength.qb_delta")
    assert d is not None
    # same passer as all of last season: only his rating's drift separates him from the mix
    assert abs(d) < 0.05


def test_no_leakage_from_the_target_game_or_later():
    games, *_ = toy_adjusted_inputs(seasons=(2024,))
    plays = _qb_rows(games)
    week = pl.col("game_id").str.split("_").list.get(1).cast(pl.Int64)
    late, later = week >= 9, week >= 10
    # everything numeric in the target week (9) and after changes; the passers change from week 10
    # (week 9's starter is its first passer, which a lock knows before kickoff, so it stays)
    mutated = plays.with_columns(
        pl.when(late).then(pl.col("epa") + 3.0).otherwise(pl.col("epa")).alias("epa"),
        pl.when(late).then(pl.col("qb_epa") - 2.0).otherwise(pl.col("qb_epa")).alias("qb_epa"),
        pl.when(later)
        .then(pl.lit("ZZ"))
        .otherwise(pl.col("passer_player_id"))
        .alias("passer_player_id"),
    )
    tg = _tg(games)
    keys = tg.select("game_id", "team", "ckey", "season", "kickoff_utc")
    early = games.filter(pl.col("week") <= 9)["game_id"].to_list()
    for f in (
        lambda p: qb.compute(keys, p),
        lambda p: recent.compute(keys, games, p),
    ):
        a = f(plays).filter(pl.col("game_id").is_in(early)).sort("game_id", "team", "feature")
        b = f(mutated).filter(pl.col("game_id").is_in(early)).sort("game_id", "team", "feature")
        assert a.height == b.height > 0
        assert a.filter(pl.col("game_id").str.starts_with("2024_9_")).height > 0
        assert a["value"].to_list() == pytest.approx(b["value"].to_list(), abs=1e-12, nan_ok=True)


def test_recent_form_definitions():
    games, *_ = toy_adjusted_inputs(seasons=(2024,))
    plays = _qb_rows(games, change_from_week=7)
    tg = _tg(games)
    keys = tg.select("game_id", "team", "ckey", "season", "kickoff_utc")
    v = recent.compute(keys, games, plays)

    def get(team, week, name):
        for k in range(2):
            x = feat_or_none(v, f"2024_{week}_{k}", team, name)
            if x is not None:
                return x
        return None

    # week 1: no games yet
    assert get("A", 1, "strength.net_epa_l4") is None
    assert get("A", 1, "strength.qb_form_gap") is None
    # A changed passers in week 7 after six games by A1, who still has the most dropbacks by week
    # 10, so A's gap is reported; B never changed: 0
    a10 = get("A", 10, "strength.qb_form_gap")
    assert a10 == pytest.approx(get("A", 10, "strength.net_epa_l4_gap"))
    assert a10 < 0  # A2 is 0.3 EPA per play worse: the last four games are below the season
    assert get("B", 10, "strength.qb_form_gap") == pytest.approx(0.0)
    # once the new passer has thrown the most, he is the main passer: no change any more. With
    # the change in week 4, A2 has more games than A1's three by week 9
    v4 = recent.compute(keys, games, _qb_rows(games, change_from_week=4))
    for k in range(2):
        gap = feat_or_none(v4, f"2024_9_{k}", "A", "strength.net_epa_l4_gap")
        if gap is not None:
            assert gap != pytest.approx(0.0)
            assert feat_or_none(v4, f"2024_9_{k}", "A", "strength.qb_form_gap") == pytest.approx(
                0.0
            )
