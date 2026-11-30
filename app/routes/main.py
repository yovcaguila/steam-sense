
from flask import Blueprint, render_template, request, jsonify
import logging

from app.services.sentiment_service import analyze_sentiment
from app.services.aspect_service import analyze_aspects
from app.services.dashboard_service import dashboard_summary, game_catalog, similar_games
from app.services.game_analysis_service import (
    analyze_game, excerpt_library, game_aspects, game_details, game_reviews, representative_reviews, search_games,
)

main_bp = Blueprint("main", __name__)


@main_bp.route("/")
def home():
    return render_template("index.html")


@main_bp.route("/api/analyze-sentiment", methods=["POST"])
def sentiment_analysis():

    data = request.get_json(silent=True)
    review = data.get("review") if isinstance(data, dict) else None

    try:
        result = analyze_sentiment(review)

        return jsonify({
            "success": True,
            "result": result
        })

    except ValueError as error:
        return jsonify({
            "success": False,
            "error": str(error)
        }), 400

    except Exception:
        logging.exception("Sentiment analysis failed")

        return jsonify({
            "success": False,
            "error": "An unexpected error occurred during analysis."
        }), 500


def dashboard_response(load, *args, missing="Game not found in the review catalog."):
    try:
        result = load(*args)
    except Exception:
        logging.exception("Dashboard operation failed: %s", load.__name__)
        return jsonify(success=False, error="This feature could not load its local project data. Please try again."), 500
    if result is None:
        return jsonify(success=False, error=missing), 404
    return jsonify(success=True, result=result)


@main_bp.get("/api/dashboard-summary")
def summary():
    return dashboard_response(dashboard_summary)


@main_bp.post("/api/analyze-aspects")
def aspect_analysis():
    data = request.get_json(silent=True)
    review = data.get("review") if isinstance(data, dict) else None
    if not isinstance(review, str) or not review.strip():
        return jsonify(success=False, error="Enter a game review."), 400
    return dashboard_response(analyze_aspects, review.strip())


@main_bp.get("/api/games")
def games():
    if "q" in request.args:
        return dashboard_response(search_games, request.args["q"].strip())
    return dashboard_response(game_catalog)


@main_bp.get("/api/games/<int:app_id>/recommendations")
def recommendations(app_id):
    return dashboard_response(similar_games, app_id, missing="This game is outside the saved similarity matrix.")


@main_bp.get("/api/games/<int:app_id>")
def game(app_id):
    return dashboard_response(game_details, app_id)


@main_bp.get("/api/games/<int:app_id>/reviews")
def reviews(app_id):
    return dashboard_response(game_reviews, app_id)


@main_bp.get("/api/games/<int:app_id>/analysis/sentiment")
def analysis(app_id):
    return dashboard_response(analyze_game, app_id)


@main_bp.get("/api/games/<int:app_id>/analysis/aspects")
def game_aspect_analysis(app_id):
    return dashboard_response(game_aspects, app_id)


@main_bp.get("/api/games/<int:app_id>/representative-reviews")
def excerpts(app_id):
    return dashboard_response(representative_reviews, app_id)


@main_bp.get("/api/representative-games")
def representative_games():
    return dashboard_response(excerpt_library)


@main_bp.get("/health")
def health():
    return jsonify(status="ok")
