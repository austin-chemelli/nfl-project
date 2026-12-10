"""M32 player analysis: a player against this defense (`vs_defense`), who steps in (`backups`).
Point in time: a planted later game never moves a usual, an allowed, a claim or a record."""

from datetime import datetime, timedelta

import polars as pl
import pytest

from nfl.players import backups as B
from nfl.players import vs_defense as V

T0 = datetime(2026, 9, 10, 17, 0)
TEAMS = ["AAA", "BBB", "CCC", "DDD", "EEE", "FFF", "GGG", "HHH"]


def _prod(weeks: int = 8, leaky: str = "BBB", extra: list[dict] | None = None) -> pl.DataFrame:
    """Backs: each team's back runs 60 a game, 100 against `leaky`; teams rotate opponents."""
    rows = []
    for w in range(1, weeks + 1):
        ko = T0 + timedelta(days=7 * (w - 1))
        for i, t in enumerate(TEAMS):
            opp = TEAMS[(i + w) % len(TEAMS)]
            if opp == t:
                opp = TEAMS[(i + w + 1) % len(TEAMS)]
            y = 100.0 if opp == leaky else 60.0
            rows.append({"kind": "rb", "season": 2026, "week": w, "game_id": f"2026_{w:02d}_{t}_{opp}",
                         "kickoff_utc": ko, "team": t, "opp": opp, "pid": f"rb_{t}", "name": f"Back {t}",
                         "y": y, "n": 15})  # fmt: skip
    rows += extra or []
    return pl.DataFrame(rows).with_columns(pl.col("kickoff_utc").cast(pl.Datetime("us")))


HIST = {
    ("rb", "1-5"): {"big": 0.24, "hard": 0.21, "n": 931, "badge": "some", "split_half_r": 0.28},
    ("rb", "28-32"): {"big": 0.14, "hard": 0.31, "n": 925, "badge": "some", "split_half_r": 0.28},
    ("rb", "all"): {"big": 0.20, "hard": 0.25, "n": 5326, "badge": "some", "split_half_r": 0.28},
}


def _game(home: str, away: str, week: int = 9) -> dict:
    return {"game_id": f"2026_{week:02d}_{away}_{home}", "season": 2026, "week": week,
            "kickoff_utc": T0 + timedelta(days=7 * (week - 1)), "home_team": home,
            "away_team": away, "result": None}  # fmt: skip


def test_usual_uses_only_earlier_games():
    pu = V.with_usual(_prod())
    r = pu.filter((pl.col("pid") == "rb_AAA") & (pl.col("week") == 5)).row(0, named=True)
    earlier = _prod().filter((pl.col("pid") == "rb_AAA") & (pl.col("week") < 5))["y"].mean()
    assert r["k"] == 4 and r["usual"] == pytest.approx(earlier)
    assert pu.filter(pl.col("week") <= V.MIN_GAMES)["usual"].is_null().all()


def test_leaky_unit_ranks_first_and_claims_up():
    pu = V.with_usual(_prod())
    ranks = V.allowed_at(pu, 2026, T0 + timedelta(days=7 * 8))
    top = ranks.filter(pl.col("kind") == "rb").sort("rank").row(0, named=True)
    assert top["opp"] == "BBB" and top["allowed"] > 0
    out = V.for_game(pu, _game("BBB", "AAA"), HIST)
    assert out is not None
    c = out["away"]["claims"]
    assert len(c) == 1 and c[0]["name"] == "Back AAA" and c[0]["direction"] == "up"
    assert c[0]["rate"] == 0.24 and c[0]["rate_usual"] == 0.20
    assert "BBB's run defense" in c[0]["sentence"] and "the most in the league" in c[0]["sentence"]


def test_planted_later_game_changes_nothing():
    base = V.with_usual(_prod())
    g = _game("BBB", "AAA")
    # a game after kickoff where BBB shuts everyone down
    later = [{"kind": "rb", "season": 2026, "week": 10, "game_id": "2026_10_AAA_BBB",
              "kickoff_utc": g["kickoff_utc"] + timedelta(days=7), "team": "AAA", "opp": "BBB",
              "pid": "rb_AAA", "name": "Back AAA", "y": 0.0, "n": 15}]  # fmt: skip
    planted = V.with_usual(_prod(extra=later))
    assert V.for_game(base, g, HIST) == V.for_game(planted, g, HIST)
    a = V.allowed_at(base, 2026, g["kickoff_utc"]).sort("kind", "opp")
    b = V.allowed_at(planted, 2026, g["kickoff_utc"]).sort("kind", "opp")
    assert a.equals(b)


def test_ruled_out_player_is_not_checked_and_noise_never_claims():
    pu = V.with_usual(_prod())
    g = _game("BBB", "AAA")
    out = V.for_game(pu, g, HIST, ruled_out={"rb_AAA"})
    assert out is None or not out["away"]["checked"]
    noisy = {k: {**v, "badge": "noise"} for k, v in HIST.items()}
    out = V.for_game(pu, g, noisy)
    assert out is not None and out["away"]["claims"] == []


def test_small_lift_band_is_not_shown():
    pu = V.with_usual(_prod())
    flat = {**HIST, ("rb", "1-5"): {**HIST[("rb", "1-5")], "big": 0.21}}  # 1 point over all games
    out = V.for_game(pu, _game("BBB", "AAA"), flat)
    assert out is not None and out["away"]["claims"] == []


def test_bands():
    assert V.band(1, 32) == "1-5" and V.band(6, 32) == "6-10" and V.band(16, 32) == "middle"
    assert V.band(23, 32) == "23-27" and V.band(28, 32) == "28-32"
    assert V.band(20, 24) == "28-32"  # five at the bottom even with fewer units ranked


def test_history_rates_from_planted_data():
    h = V.history(_prod(weeks=12), seasons=(2026, 2026))
    assert set(h["band"]) >= {"1-5", "all"}
    top = h.filter((pl.col("kind") == "rb") & (pl.col("band") == "1-5")).row(0, named=True)
    # backs facing BBB ran 100 against a usual near 60-70: never 1.5x and +20 over a usual >= 67
    assert top["n"] > 0 and top["big"] is not None


def test_form_is_descriptive_and_needs_enough_games():
    pu = V.with_usual(_prod(weeks=8))
    f = V.form(pu, 2026, "AAA", T0 + timedelta(days=7 * 8))
    rb = next(x for x in f if x["kind"] == "rb")
    assert rb["games"] == 8 and rb["lately"] is not None
    f5 = V.form(V.with_usual(_prod(weeks=5)), 2026, "AAA", T0 + timedelta(days=7 * 5))
    assert next(x for x in f5 if x["kind"] == "rb")["lately"] is None


# ------------------------------------------------------------------------------------- backups


def _gf(extra: list[dict] | None = None) -> pl.DataFrame:
    rows = []
    for w in range(1, 9):
        ko = T0 + timedelta(days=7 * (w - 1))
        rows.append({"season": 2026, "week": w, "game_id": f"g{w}", "kickoff_utc": ko, "team": "AAA",
                     "gsis_id": "star", "name": "Star Back", "position": "RB", "draft_round": 1,
                     "rookie_season": 2022, "share": 0.8, "dropbacks": 0, "passing_epa": 0.0,
                     "carries": 18, "rushing_yards": 99.0, "targets": 0, "receiving_yards": 0.0,
                     "pressures": None, "games": 1, "start": True})  # fmt: skip
        rows.append({"season": 2026, "week": w, "game_id": f"g{w}", "kickoff_utc": ko, "team": "AAA",
                     "gsis_id": "sub", "name": "Sub Back", "position": "RB", "draft_round": 6,
                     "rookie_season": 2025, "share": 0.2, "dropbacks": 0, "passing_epa": 0.0,
                     "carries": 2, "rushing_yards": 6.0, "targets": 0, "receiving_yards": 0.0,
                     "pressures": None, "games": 1, "start": False})  # fmt: skip
    rows += extra or []
    return pl.DataFrame(rows).with_columns(pl.col("kickoff_utc").cast(pl.Datetime("us")))


PRI = {("RB", "4th-7th"): {"rate": 4.17, "league": 4.30, "players": 110},
       ("RB", "all"): {"rate": 4.36, "league": 4.31, "players": 253}}  # fmt: skip
STARTERS = [{"slot": "RB", "grp": "RB", "gsis_id": "star", "player": "Star Back", "reserve": True,
             "status": "IR", "p_play": 0.0, "key": True, "steps_in": "Sub Back",
             "depth": [{"gsis_id": "sub", "player": "Sub Back"}]}]  # fmt: skip


def test_backup_small_sample_leans_on_the_prior():
    cut = T0 + timedelta(days=7 * 8)
    [e] = B.for_starters(STARTERS, _gf(), PRI, 2026, cut)
    m = e["measure"]
    assert m["small"] and m["sub_n"] == 16 and m["sub_rate"] == 3.0
    # 16 carries at 3.0 shrunk toward 4.17 by 100 carries
    assert m["sub_est"] == pytest.approx((48 + 100 * 4.17) / 116, abs=1e-3)
    assert e["verdict"] == "a big drop"
    assert "too few to judge" in e["sentence"] and "picks from rounds 4-7" in e["sentence"]


def test_backup_record_ignores_later_games():
    cut = T0 + timedelta(days=7 * 8)
    later = [{**_gf().row(1, named=True), "week": 12, "game_id": "g12", "carries": 30,
              "rushing_yards": 300.0, "kickoff_utc": cut + timedelta(days=21)}]  # fmt: skip
    assert B.for_starters(STARTERS, _gf(), PRI, 2026, cut) == B.for_starters(
        STARTERS, _gf(later), PRI, 2026, cut
    )


def test_verdict_cutoffs():
    assert B.verdict("QB", 0.10, -0.05) == "a big drop"
    assert B.verdict("QB", 0.10, 0.05) == "some drop"
    assert B.verdict("RB", 4.3, 4.2) == "about the same"
    assert B.bucket(None) == "undrafted" and B.bucket(1) == "1st round" and B.bucket(3) == "2nd-3rd"


# ------------------------------------------------------------------- review fixes (2026-12-10)


def test_a_starter_back_from_injury_is_checked_ahead_of_his_stand_in():
    rows = _prod().to_dicts()
    # AAA's back missed week 8; a stand-in ran that week
    rows = [r for r in rows if not (r["pid"] == "rb_AAA" and r["week"] == 8)]
    for w in range(5, 9):
        rows.append({**next(r for r in rows if r["pid"] == "rb_AAA"), "week": w,
                     "game_id": f"x{w}", "pid": "rb_sub", "name": "Stand-in",
                     "kickoff_utc": T0 + timedelta(days=7 * (w - 1)), "y": 30.0})  # fmt: skip
    pu = V.with_usual(pl.DataFrame(rows))
    cut = T0 + timedelta(days=7 * 8)
    plain = V.team_players(pu, 2026, "AAA", cut)["rb"]
    assert [p["pid"] for p in plain] == ["rb_sub"]  # only the stand-in played the latest game
    back = V.team_players(pu, 2026, "AAA", cut, starters={"rb_AAA"})["rb"]
    assert [p["pid"] for p in back] == ["rb_AAA"]
    gone = V.team_players(pu, 2026, "AAA", cut, starters={"rb_AAA"}, ruled_out={"rb_AAA"})["rb"]
    assert [p["pid"] for p in gone] == ["rb_sub"]  # ruled out before the top is taken


def test_weekly_ranks_carry_a_unit_over_its_bye():
    ug = V.unit_games(V.with_usual(_prod(weeks=10)))
    ug = ug.filter(~((pl.col("opp") == "BBB") & (pl.col("week") == 8)))  # BBB on a bye in week 8
    r = V.weekly_ranks(ug)
    wk9 = r.filter(pl.col("week") == 9)
    assert "BBB" in wk9["opp"].to_list()
    assert wk9["units"].unique().to_list() == [wk9.height]
    # a week's rank only reads earlier weeks: dropping week 9 and later doesn't change week 9
    early = V.weekly_ranks(ug.filter(pl.col("week") < 9)).filter(pl.col("week") == 8)
    assert early.equals(r.filter(pl.col("week") == 8))


def test_next_games_skip_a_bye():
    from nfl.players.analysis import next_games

    g = pl.DataFrame([
        {"game_id": "w9_AB", "home_team": "AAA", "away_team": "BBB", "kickoff_utc": T0 + timedelta(days=56)},
        {"game_id": "w10_AC", "home_team": "CCC", "away_team": "AAA", "kickoff_utc": T0 + timedelta(days=63)},
        {"game_id": "w10_DE", "home_team": "DDD", "away_team": "EEE", "kickoff_utc": T0 + timedelta(days=63)},
    ])  # fmt: skip
    n = next_games(g, T0)
    assert n["AAA"]["game_id"] == "w9_AB" and n["CCC"]["game_id"] == "w10_AC"
    assert n["DDD"]["game_id"] == "w10_DE"


def test_backup_without_recent_snaps_keeps_his_draft_band():
    cut = T0 + timedelta(days=7 * 8)
    starters = [
        {**STARTERS[0], "steps_in": "Rookie", "depth": [{"gsis_id": "rook", "player": "Rookie"}]}
    ]
    pri = {**PRI, ("RB", "1st round"): {"rate": 4.86, "league": 4.30, "players": 17}}
    [e] = B.for_starters(
        starters, _gf(), pri, 2026, cut, None, {"rook": {"draft_round": 1, "rookie_season": 2026}}
    )
    assert e["measure"]["prior_band"] == "1st round" and e["sub"]["draft"].startswith(
        "1st-round pick"
    )
    [e2] = B.for_starters(starters, _gf(), pri, 2026, cut)
    assert e2["measure"]["prior_band"] == "all"  # no id to go on: the all-bands prior, said as such


def test_claims_list_skill_positions_first():
    rows = _prod().to_dicts()
    qb = [{**r, "kind": "qb", "pid": f"qb_{r['team']}", "name": f"QB {r['team']}",
           "y": 12.0 if r["opp"] == "BBB" else 2.0} for r in rows]  # fmt: skip
    pu = V.with_usual(pl.DataFrame(rows + qb))
    hist = {**HIST, **{("qb", b): {**v} for (k, b), v in HIST.items()}}
    out = V.for_game(pu, _game("BBB", "AAA"), hist)
    assert [c["kind"] for c in out["away"]["claims"]] == ["rb", "qb"]
