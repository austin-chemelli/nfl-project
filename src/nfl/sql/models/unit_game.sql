-- unit_game: one row per (game, team) with the team's offense on that game, the sums the unit ranks
-- pool (M36, src/nfl/units.py). The defense of a team is the offense rows whose `opp` is that team.
--
-- Read by nfl.units (pass, run and overall unit ranks: a blend of EPA per play, success rate and
-- explosive-play rate) and by nfl.paths.team_ranks (the game page's face-off and the Preview's edge
-- cards). Sums, never averages, so a consumer pools plays across games: every play counts once,
-- however many a game had.
--
-- Two universes:
--   neutral (n_*, epa_*, succ_*, expl_*, early_*): scrimmage plays (pass = 1 or a designed run, epa
--     not null) at pre-snap win probability 0.1-0.9, the repo's non-garbage rule
--     (strength.epa_nongarbage_off). Phases: all, pass (pass = 1: dropbacks, sacks and scrambles
--     count), run (rush = 1 and pass = 0). Explosive: a pass play of 20+ yards, a run of 10+.
--     early_*: downs 1 and 2.
--   every play (dropbacks, sacks, scrim, giveaways, third_*, rz_*, st_epa): situational rates with
--     small samples keep every play: sacks per dropback, giveaways (interceptions and lost fumbles)
--     per scrimmage play, third-down conversions per attempt, touchdowns per red-zone trip (drives
--     that reached the opponent's 20), special-teams EPA (the team's own posteam kicks and returns).
--
-- Regular season and postseason. Team codes are the plays' (current franchise codes: LA, LAC, LV for
-- every season).
--
-- Point in time: each row reads only that game's plays. A consumer describing a team going into week
-- w reads rows with week < w of the season and nothing else (tests/test_units.py).
with p as (
    select
        season, week, season_type, game_id, posteam as team, defteam as opp, play_id, drive,
        epa, wp, down, yards_gained, yardline_100,
        coalesce(success, 0) as success,
        coalesce("pass", 0) as is_pass,
        coalesce(rush, 0) as is_rush,
        coalesce(sack, 0) as sack,
        coalesce(interception, 0) + coalesce(fumble_lost, 0) as giveaway,
        coalesce(special_teams_play, 0) as st,
        coalesce(third_down_converted, 0) as third_conv,
        coalesce(third_down_failed, 0) as third_fail,
        coalesce(touchdown, 0) = 1 and td_team = posteam as own_td
    from plays
    where season_type in ('REG', 'POST') and posteam is not null and defteam is not null
),
s as (
    select *,
        epa is not null and (is_pass = 1 or (is_rush = 1 and is_pass = 0)) and st = 0 as scrim,
        case when is_pass = 1 then 'pass' when is_rush = 1 then 'run' end as phase,
        (is_pass = 1 and yards_gained >= 20) or (is_rush = 1 and is_pass = 0 and yards_gained >= 10)
            as explosive
    from p
),
n as (
    select *, scrim and wp between 0.1 and 0.9 as neutral from s
)
select
    season, week, season_type, game_id, team, any_value(opp) as opp,
    count(*) filter (where neutral)::bigint as n_all,
    coalesce(sum(epa) filter (where neutral), 0) as epa_all,
    coalesce(sum(success) filter (where neutral), 0) as succ_all,
    count(*) filter (where neutral and explosive)::bigint as expl_all,
    count(*) filter (where neutral and phase = 'pass')::bigint as n_pass,
    coalesce(sum(epa) filter (where neutral and phase = 'pass'), 0) as epa_pass,
    coalesce(sum(success) filter (where neutral and phase = 'pass'), 0) as succ_pass,
    count(*) filter (where neutral and phase = 'pass' and explosive)::bigint as expl_pass,
    count(*) filter (where neutral and phase = 'run')::bigint as n_run,
    coalesce(sum(epa) filter (where neutral and phase = 'run'), 0) as epa_run,
    coalesce(sum(success) filter (where neutral and phase = 'run'), 0) as succ_run,
    count(*) filter (where neutral and phase = 'run' and explosive)::bigint as expl_run,
    count(*) filter (where neutral and down in (1, 2))::bigint as n_early,
    coalesce(sum(epa) filter (where neutral and down in (1, 2)), 0) as epa_early,
    count(*) filter (where scrim and is_pass = 1)::bigint as dropbacks,
    coalesce(sum(sack) filter (where scrim and is_pass = 1), 0) as sacks,
    count(*) filter (where scrim)::bigint as scrim,
    coalesce(sum(giveaway) filter (where st = 0), 0) as giveaways,
    sum(third_conv)::bigint as third_conv,
    sum(third_conv + third_fail)::bigint as third_att,
    count(distinct drive) filter (where yardline_100 <= 20 and st = 0)::bigint as rz_trips,
    count(distinct drive) filter (where yardline_100 <= 20 and own_td and st = 0)::bigint as rz_tds,
    coalesce(sum(epa) filter (where st = 1), 0) as st_epa
from n
group by season, week, season_type, game_id, team
order by season, week, game_id, team
