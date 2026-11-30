"""Extend notebook 10's saved game vectors to the complete SteamSense catalog."""

import os
from pathlib import Path
from tempfile import NamedTemporaryFile

import numpy as np
import pandas as pd
from sentence_transformers import SentenceTransformer
from sklearn.metrics.pairwise import cosine_similarity


ROOT = Path(__file__).resolve().parent
DATA = ROOT / "data/processed"
ORIGINAL = ROOT / "models/game_recommendation/final_model"
OUTPUT = DATA / "recommendations/catalog_recommendations.npz"


def build_catalog():
    catalog = pd.read_csv(DATA / "final_selected_games.csv", usecols=["app_id", "app_name"]).set_index("app_id")
    saved = pd.read_csv(ORIGINAL / "game_metadata.csv").set_index("app_id")
    vectors = np.load(ORIGINAL / "game_embeddings.npy", allow_pickle=False)
    if not catalog.index.is_unique or not saved.index.is_unique or not saved.index.isin(catalog.index).all():
        raise ValueError("Expected unique catalog IDs containing every saved game.")
    if vectors.ndim != 2 or len(vectors) != len(saved) or not np.isfinite(vectors).all():
        raise ValueError("Invalid original game embeddings.")
    if not saved["app_name"].equals(catalog.loc[saved.index, "app_name"]):
        raise ValueError("Original game names do not match the selected catalog.")

    reviews = pd.read_csv(DATA / "final_reviews.csv", usecols=["app_id", "review_text"], keep_default_na=False)
    groups = reviews.groupby("app_id", sort=False)
    counts = groups.size().reindex(catalog.index)
    if counts.isna().any() or not np.array_equal(counts.loc[saved.index], saved["review_count"]):
        raise ValueError("Review coverage disagrees with the catalog or original embeddings.")

    embeddings = np.empty((len(catalog), vectors.shape[1]), dtype=vectors.dtype)
    embeddings[catalog.index.get_indexer(saved.index)] = vectors
    missing = catalog.index[~catalog.index.isin(saved.index)]
    if len(missing):
        encoder = SentenceTransformer("sentence-transformers/all-MiniLM-L6-v2", local_files_only=True)
        print(f"Encoding {len(missing)} games on {encoder.device}.", flush=True)
        for number, app_id in enumerate(missing, 1):
            texts = groups.get_group(app_id)["review_text"].tolist()
            review_vectors = encoder.encode(texts, batch_size=32, normalize_embeddings=True,
                                           convert_to_numpy=True, show_progress_bar=False)
            mean = review_vectors.mean(axis=0)
            norm = np.linalg.norm(mean)
            if not np.isfinite(norm) or norm <= 0:
                raise ValueError(f"Invalid embedding for Steam App ID {app_id}.")
            embeddings[catalog.index.get_loc(app_id)] = mean / norm
            if number % 10 == 0 or number == len(missing):
                print(f"Encoded {number}/{len(missing)} games.", flush=True)

    similarity = cosine_similarity(embeddings)
    # Publish metadata and matrix together so Flask always sees a matching row order.
    OUTPUT.parent.mkdir(parents=True, exist_ok=True)
    with NamedTemporaryFile(dir=OUTPUT.parent, suffix=".npz", delete=False) as file:
        temporary = Path(file.name)
    try:
        np.savez_compressed(temporary, app_id=catalog.index.to_numpy(dtype=np.int64),
                            app_name=catalog["app_name"].to_numpy(dtype=str),
                            review_count=counts.to_numpy(dtype=np.int64),
                            embeddings=embeddings, similarity=similarity)
        os.replace(temporary, OUTPUT)
    finally:
        temporary.unlink(missing_ok=True)
    print(f"Saved {len(catalog)} games and their cosine scores to {OUTPUT}.")


if __name__ == "__main__":
    build_catalog()
