# SteamSense

SteamSense helps players explore what people say about a Steam game before deciding whether to play it. Its Flask dashboard brings together **299,031 player reviews across 500 games**. Search by title or Steam App ID, choose a game, and explore its reviews, recurring topics, and similar titles.

## What you can explore

| Dashboard view | What it shows |
| --- | --- |
| Overview | Searchable game catalog, Steam player ratings across the dataset, and topic counts from the saved evaluation set. |
| Game analysis | DistilRoBERTa classifies each review for the selected game as positive or negative. You can also paste a single review to see its prediction and confidence scores. |
| Aspect analysis | RoBERTa detects mentions of gameplay, graphics, story, performance, multiplayer, and price. Select a topic to read matching reviews and see their overall sentiment. A positive review can still criticize the price. |
| Representative reviews | Read player sentences selected using MiniLM embeddings and K-Means clustering. Each excerpt preserves the player's wording. |
| Similar games | Find up to five other titles ranked by the cosine similarity of their review-based game embeddings. |

## Run locally on Windows

If you already have a working SteamSense checkout and its `.venv`, open PowerShell in the project folder and run:

```powershell
.\.venv\Scripts\python.exe app.py
```

Open **http://127.0.0.1:5000/** in your browser. Keep the terminal open while using the dashboard. Press `Ctrl+C` to stop the server.

### Set up a fresh clone

The GitHub repository includes the app, notebooks, and annotation CSVs. **For the full dashboard, copy the prepared data and trained models from an existing SteamSense installation** into the paths listed below. The app loads these files locally.

The following PowerShell commands use Python 3.15 and the dashboard package versions from the working environment. The full research dependency list in [requirements.txt](requirements.txt) also includes notebook tools and pins a CUDA-specific PyTorch build.

```powershell
git clone https://github.com/yovcaguila/steam-sense.git
cd steam-sense
py -3.15 -m venv .venv
.\.venv\Scripts\python.exe -m pip install Flask==3.1.3 numpy==2.5.4 pandas==3.1.1 torch==2.15.0 transformers==5.24.1
```

Copy the files below relative to the folder containing `app.py`, then start the server with the command above.

| Feature | Files to restore |
| --- | --- |
| Game search and review browsing | `data/processed/final_selected_games.csv` and `data/processed/final_reviews.csv` |
| Overall sentiment | The entire `models/distilroberta_sentiment/final_model/` directory, including weights, configuration, and tokenizer |
| Aspect detection | The entire `models/roberta_aspect/weighted_model/` directory, including `aspect_thresholds.json`. Game-level aspect results also use the overall sentiment model. |
| Similar games | `data/processed/recommendations/catalog_recommendations.npz`. The app can also use `game_metadata.csv` and `game_similarity_matrix.npy` together from `models/game_recommendation/final_model/` for the smaller catalog. |
| Dashboard overview statistics | `models/roberta_aspect/final_evaluation/test_predictions.csv`, plus the catalog, reviews, and recommendation files above |
| Representative reviews | In `data/processed/summarization/`, restore `portal_summarization_results.csv` and `human_evaluation_template.csv`. Add `representative_reviews.csv` to include the additional game collections. |

### Verify the setup

With the server running, open a second PowerShell window:

```powershell
Invoke-RestMethod 'http://127.0.0.1:5000/health'
(Invoke-RestMethod 'http://127.0.0.1:5000/api/games?q=Portal').result
```

The first request should return `status` equal to `ok`. The second checks that the app can read the game catalog. To check the trained models, open **Game analysis** or **Aspect analysis** and submit a review. The first request loads the corresponding model into memory.

## Explore the project

- [Flask routes](app/routes/main.py) define the dashboard and JSON API.
- [Services](app/services/) load the datasets and models, run inference, and retrieve excerpts and recommendations.
- [Dashboard template](app/templates/index.html) and [static assets](app/static/) implement the interface in HTML, CSS, and JavaScript.
- [Research notebooks](notebooks/) cover dataset preparation, model training and evaluation, review extraction, recommendations, and explainability.
