"""Borough-level school quality and real-estate forecast aggregations."""

from __future__ import annotations

from dataclasses import asdict

import pandas as pd

from nyc_school_quality.modeling import benchmark_models


def summarize_by_borough(schools_df: pd.DataFrame) -> pd.DataFrame:
    """Aggregate school counts, ratings, and graduation rates by NYC borough."""
    df = schools_df.copy()
    df["Rate"] = pd.to_numeric(df["Rate"], errors="coerce")
    df["grad_rate"] = pd.to_numeric(df["grad_rate"], errors="coerce")

    summary = (
        df.groupby("Borough", as_index=False)
        .agg(
            school_count=("dbn", "count"),
            mean_rate=("Rate", "mean"),
            median_rate=("Rate", "median"),
            mean_grad_rate=("grad_rate", "mean"),
        )
        .sort_values("mean_rate", ascending=False)
        .reset_index(drop=True)
    )
    summary["mean_rate"] = summary["mean_rate"].round(2)
    summary["mean_grad_rate"] = summary["mean_grad_rate"].round(3)
    return summary


def summarize_housing_forecasts(prices_df: pd.DataFrame, *, top_n: int = 10) -> pd.DataFrame:
    """Rank NYC regions by projected 5-year home price growth percentage."""
    df = prices_df.copy()
    df.columns = [str(c).strip() for c in df.columns]
    current = pd.to_numeric(df["Current Home Price"], errors="coerce")
    year5 = pd.to_numeric(df["5 Year Forecast"], errors="coerce")

    df["current_price"] = current
    df["year5_forecast"] = year5
    df["five_year_growth_pct"] = ((year5 - current) / current * 100.0).round(2)
    return (
        df[["Region", "current_price", "year5_forecast", "five_year_growth_pct"]]
        .dropna()
        .sort_values("five_year_growth_pct", ascending=False)
        .head(top_n)
        .reset_index(drop=True)
    )


def build_dashboard_payload(
    schools_df: pd.DataFrame,
    prices_df: pd.DataFrame,
    *,
    raw_schools_df: pd.DataFrame | None = None,
    n_splits: int = 5,
) -> dict[str, object]:
    """Build JSON-serializable payload for the static GitHub Pages dashboard."""
    benchmarks = [asdict(b) for b in benchmark_models(schools_df, n_splits=n_splits)]
    boroughs = summarize_by_borough(schools_df).to_dict(orient="records")
    housing = summarize_housing_forecasts(prices_df, top_n=12).to_dict(orient="records")

    enriched = schools_df.copy()
    if raw_schools_df is not None and {"dbn", "Latitude", "Longitude"}.issubset(
        raw_schools_df.columns
    ):
        geo = raw_schools_df[["dbn", "Latitude", "Longitude"]].drop_duplicates(subset=["dbn"])
        enriched = enriched.merge(geo, on="dbn", how="left")

    school_cols = [
        "school_dist_code",
        "dbn",
        "school_name",
        "Borough",
        "zipcode",
        "Latitude",
        "Longitude",
        "Rate",
        "grad_rate",
        "attendance_rate",
        "satisfaction_rate",
        "total_students",
        "#_AP_cours",
        "#_Lan_cours",
    ]
    available = [c for c in school_cols if c in enriched.columns]
    clean_schools = enriched[available].copy()
    for num_col in ("Rate", "grad_rate", "attendance_rate", "satisfaction_rate"):
        if num_col in clean_schools.columns:
            clean_schools[num_col] = pd.to_numeric(clean_schools[num_col], errors="coerce").round(3)
    for geo_col in ("Latitude", "Longitude"):
        if geo_col in clean_schools.columns:
            clean_schools[geo_col] = pd.to_numeric(clean_schools[geo_col], errors="coerce").round(6)
    for int_col in ("school_dist_code", "total_students", "#_AP_cours", "#_Lan_cours", "zipcode"):
        if int_col in clean_schools.columns:
            clean_schools[int_col] = (
                pd.to_numeric(clean_schools[int_col], errors="coerce").fillna(0).astype(int)
            )
    clean_schools = clean_schools.sort_values(
        by=["Rate", "grad_rate", "school_name"], ascending=[False, False, True]
    )

    district_stats: dict[str, dict[str, object]] = {}
    if "school_dist_code" in clean_schools.columns:
        dist_grp = clean_schools.groupby("school_dist_code", as_index=False).agg(
            school_count=("dbn", "count"),
            mean_rate=("Rate", "mean"),
            mean_grad_rate=("grad_rate", "mean"),
        )
        for row in dist_grp.to_dict(orient="records"):
            district_stats[str(int(row["school_dist_code"]))] = {
                "school_count": int(row["school_count"]),
                "mean_rate": round(float(row["mean_rate"]), 2),
                "mean_grad_rate": round(float(row["mean_grad_rate"]), 3),
            }

    prices_clean = prices_df.copy()
    prices_clean.columns = [str(c).strip() for c in prices_clean.columns]
    neighborhood_prices: dict[str, dict[str, float]] = {}
    col_map = {
        "y0": "Current Home Price",
        "y1": "1 Year Forecast",
        "y2": "2 Year Forecast",
        "y3": "3 Year Forecast",
        "y4": "4 Year Forecast",
        "y5": "5 Year Forecast",
    }
    for _, prow in prices_clean.iterrows():
        region = str(prow.get("Region", "")).strip()
        if not region:
            continue
        entry: dict[str, float] = {}
        for key, col_name in col_map.items():
            val = pd.to_numeric(prow.get(col_name), errors="coerce")
            if pd.notna(val):
                entry[key] = round(float(val), 0)
        if entry:
            neighborhood_prices[region] = entry

    return {
        "meta": {
            "total_schools": int(len(clean_schools)),
            "borough_count": int(len(boroughs)),
            "cv_folds": int(n_splits),
        },
        "benchmarks": benchmarks,
        "boroughs": boroughs,
        "housing_forecasts": housing,
        "district_stats": district_stats,
        "neighborhood_prices": neighborhood_prices,
        "schools": clean_schools.to_dict(orient="records"),
    }
