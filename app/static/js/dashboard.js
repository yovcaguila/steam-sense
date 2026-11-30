(() => {
  "use strict";

  const pages = [...document.querySelectorAll("[data-page]")];
  const navigation = [...document.querySelectorAll(".nav-link[data-page-link]")];
  const sidebar = document.getElementById("sidebar");
  const menuButton = document.getElementById("menuToggle");
  const mobile = window.matchMedia("(max-width: 760px)");

  menuButton.setAttribute("aria-controls", sidebar.id);
  function setMenu(open) {
    document.body.classList.toggle("menu-open", open);
    menuButton.setAttribute("aria-expanded", String(open));
    menuButton.setAttribute("aria-label", open ? "Close navigation" : "Open navigation");
  }

  function showPage(moveFocus) {
    const route = location.hash.slice(1);
    const page = pages.find(item => item.dataset.page === (route === "review-analysis" ? "game-analysis" : route)) || pages[0];
    if (route === "review-analysis") document.getElementById("individualReview").open = true;
    for (const item of pages) {
      item.hidden = item !== page;
      item.classList.toggle("active", item === page);
    }
    for (const link of navigation) {
      const selected = link.dataset.pageLink === page.dataset.page;
      link.classList.toggle("active", selected);
      if (selected) {
        link.setAttribute("aria-current", "page");
      } else {
        link.removeAttribute("aria-current");
      }
    }
    const title = navigation.find(link => link.dataset.pageLink === page.dataset.page)
      .querySelector("span:nth-child(2)").textContent;
    document.getElementById("breadcrumbCurrent").textContent = title;
    document.title = title + " · SteamSense";
    if (page.dataset.page === "overview") loadSummary();
    if (page.dataset.page === "reviews" || page.dataset.page === "recommendations") loadRelated(page.dataset.page);
    setMenu(false);
    if (moveFocus) {
      const heading = page.querySelector("h1");
      heading.tabIndex = -1;
      heading.focus({ preventScroll: true });
      window.scrollTo(0, 0);
    }
  }

  menuButton.addEventListener("click", () => {
    const open = menuButton.getAttribute("aria-expanded") !== "true";
    setMenu(open);
    if (open) sidebar.querySelector('[aria-current="page"]').focus();
  });
  function dismissMenu() {
    setMenu(false);
    menuButton.focus();
  }
  document.getElementById("mobileScrim").addEventListener("click", dismissMenu);
  document.addEventListener("keydown", event => {
    if (event.key === "Escape" && document.body.classList.contains("menu-open")) dismissMenu();
  });
  document.addEventListener("focusin", event => {
    if (!sidebar.contains(event.target) && event.target !== menuButton) setMenu(false);
  });
  sidebar.addEventListener("click", event => {
    const link = event.target.closest("a[data-page-link]");
    if (link && link.hash === location.hash && mobile.matches) showPage(true);
  });
  mobile.addEventListener("change", () => setMenu(false));
  window.addEventListener("hashchange", () => showPage(true));

  const form = document.getElementById("analysisForm");
  const input = document.getElementById("reviewInput");
  const count = document.getElementById("charCount");
  const button = document.getElementById("analyzeButton");
  const buttonLabel = button.querySelector(".button-label");
  const idleLabel = buttonLabel.textContent;
  const notice = document.getElementById("analysisNotice");
  const result = document.getElementById("resultContent");
  const placeholder = document.querySelector(".result-placeholder");
  let pendingRequest = null;

  function setNotice(message, isError = false) {
    notice.textContent = message;
    notice.hidden = !message;
    notice.classList.toggle("error", isError);
  }

  function setBusy(busy) {
    button.disabled = busy;
    buttonLabel.textContent = busy ? "Analyzing…" : idleLabel;
    form.setAttribute("aria-busy", String(busy));
  }

  function resetResult() {
    pendingRequest?.abort();
    pendingRequest = null;
    setBusy(false);
    result.hidden = true;
    result.replaceChildren();
    placeholder.hidden = false;
    setNotice("");
    input.removeAttribute("aria-invalid");
    count.textContent = input.value.length.toLocaleString("en-US") + " / " +
      input.maxLength.toLocaleString("en-US") + " characters";
  }
  input.addEventListener("input", resetResult);
  document.getElementById("clearReview").addEventListener("click", () => {
    input.value = "";
    resetResult();
    input.focus();
  });
  resetResult();

  const formatPercent = value => value.toLocaleString("en-US", { maximumFractionDigits: 2 }) + "%";
  const isPercent = value => Number.isFinite(value) && value >= 0 && value <= 100;
  const classes = ["POSITIVE", "NEGATIVE"];
  function renderResult(data) {
    if (!classes.includes(data?.sentiment) || !isPercent(data.confidence) ||
        !classes.every(label => isPercent(data.probabilities?.[label]))) {
      throw new Error("The service returned an incomplete prediction. Please try again.");
    }
    const heading = document.createElement("h3");
    heading.textContent = "Predicted sentiment";
    const prediction = document.createElement("strong");
    prediction.className = "prediction " + data.sentiment.toLowerCase();
    prediction.textContent = data.sentiment;
    const confidence = document.createElement("p");
    confidence.textContent = formatPercent(data.confidence) + " model confidence";
    const scores = document.createElement("dl");
    scores.className = "score-list";
    for (const label of classes) {
      const name = document.createElement("dt");
      name.textContent = label === "POSITIVE" ? "Positive" : "Negative";
      const value = document.createElement("dd");
      value.textContent = formatPercent(data.probabilities[label]);
      const bar = document.createElement("progress");
      bar.className = label.toLowerCase();
      bar.max = 100;
      bar.value = data.probabilities[label];
      bar.setAttribute("aria-hidden", "true");
      value.append(bar);
      scores.append(name, value);
    }
    result.replaceChildren(heading, prediction, confidence, scores);
    placeholder.hidden = true;
    result.hidden = false;
    setNotice("Analysis complete. " + prediction.textContent + " at " + formatPercent(data.confidence) + " confidence.");
  }

  input.setAttribute("aria-describedby", "charCount analysisNotice");
  form.addEventListener("submit", async event => {
    event.preventDefault();
    if (pendingRequest) return;
    const review = input.value.trim();
    resetResult();
    if (!review) {
      input.setAttribute("aria-invalid", "true");
      setNotice("Enter a review before analyzing it.", true);
      input.focus();
      return;
    }
    const request = new AbortController();
    pendingRequest = request;
    setBusy(true);
    setNotice("Analyzing your review…");
    try {
      const response = await fetch("api/analyze-sentiment", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ review }),
        signal: request.signal
      });
      const payload = await response.json().catch(() => null);
      if (request.signal.aborted) return;
      if (!response.ok || payload?.success !== true) {
        throw new Error(payload?.error || "The analysis service could not complete the request. Please try again.");
      }
      renderResult(payload.result);
    } catch (error) {
      if (!request.signal.aborted) {
        setNotice(error instanceof TypeError ? "Could not reach the analysis service. Please try again." : error.message, true);
      }
    } finally {
      if (pendingRequest === request) {
        pendingRequest = null;
        setBusy(false);
      }
    }
  });

  async function dashboardData(path, options) {
    const response = await fetch(path, options);
    const payload = await response.json().catch(() => null);
    if (!response.ok || payload?.success !== true) {
      const error = new Error(payload?.error || "Could not load results. Please try again.");
      error.status = response.status;
      throw error;
    }
    return payload.result;
  }

  function errorMessage(error) {
    return error instanceof TypeError ? "Could not reach SteamSense. Please try again." : error.message;
  }

  function element(tag, text) {
    const node = document.createElement(tag);
    node.textContent = text;
    return node;
  }

  function fillChart(id, counts, total) {
    const list = document.getElementById(id);
    list.replaceChildren();
    for (const [name, count] of Object.entries(counts)) {
      const description = element("dd", count.toLocaleString());
      const bar = document.createElement("progress");
      bar.max = total || 1;
      bar.value = count;
      bar.setAttribute("aria-hidden", "true");
      description.append(bar);
      list.append(element("dt", name.charAt(0).toUpperCase() + name.slice(1)), description);
    }
  }

  const summaryStatus = document.getElementById("summaryStatus");
  const summaryRetry = document.getElementById("summaryRetry");
  let summaryStarted = false;
  async function loadSummary() {
    if (summaryStarted) return;
    summaryStarted = true;
    summaryRetry.hidden = true;
    summaryStatus.textContent = "Loading overview…";
    try {
      const data = await dashboardData("api/dashboard-summary");
      for (const metric of document.querySelectorAll("[data-metric]")) {
        metric.textContent = data[metric.dataset.metric].toLocaleString();
      }
      const ratingList = document.getElementById("ratingCounts");
      ratingList.replaceChildren();
      for (const name of ["positive", "negative"]) {
        const row = document.createElement("div");
        const term = element("dt", name === "positive" ? "Positive" : "Negative");
        const dot = element("i", "");
        dot.className = "dot " + name;
        term.prepend(dot);
        const value = element("dd", data[name].toLocaleString());
        value.append(element("small", data.reviews ? formatPercent(100 * data[name] / data.reviews) : "—"));
        row.append(term, value);
        ratingList.append(row);
      }
      const share = data.reviews ? 100 * data.positive / data.reviews : 0;
      const ring = document.getElementById("ratingsRing");
      ring.classList.toggle("has-data", data.reviews > 0);
      ring.style.setProperty("--positive-share", share + "%");
      document.getElementById("ratingsShare").textContent = data.reviews ? share.toFixed(1) + "%" : "—";
      fillChart("aspectCounts", data.aspect_counts, data.aspect_reviews);
      document.getElementById("aspectSample").textContent =
        "Detections across " + data.aspect_reviews.toLocaleString() + " evaluation reviews. A review can mention several topics.";
      summaryStatus.textContent = data.reviews ? "" : "The review dataset is empty.";
    } catch (error) {
      summaryStatus.textContent = errorMessage(error);
      summaryRetry.hidden = false;
      summaryStarted = false;
    }
  }
  summaryRetry.addEventListener("click", loadSummary);

  const aspectForm = document.getElementById("aspectForm");
  const aspectInput = document.getElementById("aspectReview");
  const aspectButton = document.getElementById("aspectSubmit");
  const aspectStatus = document.getElementById("aspectStatus");
  const aspectResults = document.getElementById("aspectResults");
  let aspectRequest;
  aspectInput.addEventListener("input", () => {
    aspectRequest?.abort();
    aspectButton.disabled = false;
    aspectResults.replaceChildren();
    aspectStatus.textContent = "Submit the review to see its topics.";
  });
  aspectForm.addEventListener("submit", async event => {
    event.preventDefault();
    const review = aspectInput.value.trim();
    if (!review) {
      aspectStatus.textContent = "Enter a review to analyze.";
      aspectInput.focus();
      return;
    }
    aspectRequest?.abort();
    const request = new AbortController();
    aspectRequest = request;
    aspectResults.replaceChildren();
    aspectButton.disabled = true;
    aspectStatus.textContent = "Checking the review for topics…";
    try {
      const aspects = await dashboardData("api/analyze-aspects", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ review }), signal: request.signal
      });
      if (request.signal.aborted) return;
      const detected = aspects.filter(aspect => aspect.detected).length;
      aspectStatus.textContent = detected ? "Topics detected: " + detected + " of " + aspects.length + "." :
        "No topic reached its detection threshold.";
      for (const aspect of aspects) {
        const row = document.createElement("li");
        const title = element("strong", aspect.label.toLowerCase());
        const status = element("span", aspect.detected ? "Detected" : "Below threshold");
        if (aspect.detected) status.className = "positive";
        const detail = element("small", formatPercent(100 * aspect.probability) + " probability · " +
          formatPercent(100 * aspect.threshold) + " threshold");
        const bar = document.createElement("progress");
        bar.max = 1;
        bar.value = aspect.probability;
        bar.setAttribute("aria-label", aspect.label + " mention probability");
        row.append(title, status, detail, bar);
        aspectResults.append(row);
      }
    } catch (error) {
      if (!request.signal.aborted) aspectStatus.textContent = errorMessage(error);
    } finally {
      if (!request.signal.aborted) aspectButton.disabled = false;
    }
  });

  const queryInput = document.getElementById("catalogQuery");
  const catalogResults = document.getElementById("catalogResults");
  const catalogStatus = document.getElementById("catalogStatus");
  const moreGames = document.getElementById("moreGames");
  const analyzeButtons = document.querySelectorAll("[data-analyze]");
  const pageSize = 5;
  let selectedGame = null;
  let searchResults = [];
  let visibleCount = pageSize;
  let searchTimer;
  let searchRequest;
  let analysisRequest;
  let analysisResult;
  const runGameAspects = document.getElementById("runGameAspects");
  const gameAspectStatus = document.getElementById("gameAspectStatus");
  const gameAspectReport = document.getElementById("gameAspectReport");
  const mentionRows = document.getElementById("mentionRows");
  const previousReviews = document.getElementById("prevGroupReviews");
  const nextReviews = document.getElementById("nextGroupReviews");
  const reviewsPerPage = 4;
  let gameAspectRequest;
  let aspectReport;
  let activeAspect;
  let firstReview = 0;

  function renderGroupReviews() {
    const indices = activeAspect.review_indices;
    const end = Math.min(firstReview + reviewsPerPage, indices.length);
    document.getElementById("groupReviewRange").textContent = indices.length
      ? "Showing " + (firstReview + 1) + "–" + end + " of " + indices.length.toLocaleString() + " matching reviews."
      : "The model detected this aspect in none of the analyzed reviews.";
    previousReviews.disabled = firstReview === 0;
    nextReviews.disabled = end === indices.length;
    const cards = indices.slice(firstReview, end).map(index => {
      const review = aspectReport.reviews[index];
      const card = document.createElement("figure");
      card.append(element("figcaption", "Overall review sentiment · " + review.overall_sentiment.toLowerCase()),
        element("blockquote", review.text));
      return card;
    });
    document.getElementById("groupReviewList").replaceChildren(...cards);
  }

  function showAspect(group) {
    activeAspect = group;
    firstReview = 0;
    const name = group.label.toLowerCase();
    const total = group.review_indices.length;
    for (const row of mentionRows.children) {
      row.setAttribute("aria-pressed", String(row.dataset.label === group.label));
    }
    document.getElementById("groupSentimentTitle").textContent = "Overall sentiment of reviews mentioning " + name;
    document.getElementById("groupReviewTitle").textContent = "Reviews mentioning " + name;
    const strip = document.getElementById("groupBar");
    strip.hidden = !total;
    strip.firstElementChild.style.width = (total ? 100 * group.positive_count / total : 0) + "%";
    const legend = document.getElementById("groupLegend");
    legend.replaceChildren();
    for (const sentiment of ["positive", "negative"]) {
      const count = group[sentiment + "_count"];
      const row = document.createElement("div");
      const term = element("dt", sentiment === "positive" ? "Positive" : "Negative");
      const dot = element("i", "");
      dot.className = "dot " + sentiment;
      term.prepend(dot);
      const value = element("dd", total ? formatPercent(100 * count / total) : "—");
      value.append(element("small", count.toLocaleString() + (count === 1 ? " review" : " reviews")));
      row.append(term, value);
      legend.append(row);
    }
    renderGroupReviews();
  }

  previousReviews.addEventListener("click", () => {
    firstReview -= reviewsPerPage;
    renderGroupReviews();
  });
  nextReviews.addEventListener("click", () => {
    firstReview += reviewsPerPage;
    renderGroupReviews();
  });

  function renderGameAspects(data) {
    aspectReport = data;
    mentionRows.replaceChildren();
    const groups = [...data.aspects].sort((a, b) => b.review_indices.length - a.review_indices.length);
    for (const group of groups) {
      const count = group.review_indices.length;
      const row = element("button", "");
      row.type = "button";
      row.className = "mention-row";
      row.dataset.label = group.label;
      row.setAttribute("aria-controls", "groupSentimentTitle groupReviewList");
      const name = group.label[0] + group.label.slice(1).toLowerCase();
      const bar = document.createElement("progress");
      bar.max = data.total_reviews;
      bar.value = count;
      bar.setAttribute("aria-hidden", "true");
      row.append(element("strong", name), element("small",
        count.toLocaleString() + (count === 1 ? " review · " : " reviews · ") +
        formatPercent(100 * count / data.total_reviews)), bar);
      row.addEventListener("click", () => showAspect(group));
      mentionRows.append(row);
    }
    showAspect(groups[0]);
    gameAspectReport.hidden = false;
  }

  runGameAspects.addEventListener("click", async () => {
    if (!selectedGame || runGameAspects.disabled) return;
    const request = new AbortController();
    gameAspectRequest = request;
    runGameAspects.disabled = true;
    gameAspectStatus.classList.add("busy");
    gameAspectStatus.textContent = "Checking each review for topics and overall sentiment. The first run can take a few minutes.";
    try {
      const data = await dashboardData("api/games/" + selectedGame.app_id + "/analysis/aspects", { signal: request.signal });
      if (request.signal.aborted) return;
      if (data.total_reviews) renderGameAspects(data);
      gameAspectStatus.textContent = data.total_reviews
        ? data.total_reviews.toLocaleString() + " reviews analyzed. Choose an aspect to explore its reviews."
        : "This game has no reviews to analyze.";
      runGameAspects.textContent = "Analysis complete";
    } catch (error) {
      if (request.signal.aborted) return;
      gameAspectStatus.textContent = errorMessage(error);
      runGameAspects.textContent = "Retry topic analysis";
      runGameAspects.disabled = false;
    } finally {
      if (!request.signal.aborted) gameAspectStatus.classList.remove("busy");
    }
  });
  const relatedPages = {
    reviews: { path: "representative-reviews", status: "excerptsStatus", retry: "excerptsRetry", list: "excerptList" },
    recommendations: { path: "recommendations", status: "matchesStatus", retry: "matchesRetry", list: "gameMatches" }
  };

  const popup = document.getElementById("catalogPopup");
  const searchWrap = document.querySelector(".search-wrap");

  function closeSearch() {
    popup.hidden = true;
    searchRequest?.abort();
    clearTimeout(searchTimer);
  }
  document.addEventListener("pointerdown", event => {
    if (!searchWrap.contains(event.target)) closeSearch();
  });
  searchWrap.addEventListener("focusout", event => {
    if (event.relatedTarget && !searchWrap.contains(event.relatedTarget)) closeSearch();
  });
  searchWrap.addEventListener("keydown", event => {
    if (event.key === "Escape") {
      queryInput.focus();
      closeSearch();
    }
    if (event.key === "ArrowDown" && event.target === queryInput && !popup.hidden) {
      event.preventDefault();
      catalogResults.firstElementChild?.focus();
    }
  });
  document.addEventListener("keydown", event => {
    if (event.key === "/" && !event.ctrlKey && !event.metaKey && !event.altKey &&
        !event.target.closest("input, textarea, [contenteditable=true]")) {
      event.preventDefault();
      document.getElementById("changeGame").click();
    }
  });

  function renderSearch() {
    catalogResults.replaceChildren();
    for (const game of searchResults.slice(0, visibleCount)) {
      const choice = element("button", "");
      choice.type = "button";
      choice.dataset.appId = String(game.app_id);
      choice.className = "catalog-choice";
      choice.setAttribute("aria-pressed", String(game.app_id === selectedGame?.app_id));
      choice.append(element("strong", game.app_name), element("small", "App " + game.app_id));
      choice.addEventListener("click", () => {
        selectGame(game);
        queryInput.value = game.app_name;
        closeSearch();
        document.querySelector("#overviewSelection [data-analyze]").focus();
      });
      catalogResults.append(choice);
    }
    moreGames.hidden = searchResults.length <= visibleCount;
    catalogStatus.textContent = searchResults.length ?
      "Showing " + Math.min(visibleCount, searchResults.length) + " of " + searchResults.length + " games" :
      "No matching games. Try a different title or App ID.";
  }

  async function searchCatalog() {
    clearTimeout(searchTimer);
    searchRequest?.abort();
    const request = new AbortController();
    searchRequest = request;
    popup.hidden = false;
    catalogResults.replaceChildren();
    moreGames.hidden = true;
    catalogStatus.textContent = "Searching the catalog…";
    try {
      const games = await dashboardData("api/games?q=" + encodeURIComponent(queryInput.value.trim()), { signal: request.signal });
      if (request.signal.aborted) return;
      searchResults = games;
      visibleCount = pageSize;
      renderSearch();
    } catch (error) {
      if (!request.signal.aborted) catalogStatus.textContent = errorMessage(error);
    }
  }

  queryInput.addEventListener("focus", searchCatalog);
  queryInput.addEventListener("input", () => {
    popup.hidden = false;
    searchRequest?.abort();
    clearTimeout(searchTimer);
    catalogResults.replaceChildren();
    moreGames.hidden = true;
    catalogStatus.textContent = "Searching the catalog…";
    searchTimer = setTimeout(searchCatalog, 180);
  });
  document.getElementById("catalogForm").addEventListener("submit", event => {
    event.preventDefault();
    searchCatalog();
  });
  moreGames.addEventListener("click", () => {
    const previous = visibleCount;
    visibleCount += pageSize;
    renderSearch();
    catalogResults.children[previous]?.focus();
  });
  document.getElementById("changeGame").addEventListener("click", event => {
    event.preventDefault();
    if (location.hash !== "#overview") {
      window.addEventListener("hashchange", () => queryInput.focus(), { once: true });
      location.hash = "overview";
    } else {
      queryInput.focus();
    }
  });

  function renderAnalysis(message, busy = false) {
    for (const stat of document.querySelectorAll("[data-stat]")) {
      const key = stat.dataset.stat;
      stat.textContent = analysisResult && analysisResult[key] != null ? (key.endsWith("_percentage") ?
        formatPercent(analysisResult[key]) : analysisResult[key].toLocaleString()) : "—";
    }
    for (const chart of document.querySelectorAll(".sentiment-view .donut")) {
      chart.classList.toggle("has-data", Boolean(analysisResult?.total_reviews));
      chart.style.setProperty("--positive-share", (analysisResult?.positive_percentage || 0) + "%");
    }
    for (const status of document.querySelectorAll(".analysis-status")) {
      status.textContent = message;
      status.classList.toggle("busy", busy);
    }
    for (const button of analyzeButtons) {
      button.disabled = !selectedGame || busy;
      button.textContent = busy ? "Analyzing reviews…" : analysisResult ? "View analysis" : "Analyze reviews →";
      if (button.closest('[data-page="game-analysis"]') && analysisResult) button.hidden = true;
      else button.hidden = false;
    }
  }

  function selectGame(game) {
    if (selectedGame?.app_id === game.app_id) return;
    analysisRequest?.abort();
    selectedGame = game;
    gameAspectRequest?.abort();
    gameAspectReport.hidden = true;
    aspectReport = null;
    activeAspect = null;
    gameAspectStatus.textContent = "";
    gameAspectStatus.classList.remove("busy");
    runGameAspects.disabled = false;
    runGameAspects.textContent = "Analyze review topics";
    document.getElementById("overviewSelection").hidden = false;
    document.getElementById("overviewSentiment").hidden = false;
    document.getElementById("catalogRatings").hidden = true;
    analysisResult = null;
    for (const page of Object.values(relatedPages)) {
      page.request?.abort();
      page.loaded = false;
      document.getElementById(page.list).replaceChildren();
      document.getElementById(page.retry).hidden = true;
    }
    for (const node of document.querySelectorAll("[data-game-name]")) node.textContent = game.app_name;
    const info = document.querySelectorAll("[data-game-info]");
    for (const node of info) node.textContent = "Steam App ID " + game.app_id;
    dashboardData("api/games/" + game.app_id).then(details => {
      if (selectedGame !== game) return;
      for (const node of info) node.textContent = "Steam App ID " + game.app_id + " · " +
        details.review_count.toLocaleString() + " reviews available";
    }).catch(error => {
      if (selectedGame === game) {
        for (const node of info) node.textContent = "Steam App ID " + game.app_id + " · " + errorMessage(error);
      }
    });
    for (const choice of catalogResults.children) {
      choice.setAttribute("aria-pressed", String(choice.dataset.appId === String(game.app_id)));
    }
    renderAnalysis("Ready to analyze reviews for " + game.app_name + ".");
  }

  async function runAnalysis() {
    if (!selectedGame) return;
    location.hash = "game-analysis";
    if (analysisResult) return;
    const request = new AbortController();
    analysisRequest = request;
    renderAnalysis("Classifying the game’s reviews. The first run can take a few minutes.", true);
    try {
      const data = await dashboardData("api/games/" + selectedGame.app_id + "/analysis/sentiment", { signal: request.signal });
      if (request.signal.aborted) return;
      analysisResult = data;
      renderAnalysis(data.total_reviews ? "Analysis complete for " + selectedGame.app_name + "." : "This game has no reviews to analyze.");
    } catch (error) {
      if (!request.signal.aborted) renderAnalysis(errorMessage(error));
    }
  }
  for (const button of analyzeButtons) button.addEventListener("click", runAnalysis);

  async function loadRelated(name) {
    const page = relatedPages[name];
    const status = document.getElementById(page.status);
    const list = document.getElementById(page.list);
    const retry = document.getElementById(page.retry);
    if (!selectedGame) {
      status.textContent = "Select a game in Overview to explore this section.";
      return;
    }
    if (page.loaded) return;
    page.request?.abort();
    const request = new AbortController();
    page.request = request;
    retry.hidden = true;
    status.textContent = name === "reviews" ? "Loading saved excerpts…" : "Loading game matches…";
    try {
      const result = await dashboardData("api/games/" + selectedGame.app_id + "/" + page.path, { signal: request.signal });
      if (request.signal.aborted) return;
      list.replaceChildren();
      if (name === "reviews") {
        status.textContent = result.length ? result.length + " excerpts from the saved clustering output." :
          "There are no saved representative excerpts for this game.";
        for (const excerpt of result) {
          const card = document.createElement("figure");
          const text = element("blockquote", excerpt.text);
          const caption = element("figcaption", excerpt.sentiment + " review" +
            (excerpt.cluster === null ? "" : " · Cluster " + excerpt.cluster));
          card.append(caption, text);
          list.append(card);
        }
      } else {
        status.textContent = result.matches.length ? "Closest matches by cosine similarity. Higher scores indicate more similar reviews." :
          "No similar games available.";
        for (const match of result.matches) {
          const row = document.createElement("li");
          const openGame = element("button", match.app_name);
          openGame.type = "button";
          openGame.className = "match-link";
          openGame.setAttribute("aria-label", "Open game analysis for " + match.app_name);
          openGame.addEventListener("click", () => {
            selectGame(match);
            location.hash = "game-analysis";
          });
          row.append(openGame, element("span", match.similarity.toFixed(3) + " similarity"),
            element("small", match.review_count.toLocaleString() + " reviews in the game embedding"));
          list.append(row);
        }
      }
      page.loaded = true;
    } catch (error) {
      if (request.signal.aborted) return;
      status.textContent = errorMessage(error);
      retry.hidden = error.status === 404;
    }
  }
  for (const [name, page] of Object.entries(relatedPages)) {
    document.getElementById(page.retry).addEventListener("click", () => loadRelated(name));
  }
  async function loadLibrary() {
    const list = document.getElementById("reviewLibrary");
    const status = document.getElementById("libraryStatus");
    const retry = document.getElementById("libraryRetry");
    retry.hidden = true;
    status.textContent = "Loading collections…";
    try {
      const games = await dashboardData("api/representative-games");
      list.replaceChildren();
      const preview = games.slice(0, 3);
      for (const game of preview) {
        const choice = element("button", "");
        const mark = element("span", game.app_name.split(/\s+/).slice(0, 2).map(word => word[0]).join(""));
        mark.className = "title-mark";
        mark.setAttribute("aria-hidden", "true");
        const label = element("span", "");
        label.append(element("strong", game.app_name), element("small", game.count + " excerpts"));
        const arrow = element("span", "↗");
        arrow.setAttribute("aria-hidden", "true");
        choice.append(mark, label, arrow);
        choice.addEventListener("click", () => {
          selectGame(game);
          location.hash = "reviews";
        });
        list.append(choice);
      }
      if (games.length > preview.length) {
        status.textContent = "Showing " + preview.length + " of " + games.length.toLocaleString() +
          " collections. Search the catalog to open another game’s reviews.";
      } else {
        status.textContent = games.length ? "" : "There are no saved collections yet.";
      }
    } catch (error) {
      status.textContent = errorMessage(error);
      retry.hidden = false;
    }
  }
  document.getElementById("libraryRetry").addEventListener("click", loadLibrary);
  showPage(false);
  loadLibrary();
})();

