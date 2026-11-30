from pathlib import Path
from threading import Lock

import torch
from transformers import AutoModelForSequenceClassification, AutoTokenizer


MODEL_PATH = Path(__file__).resolve().parents[2] / "models/distilroberta_sentiment/final_model"
MAX_LENGTH = 256
DEVICE = torch.device("cuda" if torch.cuda.is_available() else "cpu")
_model_lock = Lock()
_artifacts = None


def _load_artifacts():
    global _artifacts
    with _model_lock:
        if _artifacts is None:
            tokenizer = AutoTokenizer.from_pretrained(MODEL_PATH, local_files_only=True)
            model = AutoModelForSequenceClassification.from_pretrained(MODEL_PATH, local_files_only=True)
            _artifacts = tokenizer, model.to(DEVICE).eval()
        return _artifacts


def _predict(texts):
    tokenizer, model = _load_artifacts()
    inputs = tokenizer(
        [text.strip() for text in texts], padding=True, truncation=True,
        max_length=MAX_LENGTH, return_tensors="pt",
    ).to(DEVICE)
    with torch.inference_mode():
        probabilities = model(**inputs).logits.softmax(dim=-1)
    return model.config.id2label, probabilities


def analyze_sentiment(review_text):
    if not isinstance(review_text, str) or not review_text.strip():
        raise ValueError("Please provide a valid game review.")
    labels, probabilities = _predict([review_text])
    scores = probabilities[0].tolist()
    sentiment = labels[int(probabilities[0].argmax().item())]
    confidence_scores = {labels[i]: round(score * 100, 2) for i, score in enumerate(scores)}
    return {
        "sentiment": sentiment,
        "confidence": confidence_scores[sentiment],
        "probabilities": confidence_scores,
    }


def review_sentiments(texts):
    # Batch by length, then restore dataset order for joining predictions to review text.
    ordered = sorted(range(len(texts)), key=lambda index: len(texts[index]))
    sentiments = [None] * len(texts)
    for start in range(0, len(ordered), 8):
        indices = ordered[start:start + 8]
        labels, probabilities = _predict([texts[i] for i in indices])
        for index, prediction in zip(indices, probabilities.argmax(dim=-1).tolist(), strict=True):
            sentiments[index] = labels[prediction]
    return sentiments
