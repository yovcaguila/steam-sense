from collections import Counter
from functools import lru_cache
from pathlib import Path
from threading import Lock

import pandas as pd

from app.services.aspect_service import aspect_review_indices
from app.services.sentiment_service import review_sentiments


DATA = Path(__file__).resolve().parents[2] / "data/processed"
_inference_lock = Lock()


@lru_cache(maxsize=1)
def _catalog():
    games = pd.read_csv(DATA / "final_selected_games.csv").set_index("app_id", verify_integrity=True)
    return games.sort_values("app_name", key=lambda names: names.str.casefold())


def search_games(query):
    catalog = _catalog()
    if query:
        catalog = catalog[catalog["app_name"].str.contains(query, case=False, regex=False)
                          | (catalog.index.astype(str) == query)]
    return catalog.reset_index().to_dict("records")


@lru_cache(maxsize=1)
def _reviews():
    return pd.read_csv(DATA / "final_reviews.csv", keep_default_na=False).set_index("app_id").sort_index(kind="stable")


def _game_rows(app_id):
    reviews = _reviews()
    return reviews.loc[app_id:app_id]


def game_details(app_id):
    catalog = _catalog()
    if app_id not in catalog.index:
        return None
    return dict(catalog.loc[app_id].to_dict(), app_id=app_id, review_count=len(_game_rows(app_id)))


def game_reviews(app_id):
    if app_id not in _catalog().index:
        return None
    return _game_rows(app_id).reset_index().to_dict("records")


@lru_cache(maxsize=512)
def _review_sentiments(app_id):
    return review_sentiments(_game_rows(app_id)["review_text"].tolist())


@lru_cache(maxsize=512)
def _analyze_game(app_id):
    game = game_details(app_id)
    if game is None:
        return None
    counts = Counter(_review_sentiments(app_id))
    total = sum(counts.values())
    return {
        "game": game, "app_id": app_id, "app_name": game["app_name"], "total_reviews": total,
        "positive_count": counts["POSITIVE"], "negative_count": counts["NEGATIVE"],
        "positive_percentage": round(100 * counts["POSITIVE"] / total, 2) if total else None,
        "negative_percentage": round(100 * counts["NEGATIVE"] / total, 2) if total else None,
    }


def analyze_game(app_id):
    # Serialize large inference jobs and reuse a completed result for repeated requests.
    with _inference_lock:
        return _analyze_game(app_id)


@lru_cache(maxsize=16)
def _game_aspects(app_id):
    if app_id not in _catalog().index:
        return None
    texts = _game_rows(app_id)["review_text"].tolist()
    sentiments = _review_sentiments(app_id)
    aspects = []
    for label, indices in aspect_review_indices(texts).items():
        counts = Counter(sentiments[index] for index in indices)
        aspects.append({
            "label": label, "review_indices": indices,
            "positive_count": counts["POSITIVE"], "negative_count": counts["NEGATIVE"],
        })
    return {
        "app_id": app_id, "total_reviews": len(texts), "aspects": aspects,
        "reviews": [{"text": text, "overall_sentiment": sentiment}
                    for text, sentiment in zip(texts, sentiments, strict=True)],
    }


def game_aspects(app_id):
    with _inference_lock:
        return _game_aspects(app_id)


@lru_cache(maxsize=1)
def _load_excerpts(generated_version):
    directory = DATA / "summarization"
    portal = pd.read_csv(directory / "portal_summarization_results.csv", keep_default_na=False)
    evaluated = pd.read_csv(directory / "human_evaluation_template.csv", keep_default_na=False)
    # Use one extraction per game. The Portal export includes its original cluster IDs.
    other_games = evaluated[~evaluated["app_id"].isin(portal["app_id"])]
    excerpts = {}
    frames = [portal, other_games]
    if generated_version is not None:
        generated = pd.read_csv(directory / "representative_reviews.csv", keep_default_na=False)
        original_ids = set(portal["app_id"]) | set(other_games["app_id"])
        frames.append(generated[~generated["app_id"].isin(original_ids)])
    for frame in frames:
        for row in frame.itertuples(index=False):
            excerpts.setdefault(row.app_id, []).append({
                "text": row.summary_sentence, "sentiment": row.sentiment,
                "cluster": getattr(row, "cluster", None),
            })
    return excerpts


def _excerpts():
    # Each completed game is published by atomic replacement of the generated CSV.
    try:
        stat = (DATA / "summarization/representative_reviews.csv").stat()
    except FileNotFoundError:
        return _load_excerpts(None)
    return _load_excerpts((stat.st_mtime_ns, stat.st_size))


def representative_reviews(app_id):
    if app_id not in _catalog().index:
        return None
    return _excerpts().get(app_id, [])


def excerpt_library():
    catalog = _catalog()
    return [{"app_id": app_id, "app_name": catalog.at[app_id, "app_name"], "count": len(rows)}
            for app_id, rows in _excerpts().items() if app_id in catalog.index]
