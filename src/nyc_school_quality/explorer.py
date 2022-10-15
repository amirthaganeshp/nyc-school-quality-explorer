"""Borough-level school quality and real-estate forecast aggregations."""

from __future__ import annotations

import pandas as pd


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
