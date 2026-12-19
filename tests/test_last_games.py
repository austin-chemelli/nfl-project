"""M39: each team's last four results, point in time to the game's kickoff."""

from datetime import datetime

import polars as pl

from nfl import last_games


def _g(gid, week, ko, home, away, hs=None, as_=None, location="Home", game_type="REG"):
    return {
        "game_id": gid,
        "week": week,
        "game_type": game_type,
        "kickoff_utc": ko,
        "home_team": home,
        "away_team": away,
        "home_score": hs,
        "away_score": as_,
        "location": location,
    }


def _frame(rows):
    return pl.DataFrame(rows, schema_overrides={"kickoff_utc": pl.Datetime("us")})


D = lambda day: datetime(2026, 9, day, 17)


def test_most_recent_first_both_sides_and_opponent_view():
    g = _frame(
        [
            _g("w1", 1, D(1), "AAA", "BBB", 20, 17),
            _g("w2", 2, D(8), "CCC", "AAA", 10, 24),
            _g("w3", 3, D(15), "AAA", "BBB", None, None),  # the game itself, not played yet
        ]
    )
    out = last_games.by_game(g)["w3"]
    assert [r["game_id"] for r in out["home"]] == ["w2", "w1"]
    first = out["home"][0]
    assert first == {
        "game_id": "w2",
        "week": 2,
        "game_type": "REG",
        "opp": "CCC",
        "site": "away",
        "pts": 24,
        "opp_pts": 10,
        "result": "W",
    }
    assert out["away"] == [
        {
            "game_id": "w1",
            "week": 1,
            "game_type": "REG",
            "opp": "AAA",
            "site": "away",
            "pts": 17,
            "opp_pts": 20,
            "result": "L",
        }
    ]


def test_only_games_before_kickoff_count_and_at_most_four():
    rows = [_g(f"g{w}", w, D(w), "AAA", f"X{w}", 21, 14) for w in range(1, 7)]
    rows.append(_g("late", 7, D(7), "AAA", "BBB", 3, 3))  # a tie, after the target game
    g = _frame(rows)
    out = last_games.by_game(g)["g6"]["home"]
    assert [r["game_id"] for r in out] == ["g5", "g4", "g3", "g2"]  # not g6 itself, not later
    assert last_games.by_game(g)["g1"] == {"home": [], "away": []}  # week 1: nothing yet
    tie = last_games.by_game(g.vstack(_frame([_g("next", 8, D(9), "BBB", "AAA")])))["next"]
    assert tie["home"][0]["result"] == "T" and tie["away"][0]["result"] == "T"


def test_byes_skip_and_neutral_sites_and_postseason():
    g = _frame(
        [
            _g("a", 1, D(1), "AAA", "BBB", 30, 7, location="Neutral"),
            # AAA has a bye in week 2
            _g("b", 3, D(15), "CCC", "AAA", 17, 13),
            _g("c", 19, D(29), "AAA", "DDD", 27, 20, game_type="WC"),
            _g("d", 20, D(30), "AAA", "EEE"),
        ]
    )
    out = last_games.by_game(g)["d"]["home"]
    assert [(r["week"], r["site"], r["game_type"]) for r in out] == [
        (19, "home", "WC"),
        (3, "away", "REG"),
        (1, "neutral", "REG"),
    ]
