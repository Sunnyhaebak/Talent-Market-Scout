import { Annotation } from "@langchain/langgraph";
import type {
  BatchExtraction,
  ClarityDecision,
  JobPosting,
  MarketBrief,
  RunTraceStep,
  SearchPlan,
  SupportedCurrency,
} from "./schemas.ts";

/**
 * Explicit typed LangGraph StateGraph schema for Talent Market Scout.
 * Every field can be explained independently during live architecture walkthroughs.
 */
export const ScoutStateAnnotation = Annotation.Root({
  // Step 1: Intake fields
  role: Annotation<string>({
    reducer: (_, next) => next,
    default: () => "",
  }),
  location: Annotation<string>({
    reducer: (_, next) => next,
    default: () => "",
  }),
  seniority: Annotation<string>({
    reducer: (_, next) => next,
    default: () => "",
  }),
  workMode: Annotation<string>({
    reducer: (_, next) => next,
    default: () => "Any",
  }),
  currency: Annotation<SupportedCurrency>({
    reducer: (_, next) => next,
    default: () => "USD",
  }),
  userId: Annotation<string>({
    reducer: (_, next) => next,
    default: () => "default-csm",
  }),
  requirePlanApproval: Annotation<boolean>({
    reducer: (_, next) => next,
    default: () => false,
  }),

  // Step 2: Clarity assessment & Human-in-the-Loop pause state
  clarityDecision: Annotation<ClarityDecision | null>({
    reducer: (_, next) => next,
    default: () => null,
  }),
  clarifyingQuestions: Annotation<string[]>({
    reducer: (_, next) => next,
    default: () => [],
  }),
  clarifyingAnswers: Annotation<Record<string, string>>({
    reducer: (prev, next) => ({ ...prev, ...next }),
    default: () => ({}),
  }),
  effectiveRole: Annotation<string>({
    reducer: (_, next) => next,
    default: () => "",
  }),
  effectiveLocation: Annotation<string>({
    reducer: (_, next) => next,
    default: () => "",
  }),

  // Step 3: Search planning, optional second HITL pause, and retry loop
  searchPlan: Annotation<SearchPlan | null>({
    reducer: (_, next) => next,
    default: () => null,
  }),
  planApproved: Annotation<boolean>({
    reducer: (_, next) => next,
    default: () => false,
  }),
  retryCount: Annotation<number>({
    reducer: (_, next) => next,
    default: () => 0,
  }),
  rawPostings: Annotation<JobPosting[]>({
    reducer: (prev, next) => [...prev, ...next],
    default: () => [],
  }),
  dedupedPostings: Annotation<JobPosting[]>({
    reducer: (_, next) => next,
    default: () => [],
  }),
  apiSourcesQueried: Annotation<string[]>({
    reducer: (prev, next) => Array.from(new Set([...prev, ...next])),
    default: () => [],
  }),
  apiWarnings: Annotation<string[]>({
    reducer: (prev, next) => Array.from(new Set([...prev, ...next])),
    default: () => [],
  }),

  // Step 4: Parallel batch analysis via LangGraph Send API
  batchExtractions: Annotation<BatchExtraction[]>({
    reducer: (prev, next) => [...prev, ...next],
    default: () => [],
  }),

  // Step 5: Final structured market brief & markdown output
  brief: Annotation<MarketBrief | null>({
    reducer: (_, next) => next,
    default: () => null,
  }),
  briefMarkdown: Annotation<string>({
    reducer: (_, next) => next,
    default: () => "",
  }),

  // Execution trace for transparent observability & run notes
  trace: Annotation<RunTraceStep[]>({
    reducer: (prev, next) => [...prev, ...next],
    default: () => [],
  }),
});

export type ScoutState = typeof ScoutStateAnnotation.State;
