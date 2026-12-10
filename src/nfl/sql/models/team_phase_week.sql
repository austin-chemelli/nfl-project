-- team_phase_week: one row per (season, week, game_id, team), the team's game by phase. M34.
--
-- Read by src/nfl/trends.py (recent form: what changed lately, and since when) and shaped so a model
-- study can read it too. Offense columns (_off) are the team's own plays (posteam); defense columns
-- (_def) the plays it defended (defteam), so every _def value is what the defense allowed (sacks_def,
-- takeaways: what it forced). One row carries both sides, plus the opponent.
--
-- Plays: regular season and postseason, posteam and defteam not null. Scrimmage columns use pass or
-- rush plays with epa not null, as team_week does; a "dropback" is a pass = 1 play (sacks and
-- scrambles included), a "rush" a designed run (rush = 1 and pass = 0). Special teams: punts,
-- kickoffs, field goals and extra points with epa not null; st_epa is the team's net (the EPA of the
-- kicks where it had the ball minus those where the opponent had it, both from the possessing
-- team's side as nflverse prints them).
-- qb_id / qb_name: the passer with the most dropbacks in the game (ties: the first by id), the game's
-- real starter for anything after kickoff; for a game not yet played use availability.charted_qb1.
--
-- Team codes are the plays' (current franchise codes: LA, LAC, LV for every season); a consumer
-- joining to games maps the games' historical codes (STL, SD, OAK) through TEAM_ALIASES first.
--
-- Point in time: each row reads only that game's plays. A consumer describing a team going into week
-- w uses rows with week < w (or kickoff before the game's) and nothing else (tests/test_trends.py).
with base as (
    select
        season, week, season_type, game_id, posteam, defteam, epa, play_type,
        coalesce(pass, 0) as is_pass,
        coalesce(rush, 0) as is_rush,
        coalesce(sack, 0) as sack,
        coalesce(interception, 0) + coalesce(fumble_lost, 0) as giveaway,
        coalesce(qb_dropback, 0) as qb_dropback,
        passer_player_id, passer_player_name
    from plays
    where season_type in ('REG', 'POST')
        and posteam is not null and defteam is not null
),
scrim as (
    select * from base where epa is not null and (is_pass = 1 or is_rush = 1)
),
unit as (
    select
        season, week, season_type, game_id, posteam as team, defteam as opp,
        count(*) as plays,
        sum(epa) as epa_sum,
        count(*) filter (where is_pass = 1) as dropbacks,
        sum(epa) filter (where is_pass = 1) as pass_epa_sum,
        sum(sack) filter (where is_pass = 1) as sacks,
        count(*) filter (where is_rush = 1 and is_pass = 0) as rushes,
        sum(epa) filter (where is_rush = 1 and is_pass = 0) as rush_epa_sum,
        sum(giveaway) as giveaways
    from scrim
    group by season, week, season_type, game_id, posteam, defteam
),
st as (
    select game_id, posteam as team, sum(epa) as st_epa_own
    from base
    where epa is not null and play_type in ('punt', 'kickoff', 'field_goal', 'extra_point')
    group by game_id, posteam
),
qb as (
    select game_id, posteam as team,
        arg_max(passer_player_id, n * 1000000 - rk) as qb_id,
        arg_max(passer_player_name, n * 1000000 - rk) as qb_name
    from (
        select game_id, posteam, passer_player_id, any_value(passer_player_name) as passer_player_name,
            count(*) as n,
            row_number() over (partition by game_id, posteam order by passer_player_id) as rk
        from base
        where qb_dropback = 1 and passer_player_id is not null
        group by game_id, posteam, passer_player_id
    )
    group by game_id, posteam
)
select
    o.season, o.week, o.season_type, o.game_id, o.team, o.opp,
    o.plays as plays_off, o.epa_sum as epa_off,
    d.plays as plays_def, d.epa_sum as epa_def,
    o.dropbacks as dropbacks_off, o.pass_epa_sum as pass_epa_off, o.sacks as sacks_off,
    d.dropbacks as dropbacks_def, d.pass_epa_sum as pass_epa_def, d.sacks as sacks_def,
    o.rushes as rushes_off, o.rush_epa_sum as rush_epa_off,
    d.rushes as rushes_def, d.rush_epa_sum as rush_epa_def,
    o.giveaways, d.giveaways as takeaways,
    coalesce(so.st_epa_own, 0) - coalesce(sd.st_epa_own, 0) as st_epa,
    q.qb_id, q.qb_name
from unit o
join unit d on d.game_id = o.game_id and d.team = o.opp
left join st so on so.game_id = o.game_id and so.team = o.team
left join st sd on sd.game_id = o.game_id and sd.team = o.opp
left join qb q on q.game_id = o.game_id and q.team = o.team
order by o.season, o.week, o.game_id, o.team
