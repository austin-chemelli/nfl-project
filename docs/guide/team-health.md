---
title: Team health
summary: How much of a team's best lineup is expected on the field this week, with each player weighted by what his position is worth.
group: Inputs
order: 3
---

# Team health

Team health answers: *of this team at full strength, how much will actually play?* It is shown on
every team page (Health tab) and on each game's Injuries tab, as one percentage plus a breakdown by
position room.

## How it is worked out

```mermaid
%%{init: {'themeVariables': {'signalColor': '#999', 'signalTextColor': '#999', 'lineColor': '#999'}}}%%
flowchart LR
  DC["Depth charts<br/>since March"] --> FS["Full-strength lineup:<br/>best starter at each spot<br/>still on the roster"]
  RO["Weekly rosters"] --> FS
  FS --> W["Weight each spot<br/>by position,<br/>×1.5 for key players"]
  ST["This week's status:<br/>IR, PUP, injury report"] --> H["Health = share of the<br/>weight expected to play"]
  W --> H
  H --> P["Team and game pages"]
```

1. **Full strength.** For each base spot (five linemen, three receivers, quarterback, the front
   seven, the secondary...), the most valuable player the depth chart has had as the starter since
   March who is still on the roster.
2. **Weights.** Each spot counts by its position. The quarterback alone is about a third of the
   total; a guard counts about a twentieth as much. A **key player**, in the top 30% of starters at
   his position or a contract or draft star, counts 1.5 times.
3. **Status.** A player on injured reserve, the physically-unable list, or listed Out on the
   report counts as missing. Before Friday, a missed practice is shown as a doubt but not counted.
4. **Health** is the weight expected on the field divided by the full-strength weight. An outlook
   brings injured-reserve players back in the week they become eligible.

Each player also has a **value in points**: what his team loses on the spread if a replacement
plays instead. It blends his production over the last three seasons (recent ones count more) with
his contract or draft slot, scaled by his share of snaps. Values decide who the key players are;
the position weights above set the health score.

Team health is context on the site. The model's own Health group uses simpler counts from the
injury report (starters out, linemen out, how many players are listed). A health-style "value
lost" measurement was tested and did not beat them yet
([How a new idea gets in](testing-new-ideas.md)).

## A real example: Houston, Week 14

Before this week's first injury report, Houston is at **92%**. Three of its 22 full-strength
starters are out:

| Spot | Player | Status | Steps in |
|---|---|---|---|
| WR3 | Jaylin Noel | Injured reserve | Nikko Remigio |
| MLB | Azeez Al-Shaair (key) | Injured reserve, eligible Week 15 | Henry To'oTo'o |
| SLB | E.J. Speed | Physically unable to perform | Wade Woodaz |

A week earlier, at Pittsburgh, Houston was at 87%: half its edge rushers (Danielle Hunter out) and
none of its starting linebackers. The outlook has Houston back to 94% from Week 15, when Al-Shaair
can return. C.J. Stroud, worth 4.7 points over a replacement, is the most valuable player on the
roster; Hunter is worth about 1.

Each room also gets a league rank. Houston's offensive line ranks 7th (2nd in pressure allowed,
27th in yards before contact); its running backs rank 30th.

Code: [players/health.py](../../src/nfl/players/health.py) and
[players/value.py](../../src/nfl/players/value.py).
