"""Command-line interface for NYC school quality benchmarking and borough analytics."""

from __future__ import annotations

import argparse
import json
from collections.abc import Sequence
from dataclasses import asdict
from pathlib import Path

import pandas as pd

from nyc_school_quality.explorer import summarize_by_borough, summarize_housing_forecasts
from nyc_school_quality.modeling import benchmark_models


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(description="NYC School Quality Explorer CLI")
    sub = parser.add_subparsers(dest="command", required=True)

    eval_p = sub.add_parser("evaluate", help="Run K-Fold CV model benchmarks")
    eval_p.add_argument("--data", type=Path, required=True, help="Path to school_data.csv")
    eval_p.add_argument("--splits", type=int, default=5, help="Number of CV folds")

    sum_p = sub.add_parser("borough-summary", help="Summarize school quality and price forecasts")
    sum_p.add_argument("--schools", type=Path, required=True, help="Path to school_data.csv")
    sum_p.add_argument("--prices", type=Path, default=None, help="Optional path to pricedata.csv")
    return parser


def main(argv: Sequence[str] | None = None) -> int:
    args = build_parser().parse_args(argv)
    if args.command == "evaluate":
        df = pd.read_csv(args.data)
        results = [asdict(r) for r in benchmark_models(df, n_splits=args.splits)]
        print(json.dumps(results, indent=2))
        return 0

    if args.command == "borough-summary":
        schools_df = pd.read_csv(args.schools)
        payload: dict[str, object] = {
            "boroughs": summarize_by_borough(schools_df).to_dict(orient="records")
        }
        if args.prices is not None:
            prices_df = pd.read_csv(args.prices)
            payload["top_housing_forecasts"] = summarize_housing_forecasts(
                prices_df, top_n=5
            ).to_dict(orient="records")
        print(json.dumps(payload, indent=2))
        return 0

    return 2


if __name__ == "__main__":
    raise SystemExit(main())
