import json
from pathlib import Path

import pandas as pd
import pytest

from nyc_school_quality.cli import main
from nyc_school_quality.explorer import summarize_by_borough, summarize_housing_forecasts
from nyc_school_quality.features import (
    compute_school_duration_minutes,
    count_delimited_items,
    extract_district_code,
    merge_raw_schools_with_ratings,
    normalize_phone,
)
from nyc_school_quality.modeling import (
    benchmark_models,
    predict_unlabeled_ratings,
    split_labeled_unlabeled,
)

REPO_ROOT = Path(__file__).resolve().parent.parent
DATA_DIR = REPO_ROOT / "data"


def test_vectorized_feature_engineering_helpers():
    phones = pd.Series(["(718) 555-0199", "212-555-1234", None])
    assert normalize_phone(phones).tolist() == ["7185550199", "2125551234", ""]

    courses = pd.Series(["Spanish, French", "Calculus AB; Biology / Chemistry", "", None])
    assert count_delimited_items(courses).tolist() == [2, 3, 0, 0]

    dbns = pd.Series(["02M416", "16K498", "bad"])
    districts = extract_district_code(dbns)
    assert districts.iloc[0] == 2
    assert districts.iloc[1] == 16
    assert pd.isna(districts.iloc[2])

    dur = compute_school_duration_minutes(pd.Series(["8:00 AM"]), pd.Series(["3:15 PM"]))
    assert dur.iloc[0] == pytest.approx(435.0)


def test_merge_raw_directory_with_ratings():
    raw_schools = pd.read_csv(DATA_DIR / "2020highschool.csv")
    raw_ratings = pd.read_csv(DATA_DIR / "SchoolQualityResponse.csv")
    merged = merge_raw_schools_with_ratings(raw_schools, raw_ratings)
    labeled, unlabeled = split_labeled_unlabeled(merged, target_col="Rate")
    assert len(labeled) > 300
    assert len(unlabeled) > 20


def test_benchmark_models_and_predict_unlabeled():
    df = pd.read_csv(DATA_DIR / "school_data.csv")
    benchmarks = benchmark_models(df, n_splits=3, k_best=12, random_state=42)
    assert len(benchmarks) == 3
    best = benchmarks[0]
    assert best.rmse < 2.0
    assert 0.5 <= best.within_one_point_acc <= 1.0

    train_df = df.iloc[:350].copy()
    holdout = df.iloc[350:].drop(columns=["Rate"]).copy()
    preds = predict_unlabeled_ratings(train_df, holdout, k_best=12)
    assert len(preds) == len(holdout)
    assert preds["Rate"].between(1.0, 10.0).all()


def test_borough_and_housing_summaries_and_cli(capsys: pytest.CaptureFixture[str]):
    schools = pd.read_csv(DATA_DIR / "school_data.csv")
    prices = pd.read_csv(DATA_DIR / "pricedata.csv")

    boroughs = summarize_by_borough(schools)
    assert len(boroughs) == 5

    housing = summarize_housing_forecasts(prices, top_n=5)
    assert len(housing) == 5

    rc = main(["evaluate", "--data", str(DATA_DIR / "school_data.csv"), "--splits", "3"])
    assert rc == 0
    eval_out = json.loads(capsys.readouterr().out)
    assert len(eval_out) == 3

    out_json = REPO_ROOT / "docs" / "data" / "dashboard.json"
    if out_json.exists():
        data = json.loads(out_json.read_text(encoding="utf-8"))
        assert data["meta"]["total_schools"] == 447
        assert len(data["benchmarks"]) == 3
        assert len(data["boroughs"]) == 5
        assert len(data["district_stats"]) == 32
        assert all("Latitude" in s and "Longitude" in s for s in data["schools"])
