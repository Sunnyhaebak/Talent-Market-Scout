export type SupportedCurrency = "USD" | "INR" | "EUR" | "GBP" | "CAD" | "AUD";
export type ConfidenceLevel = "High" | "Medium" | "Low";
export type HiringOutlookLabel = "Favourable" | "Competitive" | "Hard to fill";

export interface JobPosting {
  id: string;
  title: string;
  company: string;
  location: string;
  remote?: boolean;
  salaryRaw?: string;
  salaryMinAnnual?: number | null;
  salaryMaxAnnual?: number | null;
  salaryCurrency?: string;
  postedAt?: string;
  url?: string;
  source: string;
  descriptionSnippet?: string;
  skillsExtracted?: string[];
}

export interface MarketInsight {
  title: string;
  finding: string;
  confidence: ConfidenceLevel;
  confidenceRationale: string;
  postingsBehind: number;
}

export interface MarketBrief {
  role: string;
  location: string;
  seniority: string;
  workMode: string;
  currency: SupportedCurrency;
  generatedAt: string;
  summary: string;
  metrics: {
    totalPostingsAnalysed: number;
    recentPostings7dPct: number;
    medianAnnualPay: number | null;
    middle50Min: number | null;
    middle50Max: number | null;
    payDisclosureSharePct: number;
    disclosedPayCount: number;
    topEmployers: Array<{ name: string; count: number }>;
  };
  insights: MarketInsight[];
  recommendations: {
    suggestedTitle: string;
    salaryBand: string;
    topSkillsToLead: Array<{
      skill: string;
      postingCount: number;
      sharePct: number;
    }>;
  };
  hiringOutlook: {
    label: HiringOutlookLabel;
    reason: string;
  };
  runNotes: {
    questionsAsked: Array<{ question: string; answer: string }>;
    postingsAnalysed: number;
    retriesUsed: number;
    batchesProcessed: number;
    apiSources: string[];
    assumptions: string[];
    confidenceThresholds: string;
  };
}

export interface SearchPlan {
  titleVariants: string[];
  location: string;
  dateRangeDays: number;
  targetPostings: number;
  broadenedTitleVariants: string[];
  broadenedLocation: string;
  rationale: string;
}

export interface RunTraceStep {
  timestamp: string;
  node: string;
  status: "completed" | "paused" | "retrying" | "error";
  summary: string;
}

export type ActiveInterrupt =
  | {
      type: "clarification";
      role: string;
      location: string;
      reasons: string[];
      questions: string[];
    }
  | {
      type: "plan_approval";
      searchPlan: SearchPlan;
    };

export interface ScoutOutcome {
  threadId: string;
  status: "interrupted" | "completed";
  interrupt: ActiveInterrupt | null;
  checkpoint?: unknown;
  nextNodes: string[];
  state: {
    role: string;
    location: string;
    effectiveRole: string;
    effectiveLocation: string;
    seniority: string;
    workMode: string;
    currency: SupportedCurrency;
    clarifyingQuestions: string[];
    clarifyingAnswers: Record<string, string>;
    searchPlan: SearchPlan | null;
    retryCount: number;
    postingsCount: number;
    postings: JobPosting[];
    apiSourcesQueried: string[];
    apiWarnings: string[];
    batchesProcessed: number;
    trace: RunTraceStep[];
    brief: MarketBrief | null;
    briefMarkdown: string;
  };
}

export interface SampleRunEntry {
  id: string;
  brief: MarketBrief | null;
  markdown: string;
  transcript: {
    input: Record<string, unknown>;
    clarificationTriggered: boolean;
    questionsAsked: string[];
    answersProvided: Record<string, string>;
    retriesUsed: number;
    postingsAnalysed: number;
    trace: RunTraceStep[];
  } | null;
}

export interface GraphSpecResponse {
  confidenceThresholds: string;
  nodes: Array<{
    id: string;
    type: string;
    description: string;
  }>;
  stateFields: Array<{
    field: string;
    purpose: string;
  }>;
}
