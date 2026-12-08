"""Retro schema 9: the game story (stretches, lede, the sealing play) and each drive's plays."""

import polars as pl
import pytest

from nfl.retro import story
from nfl.retro.game import _drives, _story

COLS = {
    "game_id": pl.Utf8, "play_id": pl.Float64, "qtr": pl.Float64, "game_seconds_remaining": pl.Float64,
    "season_type": pl.Utf8, "posteam": pl.Utf8, "defteam": pl.Utf8, "play_type": pl.Utf8,
    "desc": pl.Utf8, "posteam_score_post": pl.Float64, "defteam_score_post": pl.Float64,
    "vegas_home_wp": pl.Float64, "vegas_home_wpa": pl.Float64, "touchdown": pl.Float64,
    "td_team": pl.Utf8, "interception": pl.Float64, "fumble_lost": pl.Float64,
    "fourth_down_failed": pl.Float64, "field_goal_result": pl.Utf8, "punt_blocked": pl.Float64,
    "penalty": pl.Float64, "down": pl.Float64, "ydstogo": pl.Float64, "yardline_100": pl.Float64,
    "yards_gained": pl.Float64, "sack": pl.Float64, "fixed_drive": pl.Float64,
    "fixed_drive_result": pl.Utf8, "drive_start_yard_line": pl.Utf8, "drive_end_yard_line": pl.Utf8,
    "drive_play_count": pl.Float64, "epa": pl.Float64,
}  # fmt: skip
G = {"game_id": "s1", "home_team": "HOM", "away_team": "AWY", "home_score": 20, "away_score": 17}


def r(gsr, qtr, pos, ps, ds, drive, **kw):
    de = "AWY" if pos == "HOM" else "HOM"
    return {"game_seconds_remaining": gsr, "qtr": qtr, "posteam": pos, "defteam": de,
            "posteam_score_post": ps, "defteam_score_post": ds, "fixed_drive": drive,
            "play_type": "pass", "vegas_home_wp": 0.5, "vegas_home_wpa": 0.01, "down": 1.0,
            "ydstogo": 10.0, "yardline_100": 75.0, "yards_gained": 5.0, "epa": 0.1} | kw  # fmt: skip


def frame(rows):
    out = [dict.fromkeys(COLS) | {"game_id": "s1", "play_id": float(i), "season_type": "REG"} | x
           for i, x in enumerate(rows, 1)]  # fmt: skip
    return pl.DataFrame(out, schema=COLS)


def game_rows():
    """AWY 14-0 (a TD, then a pick-six), field goals traded, HOM 17 straight to win 20-17."""
    return [
        r(3500, 1, "AWY", 0, 0, 1, play_type="kickoff"),
        r(3300, 1, "AWY", 6, 0, 1, touchdown=1.0, td_team="AWY", desc="(10:00) (Shotgun) 12-A.Qb pass deep left to 81-B.Wr for 40 yards, TOUCHDOWN.", fixed_drive_result="Touchdown"),
        r(3300, 1, "AWY", 7, 0, 1, play_type="extra_point", fixed_drive_result="Touchdown"),
        r(3000, 1, "HOM", 0, 7, 2, fixed_drive_result="Opp touchdown"),
        r(3000, 1, "HOM", 0, 13, 2, interception=1.0, touchdown=1.0, td_team="AWY", vegas_home_wpa=-0.2, desc="(5:00) 9-C.Qb pass short left intended for 80-D.Te INTERCEPTED by 24-E.Cb, TOUCHDOWN.", fixed_drive_result="Opp touchdown"),
        r(3000, 1, "AWY", 14, 0, 2, play_type="extra_point", fixed_drive_result="Opp touchdown"),
        r(2000, 2, "HOM", 3, 14, 3, play_type="field_goal", field_goal_result="made", fixed_drive_result="Field goal"),
        r(1850, 2, "AWY", 17, 3, 4, play_type="field_goal", field_goal_result="made", fixed_drive_result="Field goal"),
        r(1500, 3, "HOM", 9, 17, 5, touchdown=1.0, td_team="HOM", fixed_drive_result="Touchdown"),
        r(1500, 3, "HOM", 10, 17, 5, play_type="extra_point", fixed_drive_result="Touchdown"),
        r(600, 4, "HOM", 16, 17, 6, touchdown=1.0, td_team="HOM", fixed_drive_result="Touchdown"),
        r(600, 4, "HOM", 17, 17, 6, play_type="extra_point", fixed_drive_result="Touchdown"),
        r(100, 4, "HOM", 20, 17, 7, play_type="field_goal", field_goal_result="made", vegas_home_wp=0.6, vegas_home_wpa=0.35, desc="(1:40) 3-K.Kicker 45 yard field goal is GOOD, Center-1-L.Snap.", fixed_drive_result="Field goal"),
        r(20, 4, "AWY", 17, 20, 8, vegas_home_wp=0.95, vegas_home_wpa=0.03, fixed_drive_result="End of game"),
    ]  # fmt: skip


@pytest.mark.parametrize(
    ("desc", "out"),
    [
        ("(8:13) 22-T.Allgeier left end for 9 yards, TOUCHDOWN.", "T.Allgeier left end for 9 yards, TOUCHDOWN."),
        ("(:52) (No Huddle, Shotgun) 14-J.Milton pass incomplete short right to 87-E.Stowers.", "J.Milton pass incomplete short right to E.Stowers."),
        ("(1:05) 15-K.Slovis pass deep right to 85-T.McBride for 29 yards, TOUCHDOWN. ** Injury Update: ARI-15", "K.Slovis pass deep right to T.McBride for 29 yards, TOUCHDOWN."),
        ("(9:42) 72-J.Monheim reported in as eligible.  28-A.Abdullah left end to CHI 16 for 1 yard.", "A.Abdullah left end to CHI 16 for 1 yard."),
        (None, ""),
    ],
)  # fmt: skip
def test_clean_text(desc, out):
    assert story.clean_text(desc) == out


def test_clean_text_trims_at_a_word_with_an_ellipsis():
    t = story.clean_text("A.Bc pass " + "deep " * 40, limit=30)
    assert len(t) <= 31 and t.endswith("…") and " deep…" in t


def test_story_stretches_lede_and_sealing_play():
    s = _story(frame(game_rows()), G, None)
    assert (
        s.lede
        == "HOM won 20–17 after trailing by 14 in the first quarter. AWY led 17–3 at the half."
    )
    assert (s.half_away, s.half_home, s.winner_max_deficit) == (17, 3, 14)
    kinds = [(x.kind, x.label, x.away_score, x.home_score) for x in s.stretches]
    assert kinds == [
        ("run", "AWY 14–0", 14, 0),
        ("traded", "Traded scores", 17, 3),
        ("run", "HOM 17–0", 17, 20),
        ("finish", "The finish", 17, 20),
    ]
    run = s.stretches[0]
    assert (
        run.sentence
        == "AWY scored 14 straight (two touchdowns) to go ahead 14–0, the defense scoring one of them."
    )
    assert any("INTERCEPTED" in p.text for p in run.plays)  # the defensive score is always named
    assert (
        s.stretches[2].sentence
        == "HOM scored 17 straight (two touchdowns and a field goal) to take a 20–17 lead."
    )
    assert s.sealed is not None and s.sealed.text.startswith("K.Kicker 45 yard field goal")
    assert s.sealed.play_id in {p.play_id for p in s.stretches[2].plays}
    assert s.stretches[-1].sentence == "Neither team scored again: HOM held on."
    # every stretch's points add up to the final score
    assert sum(x.home_pts for x in s.stretches) == 20 and sum(x.away_pts for x in s.stretches) == 17


def test_traded_scores_split_at_the_half_and_blowout_has_no_finish():
    rows = [
        r(3000, 1, "HOM", 3, 0, 1, play_type="field_goal", field_goal_result="made"),
        r(2500, 2, "AWY", 3, 3, 2, play_type="field_goal", field_goal_result="made"),
        r(1500, 3, "HOM", 6, 3, 3, play_type="field_goal", field_goal_result="made"),
        r(1200, 3, "AWY", 6, 6, 4, play_type="field_goal", field_goal_result="made"),
        r(900, 4, "HOM", 9, 6, 5, play_type="field_goal", field_goal_result="made"),
    ]
    s = _story(frame(rows), G | {"home_score": 9, "away_score": 6}, None)
    assert [x.kind for x in s.stretches][:2] == ["traded", "traded"]
    assert s.stretches[0].t1 <= 1800 < s.stretches[1].t1
    assert "lead changed hands" not in s.lede
    big = [r(3000 - 200 * i, 1 + i // 4, "HOM", 7 * (i + 1), 0, i, touchdown=1.0, td_team="HOM") for i in range(5)]  # fmt: skip
    s = _story(frame(big), G | {"home_score": 35, "away_score": 0}, None)
    assert [x.kind for x in s.stretches] == ["run"] and "without trailing" in s.lede


def test_no_scoring_and_a_tie():
    s = _story(frame([r(3000, 1, "HOM", 0, 0, 1)]), G | {"home_score": 0, "away_score": 0}, None)
    assert s.lede == "Neither team scored: AWY and HOM tied 0–0."
    assert [x.kind for x in s.stretches] == ["finish"] and s.sealed is None


def test_drives_carry_plays_score_and_how_they_were_lost():
    d = _drives(frame(game_rows()), G)
    pick = d[1]
    assert (pick.team, pick.turnover, pick.defense_td) == ("HOM", "interception", True)
    assert (pick.away_score, pick.home_score) == (14, 0)  # the defense's extra point included
    assert [s.kind for s in pick.snaps] == ["pass", "pass", "extra_point"]
    assert pick.snaps[1].tags == ["def_td", "int"]
    assert pick.snaps[1].text.startswith("C.Qb pass short left intended for D.Te INTERCEPTED")
    assert (d[-2].away_score, d[-2].home_score, d[-2].turnover) == (17, 20, None)
    assert all(sum(s.key for s in x.snaps) <= story.KEY_PER_DRIVE for x in d)
    assert d[0].snaps[0].kind == "kickoff" and d[0].snaps[1].key  # the touchdown is key


def test_snap_fields_first_down_sack_penalty():
    rows = [
        r(3500, 1, "HOM", 0, 0, 1, down=3.0, ydstogo=4.0, yards_gained=6.0, yardline_100=60.0),
        r(3450, 1, "HOM", 0, 0, 1, sack=1.0, yards_gained=-8.0),
        r(3400, 1, "HOM", 0, 0, 1, play_type="no_play", penalty=1.0, yards_gained=0.0),
        r(3350, 1, "HOM", 0, 0, 1, down=4.0, ydstogo=2.0, yards_gained=0.0, fourth_down_failed=1.0, fixed_drive_result="Turnover on downs"),
    ]  # fmt: skip
    (d,) = _drives(frame(rows), G)
    a, b, c, e = d.snaps
    assert (a.down, a.togo, a.yl, a.tags) == (3, 4, 40, ["first_down"])
    assert (b.kind, c.kind, c.yards) == ("sack", "penalty", None)
    assert e.tags == ["downs"] and d.turnover == "downs" and not d.defense_td


# ------------------------------------------------------------------ review fixes (2026-12-08)


def test_a_muffed_punt_or_kickoff_fumble_is_not_the_drives_loss():
    rows = [
        # HOM receives, fumbles the kickoff but keeps it, then drives and punts
        r(3500, 1, "HOM", 0, 0, 1, play_type="kickoff", fumble_lost=0.0, fixed_drive_result="Punt"),
        r(3450, 1, "HOM", 0, 0, 1, fixed_drive_result="Punt"),
        # the punt is muffed by AWY and HOM recovers: in nflfastR that's fumble_lost on the row
        r(3400, 1, "HOM", 0, 0, 1, play_type="punt", fumble_lost=1.0, fixed_drive_result="Punt"),
        # AWY drive that ends in a touchdown after an earlier kickoff-return fumble row
        r(3300, 1, "AWY", 0, 0, 2, play_type="kickoff", fumble_lost=1.0, fixed_drive_result="Touchdown"),
        r(3200, 1, "AWY", 6, 0, 2, touchdown=1.0, td_team="AWY", fixed_drive_result="Touchdown"),
    ]  # fmt: skip
    d = _drives(frame(rows), G | {"home_score": 0, "away_score": 6})
    assert [(x.turnover, x.defense_td) for x in d] == [(None, False), (None, False)]


def test_a_returned_try_is_two_points_not_a_touchdown():
    rows = [
        r(3000, 1, "HOM", 6, 0, 1, touchdown=1.0, td_team="HOM"),
        # AWY blocks the extra point and returns it: 2 points for AWY
        r(3000, 1, "HOM", 6, 2, 1, play_type="extra_point", desc="(5:00) K.K extra point is Blocked. DEFENSIVE TWO-POINT ATTEMPT."),
        r(2000, 2, "AWY", 5, 6, 2, play_type="field_goal", field_goal_result="made"),
        r(1000, 3, "AWY", 11, 6, 3, touchdown=1.0, td_team="AWY"),
        r(1000, 3, "AWY", 12, 6, 3, play_type="extra_point"),
    ]  # fmt: skip
    s = _story(frame(rows), G | {"home_score": 6, "away_score": 12}, None)
    assert s.stretches[1].sentence == (
        "AWY scored 12 straight (a touchdown, a field goal and a two-point return) to take a "
        "12–6 lead."
    )


def test_story_is_none_when_the_plays_do_not_reach_the_final():
    assert _story(frame(game_rows()), G | {"home_score": 27}, None) is None
    d = _drives(frame(game_rows()), G | {"home_score": 27})
    assert all(x.home_score is None for x in d)


def test_a_single_defensive_score_reads_on_defense_and_the_seal_is_kept():
    s = _story(frame(game_rows()), G, None)
    sealed_in = [x for x in s.stretches if s.sealed.play_id in {p.play_id for p in x.plays}]
    assert len(sealed_in) == 1
    rows = [r(3000, 1, "HOM", 0, 6, 1, interception=1.0, touchdown=1.0, td_team="AWY")]
    s = _story(frame(rows), G | {"home_score": 0, "away_score": 6}, None)
    assert s.stretches[0].sentence.startswith("AWY scored a touchdown on defense to")
