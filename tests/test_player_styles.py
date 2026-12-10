"""M32.7 how they'll attack: defense habits and receiver styles, point in time."""

from datetime import datetime, timedelta

import polars as pl

from nfl.players import styles as St

T0 = datetime(2026, 9, 10, 17, 0)
TEAMS = ["AAA", "BBB", "CCC", "DDD", "EEE", "FFF", "GGG", "HHH"]


def _targets(weeks: int = 8, funnel: str = "BBB", extra: list[dict] | None = None) -> pl.DataFrame:
    """Each offense throws 10 times a game to its WR (5 outside, 3 deep, 2 middle); against
    `funnel` the middle gets 6 of the 10."""
    rows = []
    for w in range(1, weeks + 1):
        ko = T0 + timedelta(days=7 * (w - 1))
        for i, t in enumerate(TEAMS):
            opp = (
                TEAMS[(i + w) % len(TEAMS)]
                if TEAMS[(i + w) % len(TEAMS)] != t
                else TEAMS[(i + w + 1) % len(TEAMS)]
            )
            mid = 6 if opp == funnel else 2
            areas = ["middle_short"] * mid + ["deep"] * 3 + ["outside_short"] * (7 - mid)
            for j, a in enumerate(areas):
                rows.append({"game_id": f"{w}_{t}_{opp}", "play_id": float(j), "week": w, "kickoff_utc": ko,
                             "posteam": t, "defteam": opp, "pid": f"wr_{t}", "name": f"WR {t}", "grp": "WR",
                             "area": a, "air_yards": 20.0 if a == "deep" else 5.0, "complete_pass": 1,
                             "yac": 4.0, "is_contested_ball": False, "has_ftn": True})  # fmt: skip
    rows += extra or []
    return pl.DataFrame(rows).with_columns(pl.col("kickoff_utc").cast(pl.Datetime("us")))


def _game(home="BBB", away="AAA", week=9):
    return {
        "home_team": home,
        "away_team": away,
        "kickoff_utc": T0 + timedelta(days=7 * (week - 1)),
        "result": None,
    }


EMPTY = pl.DataFrame()


def test_funnel_defense_ranks_first_and_pairs_the_receiver():
    out = St.for_game(_targets(), EMPTY, _game())
    lines = out["away"]["lines"]  # AAA's offense against BBB's defense
    mid = next(x for x in lines if x["habit"] == "area_middle_short")
    assert mid["rank"] == 1 and mid["direction"] == "most" and mid["value"] > 0.3
    assert "short over the middle against BBB" in mid["sentence"] and "WR AAA" in mid["sentence"]
    assert mid["badge"] == "stable"
    rec = out["away"]["receivers"][0]
    assert rec["name"] == "WR AAA" and abs(sum(rec["areas"].values()) - 1) < 1e-6


def test_a_later_game_changes_nothing():
    g = _game()
    later = _targets(weeks=12).filter(pl.col("week") > 8)
    base = St.for_game(_targets(), EMPTY, g)
    planted = St.for_game(pl.concat([_targets(), later]), EMPTY, g)
    assert base == planted


def test_badges_follow_the_measured_repeat():
    assert St.badge(0.76) == "stable" and St.badge(0.12) == "some" and St.badge(0.01) == "noise"


def test_ruled_out_receiver_leaves_the_map_and_the_pairing():
    out = St.for_game(_targets(), EMPTY, _game(), ruled_out={"wr_AAA"})
    assert out["away"]["receivers"] == []
    assert all(x["player"] is None for x in out["away"]["lines"])
