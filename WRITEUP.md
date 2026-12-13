# Talent Market Scout Agent — 1-Page Engineering Write-Up

## 1. Architecture: Graph & Typed State
The agent is built as an explicit LangGraph `StateGraph` (`server/agent/graph.ts`) backed by a typed `ScoutStateAnnotation` (`server/agent/state.ts`) and two persistence layers: `MemorySaver` for thread-scoped checkpointing and `InMemoryStore` for cross-run user currency preferences.

**Why this structure:**
- **Separating deterministic math from LLM synthesis**: The LLM handles semantic tasks (ambiguity detection, search planning, tool-argument selection, batch skill extraction, and executive prose), while `server/agent/analytics.ts` computes deduplication, salary normalization (hourly/monthly/LPA/FX to annual), median/P25–P75 quartiles, once-per-posting skill counts, and calibrated confidence thresholds (`High >= 15`, `Medium: 5–14`, `Low < 5`). This guarantees every number in the brief traces deterministically to real fetched postings rather than hallucinated estimates.
- **Explicit conditional routing**: Two conditional edges govern control flow:
  1. `routeAfterClarity` branches to `clarify_with_user` when `isClear` is false, or skips straight to `plan_search`.
  2. `routeAfterFetch` triggers `broaden_search` (capped at `retryCount < 2`) if fewer than 8 unique postings are returned, then fans out via LangGraph's `Send` API to `analyze_batch` workers (batch size 25, or 40 when > 200 postings) before `merge_and_write_brief` compiles the final `MarketBrief` JSON and Markdown.

## 2. Human-in-the-Loop: Pauses & Resumption
The graph supports two `interrupt()` checkpoints:
1. **Step 2 Clarifying Pause (`clarify_with_user`)**: Triggered only when `assess_clarity` detects critical ambiguity (e.g., `"Engineer, Texas"` yields questions on engineering discipline, Texas metro vs. statewide remote, and seniority). Calling `interrupt({ type: "clarification", questions, ... })` suspends execution and persists the exact node state in `MemorySaver`. When the user submits answers through `/api/scout/resume`, the server invokes `scoutGraph.invoke(new Command({ resume }), { configurable: { thread_id } })`, merging the answers into `effectiveRole`, `effectiveLocation`, and `InMemoryStore` preferences.
2. **Optional Search Plan Review (`approve_search_plan`)**: Enabled via toggle in the workbench, allowing a CSM to inspect and edit `titleVariants`, `location`, and `dateRangeDays` before live job API calls run.

## 3. Honest Failure Modes
- **Remote & EU Bias Without Commercial Job Aggregators**: Without optional Adzuna API keys, zero-key public feeds (RemoteOK, Remotive, Jobicy, Himalayas, Arbeitnow) under-represent strictly local on-site roles in cities like Bangalore or Boise. We mitigate this honestly: the broadening loop expands up to twice, and thin samples automatically downgrade insight confidence to `Low` and surface explicit caveats in `runNotes`.
- **Sparse Pay Disclosure**: Many public postings omit compensation (`0%–15%` disclosure on several queries), producing skewed or missing medians. The brief reports exact disclosure percentages (`disclosedPayCount / totalPostingsAnalysed`) and refuses to fabricate salary bands when `disclosedPayCount === 0`.
- **Rate Limits on Multi-Query Retries**: Rapid retries against unauthenticated endpoints like Arbeitnow triggered HTTP 429s during initial testing; adding a 60-second URL response cache and exponential backoff eliminated repeated hits within the same run.
- **Vague User Clarifications**: If a user answers `"not sure"` or leaves an answer blank, the merge step preserves broad defaults rather than crashing or looping endlessly.

## 4. What’s Next With More Time
- Swap `MemorySaver` / `InMemoryStore` for PostgreSQL-backed checkpointers (`PostgresSaver`) so paused threads survive server restarts.
- Stream node-by-node progress to the browser over Server-Sent Events (SSE) instead of waiting for the full request/resume cycle.
- Add automated evaluation benchmarks across 20+ role/location pairs measuring skill extraction precision, pay parsing accuracy, and latency.
