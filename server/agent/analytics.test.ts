import test from "node:test";
import assert from "node:assert/strict";
import {
  canonicalizeSkill,
  classifyConfidence,
  computeSalaryStats,
  createPostingBatches,
  dedupePostings,
  formatBriefAsMarkdown,
  normalizeAndCountSkills,
  parseAndNormalizeSalary,
} from "./analytics.ts";
import {
  exportThreadCheckpoint,
  importThreadCheckpoint,
  memorySaver,
} from "./graph.ts";
import type { JobPosting, MarketBrief } from "./schemas.ts";

test("dedupePostings removes identical URLs and identical title+company+location", () => {
  const postings: JobPosting[] = [
    {
      id: "1",
      title: "Data Analyst",
      company: "Acme Corp",
      location: "Bangalore",
      remote: false,
      salaryRaw: "",
      salaryMinAnnual: null,
      salaryMaxAnnual: null,
      salaryCurrency: "INR",
      postedAt: "",
      url: "https://example.com/job/1",
      source: "Adzuna",
      descriptionSnippet: "",
      skillsExtracted: [],
    },
    {
      id: "2",
      title: "Data Analyst",
      company: "Acme Corp",
      location: "Bangalore",
      remote: false,
      salaryRaw: "",
      salaryMinAnnual: null,
      salaryMaxAnnual: null,
      salaryCurrency: "INR",
      postedAt: "",
      url: "https://other.com/job/2",
      source: "Remotive",
      descriptionSnippet: "",
      skillsExtracted: [],
    },
    {
      id: "3",
      title: "Senior Data Analyst",
      company: "Acme Corp",
      location: "Bangalore",
      remote: false,
      salaryRaw: "",
      salaryMinAnnual: null,
      salaryMaxAnnual: null,
      salaryCurrency: "INR",
      postedAt: "",
      url: "https://example.com/job/1",
      source: "Jobicy",
      descriptionSnippet: "",
      skillsExtracted: [],
    },
  ];
  const deduped = dedupePostings(postings);
  assert.equal(deduped.length, 1);
  assert.equal(deduped[0].id, "1");
});

test("parseAndNormalizeSalary handles hourly, monthly, LPA, and missing values safely", () => {
  const hourlyUsd = parseAndNormalizeSalary("$50 - $60 / hr", "USD");
  assert.ok(hourlyUsd);
  assert.equal(hourlyUsd.minAnnual, 50 * 2080);
  assert.equal(hourlyUsd.maxAnnual, 60 * 2080);

  const lpaInr = parseAndNormalizeSalary("₹12 - ₹18 LPA", "INR");
  assert.ok(lpaInr);
  assert.equal(lpaInr.minAnnual, 1_200_000);
  assert.equal(lpaInr.maxAnnual, 1_800_000);

  const missing = parseAndNormalizeSalary("Competitive salary", "USD");
  assert.equal(missing, null);
});

test("computeSalaryStats calculates median, P25, P75, and disclosure share", () => {
  const base: Omit<JobPosting, "id" | "salaryRaw"> = {
    title: "Data Analyst",
    company: "Corp",
    location: "Austin, TX",
    remote: false,
    salaryMinAnnual: null,
    salaryMaxAnnual: null,
    salaryCurrency: "USD",
    postedAt: "",
    url: "",
    source: "Remotive",
    descriptionSnippet: "",
    skillsExtracted: [],
  };

  const postings: JobPosting[] = [
    { ...base, id: "1", salaryRaw: "$80k - $80k" },
    { ...base, id: "2", salaryRaw: "$100k - $100k" },
    { ...base, id: "3", salaryRaw: "$120k - $120k" },
    { ...base, id: "4", salaryRaw: "$140k - $140k" },
    { ...base, id: "5", salaryRaw: "" },
  ];

  const stats = computeSalaryStats(postings, "USD");
  assert.equal(stats.disclosedPayCount, 4);
  assert.equal(stats.payDisclosureSharePct, 80);
  assert.equal(stats.medianAnnualPay, 110_000);
  assert.equal(stats.middle50Min, 95_000);
  assert.equal(stats.middle50Max, 125_000);
});

test("normalizeAndCountSkills merges variants and counts each skill once per posting", () => {
  assert.equal(canonicalizeSkill("Postgres"), "PostgreSQL");
  assert.equal(canonicalizeSkill("postgresql"), "PostgreSQL");
  assert.equal(canonicalizeSkill("PowerBI"), "Power BI");

  const ranked = normalizeAndCountSkills([
    ["Postgres", "PostgreSQL", "SQL", "sql"],
    ["postgresql", "Python", "PowerBI"],
    ["SQL", "Power BI"],
  ]);

  const pg = ranked.find((r) => r.skill === "PostgreSQL");
  const sql = ranked.find((r) => r.skill === "SQL");
  const pbi = ranked.find((r) => r.skill === "Power BI");

  assert.equal(pg?.postingCount, 2);
  assert.equal(sql?.postingCount, 2);
  assert.equal(pbi?.postingCount, 2);
});

test("classifyConfidence applies calibrated thresholds", () => {
  assert.equal(classifyConfidence(20, false), "High");
  assert.equal(classifyConfidence(10, false), "Medium");
  assert.equal(classifyConfidence(3, false), "Low");
  assert.equal(classifyConfidence(8, true), "High");
  assert.equal(classifyConfidence(4, true), "Medium");
});

test("formatBriefAsMarkdown renders all required brief sections", () => {
  const sampleBrief: MarketBrief = {
    role: "Data Analyst",
    location: "Bangalore",
    seniority: "Mid-level",
    workMode: "Hybrid",
    currency: "INR",
    generatedAt: "2026-12-12T12:00:00Z",
    summary: "Strong hiring volume for Data Analysts in Bangalore.",
    metrics: {
      totalPostingsAnalysed: 24,
      recentPostings7dPct: 50,
      medianAnnualPay: 1_400_000,
      middle50Min: 1_100_000,
      middle50Max: 1_800_000,
      payDisclosureSharePct: 33,
      disclosedPayCount: 8,
      topEmployers: [{ name: "Flipkart", count: 3 }],
    },
    insights: [
      {
        title: "SQL leads demand",
        finding: "SQL appears in 83% of postings.",
        confidence: "High",
        confidenceRationale: "20 postings behind finding",
        postingsBehind: 20,
      },
    ],
    recommendations: {
      suggestedTitle: "Data Analyst (SQL & BI)",
      salaryBand: "₹11.0 LPA – ₹18.0 LPA",
      topSkillsToLead: [{ skill: "SQL", postingCount: 20, sharePct: 83 }],
    },
    hiringOutlook: {
      label: "Competitive",
      reason: "Active employer demand requires competitive compensation.",
    },
    runNotes: {
      questionsAsked: [],
      postingsAnalysed: 24,
      retriesUsed: 0,
      batchesProcessed: 1,
      apiSources: ["Remotive API"],
      assumptions: [],
      confidenceThresholds: "High >= 15",
    },
  };

  const md = formatBriefAsMarkdown(sampleBrief);
  assert.ok(md.includes("## Hiring Outlook: Competitive"));
  assert.ok(md.includes("## Key Market Insights"));
  assert.ok(md.includes("## Recommendations for the Job Description"));
  assert.ok(md.includes("## Run Notes & Traceability"));
});

test("createPostingBatches splits >200 postings into context-safe batches <= 40", () => {
  const many: JobPosting[] = Array.from({ length: 245 }, (_, idx) => ({
    id: `job_${idx}`,
    title: "Data Analyst",
    company: `Company ${idx}`,
    location: "Austin, TX",
    remote: true,
    salaryRaw: "",
    salaryMinAnnual: null,
    salaryMaxAnnual: null,
    salaryCurrency: "USD",
    postedAt: "",
    url: "",
    source: "RemoteOK API",
    descriptionSnippet: "",
    skillsExtracted: [],
  }));

  const batches = createPostingBatches(many);
  assert.equal(batches.length, 7);
  assert.ok(batches.every((b) => b.length <= 40));
  assert.equal(
    batches.reduce((acc, b) => acc + b.length, 0),
    245
  );
});

test("exportThreadCheckpoint and importThreadCheckpoint preserve MemorySaver state across serverless instances", async () => {
  const threadId = `test-thread-${Date.now()}`;
  await memorySaver.put(
    { configurable: { thread_id: threadId, checkpoint_ns: "" } },
    {
      v: 4,
      id: "cp-1",
      ts: new Date().toISOString(),
      channel_values: { role: "Engineer", location: "Texas" },
      channel_versions: { role: 1, location: 1 },
      versions_seen: {},
    },
    { source: "input", step: 0, parents: {} }
  );

  const exported = exportThreadCheckpoint(threadId);
  assert.ok(exported);

  await memorySaver.deleteThread(threadId);
  assert.equal(
    await memorySaver.getTuple({ configurable: { thread_id: threadId } }),
    undefined
  );

  importThreadCheckpoint(threadId, exported);
  const restored = await memorySaver.getTuple({
    configurable: { thread_id: threadId },
  });
  assert.ok(restored);
  assert.equal(restored.checkpoint.channel_values.role, "Engineer");
  assert.equal(restored.checkpoint.channel_values.location, "Texas");

  await memorySaver.deleteThread(threadId);
});


