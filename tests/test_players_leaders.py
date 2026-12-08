"""M31.7: season-to-date leaders for the preview and the team page (point in time)."""

import sys
from datetime import datetime
from pathlib import Path

import polars as pl

from nfl.players.leaders import for_game, leaders

sys.path.insert(0, str(Path(__file__).parent))
from test_retro_players import frame, row, wr

GAMES = pl.DataFrame(
    {
        "game_id": ["g1", "g2", "g3"],
        "kickoff_utc": [datetime(2026, 9, 10), datetime(2026, 9, 17), datetime(2026, 9, 24)],
        "home_team": ["HOM", "HOM", "HOM"],
        "away_team": ["AWY", "AWY", "AWY"],
        "result": [3, 7, None],
    }
)


def test_ranks_sums_and_per_game():
    rows = [wr("a", "HOM", "g1", 1, 1.0, yds=50.0), wr("a", "HOM", "g2", 2, 1.0, yds=70.0)]
    rows += [wr(f"w{i}", "HOM", "g1", 1, 0.0, yds=float(10 + i)) for i in range(5)]
    rows += [row("lb", "HOM", "g1", 1, "LB", def_tackles_solo=6.0, def_tackle_assists=2.0)]
    lead = leaders(frame(rows))["HOM"]
    rec = lead["receiving"]
    assert [x["name"] for x in rec] == ["A", "W4", "W3"]  # three listed
    assert (
        rec[0]["stats"]["receiving_yards"] == 120.0
        and rec[0]["games"] == 2
        and rec[0]["per_game"] == 60.0
    )
    assert lead["tackles"][0]["stats"]["tackles"] == 8.0
    assert "passing" not in lead and "sacks" not in lead  # nobody qualified


def test_a_traded_player_counts_for_each_team_separately():
    rows = [wr("t", "HOM", "g1", 1, 0.0, yds=90.0), wr("t", "AWY", "g2", 2, 0.0, yds=30.0)]
    lead = leaders(frame(rows))
    assert lead["HOM"]["receiving"][0]["stats"]["receiving_yards"] == 90.0
    assert lead["AWY"]["receiving"][0]["stats"]["receiving_yards"] == 30.0


def test_game_leaders_use_only_games_before_kickoff_and_stop_at_the_result():
    rows = [wr("a", "HOM", "g1", 1, 0.0, yds=50.0), wr("b", "HOM", "g2", 2, 0.0, yds=60.0)]
    g3 = GAMES.row(2, named=True)
    out = for_game(frame(rows), GAMES, g3)
    assert out["home"]["receiving"][0]["name"] == "B" and out["away"] == {}
    # a row from g3 itself (stats published during or after the game) never counts for g3
    leak = rows + [wr("c", "HOM", "g3", 3, 0.0, yds=200.0)]
    assert for_game(frame(leak), GAMES, g3) == out
    g2 = GAMES.row(1, named=True)
    assert for_game(frame(rows), GAMES, g2) is None  # played: the retro's box score takes over


def test_players_to_watch_list_a_traded_player_only_for_his_new_team():
    rows = [wr("t", "AWY", "g1", 1, 0.0, yds=90.0), wr("t", "HOM", "g2", 2, 0.0, yds=30.0)]
    g3 = GAMES.row(2, named=True)
    out = for_game(frame(rows), GAMES, g3)
    assert out["home"]["receiving"][0]["stats"]["receiving_yards"] == 30.0
    assert out["away"] == {}  # gone from AWY
