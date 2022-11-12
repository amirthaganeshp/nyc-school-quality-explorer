# NYC School Quality Explorer

Refactored and productionized from Georgia Tech **CSE 6242 (Data and Visual Analytics)** coursework (`School_quality_rating.ipynb` / `ClassifySchoolQuality.py`).

**Live Interactive Dashboard:** https://amirthaganeshp.github.io/nyc-school-quality-explorer/

## Key Improvements Over Original Coursework
- **Vectorized Preprocessing (`features.py`):** Replaced row-by-row `.loc` loops with vectorized regex/string transformations for phone normalization, district extraction (`dbn`), course counts, and school duration minutes.
- **Zero-Leakage ML Pipeline (`modeling.py`):** Moved `SimpleImputer`, `StandardScaler`, and `SelectKBest` inside a `scikit-learn` `Pipeline` evaluated with K-Fold cross-validation instead of transforming the full dataset before splitting.
- **Multi-Model Benchmarking & CLI (`cli.py`):** Compares `Ridge`, `RandomForestRegressor`, and `HistGradientBoostingRegressor`, predicts missing GreatSchools ratings (`Rate`), and summarizes quality & housing prices by NYC borough.

## 5-Fold Cross-Validation Results (`data/school_data.csv`, 447 NYC High Schools)

| Model | RMSE | MAE | R² | Within ±1 Point |
|---|---:|---:|---:|---:|
| `HistGradientBoostingRegressor` | 1.1198 | 0.7735 | 0.7461 | 88.37% |
| `RandomForestRegressor` | 1.1232 | 0.7549 | 0.7446 | 86.13% |
| `Ridge` | 1.3132 | 0.9661 | 0.6508 | 80.98% |

## Quickstart

```bash
uv sync
uv run ruff check .
uv run pytest -v
uv run python -m nyc_school_quality.cli evaluate --data data/school_data.csv
uv run python -m nyc_school_quality.cli borough-summary --schools data/school_data.csv --prices data/pricedata.csv
```
