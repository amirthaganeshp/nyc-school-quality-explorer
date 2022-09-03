"""NYC High School quality prediction and exploratory analytics package."""

from nyc_school_quality.explorer import summarize_by_borough, summarize_housing_forecasts
from nyc_school_quality.features import (
    compute_school_duration_minutes,
    count_delimited_items,
    extract_district_code,
    merge_raw_schools_with_ratings,
    normalize_phone,
)
from nyc_school_quality.modeling import (
    ModelBenchmark,
    benchmark_models,
    predict_unlabeled_ratings,
    split_labeled_unlabeled,
)

__all__ = [
    "ModelBenchmark",
    "benchmark_models",
    "compute_school_duration_minutes",
    "count_delimited_items",
    "extract_district_code",
    "merge_raw_schools_with_ratings",
    "normalize_phone",
    "predict_unlabeled_ratings",
    "split_labeled_unlabeled",
    "summarize_by_borough",
    "summarize_housing_forecasts",
]
