"""Stat splits (M37): the quarterback, last-4 and usage rules, and their point-in-time use."""

import polars as pl

from nfl import stat_splits as S
from nfl import trends

from .test_trends import HISTORY, league

HIST = {"trends": HISTORY, "last4": {"n": 1158, "carry": 0.02}, "usage": {"n": 374, "carry": 0.63, "same_way": 0.82}}  # fmt: skip


def qb_story(kind="qb", back=False, w=(4, 0.24), wo=(9, -0.07)) -> dict:
    return {
        "kind": kind, "usual": "Lamar Jackson", "usual_id": "J8", "since_week": 5, "back_this_week": back,
        "with": {"games": w[0], "passing": w[1], "offense": 0.0},
        "without": {"games": wo[0], "passing": wo[1], "offense": 0.0},
        "label_text": "A new starter's first three games carried about 60%",
    }  # fmt: skip


def test_qb_line_shows_this_games_starter_once():
    out = S.qb_splits("BAL", [qb_story()], HISTORY)
    assert len(out) == 1 and out[0]["feature"] == "strength.epa_pass_off"
    assert out[0]["value"] == -0.07 and out[0]["games"] == 9
    assert out[0]["sentence"].startswith("BAL without Lamar Jackson (9 games since Week 5): -0.07")
    back = S.qb_splits("BAL", [qb_story(back=True)], HISTORY)
    assert back[0]["value"] == 0.24 and "with Lamar Jackson (4 games)" in back[0]["sentence"]


def test_qb_line_quiet_when_the_season_number_is_already_his():
    # 11 games with the starter who plays this week, 2 without: the season number is his
    assert S.qb_splits("NO", [qb_story(back=True, w=(11, 0.03), wo=(2, -0.10))], HISTORY) == []
    assert S.qb_splits("NO", [], HISTORY) == []


def test_last4_fires_only_on_a_large_gap():
    vals, _ = league(weeks=12, shift=("A", "rushing", 9, 0.4))
    adj = trends.adjusted(vals, 13)
    a = S.last4_splits("A", adj.filter(pl.col("team") == "A"), HIST, set())
    r = [x for x in a if x["phase"] == "rushing"]
    assert r and r[0]["feature"] == "strength.epa_rush_off" and r[0]["games"] == 4
    assert "none of it" in r[0]["label_text"]
    quiet = S.last4_splits("B", adj.filter(pl.col("team") == "B"), HIST, set())
    assert not [x for x in quiet if x["phase"] == "rushing"]
    assert not S.last4_splits(
        "A", adj.filter(pl.col("team") == "A"), HIST, {"strength.epa_rush_off"}
    )


def usage_data():
    """Team T, 8 games: WR K sat games 3, 4 and 7; WR M's targets jump when he sits, RB R carries
    more then too (game script), TE Q is steady."""
    games = [f"g{i}" for i in range(1, 9)]
    snaps, usage = [], []
    for i, g in enumerate(games, 1):
        sat = i in (3, 4, 7)
        snaps.append({"season": 2026, "week": i, "game_id": g, "team": "T", "gsis_id": "K", "share": 0.0 if sat else 0.9})  # fmt: skip
        if not sat:
            usage.append({"season": 2026, "week": i, "game_id": g, "team": "T", "gsis_id": "K", "name": "Kay", "grp": "WR", "targets": 9, "carries": 0})  # fmt: skip
        usage += [
            {"season": 2026, "week": i, "game_id": g, "team": "T", "gsis_id": "M", "name": "Em", "grp": "WR", "targets": 9 if sat else 4, "carries": 0},
            {"season": 2026, "week": i, "game_id": g, "team": "T", "gsis_id": "R", "name": "Ar", "grp": "RB", "targets": 2, "carries": 25 if sat else 12},
            {"season": 2026, "week": i, "game_id": g, "team": "T", "gsis_id": "Q", "name": "Cue", "grp": "TE", "targets": 5, "carries": 0},
        ]  # fmt: skip
    return games, pl.DataFrame(snaps), pl.DataFrame(usage)


KEY = {"gsis_id": "K", "player": "Kay", "grp": "WR", "key": True, "status": "Questionable", "reserve": False, "doubt": False}  # fmt: skip


def test_usage_names_who_gets_the_targets():
    games, snaps, usage = usage_data()
    out = S.usage_splits("T", [KEY], games, snaps, usage, set(), HIST)
    assert [x["mate"] for x in out] == ["Em"]  # the back's carries don't count for a receiver
    m = out[0]
    assert (m["value"], m["other"], m["games"], m["games_other"], m["unit"]) == (
        9.0,
        4.0,
        3,
        5,
        "targets",
    )
    assert m["sentence"] == "When Kay sat (3 games): Em 9.0 targets a game, 4.0 in the 5 games they played together."  # fmt: skip
    assert "63%" in m["label_text"]


def test_usage_quiet_when_he_plays_or_the_teammate_is_out():
    games, snaps, usage = usage_data()
    healthy = KEY | {"status": None}
    assert S.usage_splits("T", [healthy], games, snaps, usage, set(), HIST) == []
    assert S.usage_splits("T", [KEY | {"key": False}], games, snaps, usage, set(), HIST) == []
    assert S.usage_splits("T", [KEY], games, snaps, usage, {"M"}, HIST) == []
    # a back sitting moves touches, carries included
    rb = KEY | {"gsis_id": "K", "grp": "RB"}
    out = S.usage_splits("T", [rb], games, snaps, usage, set(), HIST)
    assert {x["mate"] for x in out} == {"Em", "Ar"} and all(x["unit"] == "touches" for x in out)


def test_team_splits_are_point_in_time():
    """Leakage guard: splits going into week w don't change when week w and later games do."""
    vals, _ = league(weeks=12, shift=("A", "rushing", 9, 0.4))
    games, snaps, usage = usage_data()
    snaps, usage = snaps.with_columns(team=pl.lit("A")), usage.with_columns(team=pl.lit("A"))
    # the usage games are A's first eight
    ids = vals.filter(pl.col("team") == "A").sort("week")["game_id"].to_list()[:8]
    remap = dict(zip(games, ids))
    snaps = snaps.with_columns(pl.col("game_id").replace(remap))
    usage = usage.with_columns(pl.col("game_id").replace(remap))
    args = ({"A": [qb_story()]}, {"A": [KEY]})
    out = S.team_splits(vals, 2026, 8, *args, snaps, usage, set(), HIST)
    later_v = vals.with_columns(
        pl.when(pl.col("week") >= 8).then(pl.col("rushing") - 5).otherwise(pl.col("rushing")).alias("rushing")
    )  # fmt: skip
    later_s = snaps.with_columns(pl.when(pl.col("week") >= 8).then(0.0).otherwise(pl.col("share")).alias("share"))  # fmt: skip
    later_u = usage.with_columns(pl.when(pl.col("week") >= 8).then(99).otherwise(pl.col("targets")).alias("targets"))  # fmt: skip
    assert S.team_splits(later_v, 2026, 8, *args, later_s, later_u, set(), HIST) == out
    assert any(x["kind"] == "usage" for x in out["A"])
