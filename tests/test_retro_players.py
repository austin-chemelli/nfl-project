"""M31.7: player stats in the retro: box score, standouts against a player's own season to date."""

import json
from pathlib import Path

import polars as pl

from nfl.config import Paths
from nfl.retro import players as P
from nfl.retro.game import _players, build_games, retro_path

NUM = P.COLS[8:]


def row(pid, team, game, week, group="WR", **kw):
    d = dict.fromkeys(P.COLS)
    d |= {"player_id": pid, "player_display_name": pid.title(), "position": group,
          "position_group": group, "team": team, "game_id": game, "week": week, "season_type": "REG"}  # fmt: skip
    return d | kw


def frame(rows):
    schema = {c: pl.Utf8 for c in P.COLS[:8]} | {c: pl.Float64 for c in NUM}
    df = pl.DataFrame(rows, schema=schema)
    return df.with_columns(
        (pl.col("passing_epa").fill_null(0) + pl.col("rushing_epa").fill_null(0) + pl.col("receiving_epa").fill_null(0)).alias("value"),
        (pl.col("attempts").fill_null(0) + pl.col("carries").fill_null(0) + pl.col("targets").fill_null(0)).alias("touches"),
    )  # fmt: skip


def wr(pid, team, game, week, epa, yds=40.0, tgt=6.0):
    return row(pid, team, game, week, receptions=4.0, targets=tgt, receiving_yards=yds, receiving_epa=epa)  # fmt: skip


def test_box_sections_sort_and_caps():
    rows = [
        row(
            "qb",
            "HOM",
            "g",
            1,
            "QB",
            completions=20.0,
            attempts=30.0,
            passing_yards=250.0,
            passing_tds=2.0,
            sacks_suffered=1.0,
            passing_epa=8.0,
        )
    ]
    rows += [wr(f"w{i}", "HOM", "g", 1, 1.0, yds=float(10 * i)) for i in range(10)]
    rows += [row("lb", "HOM", "g", 1, "LB", def_tackles_solo=5.0, def_sacks=1.0)]
    b = P.box(frame(rows), "HOM")
    assert b.passing[0].stats == {"cmp": 20, "att": 30, "yds": 250, "td": 2, "int": 0, "sk": 1}
    assert b.passing[0].epa == 8.0
    assert [x.stats["yds"] for x in b.receiving] == [90, 80, 70, 60, 50, 40, 30, 20]  # 8 kept
    assert b.defense[0].stats["sk"] == 1.0 and b.defense[0].epa is None
    assert b.rushing == [] and b.kicking == []


def test_standout_kinds():
    prior = [wr("star", "HOM", f"p{i}", i, 4.0) for i in range(1, 5)]  # usual +4 a game
    prior += [wr("steady", "HOM", f"p{i}", i, 1.0) for i in range(1, 5)]  # usual +1
    prior += [wr("bench", "HOM", f"p{i}", i, 0.0, tgt=1.0) for i in range(1, 5)]  # no role
    game = [
        wr("star", "HOM", "g", 5, -5.0, tgt=7.0),  # off day: -9 against +4 (z -1.8)
        wr("steady", "HOM", "g", 5, 10.0),  # breakout: +9 against +1
        wr("bench", "HOM", "g", 5, 6.0, tgt=7.0),  # out of nowhere
        wr("hundred", "AWY", "g", 5, 1.0, yds=120.0),  # a 100-yard game is always named
        row("edge", "AWY", "g", 5, "DL", def_sacks=2.0, def_tackles_solo=3.0),
        row("db", "AWY", "g", 5, "DB", def_tackles_solo=6.0),  # tackles alone don't stand out
    ]
    s = {
        x.player_id: x for x in P.standouts(frame(game), frame(prior), {"HOM": "HOM", "AWY": "AWY"})
    }
    # far above his usual: named a breakout first, even as the game's best
    assert s["steady"].kind == "breakout" and s["steady"].usual == 1.0
    assert s["bench"].kind in ("top", "nowhere")
    assert s["star"].kind == "off_day" and s["star"].sentence == "−5.0 EPA against his usual +4.0."
    assert s["hundred"].kind == "top" and "120 yds" in s["hundred"].line
    assert (
        s["edge"].kind == "defense"
        and s["edge"].line == "2 sacks, 3 tackles"
        and s["edge"].score == 6.0
    )
    assert "db" not in s


def test_a_benched_player_is_not_an_off_day():
    prior = [wr("star", "HOM", f"p{i}", i, 4.0, tgt=8.0) for i in range(1, 5)]
    game = [
        wr("star", "HOM", "g", 5, -5.0, tgt=2.0)
    ]  # a quarter of his usual targets: hurt or benched
    assert P.standouts(frame(game), frame(prior), {"HOM": "HOM"}) == []


def test_standouts_use_only_earlier_games():
    """_players' baseline is the games that kicked off before this one: a later game never moves it."""
    rows = [wr("star", "HOM", f"p{i}", i, 1.0) for i in range(1, 5)] + [
        wr("star", "HOM", "g", 5, 10.0)
    ]
    g = {"game_id": "g", "home_team": "HOM", "away_team": "AWY"}
    before = [f"p{i}" for i in range(1, 5)]
    a, _ = _players(frame(rows), g, before)
    later = rows + [wr("star", "HOM", "z", 6, 30.0)]
    b, _ = _players(frame(later), g, before)
    assert a.standouts == b.standouts and a.standouts[0].usual == 1.0


def test_players_arrive_later_and_a_correction_rebuilds(tmp_path):
    import sys
    from pathlib import Path

    sys.path.insert(0, str(Path(__file__).parent))
    from test_retro_game import G1, G2, base_plays, target_plays, write_tree

    paths = write_tree(tmp_path, [G1, G2], base_plays("g1") + target_plays())
    build_games(paths, 2026)
    assert json.loads(retro_path(paths, 2026, "g2").read_text())["players"] is None
    assert build_games(paths, 2026) == []  # nothing new: nothing rebuilt

    d = Paths(tmp_path).curated_table("player_weeks") / "season=2026"
    d.mkdir(parents=True)
    rows = [wr("a", "HOM", "g2", 2, 3.0), wr("b", "AWY", "g2", 2, 1.0)]
    frame(rows).drop("value", "touches").write_parquet(d / "p.parquet")
    assert build_games(paths, 2026) == ["g2"]  # the stats arrived: only that game rebuilds
    rec = json.loads(retro_path(paths, 2026, "g2").read_text())
    assert rec["players"]["home"]["receiving"][0]["name"] == "A" and rec["players_hash"]
    frame([wr("a", "HOM", "g2", 2, 3.0, yds=99.0), rows[1]]).drop("value", "touches").write_parquet(
        d / "p.parquet"
    )
    assert build_games(paths, 2026) == ["g2"]  # nflverse corrected a line


# ------------------------------------------------------------------ review fixes (2026-12-08)


def test_no_out_of_nowhere_before_the_team_has_three_games_or_below_his_usual():
    week1 = [wr("star", "HOM", "g", 1, 9.0)]  # a good Week 1 game is not out of nowhere
    s = P.standouts(frame(week1), frame([]), {"HOM": "HOM"})
    assert all(x.kind != "nowhere" for x in s)
    # a starting tight end with three targets a game has a role
    prior = [
        row("te", "HOM", f"p{i}", i, "TE", receptions=2.0, targets=3.0, receiving_epa=1.0)
        for i in range(1, 5)
    ]
    game = [
        row(
            "te",
            "HOM",
            "g",
            5,
            "TE",
            receptions=6.0,
            targets=8.0,
            receiving_yards=60.0,
            receiving_epa=5.5,
        )
    ]
    s = P.standouts(frame(game), frame(prior), {"HOM": "HOM"})
    assert all(x.kind != "nowhere" for x in s)


def test_recap_defense_is_ranked_by_its_score():
    from nfl.retro.schema import RetroGame
    from nfl.retro.week import _standouts

    rec = json.loads(
        (
            Path(__file__).parent.parent / "web/src/test/fixtures/site/retro/2026_12_CHI_DET.json"
        ).read_text()
    )
    g1 = RetroGame.model_validate(rec)
    low = g1.model_copy(deep=True)
    low.game_id = "a_first"
    for s in low.players.standouts:
        s.score = 0.5 if s.kind == "defense" else s.score
    out = [s for s in _standouts([low, g1]) if s.kind == "defense"]
    assert out[0].game_id == g1.game_id  # the bigger plays first, whatever the game order


def test_an_empty_player_table_never_wipes_box_scores(tmp_path):
    import sys

    sys.path.insert(0, str(Path(__file__).parent))
    from test_retro_game import G1, G2, base_plays, target_plays, write_tree

    paths = write_tree(tmp_path, [G1, G2], base_plays("g1") + target_plays())
    d = Paths(tmp_path).curated_table("player_weeks") / "season=2026"
    d.mkdir(parents=True)
    frame([wr("a", "HOM", "g2", 2, 3.0)]).drop("value", "touches").write_parquet(d / "p.parquet")
    build_games(paths, 2026)
    (d / "p.parquet").unlink()  # a failed curate leaves the partition empty
    assert build_games(paths, 2026) == []
    assert json.loads(retro_path(paths, 2026, "g2").read_text())["players"] is not None


def test_same_kickoff_games_are_not_in_the_baseline(tmp_path):
    import sys

    sys.path.insert(0, str(Path(__file__).parent))
    from test_retro_game import G1, G2, base_plays, game_row, target_plays, write_tree

    twin = game_row("g2b", 2, G2["kickoff_utc"], 10, 3)
    paths = write_tree(
        tmp_path, [G1, G2, twin], base_plays("g1") + target_plays() + base_plays("g2b")
    )
    d = Paths(tmp_path).curated_table("player_weeks") / "season=2026"
    d.mkdir(parents=True)
    rows = [
        wr("a", "HOM", "g1", 1, 1.0),
        wr("a", "HOM", "g2b", 2, 50.0),
        wr("a", "HOM", "g2", 2, 9.0),
    ]
    frame(rows).drop("value", "touches").write_parquet(d / "p.parquet")
    build_games(paths, 2026)
    rec = json.loads(retro_path(paths, 2026, "g2").read_text())
    top = next(s for s in rec["players"]["standouts"] if s["player_id"] == "a")
    assert top["usual"] == 1.0 and top["n_prior"] == 1  # g1 only, not the same-kickoff g2b
