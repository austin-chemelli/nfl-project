"""The market-gap study (M33, ADR 0038): where the Student and the market disagree, and why.

    uv run python scripts/market_gap_study.py gap        # regressions and bucket shares, 2016-2025
    uv run python scripts/market_gap_study.py shadow     # each candidate against today's Student
    uv run python scripts/market_gap_study.py injuries   # non-QB value lost, by position group

The Student here is today's (`configs/student.yaml`) walked forward in memory (`nfl.approaches.shadow`)
with the M33 members removed, so the numbers are "before"; the market is the backfill's
`market_baseline` (vig-free moneyline). Every measure is a feature-store feature as of the synthetic
lock (kickoff - 1h), home minus away. Plan and tables: `.notes/hub/plans/market-gap.md`.
"""

from __future__ import annotations

import sys
from datetime import UTC, datetime

import numpy as np
import polars as pl
from scipy.stats import norm

from nfl.approaches import shadow
from nfl.approaches.schema import load_all
from nfl.catalog import connect
from nfl.config import get_paths
from nfl.features import availability, store
from nfl.features.groups import Member

P = get_paths()
NEW = [
    "strength.qb_delta",
    "strength.net_epa_l4",
    "strength.net_epa_l4_gap",
    "strength.qb_form_gap",
]
FROM, TO = 2016, 2025


def _data() -> tuple[pl.DataFrame, object]:
    st = load_all()["student"]
    data = shadow.dataset(P, st.features + NEW, seasons=(2002, 2026))
    return data, st


def _before(st, data):
    with shadow.registry(drop={"strength.qb_delta"}):
        return shadow.backtest(st, data, scored=(2005, 2026))


def _frame(base: pl.DataFrame, data: pl.DataFrame) -> pl.DataFrame:
    con = connect(P, only=["predictions", "games"])
    mk = con.sql(
        "select game_id, p_home pm from predictions where model_id='market_baseline' and is_backfill"
    ).pl()
    g = con.sql("select game_id, result from games").pl()
    f = (
        base.join(mk, on="game_id")
        .join(g, on="game_id")
        .join(data.select("game_id", *NEW), on="game_id")
    )
    ps = np.clip(f["p"].to_numpy(), 1e-6, 1 - 1e-6)
    pm = np.clip(f["pm"].to_numpy(), 1e-6, 1 - 1e-6)
    y = f["y"].to_numpy()
    ll = lambda p: -(y * np.log(p) + (1 - y) * np.log(1 - p))
    return f.with_columns(
        pl.Series("gap", ll(ps) - ll(pm)),
        pl.Series("sp_s", norm.ppf(ps) * 13.5),
        pl.Series("sp_m", norm.ppf(pm) * 13.5),
    ).with_columns(
        (pl.col("sp_m") - pl.col("sp_s")).alias("mk_minus_s"),
        (pl.col("result") - pl.col("sp_s")).alias("res_minus_s"),
    )


def boot_slope(x, y, seasons, n=2000, seed=0):
    """OLS slope with a season-block bootstrap 90% CI."""
    ok = np.isfinite(x) & np.isfinite(y)
    x, y, s = x[ok], y[ok], seasons[ok]

    def slope(xx, yy):
        return np.linalg.lstsq(np.column_stack([np.ones_like(xx), xx]), yy, rcond=None)[0][1]

    u = np.unique(s)
    idx = {k: np.where(s == k)[0] for k in u}
    rng = np.random.default_rng(seed)
    bs = [
        slope(x[p], y[p])
        for p in (np.concatenate([idx[k] for k in rng.choice(u, len(u))]) for _ in range(n))
    ]
    return slope(x, y), *np.quantile(bs, [0.05, 0.95])


def gap() -> None:
    data, st = _data()
    f = _frame(_before(st, data), data).filter(pl.col("season").is_between(FROM, TO))
    s = f["season"].to_numpy()
    print(f"{f.height} games; gap per game {f['gap'].mean():.4f}")
    for c in NEW:
        x = f[c].cast(pl.Float64).to_numpy()
        a, b = (
            boot_slope(x, f["mk_minus_s"].to_numpy(), s),
            boot_slope(x, f["res_minus_s"].cast(pl.Float64).to_numpy(), s),
        )
        print(
            f"{c:26s} market-Student {a[0]:+.2f} [{a[1]:+.2f}, {a[2]:+.2f}]  result-Student {b[0]:+.2f} [{b[1]:+.2f}, {b[2]:+.2f}] pts per unit"
        )
    tot = f["gap"].sum()
    q = f["strength.net_epa_l4_gap"].abs().quantile(0.9)
    for name, m in {
        "QB difference, home minus away >= 0.10": pl.col("strength.qb_delta").abs() >= 0.10,
        "form shift (top 10%)": pl.col("strength.net_epa_l4_gap").abs() >= q,
    }.items():
        b = f.filter(m.fill_null(False))
        print(
            f"{name:44s} games {b.height:5d} ({b.height / f.height:.0%})  share of gap {b['gap'].sum() / tot:.0%}"
        )


def shadow_trials() -> None:
    data, st = _data()
    base = _before(st, data)
    trials = {
        "strength.qb_delta": "quarterback",
        "strength.net_epa_l4": "form",
        "strength.net_epa_l4_gap": "form",
        "strength.qb_form_gap": "form",
    }
    for feat, grp in trials.items():
        # every trial against the Student before M33: the new member is out of both lines
        with shadow.registry(
            {grp: [Member(feat, 1, feat, "index", feat)]}, drop={feat, "strength.qb_delta"}
        ):
            alt = shadow.backtest(st, data, scored=(2005, 2026))
        r = shadow.paired(alt, base, seasons_from=FROM)
        print(
            f"{feat:26s} {grp:12s} {r['delta']:+.4f} [{r['lo']:+.4f}, {r['hi']:+.4f}] {r['seasons_better']}"
        )


GROUPS = {
    "OL": ["T", "G", "C"], "WR/TE": ["WR", "TE"], "pass rush": ["DE", "OLB"],
    "secondary": ["CB", "NB", "S"], "RB": ["RB"], "interior D / LB": ["DT", "LB"],
}  # fmt: skip


def injuries() -> None:
    """Value lost (ADR 0027) per position group: the depth chart limited to the group's positions."""
    data, st = _data()
    f = _frame(_before(st, data), data).filter(pl.col("season").is_between(FROM, TO))
    games = store.games_frame(P).filter(pl.col("season") >= 2013)
    inj, depth, plays = availability.load_inputs(P)
    pv, rates = availability.load_value_inputs(P)
    pos = (
        pl.coalesce(pl.col("pos_abb"), pl.col("position"), pl.lit(""))
        .str.to_uppercase()
        .replace_strict(availability.POS_MAP, default=None)
    )
    g = store.games_frame(P).select("game_id", "home_team", "away_team")
    s = f["season"].to_numpy()
    for name, ps in GROUPS.items():
        v = availability.compute(
            games, inj, depth.filter(pos.is_in(ps)), plays, datetime.now(UTC), pv, rates
        )
        v = v.filter(pl.col("feature") == "availability.value_lost")
        h = v.select("game_id", pl.col("team").alias("home_team"), pl.col("value").alias("_h"))
        a = v.select("game_id", pl.col("team").alias("away_team"), pl.col("value").alias("_a"))
        d = g.join(h, on=["game_id", "home_team"], how="left").join(
            a, on=["game_id", "away_team"], how="left"
        )
        x = f.join(
            d.select("game_id", (pl.col("_h") - pl.col("_a")).alias("d")), on="game_id", how="left"
        )
        xd = x["d"].to_numpy()
        m, r = (
            boot_slope(xd, x["mk_minus_s"].to_numpy(), s),
            boot_slope(xd, x["res_minus_s"].cast(pl.Float64).to_numpy(), s),
        )
        print(
            f"{name:16s} market-Student {m[0]:+.2f} [{m[1]:+.2f}, {m[2]:+.2f}]  result-Student {r[0]:+.2f} [{r[1]:+.2f}, {r[2]:+.2f}] pts per pt lost"
        )


if __name__ == "__main__":
    {"gap": gap, "shadow": shadow_trials, "injuries": injuries}[
        sys.argv[1] if len(sys.argv) > 1 else "gap"
    ]()
