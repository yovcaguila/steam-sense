"""Build missing game collections using the final pipeline in notebook 09."""

import csv
import hashlib
import os
from pathlib import Path
import re
import tempfile

from filelock import FileLock
import numpy as np
import pandas as pd
from sentence_transformers import SentenceTransformer
from sklearn.cluster import KMeans
from sklearn.metrics.pairwise import cosine_similarity
from threadpoolctl import threadpool_limits


DATA = Path(__file__).resolve().parent / "data/processed"
SUMMARIES = DATA / "summarization"
OUTPUT = SUMMARIES / "representative_reviews.csv"
ENCODER = "sentence-transformers/all-MiniLM-L6-v2"
FIELDS = ("app_id", "app_name", "sentiment", "cluster", "summary_sentence")


def review_sentences(reviews):
    sentences = []
    for review in reviews:
        for fragment in re.split(r"(?<=[.!?])\s+", review.strip()):
            sentence = fragment.strip()
            if (len(sentence.split()) >= 3 and sentence.count("(") <= sentence.count(")")
                    and sentence.count("[") <= sentence.count("]")):
                sentences.append(sentence)
    return sentences


def cluster_count(size):
    if size <= 5:
        return 1
    if size <= 20:
        return 2
    if size <= 100:
        return 3
    return 5


def information_score(sentence):
    words = len(sentence.split())
    if words < 5:
        return 0.2
    if words <= 12:
        return 0.6
    if words <= 25:
        return 1.0
    return 0.8


def distinct(embeddings, index, previous, threshold):
    return not previous or cosine_similarity(embeddings[index:index + 1], embeddings[previous]).max() < threshold


def select_excerpts(sentences, embeddings):
    model = KMeans(n_clusters=cluster_count(len(sentences)), random_state=42, n_init=10)
    labels = model.fit_predict(embeddings)
    information = np.array([information_score(sentence) for sentence in sentences])
    candidates = []
    chosen_indices = []
    for cluster, center in enumerate(model.cluster_centers_):
        indices = np.flatnonzero(labels == cluster)
        if not len(indices):
            continue
        similarity = cosine_similarity(embeddings[indices], center.reshape(1, -1)).ravel()
        scores = 0.70 * similarity + 0.30 * information[indices]
        for rank in np.argsort(-scores, kind="stable"):
            index = indices[rank]
            if distinct(embeddings, index, chosen_indices, 0.85):
                candidates.append((scores[rank], cluster, index))
                chosen_indices.append(index)
                break

    # The notebook applies a second, stricter redundancy filter after ranking cluster winners.
    final_indices = []
    for _, cluster, index in sorted(candidates, key=lambda candidate: candidate[0], reverse=True):
        if information[index] >= 0.6 and distinct(embeddings, index, final_indices, 0.75):
            final_indices.append(index)
            yield cluster, sentences[index]
            if len(final_indices) == 5:
                break


def generate_game(encoder, app_id, name, reviews):
    rows = []
    for score, sentiment in ((1, "positive"), (-1, "negative")):
        sentences = review_sentences(reviews.loc[reviews["review_score"] == score, "review_text"])
        if not sentences:
            continue
        embeddings = encoder.encode(sentences, batch_size=32, normalize_embeddings=True,
                                    convert_to_numpy=True, show_progress_bar=False)
        # Small per-game K-Means jobs can spend more time scheduling BLAS threads than clustering.
        with threadpool_limits(limits=1):
            for cluster, sentence in select_excerpts(sentences, embeddings):
                rows.append(dict(app_id=app_id, app_name=name, sentiment=sentiment,
                                 cluster=cluster, summary_sentence=sentence))
    return rows


def save_checkpoint(rows):
    descriptor, filename = tempfile.mkstemp(dir=SUMMARIES, prefix=".representative-")
    path = Path(filename)
    try:
        with os.fdopen(descriptor, "w", encoding="utf-8", newline="") as checkpoint:
            writer = csv.DictWriter(checkpoint, fieldnames=FIELDS)
            writer.writeheader()
            writer.writerows(rows)
            checkpoint.flush()
            os.fsync(checkpoint.fileno())
        os.replace(path, OUTPUT)
    finally:
        path.unlink(missing_ok=True)


def build_collections():
    catalog = pd.read_csv(DATA / "final_selected_games.csv").set_index("app_id")
    if not catalog.index.is_unique:
        raise ValueError("Game IDs must be unique in the selected catalog.")
    existing = set()
    for filename in ("portal_summarization_results.csv", "human_evaluation_template.csv"):
        existing.update(pd.read_csv(SUMMARIES / filename, usecols=["app_id"])["app_id"])
    rows = []
    if OUTPUT.exists():
        with OUTPUT.open(encoding="utf-8", newline="") as file:
            reader = csv.DictReader(file)
            if tuple(reader.fieldnames or ()) != FIELDS:
                raise ValueError(f"Unexpected columns in {OUTPUT}")
            rows = list(reader)
        existing.update(int(row["app_id"]) for row in rows)
    pending = catalog.loc[~catalog.index.isin(existing)]
    if pending.empty:
        print(f"All {len(catalog)} catalog games already have collections.")
        return

    reviews = pd.read_csv(DATA / "final_reviews.csv", keep_default_na=False,
                          usecols=["app_id", "review_text", "review_score"])
    if not reviews["review_score"].isin([1, -1]).all():
        raise ValueError("Unexpected Steam review score.")
    grouped = reviews.groupby("app_id", sort=False)
    encoder = SentenceTransformer(ENCODER, local_files_only=True)
    print(f"Generating {len(pending)} collections on {encoder.device}.", flush=True)
    for number, (app_id, game) in enumerate(pending.iterrows(), 1):
        excerpts = generate_game(encoder, app_id, game["app_name"], grouped.get_group(app_id))
        if not excerpts:
            raise ValueError(f"No eligible representative sentences for Steam App ID {app_id}.")
        rows.extend(excerpts)
        save_checkpoint(rows)
        print(f"{number}/{len(pending)} saved: {app_id} ({len(excerpts)} excerpts)", flush=True)


if __name__ == "__main__":
    # Keep simultaneous launches from overwriting another process's completed work.
    key = hashlib.sha256(os.fsencode(OUTPUT)).hexdigest()[:16]
    with FileLock(Path(tempfile.gettempdir()) / f"steamsense-excerpts-{key}.lock"):
        build_collections()
