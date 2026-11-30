import json
from pathlib import Path
from threading import Lock

import torch
from transformers import AutoModelForSequenceClassification, AutoTokenizer


MODEL_DIR = Path(__file__).resolve().parents[2] / "models/roberta_aspect/weighted_model"
_model_lock = Lock()
_artifacts = None


def _load_artifacts():
    global _artifacts
    with _model_lock:
        if _artifacts is None:
            tokenizer = AutoTokenizer.from_pretrained(MODEL_DIR, local_files_only=True)
            model = AutoModelForSequenceClassification.from_pretrained(MODEL_DIR, local_files_only=True)
            device = torch.device("cuda" if torch.cuda.is_available() else "cpu")
            model.to(device).eval()
            thresholds = json.loads((MODEL_DIR / "aspect_thresholds.json").read_text(encoding="utf-8"))
            _artifacts = tokenizer, model, thresholds
        return _artifacts


def _predict_batch(reviews):
    tokenizer, model, thresholds = _load_artifacts()
    inputs = tokenizer(reviews, truncation=True, padding="max_length", max_length=256, return_tensors="pt")
    with torch.inference_mode():
        scores = model(**inputs.to(model.device)).logits.sigmoid().tolist()

    for probabilities in scores:
        aspects = []
        for index, probability in enumerate(probabilities):
            label = model.config.id2label[index]
            threshold = thresholds[label.lower()]
            aspects.append({
                "label": label, "probability": probability,
                "threshold": threshold, "detected": probability >= threshold,
            })
        yield aspects


def analyze_aspects(review):
    return next(_predict_batch([review]))


def aspect_review_indices(texts):
    _, model, _ = _load_artifacts()
    matches = {label: [] for label in model.config.id2label.values()}
    for start in range(0, len(texts), 8):
        for index, aspects in enumerate(_predict_batch(texts[start:start + 8]), start):
            for aspect in aspects:
                if aspect["detected"]:
                    matches[aspect["label"]].append(index)
    return matches
