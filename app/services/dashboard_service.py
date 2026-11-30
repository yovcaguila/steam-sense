from functools import lru_cache
from pathlib import Path

import numpy as np
import pandas as pd

from app.services.game_analysis_service import search_games


ROOT = Path(__file__).resolve().parents[2]
CATALOG_DIR = ROOT / "models/game_recommendation/final_model"
FULL_CATALOG = ROOT / "data/processed/recommendations/catalog_recommendations.npz"


@lru_cache(maxsize=1)
def _recommendation_data():
    fields = ["app_id", "app_name", "review_count"]
    if FULL_CATALOG.is_file():
        with np.load(FULL_CATALOG, allow_pickle=False) as archive:
            games = pd.DataFrame({field: archive[field] for field in fields})
            matrix = archive["similarity"]
    else:
        # The original training-split catalog is usable before the full catalog is generated.
        games = pd.read_csv(CATALOG_DIR / "game_metadata.csv", usecols=fields)
        matrix = np.load(CATALOG_DIR / "game_similarity_matrix.npy", mmap_mode="r", allow_pickle=False)
    if not games["app_id"].is_unique:
        raise ValueError("Game IDs must be unique in the recommendation catalog.")
    size = len(games)
    if matrix.shape != (size, size) or not np.isfinite(matrix).all():
        raise ValueError("Invalid catalog similarity matrix.")
    return games[fields].to_dict("records"), matrix


def game_catalog():
    catalog, _ = _recommendation_data()
    return catalog


def similar_games(app_id):
    catalog, matrix = _recommendation_data()
    index = next((i for i, game in enumerate(catalog) if game["app_id"] == app_id), None)
    if index is None:
        return None
    scores = matrix[index]
    ranked = np.argsort(-scores, kind="stable")
    matches = [i for i in ranked if i != index][:5]
    return {
        "game": catalog[index],
        "matches": [dict(catalog[i], similarity=float(scores[i])) for i in matches],
    }


@lru_cache(maxsize=1)
def dashboard_summary():
    scores = pd.read_csv(ROOT / "data/processed/final_reviews.csv", usecols=["review_score"])["review_score"]
    if not scores.isin([1, -1]).all():
        raise ValueError("Unrecognized Steam review score.")
    predictions = pd.read_csv(
        ROOT / "models/roberta_aspect/final_evaluation/test_predictions.csv",
        usecols=lambda name: name.startswith("predicted_"),
    )
    if len(predictions.columns) != 6 or not predictions.isin([0, 1]).all().all():
        raise ValueError("Invalid aspect predictions in the saved evaluation.")
    return {
        "reviews": len(scores),
        "positive": int(scores.eq(1).sum()),
        "negative": int(scores.eq(-1).sum()),
        "games": len(game_catalog()),
        "catalog_games": len(search_games("")),
        "aspect_reviews": len(predictions),
        "aspect_counts": {
            name.removeprefix("predicted_"): int(predictions[name].sum()) for name in predictions
        },
    }
