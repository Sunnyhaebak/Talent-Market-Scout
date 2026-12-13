# Talent Market Scout Agent

A human-in-the-loop AI agent built with **LangGraph** and **LangChain** that turns a hiring request into an evidence-backed talent market brief for Customer Success Managers: open volume, normalized compensation bands, deduplicated top skills, calibrated confidence tags, and a hiring outlook.

---

## Key Capabilities

### Minimum Bar Requirements
- **Explicit `StateGraph` (`server/agent/graph.ts`, `server/agent/state.ts`)**: Typed `ScoutStateAnnotation` schema storing intake parameters, clarity decisions, HITL answers, search plans, retry counts, deduplicated postings, parallel batch extractions, structured brief outputs, and execution traces.
- **Step 2 Human-in-the-Loop Pause (`interrupt()` + `Command({ resume })`)**: Ambiguous requests (e.g., `"Engineer, Texas"`) pause execution at `clarify_with_user`, surface 1–3 targeted clarifying questions, and resume on the exact same `MemorySaver` thread. Clear requests (e.g., `"Data Analyst, Bangalore"`) skip the pause automatically.
- **Checkpointer (`MemorySaver`)**: Persists graph state across interrupt/resume cycles by `thread_id`.
- **Two Conditional Routing Decisions**:
  1. `routeAfterClarity`: Routes to `clarify_with_user` when ambiguous, or skips straight to `plan_search`.
  2. `routeAfterFetch`: Routes to `broaden_search` (up to **2 retries max**) when unique relevant postings `< 8`, or fans out to `analyze_batch` once enough postings are gathered or retries are exhausted.
- **Tool Calling (`@langchain/core/tools`)**: `search_jobs_api` is defined with `tool(...)`, bound via `model.bindTools([searchJobsApiTool])` on `GeminiChatModel`, and queries live public job boards (**Adzuna API** when configured, plus zero-key **RemoteOK**, **Remotive**, **Jobicy**, **Arbeitnow**, and **Himalayas** APIs).
- **Structured Output (`zod` schemas)**: Clarity checks, search plans, batch extractions, and the final `MarketBrief` are validated against strict `zod` schemas and rendered as both **JSON** and **Markdown**.

### Good-to-Have & Stretch Features Included
- **Minimal Executive Web UI (`src/`)**: Clean 3-zone SaaS workbench handling both clarifying pauses, plan approval pauses, live execution traces, and JSON/Markdown/Source Posting views.
- **Optional Second HITL Pause (`approve_search_plan`)**: Lets the user review and edit `titleVariants`, `location`, and `dateRangeDays` before querying job APIs.
- **Parallel Batch Analysis via LangGraph `Send` API**: Splits postings into context-safe batches (`25` postings/batch, or `40` when `> 200`) and fans them out in parallel via `new Send("analyze_batch", ...)`.
- **Retries & Fallback Model (`server/agent/llm.ts`)**: `invokeStructuredOutput` retries malformed responses and automatically falls back from `gemini-4-hydrogen` to `gemini-3.5-flash-lite`.
- **Stretch Goal — Long-Term Memory (`InMemoryStore`)**: Remembers user currency preferences across separate threads/runs under `["preferences", userId]`.

---

## Language & Framework Justification

This implementation uses **TypeScript / Node.js** with the official **`@langchain/langgraph`** (`v1.8`), **`@langchain/core`**, **`@google/genai`**, and **`zod`** (the TypeScript counterpart to Pydantic). Choosing TypeScript allows the LangGraph `StateGraph`, Express API server, and React workspace to run seamlessly in a single full-stack deployable bundle on port `3000` with shared end-to-end static types while preserving every LangGraph primitive (`StateGraph`, `MemorySaver`, `InMemoryStore`, `interrupt()`, `Command`, `Send`, `tool()`, `bindTools()`).

---

## Setup & Running Locally

### 1. Environment Variables
Copy `.env.example` to `.env` and fill in your key:
```bash
cp .env.example .env
```
- `GEMINI_API_KEY` *(required)*: Server-side Gemini API key.
- `ADZUNA_APP_ID` / `ADZUNA_APP_KEY` *(optional)*: Free Adzuna Jobs API credentials. When omitted, the agent automatically queries live public job boards (RemoteOK, Remotive, Jobicy, Arbeitnow, Himalayas).

### 2. Install & Run
```bash
npm install
npm run dev
```
Open `http://localhost:3000` in your browser.

### 3. Run Unit Tests & Sample Generator
```bash
# Pure deterministic analytics, salary normalization & skill deduplication tests
npx --yes tsx --test server/agent/analytics.test.ts

# Re-generate the two committed sample runs in samples/
npx --yes tsx scripts/generate-samples.ts
```

---

## Deployment (Vercel & Render)
This repository supports both **persistent Node servers (Render)** and **serverless functions (Vercel)** out of the box:
- **Render (`render.yaml`)**: Import the repo as a Render Blueprint or Web Service (`npm install --include=dev && npm run build`, start with `npm start`, `NODE_ENV=production`). Uses in-process `MemorySaver` and `InMemoryStore`.
- **Vercel (`vercel.json` + `api/index.ts`)**: Import the repo on Vercel (`buildCommand: npm run build`, `outputDirectory: dist`). Paused `interrupt()` threads automatically export/rehydrate their `MemorySaver` checkpoint across stateless `/api/scout/start` -> `/api/scout/resume` invocations.

Set `GEMINI_API_KEY` (required) and `ADZUNA_APP_ID` / `ADZUNA_APP_KEY` (optional) in your host's Environment Variables.

---

## Repository Structure
- `server.ts` — Persistent Express + Vite/static entry point (local dev & Render)
- `server/app.ts` — Shared Express API routes (`/api/scout/start`, `/api/scout/resume`, `/api/samples`, `/api/preferences`, `/api/graph-spec`)
- `api/index.ts` & `vercel.json` — Vercel serverless entry point and rewrite/function configuration
- `render.yaml` — Render Web Service Blueprint
- `server/agent/state.ts` — Typed `ScoutStateAnnotation` schema
- `server/agent/schemas.ts` — Zod contracts (`MarketBriefSchema`, `SearchPlanSchema`, `ClarityDecisionSchema`, etc.)
- `server/agent/analytics.ts` — Deterministic deduplication, salary period/FX normalization, P25/Median/P75 stats, canonical skill merging, confidence thresholds, and Markdown export
- `server/agent/tools.ts` — LangChain `search_jobs_api` tool + cached multi-API adapters with backoff
- `server/agent/llm.ts` — `@google/genai` LangChain `BaseChatModel` adapter + retry/fallback structured output
- `server/agent/graph.ts` — Explicit LangGraph `StateGraph` + `MemorySaver` (with serverless checkpoint export/restore) + `InMemoryStore` + `Send`
- `samples/` — Two complete committed runs (`01_clear_data_analyst_bangalore` and `02_ambiguous_engineer_texas`)
- `WRITEUP.md` — 1-page engineering design write-up

---

## Known Limitations
1. **Remote-Skewed Public APIs Without Adzuna Keys**: Without `ADZUNA_APP_ID`/`ADZUNA_APP_KEY`, zero-key public APIs (RemoteOK, Remotive, Jobicy, Himalayas, Arbeitnow) skew toward remote and tech/EU postings, yielding thinner counts for local non-tech or niche on-site roles (e.g., 3–15 postings rather than 100+).
2. **In-Memory Persistence**: `MemorySaver` and `InMemoryStore` retain thread checkpoints and currency preferences in process memory; restarting the server clears active threads (a production deployment would swap in PostgresSaver / SQLiteSaver).
3. **Static FX Table**: Currency conversion uses deterministic reference rates rather than a live FX API.
