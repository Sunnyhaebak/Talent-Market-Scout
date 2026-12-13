import { HumanMessage, SystemMessage } from "@langchain/core/messages";
import {
  type BaseStore,
  Command,
  END,
  InMemoryStore,
  interrupt,
  MemorySaver,
  Send,
  START,
  StateGraph,
} from "@langchain/langgraph";
import {
  classifyConfidence,
  computeRecentSharePct,
  computeSalaryStats,
  computeTopEmployers,
  CONFIDENCE_THRESHOLDS_DOC,
  createPostingBatches,
  dedupePostings,
  formatBriefAsMarkdown,
  formatCurrencyValue,
  inferCurrencyForLocation,
  normalizeAndCountSkills,
  suggestBaselineOutlook,
} from "./analytics.ts";
import { GeminiChatModel, invokeStructuredOutput } from "./llm.ts";
import {
  BatchExtractionSchema,
  type BatchTaskPayload,
  ClarityDecisionSchema,
  type JobPosting,
  type MarketBrief,
  MarketBriefNarrativeSchema,
  type RunTraceStep,
  type SearchPlan,
  SearchPlanSchema,
  type SupportedCurrency,
} from "./schemas.ts";
import { type ScoutState, ScoutStateAnnotation } from "./state.ts";
import { executeJobsApiSearch, searchJobsApiTool } from "./tools.ts";

const MIN_RELEVANT_POSTINGS = 8;
const MAX_FETCH_RETRIES = 2;

const nowIso = () => new Date().toISOString();

function traceStep(
  node: string,
  status: RunTraceStep["status"],
  summary: string
): RunTraceStep[] {
  return [{ timestamp: nowIso(), node, status, summary }];
}

function resolveAnswer(
  answers: Record<string, string>,
  question: string,
  index: number,
  fallback: string
): string {
  return answers[question] || answers[String(index)] || fallback;
}

// Node 1: Store intake fields and sync currency preferences in LangGraph Store
async function intakeRequestNode(
  state: ScoutState,
  config: { store?: BaseStore }
) {
  const store = config?.store;
  let resolvedCurrency: SupportedCurrency | undefined = state.currency;

  if (store && state.userId) {
    const saved = await store.get(["preferences", state.userId], "profile");
    if (!resolvedCurrency && saved?.value?.currency) {
      resolvedCurrency = saved.value.currency as SupportedCurrency;
    }
  }

  resolvedCurrency ??= inferCurrencyForLocation(state.location);

  if (store && state.userId) {
    await store.put(["preferences", state.userId], "profile", {
      currency: resolvedCurrency,
      lastRole: state.role,
      lastLocation: state.location,
      updatedAt: nowIso(),
    });
  }

  return {
    currency: resolvedCurrency,
    effectiveRole: state.role,
    effectiveLocation: state.location,
    trace: traceStep(
      "intake_request",
      "completed",
      `Accepted "${state.role}" in "${state.location}" (currency: ${resolvedCurrency}).`
    ),
  };
}

// Node 2: Decide if the request is clear or needs 1-3 clarifying questions
async function assessClarityNode(state: ScoutState) {
  const systemPrompt = `You are a talent market analyst intake evaluator.
Decide whether a hiring request is specific enough to search a live jobs API accurately, OR if it contains critical ambiguity that requires 1 to 3 short clarifying questions.
Rules:
- Ambiguous examples: generic role like "Engineer", "Developer", "Manager", "Consultant", "Analyst" without domain; broad geography like a whole state/country ("Texas", "California", "India", "USA"); or contradictory/vague details.
- Clear examples: specific role + specific city/region (e.g. "Data Analyst" + "Bangalore", "Senior Backend Engineer" + "Austin, TX").
- Never ask more than 3 questions. Keep questions concise and actionable.`;

  const userPrompt = `Hiring Request:
- Role: ${state.role}
- Location: ${state.location}
- Seniority: ${state.seniority || "Not specified"}
- Work Mode: ${state.workMode || "Any"}
- Preferred Currency: ${state.currency}`;

  const { data: decision } = await invokeStructuredOutput(
    ClarityDecisionSchema,
    systemPrompt,
    userPrompt
  );

  return {
    clarityDecision: decision,
    clarifyingQuestions: decision.isClear ? [] : decision.clarifyingQuestions,
    effectiveRole: decision.normalizedRole || state.role,
    effectiveLocation: decision.normalizedLocation || state.location,
    trace: traceStep(
      "assess_clarity",
      decision.isClear ? "completed" : "paused",
      decision.isClear
        ? `Request is clear (${decision.normalizedRole} in ${decision.normalizedLocation}). Skipping clarifying pause.`
        : `Request needs clarification (${decision.clarifyingQuestions.length} question(s)).`
    ),
  };
}

// Node 3: Step 2 Human-in-the-Loop pause via interrupt(), resumed via Command({ resume })
async function clarifyWithUserNode(
  state: ScoutState,
  config: { store?: BaseStore }
) {
  const questions = state.clarifyingQuestions;
  const resumePayload = interrupt({
    type: "clarification",
    role: state.role,
    location: state.location,
    reasons: state.clarityDecision?.ambiguityReasons ?? [],
    questions,
  }) as {
    answers?: Record<string, string>;
    preferredCurrency?: SupportedCurrency;
  };

  const answers = resumePayload?.answers ?? {};
  const answerLines = questions.map(
    (q, idx) =>
      `Q${idx + 1}: ${q}\nA${idx + 1}: ${resolveAnswer(
        answers,
        q,
        idx,
        "No specific preference provided"
      )}`
  );

  // Merge clarifying answers into effectiveRole & effectiveLocation even if answers are vague
  const mergeSchema = ClarityDecisionSchema.pick({
    normalizedRole: true,
    normalizedLocation: true,
  });
  const { data: refined } = await invokeStructuredOutput(
    mergeSchema,
    `Refine the target job role title and location based on the user's answers. If an answer is vague (e.g. "any", "not sure", "flexible"), keep a sensible broad value rather than failing.`,
    `Original Role: ${state.role}
Original Location: ${state.location}
Seniority: ${state.seniority || "Not specified"}
Clarifications:\n${answerLines.join("\n")}`
  );

  const nextCurrency = resumePayload?.preferredCurrency || state.currency;
  if (config?.store && state.userId && resumePayload?.preferredCurrency) {
    await config.store.put(["preferences", state.userId], "profile", {
      currency: nextCurrency,
      updatedAt: nowIso(),
    });
  }

  return {
    clarifyingAnswers: answers,
    effectiveRole: refined.normalizedRole || state.effectiveRole || state.role,
    effectiveLocation:
      refined.normalizedLocation || state.effectiveLocation || state.location,
    currency: nextCurrency,
    trace: traceStep(
      "clarify_with_user",
      "completed",
      `Resumed with user answers → "${refined.normalizedRole}" in "${refined.normalizedLocation}".`
    ),
  };
}

// Node 4: Draft primary & fallback search strategy
async function planSearchNode(state: ScoutState) {
  const systemPrompt = `Create a structured jobs API search plan for a Talent Market Scout agent.
Provide 2-3 crisp titleVariants, a clean location string, dateRangeDays (30 default), targetPostings (40 default),
broadenedTitleVariants (broader adjacent titles if local results are sparse), and broadenedLocation (statewide, countrywide, or "Remote").`;

  const clarificationSummary = Object.entries(state.clarifyingAnswers)
    .map(([q, a]) => `${q} -> ${a}`)
    .join("; ");

  const { data: plan } = await invokeStructuredOutput(
    SearchPlanSchema,
    systemPrompt,
    `Role: ${state.effectiveRole || state.role}
Location: ${state.effectiveLocation || state.location}
Seniority: ${state.seniority || "Any"}
Work Mode: ${state.workMode || "Any"}
Clarifications: ${clarificationSummary || "None"}`
  );

  return {
    searchPlan: plan,
    trace: traceStep(
      "plan_search",
      "completed",
      `Drafted search plan: [${plan.titleVariants.join(", ")}] in ${plan.location}.`
    ),
  };
}

// Optional Node 5: Second HITL pause to review/edit search plan before calling live APIs
function approveSearchPlanNode(state: ScoutState) {
  const resumePayload = interrupt({
    type: "plan_approval",
    searchPlan: state.searchPlan,
  }) as { searchPlan?: SearchPlan };

  const updatedPlan = resumePayload?.searchPlan ?? state.searchPlan;
  return {
    searchPlan: updatedPlan,
    planApproved: true,
    trace: traceStep(
      "approve_search_plan",
      "completed",
      `Search plan approved (${updatedPlan?.titleVariants.join(", ")}).`
    ),
  };
}

// Node 6: Bind search_jobs_api tool to Gemini, run selected queries, and deduplicate results
async function fetchPostingsNode(state: ScoutState) {
  const plan = state.searchPlan;
  if (!plan) {
    throw new Error("Search plan missing before fetch_postings.");
  }

  const activeTitles =
    state.retryCount === 0
      ? plan.titleVariants
      : state.retryCount === 1
      ? plan.broadenedTitleVariants
      : [...plan.broadenedTitleVariants.slice(0, 2), state.effectiveRole];
  const activeLocation =
    state.retryCount >= 2 ? plan.broadenedLocation : plan.location;

  const modelWithTools = new GeminiChatModel().bindTools([searchJobsApiTool]);
  let toolCallsToExecute: Array<{ name: string; args: Record<string, any> }> = [];

  try {
    const aiReply = await modelWithTools.invoke([
      new SystemMessage(
        "You are a Talent Market Scout executing a job search. Call the search_jobs_api tool 1 to 3 times using the provided title variants and location to gather diverse real postings."
      ),
      new HumanMessage(
        `Attempt #${state.retryCount + 1}${state.retryCount > 0 ? " (broadened retry)" : ""}:
Title variants: ${activeTitles.join(", ")}
Location: ${activeLocation}
Currency: ${state.currency}
Target postings: ${plan.targetPostings}`
      ),
    ]);

    if (aiReply.tool_calls?.length) {
      toolCallsToExecute = aiReply.tool_calls.slice(0, 3).map((tc) => ({
        name: tc.name,
        args: tc.args,
      }));
    }
  } catch {
    // Fall back to deterministic plan queries if tool-calling hits a transient model error
  }

  if (toolCallsToExecute.length === 0) {
    toolCallsToExecute = activeTitles.slice(0, 2).map((variant) => ({
      name: "search_jobs_api",
      args: {
        query: variant,
        location: activeLocation,
        currency: state.currency,
        limit: 40,
      },
    }));
  }

  const newPostings: JobPosting[] = [];
  const sources: string[] = [];
  const warnings: string[] = [];

  for (const tc of toolCallsToExecute) {
    if (tc.name !== "search_jobs_api") continue;
    try {
      const rawJson = await searchJobsApiTool.invoke({
        query: String(tc.args?.query || activeTitles[0] || state.effectiveRole),
        location: String(tc.args?.location || activeLocation),
        currency: (tc.args?.currency as SupportedCurrency) || state.currency,
        limit: Number(tc.args?.limit) || 40,
      });
      const parsed = JSON.parse(String(rawJson)) as {
        postings?: JobPosting[];
        sources?: string[];
        warnings?: string[];
      };
      if (Array.isArray(parsed.postings)) newPostings.push(...parsed.postings);
      if (Array.isArray(parsed.sources)) sources.push(...parsed.sources);
      if (Array.isArray(parsed.warnings)) warnings.push(...parsed.warnings);
    } catch (err) {
      warnings.push(
        `Tool execution warning: ${err instanceof Error ? err.message : String(err)}`
      );
    }
  }

  if (newPostings.length === 0 && activeTitles.length > 0) {
    const direct = await executeJobsApiSearch({
      query: activeTitles[0],
      location: activeLocation,
      targetCurrency: state.currency,
      limit: 40,
    });
    newPostings.push(...direct.postings);
    sources.push(...direct.sources);
    warnings.push(...direct.warnings);
  }

  const deduped = dedupePostings([...state.rawPostings, ...newPostings]);

  return {
    rawPostings: newPostings,
    dedupedPostings: deduped,
    apiSourcesQueried: sources,
    apiWarnings: warnings,
    trace: traceStep(
      "fetch_postings",
      "completed",
      `Attempt ${state.retryCount + 1}: executed ${toolCallsToExecute.length} tool call(s), fetched ${newPostings.length} raw → ${deduped.length} unique postings.`
    ),
  };
}

// Node 7: Increment retry count and widen search scope (max 2 retries)
function broadenSearchNode(state: ScoutState) {
  const nextRetry = state.retryCount + 1;
  const plan = state.searchPlan;
  const nextScope =
    nextRetry === 1
      ? `broadened titles (${plan?.broadenedTitleVariants.join(", ")})`
      : `expanded geography (${plan?.broadenedLocation})`;

  return {
    retryCount: nextRetry,
    trace: traceStep(
      "broaden_search",
      "retrying",
      `Only ${state.dedupedPostings.length} unique postings found (< ${MIN_RELEVANT_POSTINGS}). Retry ${nextRetry}/${MAX_FETCH_RETRIES} with ${nextScope}.`
    ),
  };
}

// Node 8: Parallel batch analysis worker dispatched via LangGraph Send API
async function analyzeBatchNode(input: BatchTaskPayload) {
  const postings = input.postings ?? [];
  if (postings.length === 0) {
    return {
      batchExtractions: [
        {
          batchIndex: input.batchIndex,
          postingSkills: [],
          salaryObservations: [],
          demandSignals: ["Zero matching postings retrieved for this slice."],
        },
      ],
    };
  }

  const compactRecords = postings.map((p) => ({
    id: p.id,
    title: p.title,
    company: p.company,
    location: p.location,
    salaryRaw: p.salaryRaw || "undisclosed",
    snippet: p.descriptionSnippet.slice(0, 220),
    preExtractedSkills: p.skillsExtracted.slice(0, 8),
  }));

  try {
    const { data: extracted } = await invokeStructuredOutput(
      BatchExtractionSchema,
      `Extract requested technical/domain skills (merge obvious variants like Postgres/PostgreSQL, JS/JavaScript), salary observations, and demand signals for this batch of job postings. Include every postingId provided.`,
      `Batch #${input.batchIndex} (${postings.length} postings):\n${JSON.stringify(compactRecords)}`
    );

    const preMap = new Map(postings.map((p) => [p.id, p.skillsExtracted ?? []]));
    const mergedSkills = extracted.postingSkills.map((item) => ({
      postingId: item.postingId,
      skills: Array.from(new Set([...(preMap.get(item.postingId) ?? []), ...item.skills])),
    }));

    return {
      batchExtractions: [
        { ...extracted, batchIndex: input.batchIndex, postingSkills: mergedSkills },
      ],
    };
  } catch {
    return {
      batchExtractions: [
        {
          batchIndex: input.batchIndex,
          postingSkills: postings.map((p) => ({
            postingId: p.id,
            skills: p.skillsExtracted ?? [],
          })),
          salaryObservations: [],
          demandSignals: [`Deterministic fallback used for batch #${input.batchIndex}.`],
        },
      ],
    };
  }
}

// Node 9: Merge parallel batch outputs, compute exact analytics, and write final brief
async function mergeAndWriteBriefNode(state: ScoutState) {
  const postings = state.dedupedPostings;
  const totalPostings = postings.length;
  const salaryStats = computeSalaryStats(postings, state.currency);
  const topEmployers = computeTopEmployers(postings, 6);
  const recent7dPct = computeRecentSharePct(postings, 7);

  // Combine deterministic skills + LLM batch skills per unique posting ID
  const skillMap = new Map<string, string[]>(
    postings.map((p) => [p.id, [...(p.skillsExtracted ?? [])]])
  );
  for (const batch of state.batchExtractions) {
    for (const ps of batch.postingSkills) {
      skillMap.set(
        ps.postingId,
        Array.from(new Set([...(skillMap.get(ps.postingId) ?? []), ...ps.skills]))
      );
    }
  }
  const rankedSkills = normalizeAndCountSkills(Array.from(skillMap.values()), 10);

  const metricsContext = {
    role: state.effectiveRole || state.role,
    location: state.effectiveLocation || state.location,
    seniority: state.seniority || "Not specified",
    workMode: state.workMode || "Any",
    currency: state.currency,
    totalPostingsAnalysed: totalPostings,
    retriesUsed: state.retryCount,
    recentPostings7dPct: recent7dPct,
    disclosedPayCount: salaryStats.disclosedPayCount,
    payDisclosureSharePct: salaryStats.payDisclosureSharePct,
    medianAnnualPayFormatted: formatCurrencyValue(salaryStats.medianAnnualPay, state.currency),
    middle50Formatted:
      salaryStats.middle50Min != null && salaryStats.middle50Max != null
        ? `${formatCurrencyValue(salaryStats.middle50Min, state.currency)} – ${formatCurrencyValue(
            salaryStats.middle50Max,
            state.currency
          )}`
        : "Insufficient disclosed pay records",
    topEmployers,
    topSkills: rankedSkills,
    baselineOutlook: suggestBaselineOutlook(
      totalPostings,
      salaryStats.payDisclosureSharePct,
      topEmployers.length
    ),
    apiSources: state.apiSourcesQueried,
    apiWarnings: state.apiWarnings,
    batchesProcessed: state.batchExtractions.length,
    confidenceRules: CONFIDENCE_THRESHOLDS_DOC,
  };

  const { data: narrative } = await invokeStructuredOutput(
    MarketBriefNarrativeSchema,
    `You are a senior Customer Success Market Analyst at a recruitment technology platform.
Write a crisp, evidence-backed Talent Market Brief strictly grounded in the computed metrics provided.
CRITICAL RULES:
1. Never invent statistics or posting counts not present in the provided metrics.
2. Every insight must reference the exact number of supporting postings (postingsBehind <= totalPostingsAnalysed) and assign a calibrated confidence tag (${CONFIDENCE_THRESHOLDS_DOC}).
3. If totalPostingsAnalysed < 8 after retries, clearly explain the thin evidence in summary, insights, and assumptions.
4. Hiring outlook must be exactly one of: "Favourable", "Competitive", or "Hard to fill" with a single-line reason.`,
    `Computed Market Data:\n${JSON.stringify(metricsContext, null, 2)}`
  );

  // Deterministically recalibrate every insight's confidence tag against actual posting/pay counts
  const calibratedInsights = narrative.insights.map((ins) => {
    const cappedCount = Math.min(ins.postingsBehind, totalPostings);
    const isPay = /\b(pay|salary|compensation|wage|band)\b/i.test(`${ins.title} ${ins.finding}`);
    return {
      ...ins,
      postingsBehind: cappedCount,
      confidence: classifyConfidence(
        isPay ? Math.min(cappedCount, salaryStats.disclosedPayCount) : cappedCount,
        isPay
      ),
    };
  });

  const questionsAsked = state.clarifyingQuestions.map((q, idx) => ({
    question: q,
    answer: resolveAnswer(state.clarifyingAnswers, q, idx, "No specific preference given"),
  }));

  const assumptions = [...narrative.assumptions];
  if (state.retryCount > 0) {
    assumptions.push(
      `Search was broadened ${state.retryCount} time(s) because initial results were below ${MIN_RELEVANT_POSTINGS} postings.`
    );
  }
  if (totalPostings < MIN_RELEVANT_POSTINGS) {
    assumptions.push(
      `Only ${totalPostings} unique relevant postings were available across live public APIs after ${state.retryCount} broadening pass(es); treat figures as directional.`
    );
  }
  if (state.apiWarnings.length > 0) {
    assumptions.push(...state.apiWarnings);
  }

  const brief: MarketBrief = {
    role: state.effectiveRole || state.role,
    location: state.effectiveLocation || state.location,
    seniority: state.seniority || "Not specified",
    workMode: state.workMode || "Any",
    currency: state.currency,
    generatedAt: nowIso(),
    summary: narrative.summary,
    metrics: {
      totalPostingsAnalysed: totalPostings,
      recentPostings7dPct: recent7dPct,
      medianAnnualPay: salaryStats.medianAnnualPay,
      middle50Min: salaryStats.middle50Min,
      middle50Max: salaryStats.middle50Max,
      payDisclosureSharePct: salaryStats.payDisclosureSharePct,
      disclosedPayCount: salaryStats.disclosedPayCount,
      topEmployers,
    },
    insights: calibratedInsights,
    recommendations: {
      suggestedTitle: narrative.suggestedJobTitle,
      salaryBand: narrative.recommendedSalaryBand,
      topSkillsToLead: rankedSkills.slice(0, 6),
    },
    hiringOutlook: {
      label: narrative.hiringOutlook,
      reason: narrative.hiringOutlookReason,
    },
    runNotes: {
      questionsAsked,
      postingsAnalysed: totalPostings,
      retriesUsed: state.retryCount,
      batchesProcessed: state.batchExtractions.length,
      apiSources: state.apiSourcesQueried,
      assumptions: Array.from(new Set(assumptions)),
      confidenceThresholds: CONFIDENCE_THRESHOLDS_DOC,
    },
  };

  return {
    brief,
    briefMarkdown: formatBriefAsMarkdown(brief),
    trace: traceStep(
      "merge_and_write_brief",
      "completed",
      `Generated structured brief (${brief.hiringOutlook.label}) backed by ${totalPostings} postings.`
    ),
  };
}

// Conditional Edge 1: Clarify ambiguous request or skip straight to search planning
function routeAfterClarity(state: ScoutState): "clarify_with_user" | "plan_search" {
  const needsClarification =
    state.clarityDecision &&
    !state.clarityDecision.isClear &&
    state.clarityDecision.clarifyingQuestions.length > 0;
  return needsClarification ? "clarify_with_user" : "plan_search";
}

// Optional Conditional Edge: Pause to approve/edit search plan when requested
function routeAfterPlan(state: ScoutState): "approve_search_plan" | "fetch_postings" {
  return state.requirePlanApproval && !state.planApproved
    ? "approve_search_plan"
    : "fetch_postings";
}

// Conditional Edge 2: Broaden search (max 2 retries) or fan out batches via LangGraph Send()
function routeAfterFetch(state: ScoutState): string | Send[] {
  const postings = state.dedupedPostings;
  if (postings.length < MIN_RELEVANT_POSTINGS && state.retryCount < MAX_FETCH_RETRIES) {
    return "broaden_search";
  }
  if (postings.length === 0) {
    return [new Send("analyze_batch", { batchIndex: 0, postings: [] })];
  }
  return createPostingBatches(postings).map(
    (batch, idx) => new Send("analyze_batch", { batchIndex: idx, postings: batch })
  );
}

export const memorySaver = new MemorySaver();
export const scoutStore = new InMemoryStore();

export function buildScoutGraph() {
  return new StateGraph(ScoutStateAnnotation)
    .addNode("intake_request", intakeRequestNode)
    .addNode("assess_clarity", assessClarityNode)
    .addNode("clarify_with_user", clarifyWithUserNode)
    .addNode("plan_search", planSearchNode)
    .addNode("approve_search_plan", approveSearchPlanNode)
    .addNode("fetch_postings", fetchPostingsNode)
    .addNode("broaden_search", broadenSearchNode)
    .addNode("analyze_batch", analyzeBatchNode)
    .addNode("merge_and_write_brief", mergeAndWriteBriefNode)
    .addEdge(START, "intake_request")
    .addEdge("intake_request", "assess_clarity")
    .addConditionalEdges("assess_clarity", routeAfterClarity, [
      "clarify_with_user",
      "plan_search",
    ])
    .addEdge("clarify_with_user", "plan_search")
    .addConditionalEdges("plan_search", routeAfterPlan, [
      "approve_search_plan",
      "fetch_postings",
    ])
    .addEdge("approve_search_plan", "fetch_postings")
    .addConditionalEdges("fetch_postings", routeAfterFetch, [
      "broaden_search",
      "analyze_batch",
    ])
    .addEdge("broaden_search", "fetch_postings")
    .addEdge("analyze_batch", "merge_and_write_brief")
    .addEdge("merge_and_write_brief", END)
    .compile({ checkpointer: memorySaver, store: scoutStore });
}

export const scoutGraph = buildScoutGraph();

export async function getUserPreferences(userId: string) {
  const item = await scoutStore.get(["preferences", userId], "profile");
  return item?.value ?? null;
}

const UNSAFE_KEYS = new Set(["__proto__", "constructor", "prototype"]);

export interface SerializedThreadCheckpoint {
  storage: Record<string, Record<string, [string, string, string?]>>;
  writes: Record<string, Record<string, [string, string, string, string?]>>;
}

/**
 * Exports a paused thread's MemorySaver entries so stateless serverless runtimes (e.g. Vercel)
 * can hydrate a fresh container before invoking Command({ resume }).
 */
export function exportThreadCheckpoint(
  threadId: string
): SerializedThreadCheckpoint | null {
  if (!threadId || UNSAFE_KEYS.has(threadId)) return null;
  const threadStorage = (memorySaver as any).storage?.[threadId];
  if (!threadStorage) return null;

  const storage: SerializedThreadCheckpoint["storage"] = {};
  for (const [ns, checkpoints] of Object.entries(threadStorage as Record<string, any>)) {
    if (UNSAFE_KEYS.has(ns)) continue;
    storage[ns] = {};
    for (const [cpId, tuple] of Object.entries(checkpoints as Record<string, any>)) {
      if (UNSAFE_KEYS.has(cpId) || !Array.isArray(tuple)) continue;
      const [cpBytes, metaBytes, parentId] = tuple;
      storage[ns][cpId] = [
        Buffer.from(cpBytes).toString("base64"),
        Buffer.from(metaBytes).toString("base64"),
        ...(parentId !== undefined ? [String(parentId)] : []),
      ] as [string, string, string?];
    }
  }

  const writes: SerializedThreadCheckpoint["writes"] = {};
  const rawWrites = ((memorySaver as any).writes ?? {}) as Record<string, Record<string, any>>;
  for (const [compositeKey, writeMap] of Object.entries(rawWrites)) {
    try {
      const [keyThread] = JSON.parse(compositeKey);
      if (keyThread !== threadId) continue;
      writes[compositeKey] = {};
      for (const [wKey, rec] of Object.entries(writeMap)) {
        if (UNSAFE_KEYS.has(wKey) || !Array.isArray(rec)) continue;
        const [taskId, channel, valBytes, taskPath] = rec;
        writes[compositeKey][wKey] = [
          String(taskId),
          String(channel),
          Buffer.from(valBytes).toString("base64"),
          ...(taskPath !== undefined ? [String(taskPath)] : []),
        ] as [string, string, string, string?];
      }
    } catch {
      // ignore malformed write keys
    }
  }

  return { storage, writes };
}

export function importThreadCheckpoint(
  threadId: string,
  snapshot: SerializedThreadCheckpoint | undefined | null
) {
  if (!snapshot || !threadId || UNSAFE_KEYS.has(threadId)) return;
  const saver = memorySaver as any;
  if (saver.storage?.[threadId]) return; // Already present in persistent process memory

  const restoredNs = Object.create(null);
  for (const [ns, checkpoints] of Object.entries(snapshot.storage ?? {})) {
    if (UNSAFE_KEYS.has(ns)) continue;
    restoredNs[ns] = Object.create(null);
    for (const [cpId, tuple] of Object.entries(checkpoints ?? {})) {
      if (UNSAFE_KEYS.has(cpId) || !Array.isArray(tuple) || tuple.length < 2) continue;
      const [cpB64, metaB64, parentId] = tuple;
      restoredNs[ns][cpId] = [
        new Uint8Array(Buffer.from(cpB64, "base64")),
        new Uint8Array(Buffer.from(metaB64, "base64")),
        ...(parentId !== undefined ? [parentId] : []),
      ];
    }
  }
  saver.storage[threadId] = restoredNs;

  for (const [compositeKey, writeMap] of Object.entries(snapshot.writes ?? {})) {
    try {
      const [keyThread] = JSON.parse(compositeKey);
      if (keyThread !== threadId || UNSAFE_KEYS.has(compositeKey)) continue;
      const restoredWrites = Object.create(null);
      for (const [wKey, rec] of Object.entries(writeMap ?? {})) {
        if (UNSAFE_KEYS.has(wKey) || !Array.isArray(rec) || rec.length < 3) continue;
        const [taskId, channel, valB64, taskPath] = rec;
        restoredWrites[wKey] = [
          taskId,
          channel,
          new Uint8Array(Buffer.from(valB64, "base64")),
          ...(taskPath !== undefined ? [taskPath] : []),
        ];
      }
      saver.writes[compositeKey] = restoredWrites;
    } catch {
      // ignore invalid keys
    }
  }
}

/**
 * Single source of truth for the Architecture tab & interview walkthrough.
 */
export const GRAPH_SPEC = {
  confidenceThresholds: CONFIDENCE_THRESHOLDS_DOC,
  nodes: [
    {
      id: "intake_request",
      type: "node",
      description:
        "Stores hiring request fields into typed ScoutState and loads/saves user currency preferences via LangGraph InMemoryStore.",
    },
    {
      id: "assess_clarity",
      type: "decision",
      description:
        "Structured LLM check evaluating whether role and location are specific enough or require 1–3 targeted clarifying questions.",
    },
    {
      id: "clarify_with_user",
      type: "interrupt",
      description:
        "Pauses execution via LangGraph interrupt() on the MemorySaver thread until resumed with Command({ resume }).",
    },
    {
      id: "plan_search",
      type: "node",
      description:
        "Generates SearchPlan (title variants, location, date window, target postings, broadened fallbacks).",
    },
    {
      id: "approve_search_plan",
      type: "interrupt",
      description:
        "Optional second HITL pause allowing the CSM to approve or edit the search plan before API calls.",
    },
    {
      id: "fetch_postings",
      type: "tool",
      description:
        "Binds LangChain search_jobs_api tool to GeminiChatModel so the model decides query calls across Adzuna/RemoteOK/Remotive/Jobicy/Arbeitnow/Himalayas, then deduplicates.",
    },
    {
      id: "broaden_search",
      type: "retry",
      description:
        "Conditional retry loop (max 2 attempts) broadening title variants and geography when unique postings < 8.",
    },
    {
      id: "analyze_batch",
      type: "send",
      description:
        "Parallel fan-out node dispatched via LangGraph Send API to extract skills and market signals within context window limits.",
    },
    {
      id: "merge_and_write_brief",
      type: "output",
      description:
        "Computes deterministic salary stats (median, P25–P75), once-per-posting canonical skills, calibrated confidence tags, and structured JSON + Markdown brief.",
    },
  ],
  stateFields: [
    {
      field: "role, location, seniority, workMode, currency",
      purpose: "Typed hiring request parameters and target normalization currency.",
    },
    {
      field: "clarityDecision, clarifyingQuestions, clarifyingAnswers",
      purpose: "Clarity assessment and Step 2 HITL pause/resume payload.",
    },
    {
      field: "effectiveRole, effectiveLocation",
      purpose: "Refined search role and location after merging clarifying answers.",
    },
    {
      field: "searchPlan, planApproved",
      purpose: "Structured query strategy and optional plan approval flag.",
    },
    {
      field: "rawPostings, dedupedPostings, retryCount",
      purpose: "Fetched postings across attempts, deduplicated set, and max-2 retry counter.",
    },
    {
      field: "batchExtractions",
      purpose: "Accumulated parallel outputs from LangGraph Send batch workers.",
    },
    {
      field: "brief, briefMarkdown, trace",
      purpose: "Final validated MarketBrief JSON, formatted Markdown, and node-by-node execution log.",
    },
  ],
};

export { Command };
