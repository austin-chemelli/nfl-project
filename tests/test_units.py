"""Unit ranks (M36): the unit_game SQL model, the blend, point in time, and the site's use of it."""

import numpy as np
import polars as pl
import pytest

from nfl import paths as P
from nfl import site
from nfl import units as U
from nfl.config import Paths
from nfl.league import teams as T
from nfl.sql import runner

from .synth import PLAY, write_games, write_table

EXTRA = {
    "yards_gained": 5.0, "special_teams_play": 0.0, "yardline_100": 50.0, "third_down_converted": 0.0,
    "third_down_failed": 0.0, "touchdown": 0.0, "td_team": None, "drive": 1.0,
}  # fmt: skip
SCHEMA = {
    **{k: (pl.String if isinstance(v, str) else pl.Float64) for k, v in PLAY.items() if k != "week"},
    "week": pl.Int32, "season": pl.Int64, "yards_gained": pl.Float64,
    "special_teams_play": pl.Float64, "yardline_100": pl.Float64, "third_down_converted": pl.Float64,
    "third_down_failed": pl.Float64, "touchdown": pl.Float64, "td_team": pl.String, "drive": pl.Float64,
}  # fmt: skip


def play(**kw) -> dict:
    return PLAY | EXTRA | {"season": 2026, "game_id": "g1"} | kw


def run(**kw) -> dict:
    return play(**{"pass": 0.0, "rush": 1.0, "qb_dropback": 0.0} | kw)


def planted() -> list[dict]:
    """Game g1, A at B. A: a 25-yard pass (explosive), a sack, a 12-yard run (explosive) in a red-zone
    drive that scores, a converted third down, a pass in garbage time and a punt. B: one run."""
    return [
        play(play_id=1, epa=1.0, success=1.0, yards_gained=25.0),
        play(play_id=2, epa=-1.0, sack=1.0, yards_gained=-7.0),
        run(play_id=3, epa=0.5, success=1.0, yards_gained=12.0, drive=2.0, yardline_100=15.0,
            touchdown=1.0, td_team="A", down=3.0, third_down_converted=1.0),
        play(play_id=4, epa=3.0, success=1.0, yards_gained=30.0, wp=0.95, interception=0.0),
        play(play_id=5, epa=-0.4, special_teams_play=1.0, **{"pass": 0.0}),
        run(play_id=6, epa=-0.2, posteam="B", defteam="A", fumble_lost=1.0, yards_gained=1.0),
    ]  # fmt: skip


def built(tmp_path, plays, games) -> pl.DataFrame:
    paths = Paths(tmp_path)
    write_table(paths, "plays", plays, SCHEMA)
    write_games(paths, games)
    runner.build(paths, "unit_game")
    return pl.read_parquet(runner.output_path(paths, "unit_game"))


G1 = {"game_id": "g1", "season": 2026, "week": 1, "home_team": "B", "away_team": "A"}


def test_unit_game_sums_a_planted_game(tmp_path):
    df = built(tmp_path, planted(), [G1])
    a = df.filter(pl.col("team") == "A").row(0, named=True)
    assert df.height == 2 and a["opp"] == "B"
    # neutral: the two passes and the run at wp 0.5; the garbage-time pass and the punt are out
    assert (a["n_all"], a["n_pass"], a["n_run"]) == (3, 2, 1)
    assert a["epa_all"] == pytest.approx(0.5) and a["epa_pass"] == pytest.approx(0.0)
    assert (a["expl_all"], a["expl_pass"], a["expl_run"]) == (2, 1, 1)
    assert a["succ_all"] == pytest.approx(2.0)
    assert (a["n_early"], a["epa_early"]) == (2, pytest.approx(0.0))  # the run was third down
    # every play: three dropbacks (garbage time too), one sack, four scrimmage plays
    assert (a["dropbacks"], a["sacks"], a["scrim"]) == (3, 1, 4)
    assert (a["third_conv"], a["third_att"], a["rz_trips"], a["rz_tds"]) == (1, 1, 1, 1)
    assert a["st_epa"] == pytest.approx(-0.4)
    b = df.filter(pl.col("team") == "B").row(0, named=True)
    assert (b["giveaways"], b["n_run"], b["expl_run"]) == (1, 1, 0)


def test_unit_game_reads_only_its_own_game(tmp_path):
    """Leakage guard: adding a later game changes no earlier row."""
    before = built(tmp_path / "a", planted(), [G1])
    later = [p | {"game_id": "g2", "week": 2, "epa": 5.0} for p in planted()]
    after = built(tmp_path / "b", planted() + later, [G1, G1 | {"game_id": "g2", "week": 2}])
    assert after.filter(pl.col("week") == 1).equals(before)


# ------------------------------------------------------------------------------- the pure module

TEAMS = [f"T{i:02d}" for i in range(12)]
COLS = ["n_all", "epa_all", "succ_all", "expl_all", "n_pass", "epa_pass", "succ_pass", "expl_pass",
        "n_run", "epa_run", "succ_run", "expl_run", "n_early", "epa_early", "dropbacks", "sacks",
        "scrim", "giveaways", "third_conv", "third_att", "rz_trips", "rz_tds", "st_epa"]  # fmt: skip


def league(weeks=8, seed=3, season=2026) -> pl.DataFrame:
    """Twelve teams, six games a week; each offense's per-play rates = its skill - the defense's."""
    rng = np.random.default_rng(seed)
    off = {t: rng.normal(0, 0.1) for t in TEAMS}
    dfn = {t: rng.normal(0, 0.1) for t in TEAMS}
    rows = []
    for w in range(1, weeks + 1):
        order = rng.permutation(TEAMS)
        for h, a in zip(order[::2], order[1::2], strict=True):
            for t, o in ((h, a), (a, h)):
                q = off[t] - dfn[o]
                r = {"season": season, "week": w, "season_type": "REG", "game_id": f"{season}_{w}_{h}",
                     "team": t, "opp": o}  # fmt: skip
                for ph, n in (("all", 60), ("pass", 35), ("run", 25)):
                    r[f"n_{ph}"] = n
                    r[f"epa_{ph}"] = n * (q + rng.normal(0, 0.05))
                    r[f"succ_{ph}"] = n * (0.45 + q / 2)
                    r[f"expl_{ph}"] = round(n * (0.08 + q / 4))
                r |= {"n_early": 40, "epa_early": 40 * q, "dropbacks": 37, "sacks": 2, "scrim": 62,
                      "giveaways": 1, "third_conv": 5, "third_att": 12, "rz_trips": 3, "rz_tds": 2,
                      "st_epa": rng.normal()}  # fmt: skip
                rows.append(r)
    return pl.DataFrame(rows)


def units_for(games: pl.DataFrame, seed=0) -> pl.DataFrame:
    """A unit_game frame for the (season, week, game_id, team, opponent) rows of another fixture,
    with random sums: each team keeps a skill so ranks differ."""
    rng = np.random.default_rng(seed)
    skill = {t: rng.normal(0, 0.1) for t in games["team"].unique().sort()}
    rows = []
    for r in games.select("season", "week", "game_id", "team", "opponent").iter_rows(named=True):
        q = skill[r["team"]] - skill[r["opponent"]]
        d = {"season": r["season"], "week": r["week"], "season_type": "REG", "game_id": r["game_id"],
             "team": r["team"], "opp": r["opponent"]}  # fmt: skip
        for ph, n in (("all", 60), ("pass", 35), ("run", 25), ("early", 40)):
            d[f"n_{ph}"] = n
            d[f"epa_{ph}"] = n * (q + rng.normal(0, 0.05))
            if ph != "early":
                d[f"succ_{ph}"] = n * (0.45 + q / 2 + rng.normal(0, 0.02))
                d[f"expl_{ph}"] = int(rng.integers(1, 8))
        d |= {"dropbacks": 37, "sacks": int(rng.integers(0, 5)), "scrim": 62,
              "giveaways": int(rng.integers(0, 4)), "third_conv": int(rng.integers(2, 8)),
              "third_att": 12, "rz_trips": 4, "rz_tds": int(rng.integers(0, 5)),
              "st_epa": float(rng.normal())}  # fmt: skip
        rows.append(d)
    return pl.DataFrame(rows)


def test_table_is_point_in_time_and_empty_before_week_4():
    df = league()
    base = U.table(df, 2026, 6)
    assert U.table(df, 2026, 3) == {}
    later = df.filter(pl.col("week") >= 6).with_columns(pl.lit(99.0).alias("epa_all"))
    assert U.table(pl.concat([df.filter(pl.col("week") < 6), later]), 2026, 6) == base
    moved = df.with_columns(
        pl.when(pl.col("week") == 5).then(99.0).otherwise(pl.col("epa_pass")).alias("epa_pass")
    )
    assert U.table(moved, 2026, 6) != base


def test_best_unit_is_first_on_both_sides_and_scores_center_on_50():
    t = U.table(league(), 2026, 9)
    for uid, side in (("off", "off"), ("def", "def")):
        rows = {k: v[uid] for k, v in t.items()}
        best = min(rows.values(), key=lambda r: r.rank)
        assert best.score == max(r.score for r in rows.values())
        assert np.mean([r.score for r in rows.values()]) == pytest.approx(50, abs=0.1)
        # a defense's best allowed the least: its EPA allowed is the lowest
        epa = [r.epa_pp for r in rows.values()]
        if side == "off":
            assert best.epa_rank <= 3 and best.epa_pp >= np.median(epa)
        else:
            assert best.epa_rank <= 3 and best.epa_pp <= np.median(epa)
    r = next(iter(t.values()))["pass_def"]
    assert r.of == len(TEAMS) and r.adj_rank is not None and r.sched_rank is not None


def test_blend_weights_epa_half_and_the_other_two_a_quarter():
    """Two teams equal on EPA: the one with better success and explosive rates ranks higher."""
    df = league()
    t0, t1 = TEAMS[0], TEAMS[1]
    # t0 and t1: zero EPA on every pass; t0 succeeds and breaks big plays more often
    rate = {t0: (0.6, 0.2), t1: (0.3, 0.0)}
    me = pl.col("team").is_in([t0, t1])
    df = df.with_columns(
        pl.when(me).then(0.0).otherwise(pl.col("epa_pass")).alias("epa_pass"),
        pl.col("team").replace_strict(rate, default=None).alias("r"),
    ).with_columns(
        pl.when(me).then(pl.col("n_pass") * pl.col("r").list.get(0)).otherwise(pl.col("succ_pass")).alias("succ_pass"),
        pl.when(me).then(pl.col("n_pass") * pl.col("r").list.get(1)).otherwise(pl.col("expl_pass")).alias("expl_pass"),
    )  # fmt: skip
    t = U.table(df, 2026, 9)
    assert t[t0]["pass_off"].epa_pp == t[t1]["pass_off"].epa_pp == 0.0
    assert t[t0]["pass_off"].rank < t[t1]["pass_off"].rank


def test_latest_falls_back_to_last_season():
    df = pl.concat([league(season=2025), league(weeks=2, season=2026)])
    tbl, basis = U.latest(df, 2026, 3)
    assert basis == "last_season" and tbl == U.table(df, 2025, 99)
    assert U.latest(df, 2026, 4)[1] == "season" or U.table(df, 2026, 4) == {}


def test_face_off_ranks_come_from_the_unit_ranks():
    df = league()
    site._RANKS_CACHE.clear()
    t = U.table(df, 2026, 9)
    ranks = P.team_ranks(df, 2026, 9)
    a, b = TEAMS[0], TEAMS[1]
    assert ranks[a]["pass_game"].off_rank == t[a]["pass_off"].rank
    assert ranks[b]["run_game"].def_rank == t[b]["run_def"].rank
    fo = {r["id"]: r for r in site.face_off(df, 2026, 9, a, b)}
    assert fo["pass_game"]["def_rank"] == t[b]["pass_def"].rank
    # a per-play rate: explosive plays per neutral play, not per game
    rate = {
        k: v
        for k, (v, _) in U.pooled(U.season_rows(df, 2026, 9), "expl_all", "n_all", "team").items()
    }
    assert ranks[a]["explosives"].off_rank == P._rank(rate, True)[a]
    assert P.team_ranks(df, 2026, 3) == {} and P.team_ranks(None, 2026, 9) == {}


def test_schedule_notes_name_only_the_extremes():
    df = league()
    site._UNIT_TABLE_CACHE.clear()
    t = U.table(df, 2026, 9)
    for a in TEAMS:
        for b in TEAMS:
            if a == b:
                continue
            notes = site.schedule_notes(df, 2026, 9, a, b)
            for uid, team in (("pass_off", a), ("run_off", a), ("pass_def", b), ("run_def", b)):
                r = t[team][uid]
                said = any(n.startswith(f"{team}'s {U.BY_ID[uid].noun} (") for n in notes)
                extreme = r.sched_rank <= site.SCHED_EDGE or r.sched_rank > r.of - site.SCHED_EDGE
                assert said == extreme


def test_teams_file_has_one_rank_per_unit():
    """The unit measures carry the ranks; the model's own unit inputs keep their values, unranked."""
    from .test_league_teams import CODES, NOW, make

    global TEAMS
    saved, TEAMS = TEAMS, CODES
    try:
        units = league(weeks=6)
    finally:
        TEAMS = saved
    feats, games = make(
        features=("strength.epa_off", "strength.epa_pass_def", "strength.sack_rate_def")
    )
    obj = T.teams_file(feats, games, NOW, 6, units)
    ids = [f["id"] for f in obj["features"]]
    assert ids[:6] == [f"unit.{u.id}" for u in U.UNITS] and obj["units_basis"] == "season"
    kc = obj["teams"]["KC"]
    assert kc["rank"]["unit.pass_def"] == kc["units"]["pass_def"]["rank"]
    assert kc["values"]["unit.pass_def"] == kc["units"]["pass_def"]["score"]
    assert "strength.epa_pass_def" in kc["values"] and "strength.epa_pass_def" not in kc["rank"]
    assert "strength.sack_rate_def" in kc["rank"]  # not a whole-unit measure: still ranked
    # without the model the file is as before: the inputs keep their ranks
    plain = T.teams_file(feats, games, NOW, 6)
    assert "strength.epa_pass_def" in plain["teams"]["KC"]["rank"] and plain["units_basis"] is None
