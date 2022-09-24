"""Leak-free scikit-learn pipelines and cross-validated model benchmarks."""

from __future__ import annotations

from dataclasses import dataclass

import numpy as np
import pandas as pd
from sklearn.base import RegressorMixin, clone
from sklearn.ensemble import HistGradientBoostingRegressor, RandomForestRegressor
from sklearn.feature_selection import SelectKBest, mutual_info_regression
from sklearn.impute import SimpleImputer
from sklearn.linear_model import Ridge
from sklearn.metrics import mean_absolute_error, r2_score, root_mean_squared_error
from sklearn.model_selection import KFold
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import StandardScaler

IDENTIFIER_COLUMNS = ("dbn", "school_name", "School", "Borough", "zipcode", "school_dist_code")


@dataclass(frozen=True, slots=True)
class ModelBenchmark:
    """Cross-validated regression metrics for a candidate model."""

    model_name: str
    rmse: float
    mae: float
    r2: float
    within_one_point_acc: float


def split_labeled_unlabeled(
    df: pd.DataFrame,
    target_col: str = "Rate",
) -> tuple[pd.DataFrame, pd.DataFrame]:
    """Separate rows with known ratings from rows needing prediction."""
    rates = pd.to_numeric(df[target_col], errors="coerce")
    labeled = df[rates.notna()].copy()
    labeled[target_col] = rates[rates.notna()].astype(float)
    unlabeled = df[rates.isna()].copy()
    return labeled.reset_index(drop=True), unlabeled.reset_index(drop=True)


def select_numeric_features(df: pd.DataFrame, target_col: str = "Rate") -> pd.DataFrame:
    """Select numeric predictor columns, excluding target and ID metadata."""
    drop_cols = set(IDENTIFIER_COLUMNS) | {target_col}
    feature_cols = [
        col
        for col in df.columns
        if col not in drop_cols and pd.api.types.is_numeric_dtype(df[col])
    ]
    return df[feature_cols].copy()


def build_regression_pipeline(
    estimator: RegressorMixin,
    *,
    n_features: int,
    k_best: int = 15,
    random_state: int = 42,
) -> Pipeline:
    """Build a leak-free Pipeline with imputation, scaling, and mutual-info selection."""
    k = max(1, min(k_best, n_features))

    def _mi_scorer(x: np.ndarray, y: np.ndarray) -> np.ndarray:
        return mutual_info_regression(x, y, random_state=random_state)

    return Pipeline(
        steps=[
            ("imputer", SimpleImputer(strategy="median")),
            ("scaler", StandardScaler()),
            ("selector", SelectKBest(score_func=_mi_scorer, k=k)),
            ("model", estimator),
        ]
    )


def benchmark_models(
    df: pd.DataFrame,
    *,
    target_col: str = "Rate",
    n_splits: int = 5,
    k_best: int = 15,
    random_state: int = 42,
) -> list[ModelBenchmark]:
    """Evaluate Ridge, RandomForest, and HistGradientBoosting with K-Fold CV."""
    labeled, _ = split_labeled_unlabeled(df, target_col=target_col)
    x_df = select_numeric_features(labeled, target_col=target_col)
    y = labeled[target_col].to_numpy(dtype=float)

    candidates: dict[str, RegressorMixin] = {
        "Ridge": Ridge(alpha=1.0),
        "RandomForestRegressor": RandomForestRegressor(
            n_estimators=150,
            max_depth=10,
            random_state=random_state,
            n_jobs=-1,
        ),
        "HistGradientBoostingRegressor": HistGradientBoostingRegressor(
            max_depth=5,
            learning_rate=0.05,
            max_iter=150,
            random_state=random_state,
        ),
    }

    kf = KFold(n_splits=n_splits, shuffle=True, random_state=random_state)
    results: list[ModelBenchmark] = []

    for name, est in candidates.items():
        oof_preds = np.empty_like(y, dtype=float)
        for train_idx, val_idx in kf.split(x_df):
            pipe = build_regression_pipeline(
                clone(est),
                n_features=x_df.shape[1],
                k_best=k_best,
                random_state=random_state,
            )
            pipe.fit(x_df.iloc[train_idx], y[train_idx])
            oof_preds[val_idx] = np.clip(pipe.predict(x_df.iloc[val_idx]), 1.0, 10.0)

        within_one = float(np.mean(np.abs(np.round(oof_preds) - y) <= 1.0))
        results.append(
            ModelBenchmark(
                model_name=name,
                rmse=round(float(root_mean_squared_error(y, oof_preds)), 4),
                mae=round(float(mean_absolute_error(y, oof_preds)), 4),
                r2=round(float(r2_score(y, oof_preds)), 4),
                within_one_point_acc=round(within_one, 4),
            )
        )

    return sorted(results, key=lambda r: r.rmse)


def predict_unlabeled_ratings(
    labeled_df: pd.DataFrame,
    unlabeled_df: pd.DataFrame,
    *,
    target_col: str = "Rate",
    k_best: int = 15,
    random_state: int = 42,
) -> pd.DataFrame:
    """Fit the best RandomForest pipeline on labeled schools and score unlabeled schools."""
    x_train = select_numeric_features(labeled_df, target_col=target_col)
    y_train = labeled_df[target_col].to_numpy(dtype=float)

    pipe = build_regression_pipeline(
        RandomForestRegressor(n_estimators=150, max_depth=10, random_state=random_state),
        n_features=x_train.shape[1],
        k_best=k_best,
        random_state=random_state,
    )
    pipe.fit(x_train, y_train)

    scored = unlabeled_df.copy()
    if scored.empty:
        scored[target_col] = pd.Series(dtype=float)
        return scored

    x_pred = scored[x_train.columns]
    preds = np.clip(np.round(pipe.predict(x_pred)), 1.0, 10.0)
    scored[target_col] = preds
    return scored
