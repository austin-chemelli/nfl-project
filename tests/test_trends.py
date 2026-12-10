"""Recent form (M34): the team_phase_week SQL model, its point-in-time use, and the story rules."""

import numpy as np
import polars as pl
import pytest

from nfl import trends
from nfl.config import Paths
from nfl.sql import runner

from .synth import PLAY, write_games, write_table

SCHEMA = {
    **{k: (pl.String if isinstance(v, str) else pl.Float64) for k, v in PLAY.items() if k != "week"},
    "week": pl.Int32, "season": pl.Int64, "play_type": pl.String, "passer_player_name": pl.String,
}  # fmt: skip


def play(**kw) -> dict:
    return PLAY | {"season": 2026, "play_type": "pass", "passer_player_name": "Q.One"} | kw


def tpw(paths) -> pl.DataFrame:
    runner.build(paths, "team_phase_week")
    return pl.read_parquet(runner.output_path(paths, "team_phase_week"))


def planted() -> list[dict]:
    """Game g1, A at B: A has two dropbacks by qb1 (one a sack), one by qb2, a designed run, a
    scramble-free kneel (neither pass nor rush), a punt and a kickoff; B one run and a kickoff."""
    return [
        play(game_id="g1", play_id=1, epa=0.5, passer_player_id="qb1"),
        play(game_id="g1", play_id=2, epa=-1.0, sack=1.0, passer_player_id="qb1"),
        play(game_id="g1", play_id=3, epa=0.2, passer_player_id="qb2", passer_player_name="Q.Two"),
        play(game_id="g1", play_id=4, epa=0.1, rush=1.0, play_type="run", qb_dropback=0.0,
             passer_player_id=None, passer_player_name=None, **{"pass": 0.0}),
        play(game_id="g1", play_id=5, epa=0.3, rush=0.0, play_type="qb_kneel", qb_dropback=0.0,
             passer_player_id=None, **{"pass": 0.0}),
        play(game_id="g1", play_id=6, epa=-0.4, play_type="punt", qb_dropback=0.0,
             passer_player_id=None, **{"pass": 0.0}),
        play(game_id="g1", play_id=7, epa=0.6, play_type="kickoff", qb_dropback=0.0,
             passer_player_id=None, **{"pass": 0.0}),
        play(game_id="g1", play_id=8, epa=-0.2, rush=1.0, play_type="run", qb_dropback=0.0,
             posteam="B", defteam="A", interception=0.0, fumble_lost=1.0,
             passer_player_id=None, **{"pass": 0.0}),
        play(game_id="g1", play_id=9, epa=0.25, play_type="kickoff", qb_dropback=0.0,
             posteam="B", defteam="A", passer_player_id=None, **{"pass": 0.0}),
    ]  # fmt: skip


def test_team_phase_week_sums_a_planted_game(tmp_path):
    paths = Paths(tmp_path)
    write_table(paths, "plays", planted(), SCHEMA)
    write_games(paths, [{"game_id": "g1", "season": 2026, "week": 1, "home_team": "B", "away_team": "A"}])  # fmt: skip
    df = tpw(paths)
    a = df.filter(pl.col("team") == "A").row(0, named=True)
    assert df.height == 2 and a["opp"] == "B"
    assert a["plays_off"] == 4  # three dropbacks and the run; the kneel and the kicks are out
    assert a["epa_off"] == pytest.approx(0.5 - 1.0 + 0.2 + 0.1)
    assert (a["dropbacks_off"], a["sacks_off"], a["rushes_off"]) == (3, 1, 1)
    assert a["pass_epa_off"] == pytest.approx(-0.3) and a["rush_epa_off"] == pytest.approx(0.1)
    assert (a["plays_def"], a["rushes_def"], a["takeaways"], a["giveaways"]) == (1, 1, 1, 0)
    assert a["st_epa"] == pytest.approx((-0.4 + 0.6) - 0.25)  # its kicks minus B's
    assert (a["qb_id"], a["qb_name"]) == ("qb1", "Q.One")  # most dropbacks
    b = df.filter(pl.col("team") == "B").row(0, named=True)
    assert b["qb_id"] is None and b["st_epa"] == pytest.approx(-a["st_epa"])


def test_team_phase_week_reads_only_its_own_game(tmp_path):
    """Leakage guard: adding a later game changes no earlier row."""
    paths = Paths(tmp_path)
    games = [{"game_id": "g1", "season": 2026, "week": 1, "home_team": "B", "away_team": "A"}]
    write_table(paths, "plays", planted(), SCHEMA)
    write_games(paths, games)
    before = tpw(paths)
    later = [p | {"game_id": "g2", "week": 2, "epa": 5.0} for p in planted()]
    write_table(paths, "plays", planted() + later, SCHEMA)
    write_games(paths, games + [{"game_id": "g2", "season": 2026, "week": 2, "home_team": "A", "away_team": "B"}])  # fmt: skip
    after = tpw(paths)
    assert after.filter(pl.col("week") == 1).equals(before)
    assert after.filter(pl.col("week") == 2).height == 2


# ------------------------------------------------------------------------------- the pure module

TEAMS = ["A", "B", "C", "D", "E", "F"]


def league(weeks=12, seed=1, shift=None, qb=None, season=2026):
    """Six teams, a round robin of three games a week, phase values = skill + noise. `shift`:
    (team, phase, from_week, delta); `qb`: team -> {week: qb_id}."""
    rng = np.random.default_rng(seed)
    rows, wins = [], []
    for w in range(1, weeks + 1):
        order = TEAMS[w % 6 :] + TEAMS[: w % 6]
        for i in range(3):
            h, a = order[i], order[5 - i]
            g = f"{season}_{w:02d}_{a}_{h}"
            m = float(rng.integers(-14, 15)) or 3.0
            wins += [
                {"season": season, "week": w, "game_id": g, "team": h, "margin": m, "is_home": True,
                 "win": 1.0 if m > 0 else 0.0},
                {"season": season, "week": w, "game_id": g, "team": a, "margin": -m, "is_home": False,
                 "win": 0.0 if m > 0 else 1.0},
            ]  # fmt: skip
            for t, o in ((h, a), (a, h)):
                r = {"season": season, "week": w, "game_id": g, "team": t, "opp": o,
                     "qb_id": (qb or {}).get(t, {}).get(w, f"{t}1"), "qb_name": "X"}  # fmt: skip
                for p in trends.PHASES:
                    v = rng.normal(0, 0.05 if p.unit != "points" else 1.0)
                    if p.unit == "rate":
                        v = 0.07 + rng.normal(0, 0.01)
                    if shift and shift[0] == t and shift[1] == p.id and w >= shift[2]:
                        v += shift[3]
                    r[p.id] = v
                rows.append(r)
    return pl.DataFrame(rows), pl.DataFrame(wins)


HISTORY = {"phases": {p.id: {"sd_team": 0.05 if p.unit != "points" else 1.0, "carry": 0.5} for p in trends.PHASES}}  # fmt: skip


def test_change_point_finds_a_planted_shift():
    v = np.r_[np.zeros(6) + 0.01 * np.arange(6), np.ones(5)]
    cp = trends.change_point(v)
    assert cp.start == 6 and cp.n_after == 5 and cp.after == pytest.approx(1.0)
    assert trends.change_point(np.ones(5)) is None  # too few games


def test_adjusted_uses_only_games_before_the_week():
    vals, _ = league()
    adj = trends.adjusted(vals, 6)
    assert adj["week"].max() == 5
    # changing week 6 and later changes nothing in the adjusted values going into week 6
    bumped = vals.with_columns(
        pl.when(pl.col("week") >= 6).then(pl.col("passing") + 9).otherwise(pl.col("passing")).alias("passing")
    )  # fmt: skip
    assert trends.adjusted(bumped, 6).equals(adj)


def test_team_form_is_point_in_time():
    """Leakage guard: what team_form says going into week w doesn't change when later games do."""
    vals, wins = league(shift=("A", "passing", 7, 0.4))
    out = trends.team_form(vals, wins, 2026, 11, HISTORY)
    later = vals.with_columns(
        pl.when(pl.col("week") >= 11).then(pl.col("passing") - 5).otherwise(pl.col("passing")).alias("passing")
    )  # fmt: skip
    wl = wins.with_columns(pl.when(pl.col("week") >= 11).then(1.0 - pl.col("win")).otherwise(pl.col("win")).alias("win"))  # fmt: skip
    assert trends.team_form(later, wl, 2026, 11, HISTORY) == out


def test_a_planted_shift_is_flagged_with_its_week_and_label():
    vals, wins = league(shift=("A", "passing", 7, 0.4))
    a = trends.team_form(vals, wins, 2026, 13, HISTORY)["A"]
    s = [x for x in a["stories"] if x["kind"] == "shift" and x["phase"] == "passing"]
    assert s and s[0]["since_week"] == 7 and s[0]["direction"] == "better"
    assert s[0]["preview"] is False  # no cause: team page only
    assert "about half" in s[0]["label_text"]
    quiet = trends.team_form(*league(), 2026, 13, HISTORY)
    assert all(x["kind"] != "shift" or x["phase"] != "passing" for x in quiet["A"]["stories"])


def test_quarterback_out_story_watch_and_back():
    qb = {"B": {w: ("B2" if w >= 8 else "B1") for w in range(1, 13)}}
    vals, wins = league(shift=("B", "passing", 8, -0.3), qb=qb)
    h = HISTORY | {"qb_back": {"n": 98, "recovered": 0.73}, "qb_new": {"n": 131, "carry": 0.6}}
    names = {"B1": "Bee One", "B2": "Bee Two"}
    out = trends.team_form(vals, wins, 2026, 13, h, qb_names=names, qb_status={"B1": "on injured reserve"}, qb_team={"B1": "B"})  # fmt: skip
    q = next(x for x in out["B"]["stories"] if x["kind"] == "qb")
    assert q["since_week"] == 8 and q["usual"] == "Bee One" and q["without"]["games"] == 5
    assert q["watch"] == "Watch for Bee One's return (on injured reserve)."
    assert "73%" in q["label_text"]
    p = next(x for x in out["B"]["stories"] if x["kind"] == "shift" and x["phase"] == "passing")
    assert p["cause"] == "qb" and p["preview"] is True
    back = trends.team_form(vals, wins, 2026, 13, h, next_qb={"B": "B1"}, qb_names=names, qb_team={"B1": "B"})  # fmt: skip
    assert next(x for x in back["B"]["stories"] if x["kind"] == "qb")["back_this_week"] is True
    gone = trends.team_form(vals, wins, 2026, 13, h, qb_names=names, qb_team={"B1": "C"})
    g = next(x for x in gone["B"]["stories"] if x["kind"] == "qb")
    assert g["watch"] is None and g["now_on"] == "C" and "left" in g["sentence"]


def test_record_turn():
    w = np.array([0, 1, 0, 1, 0, 0, 1, 1, 1, 1, 1, 0], dtype=float)  # LA 2026: 2-4 then 5-1
    r = trends.record_turn(w, np.arange(12, dtype=float))
    assert r["start"] == 6 and trends.wl(w[6:]) == "5-1" and trends.wl(w[:6]) == "2-4"
    assert trends.record_turn(np.array([1, 0] * 6, dtype=float), np.zeros(12)) is None


def test_study_runs_on_a_small_league():
    seasons = []
    for s in (2006, 2007):
        v, w = league(weeks=16, seed=s, season=s)
        seasons.append((v, w))
    vals = pl.concat([v for v, _ in seasons])
    wins = pl.concat([w for _, w in seasons])
    h = trends.study(vals, wins, seasons=(2006, 2007))
    assert set(h["phases"]) == {p.id for p in trends.PHASES}
    assert h["phases"]["passing"]["n"] > 0 and h["version"] == trends.HISTORY_VERSION
