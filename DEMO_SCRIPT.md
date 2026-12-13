# 2–3 Minute Demo Walkthrough Script (Joveo AI Enablement Assessment)

Use this checklist while screen-recording your Loom / YouTube / Google Drive walkthrough:

### 0:00 – 0:40 · Graph & State Architecture (`Graph Architecture` tab + `server/agent/state.ts`)
1. Open the **Graph Architecture** tab in the running web app.
2. Walk through the explicit `StateGraph` nodes and two conditional edges:
   - `routeAfterClarity`: branches to `clarify_with_user` (`interrupt()`) when ambiguous, or skips straight to `plan_search`.
   - `routeAfterFetch`: loops back to `broaden_search` (up to **2 retries max**) when unique postings `< 8`, or fans out via LangGraph **`Send` API** to parallel `analyze_batch` workers.
3. Briefly explain `ScoutStateAnnotation` (`role`, `location`, `clarityDecision`, `clarifyingAnswers`, `searchPlan`, `dedupedPostings`, `retryCount`, `batchExtractions`, `brief`).

### 0:40 – 1:40 · Live Ambiguous Run + Human-in-the-Loop Pause (`Workbench` tab)
1. Click the **“Engineer, Texas (Ambiguous)”** preset and click **Run Market Scout**.
2. Point out the live `Thread:` ID in **Graph Execution Trace** and show how `assess_clarity` paused at `clarify_with_user` using `interrupt()`, surfacing 2–3 targeted questions.
3. Fill in clarifications (e.g., *Backend Software Engineer*, *Austin, Texas*, *Mid-to-Senior*) and click **Resume Agent Run** (`Command({ resume })`).
4. Show the completed **Executive Brief**:
   - **Hiring Outlook** + one-line reason
   - **4-Column Metrics** (Postings Analysed, Median Pay, Middle 50% P25–P75, Pay Disclosure Share)
   - **Insights** with calibrated **Confidence Tags** (`High` / `Medium` / `Low`) and exact posting counts
   - **Source Postings** tab proving every number traces back to real live API postings.

### 1:40 – 2:30 · Tool Calling, Clear Sample & Trade-Offs (`server/agent/tools.ts`, `Sample Runs` tab)
1. Switch to **Sample Runs** and compare `01 · Clear: Data Analyst, Bangalore` (skipped the clarifying pause) against `02 · Ambiguous: Engineer, Texas`.
2. Show `server/agent/tools.ts` (`search_jobs_api` bound via `model.bindTools`) and `server/agent/analytics.ts` (deterministic salary period/FX normalization, once-per-posting canonical skill counting such as `Postgres` → `PostgreSQL`, and `>200` posting batching).
3. Close with one honest limitation from `WRITEUP.md`: zero-key public APIs skew toward remote roles without Adzuna keys, and `MemorySaver` / `InMemoryStore` persist in-memory per server process.
