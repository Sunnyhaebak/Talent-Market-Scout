import { z } from "zod";

export const ConfidenceLevelSchema = z.enum(["High", "Medium", "Low"]);
export type ConfidenceLevel = z.infer<typeof ConfidenceLevelSchema>;

export const HiringOutlookValueSchema = z.enum([
  "Favourable",
  "Competitive",
  "Hard to fill",
]);
export type HiringOutlookValue = z.infer<typeof HiringOutlookValueSchema>;

export const SupportedCurrencySchema = z.enum([
  "USD",
  "INR",
  "EUR",
  "GBP",
  "CAD",
  "AUD",
]);
export type SupportedCurrency = z.infer<typeof SupportedCurrencySchema>;

export const HiringRequestInputSchema = z.object({
  role: z.string().trim().min(1, "Role is required"),
  location: z.string().trim().min(1, "Location is required"),
  seniority: z.string().trim().optional().default(""),
  workMode: z
    .enum(["Any", "Remote", "Hybrid", "On-site"])
    .optional()
    .default("Any"),
  currency: SupportedCurrencySchema.optional(),
  userId: z.string().trim().optional().default("default-csm"),
  requirePlanApproval: z.boolean().optional().default(false),
});
export type HiringRequestInput = z.infer<typeof HiringRequestInputSchema>;

export const ClarityDecisionSchema = z.object({
  isClear: z
    .boolean()
    .describe(
      "True if role and location are specific enough to run a targeted job market search without guessing major ambiguities."
    ),
  ambiguityReasons: z
    .array(z.string())
    .describe("Short bullet reasons why the request is ambiguous, if any."),
  clarifyingQuestions: z
    .array(z.string())
    .max(3)
    .describe(
      "1 to 3 targeted clarifying questions for the user when isClear is false. Empty array when isClear is true."
    ),
  normalizedRole: z
    .string()
    .describe("Best clean interpretation of the requested role title."),
  normalizedLocation: z
    .string()
    .describe("Best clean interpretation of the requested geography."),
});
export type ClarityDecision = z.infer<typeof ClarityDecisionSchema>;

export const SearchPlanSchema = z.object({
  titleVariants: z
    .array(z.string())
    .min(1)
    .max(5)
    .describe("Primary job title variants to query against jobs APIs."),
  location: z.string().describe("Primary geographic filter or Remote."),
  dateRangeDays: z
    .number()
    .int()
    .min(7)
    .max(90)
    .describe("Recency window in days."),
  targetPostings: z
    .number()
    .int()
    .min(10)
    .max(300)
    .describe("Target number of unique postings to gather."),
  broadenedTitleVariants: z
    .array(z.string())
    .min(1)
    .max(5)
    .describe("Broader fallback title variants if too few postings match."),
  broadenedLocation: z
    .string()
    .describe("Broader geography or remote fallback if local volume is low."),
  rationale: z
    .string()
    .describe("One-sentence rationale for this search strategy."),
});
export type SearchPlan = z.infer<typeof SearchPlanSchema>;

export const JobPostingSchema = z.object({
  id: z.string(),
  title: z.string(),
  company: z.string(),
  location: z.string(),
  remote: z.boolean().optional().default(false),
  salaryRaw: z.string().optional().default(""),
  salaryMinAnnual: z.number().nullable().optional().default(null),
  salaryMaxAnnual: z.number().nullable().optional().default(null),
  salaryCurrency: z.string().optional().default(""),
  postedAt: z.string().optional().default(""),
  url: z.string().optional().default(""),
  source: z.string(),
  descriptionSnippet: z.string().optional().default(""),
  skillsExtracted: z.array(z.string()).optional().default([]),
});
export type JobPosting = z.infer<typeof JobPostingSchema>;

export const BatchExtractionSchema = z.object({
  batchIndex: z.number().int(),
  postingSkills: z.array(
    z.object({
      postingId: z.string(),
      skills: z.array(z.string()).max(12),
    })
  ),
  salaryObservations: z.array(z.string()).max(8),
  demandSignals: z.array(z.string()).max(5),
});
export type BatchExtraction = z.infer<typeof BatchExtractionSchema>;

export const MarketInsightSchema = z.object({
  title: z.string(),
  finding: z.string(),
  confidence: ConfidenceLevelSchema,
  confidenceRationale: z.string(),
  postingsBehind: z.number().int().min(0),
});
export type MarketInsight = z.infer<typeof MarketInsightSchema>;

export const MarketBriefNarrativeSchema = z.object({
  summary: z
    .string()
    .describe("2 to 3 crisp sentences summarizing the market for this role and location."),
  insights: z
    .array(MarketInsightSchema)
    .min(3)
    .max(6)
    .describe(
      "Evidence-backed findings covering demand & volume, compensation, and skills, each tagged with confidence and posting count."
    ),
  suggestedJobTitle: z.string(),
  recommendedSalaryBand: z.string(),
  hiringOutlook: HiringOutlookValueSchema,
  hiringOutlookReason: z
    .string()
    .describe("Exactly one concise line explaining the hiring outlook."),
  assumptions: z.array(z.string()),
});

export const MarketBriefSchema = z.object({
  role: z.string(),
  location: z.string(),
  seniority: z.string(),
  workMode: z.string(),
  currency: SupportedCurrencySchema,
  generatedAt: z.string(),
  summary: z.string(),
  metrics: z.object({
    totalPostingsAnalysed: z.number().int(),
    recentPostings7dPct: z.number(),
    medianAnnualPay: z.number().nullable(),
    middle50Min: z.number().nullable(),
    middle50Max: z.number().nullable(),
    payDisclosureSharePct: z.number(),
    disclosedPayCount: z.number().int(),
    topEmployers: z.array(
      z.object({
        name: z.string(),
        count: z.number().int(),
      })
    ),
  }),
  insights: z.array(MarketInsightSchema),
  recommendations: z.object({
    suggestedTitle: z.string(),
    salaryBand: z.string(),
    topSkillsToLead: z.array(
      z.object({
        skill: z.string(),
        postingCount: z.number().int(),
        sharePct: z.number(),
      })
    ),
  }),
  hiringOutlook: z.object({
    label: HiringOutlookValueSchema,
    reason: z.string(),
  }),
  runNotes: z.object({
    questionsAsked: z.array(
      z.object({
        question: z.string(),
        answer: z.string(),
      })
    ),
    postingsAnalysed: z.number().int(),
    retriesUsed: z.number().int(),
    batchesProcessed: z.number().int(),
    apiSources: z.array(z.string()),
    assumptions: z.array(z.string()),
    confidenceThresholds: z.string(),
  }),
});
export type MarketBrief = z.infer<typeof MarketBriefSchema>;

export interface RunTraceStep {
  timestamp: string;
  node: string;
  status: "completed" | "paused" | "retrying" | "error";
  summary: string;
}

export interface BatchTaskPayload {
  batchIndex: number;
  postings: JobPosting[];
}
