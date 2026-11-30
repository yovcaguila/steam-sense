# SteamSense — Agent Instructions

## 1. Project Overview

SteamSense is a web-based game review analysis and recommendation system powered by deep learning and natural language processing.

Its primary purpose is to help users evaluate Steam games through actual player reviews rather than manually reading hundreds of comments or relying only on overall ratings.

The system analyzes Steam reviews to provide:
- Overall sentiment analysis.
- Aspect-based sentiment analysis.
- Representative review extraction and summarization.
- Similar-game recommendations.

The application must use the project's actual datasets, trained models, and generated outputs. Do not fabricate analysis results.

## 2. Main Technology Stack

### Backend
- Python
- Flask
- Pandas
- PyTorch
- Hugging Face Transformers

### Frontend
- HTML
- CSS
- JavaScript
- Chart.js, if needed for data visualization

### Machine Learning
- DistilRoBERTa for overall sentiment classification.
- RoBERTa for aspect-based sentiment classification.
- MiniLM embeddings and K-Means for representative review extraction.
- Game embeddings and similarity matrix for game recommendations.

Do not introduce a new frontend framework or replace Flask unless explicitly requested.

## 3. Existing Project Structure

Follow the existing structure. Do not reorganize the project unnecessarily.

```text
steamsense/
├── app/
│   ├── __init__.py
│   ├── routes/
│   │   ├── __init__.py
│   │   └── main.py
│   ├── services/
│   │   ├── __init__.py
│   │   ├── game_service.py
│   │   ├── review_service.py
│   │   ├── sentiment_service.py
│   │   └── game_analysis_service.py
│   ├── templates/
│   │   └── index.html
│   └── static/
│       ├── css/
│       │   └── style.css
│       └── js/
│           └── script.js
├── data/
│   ├── raw/
│   └── processed/
├── models/
├── notebooks/
├── config.py
├── app.py
├── requirements.txt
└── AGENTS.md
```

If additional files are necessary, place them in the appropriate existing directory.

## 4. Dataset Information

The project uses prepared datasets:

### Game Catalog
`data/processed/final_selected_games.csv`

- Contains 500 selected Steam games.
- Important columns: `app_id`, `app_name`, `informative_reviews`.

### Reviews Dataset
`data/processed/final_reviews.csv`

- Contains approximately 299,031 actual reviews.
- Contains reviews from the selected 500 games.
- Important columns: `app_id`, `app_name`, `review_text`, `review_score`.

Use these datasets as the source of game and review information.

Do not replace them with generated data, random values, mock reviews, or external sample datasets.

## 5. Existing Backend Functionality

The Flask application already supports:

- Home page rendering.
- Searching the 500-game catalog.
- Retrieving game details.
- Retrieving reviews by Steam App ID.
- Overall sentiment analysis using the trained DistilRoBERTa model.

Existing API routes include:

```text
GET /
GET /health
GET /api/games?q=<search>
GET /api/games/<app_id>
GET /api/games/<app_id>/reviews
GET /api/games/<app_id>/analysis/sentiment
```

Preserve these endpoints and their existing response structures unless a change is necessary and explicitly justified.

The sentiment model is loaded from:

`models/distilroberta_sentiment/final_model/`

The application currently performs actual model inference and returns positive and negative review counts and percentages.

## 6. Machine Learning Integration Rules

The following model directories are important:

```text
models/
├── distilroberta_sentiment/
│   └── final_model/
├── roberta_aspect/
│   └── weighted_model/
├── game_recommendation/
│   └── final_model/
└── tfidf/
```

Other model and evaluation directories may also exist. Inspect the actual repository before assuming a file or model is available.

Important rules:

1. Never retrain a model unless explicitly requested.
2. Never modify or overwrite trained model weights.
3. Never delete model files or datasets.
4. Do not guess model labels, preprocessing steps, confidence thresholds, or inference parameters.
5. Inspect the relevant notebook, model configuration, and saved artifacts before integrating a model.
6. Load trained models from their existing directories.
7. Avoid loading the same model repeatedly for every request. Reuse loaded model instances where practical.
8. Handle missing models and inference errors gracefully.
9. Do not present fabricated predictions as actual model outputs.

If a feature has not yet been integrated into the backend, clearly distinguish its UI design from its actual functionality.

## 7. Frontend and Dashboard Guidelines

The dashboard is a major part of SteamSense. Prioritize a polished, modern, consistent, and responsive user experience.

Design goals:

- Modern analytics dashboard.
- Clean and professional appearance.
- Dark interface suitable for a gaming analytics platform.
- Clear visual hierarchy.
- Consistent typography, spacing, colors, cards, and charts.
- Responsive layout for desktop, tablet, and mobile.
- Easy navigation and understandable information presentation.

The interface should make it easy for users to search for a game, analyze its reviews, understand its strengths and weaknesses, and discover similar games.

Use reusable CSS classes and organized JavaScript functions.

Avoid:
- Excessive animations.
- Cluttered layouts.
- Inconsistent card styles.
- Unnecessary gradients and decorative elements.
- Hardcoded analysis values.
- Fake charts and fabricated statistics.
- Buttons that do not perform their advertised actions.

Use loading, empty, and error states where appropriate.

## 8. Dashboard Feature Structure

The overall dashboard should support the following sections as the backend capabilities become available:

### A. Overview
- Project introduction.
- Game search.
- Selected game information.
- Overall review statistics.
- Positive and negative sentiment distribution.

### B. Game Analysis
- Selected game details.
- Total analyzed reviews.
- Overall sentiment percentages.
- Sentiment distribution visualization.
- Review analysis results.

### C. Aspect-Based Analysis
Analyze these six aspects:

- GAMEPLAY
- GRAPHICS
- STORY
- PERFORMANCE
- MULTIPLAYER
- PRICE

Display aspect-level sentiment results using appropriate charts and visual indicators.

Only show actual model-generated results.

### D. Representative Reviews
- Display representative player reviews.
- Show the review text and relevant sentiment or cluster information when available.
- Preserve the source review text.
- Do not generate fake player comments.

### E. Similar Games
- Display recommendations based on the existing game recommendation artifacts.
- Use actual similarity results.
- Clearly distinguish recommendations from the selected game.

### F. Navigation
Provide clear navigation between the dashboard's major sections.

Do not build disconnected pages or decorative sections that have no purpose.

## 9. Coding Standards

- Use readable and maintainable code.
- Keep Flask routes separate from service logic.
- Keep frontend JavaScript separate from HTML.
- Keep CSS organized and reusable.
- Use meaningful variable and function names.
- Avoid unnecessary dependencies.
- Handle exceptions properly.
- Validate API inputs.
- Avoid duplicate code.
- Add comments only when they clarify non-obvious logic.

Do not place machine learning inference code directly inside Flask route functions.

## 10. Important Development Workflow

Before making changes:

1. Inspect the existing project structure.
2. Read the relevant Python, HTML, CSS, and JavaScript files.
3. Understand the current implementation.
4. Identify which features already work.
5. Plan the smallest set of changes needed.

After making changes:

1. Explain which files were modified.
2. Explain what was implemented.
3. Run appropriate checks or tests.
4. Identify any remaining limitations.
5. Provide the exact commands needed to run or verify the application.

Do not claim that a feature works unless it has been tested.

## 11. Strict Restrictions

Unless explicitly instructed by the user:

- Do not retrain machine learning models.
- Do not change model weights.
- Do not modify the original or processed datasets.
- Do not delete project files.
- Do not replace the Flask architecture.
- Do not remove existing working API routes.
- Do not introduce mock data to make the dashboard appear functional.
- Do not make unrelated changes.
- Do not commit or push to GitHub.

## 12. Primary Objective

Build SteamSense into a complete, polished, and functional deep-learning-based game review analysis and recommendation system.

The frontend must accurately represent the backend's actual capabilities and results.

Prioritize correctness, maintainability, usability, and visual consistency over unnecessary complexity.