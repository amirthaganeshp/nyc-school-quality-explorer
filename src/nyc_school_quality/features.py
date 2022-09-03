"""Vectorized preprocessing and feature engineering for NYC DOE high school data."""

from __future__ import annotations

import pandas as pd


def normalize_phone(series: pd.Series) -> pd.Series:
    """Extract digits from phone numbers for reliable table joins."""
    return series.fillna("").astype(str).str.replace(r"\D+", "", regex=True)


def count_delimited_items(series: pd.Series, sep_pattern: str = r"[,/;]") -> pd.Series:
    """Count non-empty delimited items per row (e.g. AP or language courses)."""
    cleaned = series.fillna("").astype(str).str.strip()
    counts = cleaned.str.split(sep_pattern).apply(
        lambda parts: sum(1 for item in parts if item.strip())
    )
    return counts.where(cleaned != "", 0).astype(int)


def extract_district_code(dbn_series: pd.Series) -> pd.Series:
    """Extract leading numeric district code from NYC school DBN identifiers."""
    digits = dbn_series.fillna("").astype(str).str.extract(r"^0*(\d+)", expand=False)
    return pd.to_numeric(digits, errors="coerce")


def parse_time_to_minutes(series: pd.Series, *, default_pm: bool = False) -> pd.Series:
    """Parse clock strings (e.g. '8:30 AM', '3:15 PM', '2:45') into minutes since midnight."""
    raw = series.fillna("").astype(str).str.strip()
    extracted = raw.str.extract(r"(?i)^\s*(\d{1,2})(?::(\d{2}))?\s*(am|pm)?")
    hours = pd.to_numeric(extracted[0], errors="coerce")
    mins = pd.to_numeric(extracted[1], errors="coerce").fillna(0.0)
    meridiem = extracted[2].fillna("").str.lower()

    is_pm = (meridiem == "pm") | ((meridiem == "") & default_pm)
    is_am = meridiem == "am"

    hours = hours.where(~(is_pm & (hours < 12)), hours + 12)
    hours = hours.where(~(is_am & (hours == 12)), 0)
    return (hours * 60 + mins).where(hours.notna())


def compute_school_duration_minutes(start_series: pd.Series, end_series: pd.Series) -> pd.Series:
    """Compute school day length in minutes from start and end time strings."""
    start_min = parse_time_to_minutes(start_series, default_pm=False)
    end_min = parse_time_to_minutes(end_series, default_pm=True)
    duration = end_min - start_min
    return duration.where(duration > 0)


def merge_raw_schools_with_ratings(
    schools_df: pd.DataFrame,
    ratings_df: pd.DataFrame,
    *,
    school_phone_col: str = "phone_number",
    rating_phone_col: str = "Phone",
) -> pd.DataFrame:
    """Inner-join raw NYC DOE school directory rows with GreatSchools ratings by phone."""
    left = schools_df.copy()
    right = ratings_df.copy()
    left["_join_phone"] = normalize_phone(left[school_phone_col])
    right["_join_phone"] = normalize_phone(right[rating_phone_col])

    right = right[right["_join_phone"] != ""].drop_duplicates(subset=["_join_phone"])
    merged = left.merge(right.drop(columns=[rating_phone_col], errors="ignore"), on="_join_phone")
    return merged.drop(columns=["_join_phone"])
