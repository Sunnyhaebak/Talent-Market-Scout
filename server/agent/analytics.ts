import type {
  ConfidenceLevel,
  HiringOutlookValue,
  JobPosting,
  MarketBrief,
  SupportedCurrency,
} from "./schemas.ts";

// Deterministic reference FX rates relative to 1 USD for cross-currency normalization.
const USD_PER_UNIT: Record<SupportedCurrency, number> = {
  USD: 1,
  EUR: 1.08,
  GBP: 1.27,
  CAD: 0.72,
  AUD: 0.65,
  INR: 0.0118,
};

const CURRENCY_SYMBOLS: Record<SupportedCurrency, string> = {
  USD: "$",
  INR: "₹",
  EUR: "€",
  GBP: "£",
  CAD: "CA$",
  AUD: "A$",
};

const SKILL_ALIASES: Record<string, string> = {
  postgres: "PostgreSQL",
  postgresql: "PostgreSQL",
  psql: "PostgreSQL",
  mysql: "MySQL",
  sql: "SQL",
  tsql: "SQL",
  "t-sql": "SQL",
  python: "Python",
  "python 3": "Python",
  python3: "Python",
  js: "JavaScript",
  javascript: "JavaScript",
  ecmascript: "JavaScript",
  ts: "TypeScript",
  typescript: "TypeScript",
  reactjs: "React",
  "react.js": "React",
  react: "React",
  nodejs: "Node.js",
  "node.js": "Node.js",
  node: "Node.js",
  k8s: "Kubernetes",
  kubernetes: "Kubernetes",
  aws: "AWS",
  "amazon web services": "AWS",
  gcp: "Google Cloud",
  "google cloud": "Google Cloud",
  "google cloud platform": "Google Cloud",
  azure: "Azure",
  "microsoft azure": "Azure",
  powerbi: "Power BI",
  "power bi": "Power BI",
  tableau: "Tableau",
  excel: "Excel",
  "ms excel": "Excel",
  "microsoft excel": "Excel",
  looker: "Looker",
  snowflake: "Snowflake",
  dbt: "dbt",
  spark: "Apache Spark",
  "apache spark": "Apache Spark",
  pyspark: "Apache Spark",
  docker: "Docker",
  terraform: "Terraform",
  langgraph: "LangGraph",
  langchain: "LangChain",
  llm: "LLMs",
  llms: "LLMs",
  "generative ai": "Generative AI",
  genai: "Generative AI",
  "machine learning": "Machine Learning",
  ml: "Machine Learning",
  git: "Git",
  github: "Git",
  cicd: "CI/CD",
  "ci/cd": "CI/CD",
  fastapi: "FastAPI",
  django: "Django",
  pandas: "Pandas",
  numpy: "NumPy",
  r: "R",
  scala: "Scala",
  java: "Java",
  golang: "Go",
  go: "Go",
  "c++": "C++",
  cpp: "C++",
  "c#": "C#",
  csharp: "C#",
  etl: "ETL / Data Pipelines",
  "data pipelines": "ETL / Data Pipelines",
  airflow: "Apache Airflow",
  kafka: "Apache Kafka",
  statistics: "Statistics",
  "a/b testing": "A/B Testing",
  abtesting: "A/B Testing",
};

export function inferCurrencyForLocation(location: string): SupportedCurrency {
  const loc = location.toLowerCase();
  if (
    /\b(india|bangalore|bengaluru|mumbai|delhi|hyderabad|pune|chennai|noida|gurgaon)\b/.test(
      loc
    )
  ) {
    return "INR";
  }
  if (/\b(uk|united kingdom|london|manchester|edinburgh|britain)\b/.test(loc)) {
    return "GBP";
  }
  if (
    /\b(germany|berlin|munich|france|paris|netherlands|amsterdam|spain|madrid|europe|eu|ireland|dublin)\b/.test(
      loc
    )
  ) {
    return "EUR";
  }
  if (/\b(canada|toronto|vancouver|montreal)\b/.test(loc)) {
    return "CAD";
  }
  if (/\b(australia|sydney|melbourne|brisbane)\b/.test(loc)) {
    return "AUD";
  }
  return "USD";
}

export function dedupePostings(postings: JobPosting[]): JobPosting[] {
  const seenKeys = new Set<string>();
  const seenUrls = new Set<string>();
  const result: JobPosting[] = [];

  for (const posting of postings) {
    const cleanUrl = (posting.url || "").trim().toLowerCase();
    const compositeKey = `${posting.title.trim().toLowerCase()}::${posting.company
      .trim()
      .toLowerCase()}::${posting.location.trim().toLowerCase()}`;

    if (cleanUrl && seenUrls.has(cleanUrl)) {
      continue;
    }
    if (seenKeys.has(compositeKey)) {
      continue;
    }
    if (cleanUrl) {
      seenUrls.add(cleanUrl);
    }
    seenKeys.add(compositeKey);
    result.push(posting);
  }

  return result;
}

export interface ParsedSalary {
  minAnnual: number;
  maxAnnual: number;
  currency: SupportedCurrency;
}

export function convertCurrency(
  amount: number,
  from: SupportedCurrency,
  to: SupportedCurrency
): number {
  if (from === to) return Math.round(amount);
  const inUsd = amount * USD_PER_UNIT[from];
  return Math.round(inUsd / USD_PER_UNIT[to]);
}

export function parseAndNormalizeSalary(
  rawText: string,
  targetCurrency: SupportedCurrency,
  fallbackCurrency: SupportedCurrency = "USD"
): ParsedSalary | null {
  if (!rawText || typeof rawText !== "string") return null;
  const trimmed = rawText.trim();
  if (!trimmed || /not disclosed|competitive|negotiable|n\/a/i.test(trimmed)) {
    return null;
  }

  // Detect currency
  let detectedCurrency: SupportedCurrency = fallbackCurrency;
  if (/₹|inr|\blpa\b|\blakhs?\b/i.test(trimmed)) {
    detectedCurrency = "INR";
  } else if (/£|\bgbp\b/i.test(trimmed)) {
    detectedCurrency = "GBP";
  } else if (/€|\beur\b/i.test(trimmed)) {
    detectedCurrency = "EUR";
  } else if (/\bcad\b|ca\$/i.test(trimmed)) {
    detectedCurrency = "CAD";
  } else if (/\baud\b|a\$/i.test(trimmed)) {
    detectedCurrency = "AUD";
  } else if (/\$|\busd\b/i.test(trimmed)) {
    detectedCurrency = "USD";
  }

  // Detect period
  const isHourly = /(\/hr|\/hour|per hour|an hour|\bhourly\b|\bhr\b)/i.test(trimmed);
  const isMonthly = /(\/mo|\/month|per month|a month|\bmonthly\b)/i.test(trimmed);
  const isLpa = /(\blpa\b|lakhs?\s*(per\s*annum|pa|\/yr)?)/i.test(trimmed);

  // Extract numbers like 120k, 85,000, 14.5
  const matches = Array.from(
    trimmed.matchAll(/(\d+(?:[.,]\d+)?)\s*(k|m|lpa|lakhs?)?/gi)
  );
  const values: number[] = [];
  for (const m of matches) {
    const rawNum = parseFloat(m[1].replace(/,/g, ""));
    if (!Number.isFinite(rawNum) || rawNum <= 0) continue;
    const suffix = (m[2] || "").toLowerCase();
    let val = rawNum;
    if (suffix === "k") val *= 1000;
    else if (suffix === "m") val *= 1_000_000;
    else if (suffix.startsWith("l")) val *= 100_000;
    values.push(val);
  }

  if (values.length === 0) return null;

  let minVal = values[0];
  let maxVal = values.length > 1 ? Math.max(values[0], values[1]) : values[0];
  if (values.length > 1 && values[1] < values[0]) {
    minVal = values[1];
    maxVal = values[0];
  }

  // Apply multiplier based on explicit or inferred period
  if (isLpa) {
    // If "12 - 18 LPA" already had suffix "LPA" only on the second number, scale the first too
    if (minVal < 500) minVal *= 100_000;
    if (maxVal < 500) maxVal *= 100_000;
  } else if (isHourly || (!isMonthly && maxVal <= 250 && detectedCurrency !== "INR")) {
    minVal *= 2080;
    maxVal *= 2080;
  } else if (isMonthly) {
    minVal *= 12;
    maxVal *= 12;
  } else if (detectedCurrency === "INR" && maxVal < 200) {
    // Common Indian notation like "12 - 18" meaning LPA when currency is INR
    minVal *= 100_000;
    maxVal *= 100_000;
  }

  // Sanity guard against corrupted parses (e.g. years like "2026" or absurd numbers)
  const normMin = convertCurrency(minVal, detectedCurrency, targetCurrency);
  const normMax = convertCurrency(maxVal, detectedCurrency, targetCurrency);
  const minFloor = targetCurrency === "INR" ? 120_000 : 12_000;
  const maxCeiling = targetCurrency === "INR" ? 30_000_000 : 1_200_000;

  if (normMin < minFloor || normMax > maxCeiling || normMax < normMin) {
    return null;
  }

  return {
    minAnnual: normMin,
    maxAnnual: normMax,
    currency: targetCurrency,
  };
}

function quantile(sorted: number[], q: number): number {
  if (sorted.length === 0) return 0;
  const pos = (sorted.length - 1) * q;
  const base = Math.floor(pos);
  const rest = pos - base;
  if (sorted[base + 1] !== undefined) {
    return Math.round(sorted[base] + rest * (sorted[base + 1] - sorted[base]));
  }
  return Math.round(sorted[base]);
}

export interface SalaryStats {
  disclosedPayCount: number;
  totalCount: number;
  payDisclosureSharePct: number;
  medianAnnualPay: number | null;
  middle50Min: number | null;
  middle50Max: number | null;
  currency: SupportedCurrency;
}

export function computeSalaryStats(
  postings: JobPosting[],
  targetCurrency: SupportedCurrency
): SalaryStats {
  const midpoints: number[] = [];
  for (const p of postings) {
    let minA = p.salaryMinAnnual;
    let maxA = p.salaryMaxAnnual;

    if (
      (minA == null || maxA == null) &&
      p.salaryRaw &&
      p.salaryRaw.trim().length > 0
    ) {
      const parsed = parseAndNormalizeSalary(
        p.salaryRaw,
        targetCurrency,
        (p.salaryCurrency as SupportedCurrency) || "USD"
      );
      if (parsed) {
        minA = parsed.minAnnual;
        maxA = parsed.maxAnnual;
      }
    } else if (
      minA != null &&
      maxA != null &&
      p.salaryCurrency &&
      p.salaryCurrency !== targetCurrency
    ) {
      const src = (p.salaryCurrency.toUpperCase() as SupportedCurrency) || "USD";
      if (src in USD_PER_UNIT) {
        minA = convertCurrency(minA, src, targetCurrency);
        maxA = convertCurrency(maxA, src, targetCurrency);
      }
    }

    if (minA != null && maxA != null && minA > 0 && maxA >= minA) {
      midpoints.push(Math.round((minA + maxA) / 2));
    } else if (minA != null && minA > 0) {
      midpoints.push(Math.round(minA));
    } else if (maxA != null && maxA > 0) {
      midpoints.push(Math.round(maxA));
    }
  }

  midpoints.sort((a, b) => a - b);
  const totalCount = postings.length;
  const disclosedPayCount = midpoints.length;
  const payDisclosureSharePct =
    totalCount > 0 ? Math.round((disclosedPayCount / totalCount) * 100) : 0;

  if (disclosedPayCount === 0) {
    return {
      disclosedPayCount: 0,
      totalCount,
      payDisclosureSharePct: 0,
      medianAnnualPay: null,
      middle50Min: null,
      middle50Max: null,
      currency: targetCurrency,
    };
  }

  return {
    disclosedPayCount,
    totalCount,
    payDisclosureSharePct,
    medianAnnualPay: quantile(midpoints, 0.5),
    middle50Min: quantile(midpoints, 0.25),
    middle50Max: quantile(midpoints, 0.75),
    currency: targetCurrency,
  };
}

export function canonicalizeSkill(raw: string): string {
  const cleaned = raw.trim().replace(/\s+/g, " ");
  if (!cleaned) return "";
  const lower = cleaned.toLowerCase();
  if (SKILL_ALIASES[lower]) {
    return SKILL_ALIASES[lower];
  }
  // Title-case unknown multi-word or preserve acronyms
  if (cleaned.length <= 4 && cleaned === cleaned.toUpperCase()) {
    return cleaned;
  }
  return cleaned
    .split(" ")
    .map((w) => (w.length > 0 ? w[0].toUpperCase() + w.slice(1) : w))
    .join(" ");
}

export interface RankedSkill {
  skill: string;
  postingCount: number;
  sharePct: number;
}

/**
 * Counts each canonicalized skill at most ONCE per job posting.
 */
export function normalizeAndCountSkills(
  postingSkillLists: string[][],
  topN = 10
): RankedSkill[] {
  const totalPostings = postingSkillLists.length;
  if (totalPostings === 0) return [];

  const counts = new Map<string, number>();

  for (const rawSkills of postingSkillLists) {
    const uniqueInPosting = new Set<string>();
    for (const s of rawSkills) {
      const canonical = canonicalizeSkill(s);
      if (canonical && canonical.length >= 2 && canonical.length <= 36) {
        uniqueInPosting.add(canonical);
      }
    }
    for (const skill of uniqueInPosting) {
      counts.set(skill, (counts.get(skill) ?? 0) + 1);
    }
  }

  return Array.from(counts.entries())
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, topN)
    .map(([skill, postingCount]) => ({
      skill,
      postingCount,
      sharePct: Math.round((postingCount / totalPostings) * 100),
    }));
}

export function extractDeterministicSkills(text: string): string[] {
  if (!text) return [];
  const lower = text.toLowerCase();
  const matched = new Set<string>();
  for (const [alias, canonical] of Object.entries(SKILL_ALIASES)) {
    const escaped = alias.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const regex = new RegExp(`(^|[^a-z0-9+])${escaped}([^a-z0-9+]|$)`, "i");
    if (regex.test(lower)) {
      matched.add(canonical);
    }
  }
  return Array.from(matched);
}

export function computeTopEmployers(
  postings: JobPosting[],
  limit = 6
): Array<{ name: string; count: number }> {
  const counts = new Map<string, number>();
  for (const p of postings) {
    const name = (p.company || "Confidential Employer").trim();
    if (!name) continue;
    counts.set(name, (counts.get(name) ?? 0) + 1);
  }
  return Array.from(counts.entries())
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, limit)
    .map(([name, count]) => ({ name, count }));
}

export function computeRecentSharePct(postings: JobPosting[], days = 7): number {
  if (postings.length === 0) return 0;
  const cutoff = Date.now() - days * 86_400_000;
  let recent = 0;
  let parseable = 0;
  for (const p of postings) {
    if (!p.postedAt) continue;
    const ts = Date.parse(p.postedAt);
    if (!Number.isNaN(ts)) {
      parseable++;
      if (ts >= cutoff) recent++;
    }
  }
  if (parseable === 0) return 0;
  return Math.round((recent / parseable) * 100);
}

export const CONFIDENCE_THRESHOLDS_DOC =
  "High: >= 15 supporting postings (or >= 8 disclosed pay points); Medium: 5–14 supporting postings; Low: < 5 supporting postings (directional only).";

export function classifyConfidence(
  postingsBehind: number,
  isCompensation = false
): ConfidenceLevel {
  if (isCompensation) {
    if (postingsBehind >= 8) return "High";
    if (postingsBehind >= 3) return "Medium";
    return "Low";
  }
  if (postingsBehind >= 15) return "High";
  if (postingsBehind >= 5) return "Medium";
  return "Low";
}

export function suggestBaselineOutlook(
  totalPostings: number,
  payDisclosureSharePct: number,
  uniqueEmployers: number
): HiringOutlookValue {
  if (totalPostings < 6) return "Hard to fill";
  if (totalPostings >= 25 && uniqueEmployers >= 12 && payDisclosureSharePct >= 35) {
    return "Competitive";
  }
  if (totalPostings >= 15 && uniqueEmployers >= 8) {
    return "Competitive";
  }
  return "Favourable";
}

export function formatCurrencyValue(
  amount: number | null,
  currency: SupportedCurrency
): string {
  if (amount == null) return "Not disclosed";
  const sym = CURRENCY_SYMBOLS[currency] || `${currency} `;
  if (currency === "INR") {
    const lpa = amount / 100_000;
    return `${sym}${lpa.toFixed(1)} LPA (${sym}${amount.toLocaleString("en-IN")}/yr)`;
  }
  return `${sym}${amount.toLocaleString("en-US")}/yr`;
}

export function createPostingBatches(postings: JobPosting[]): JobPosting[][] {
  if (postings.length === 0) return [];
  const batchSize = postings.length > 200 ? 40 : 25;
  const batches: JobPosting[][] = [];
  for (let i = 0; i < postings.length; i += batchSize) {
    batches.push(postings.slice(i, i + batchSize));
  }
  return batches;
}

export function formatBriefAsMarkdown(brief: MarketBrief): string {
  const m = brief.metrics;
  const medianStr = formatCurrencyValue(m.medianAnnualPay, brief.currency);
  const bandStr =
    m.disclosedPayCount === 1 && m.middle50Min != null
      ? `Single disclosed benchmark (${formatCurrencyValue(
          m.middle50Min,
          brief.currency
        )})`
      : m.middle50Min != null && m.middle50Max != null
      ? `${formatCurrencyValue(m.middle50Min, brief.currency)} – ${formatCurrencyValue(
          m.middle50Max,
          brief.currency
        )}`
      : "Insufficient disclosed pay data";

  const lines: string[] = [
    `# Talent Market Brief: ${brief.role} — ${brief.location}`,
    ``,
    `**Generated:** ${brief.generatedAt} · **Currency:** ${brief.currency} · **Postings Analysed:** ${m.totalPostingsAnalysed}`,
    ``,
    `## Hiring Outlook: ${brief.hiringOutlook.label}`,
    `${brief.hiringOutlook.reason}`,
    ``,
    `## Executive Summary`,
    brief.summary,
    ``,
    `## Market Snapshot`,
    `| Metric | Value |`,
    `| --- | --- |`,
    `| Relevant Postings Analysed | ${m.totalPostingsAnalysed} |`,
    `| Posted Within Last 7 Days | ${m.recentPostings7dPct}% |`,
    `| Median Annual Pay (${brief.currency}) | ${medianStr} |`,
    `| Middle 50% Range (P25–P75) | ${bandStr} |`,
    `| Pay Disclosure Share | ${m.payDisclosureSharePct}% (${m.disclosedPayCount}/${m.totalPostingsAnalysed} postings) |`,
    ``,
    `### Top Hiring Employers`,
    ...(m.topEmployers.length > 0
      ? m.topEmployers.map((e) => `- **${e.name}** — ${e.count} open posting(s)`)
      : [`- No employer concentration detected in sampled postings.`]),
    ``,
    `## Key Market Insights`,
    ...brief.insights.map(
      (ins) =>
        `- **[${ins.confidence} Confidence · ${ins.postingsBehind} postings]** **${ins.title}:** ${ins.finding} _(${ins.confidenceRationale})_`
    ),
    ``,
    `## Recommendations for the Job Description`,
    `- **Suggested Job Title:** ${brief.recommendations.suggestedTitle}`,
    `- **Recommended Salary Band:** ${brief.recommendations.salaryBand}`,
    `- **Top Skills to Lead With:**`,
    ...brief.recommendations.topSkillsToLead.map(
      (s) =>
        `  - **${s.skill}** — present in ${s.postingCount} posting(s) (${s.sharePct}%)`
    ),
    ``,
    `## Run Notes & Traceability`,
    `- **Postings Analysed:** ${brief.runNotes.postingsAnalysed}`,
    `- **Broadening Retries Used:** ${brief.runNotes.retriesUsed} (max 2)`,
    `- **Parallel Analysis Batches:** ${brief.runNotes.batchesProcessed}`,
    `- **APIs Queried:** ${brief.runNotes.apiSources.join(", ") || "None"}`,
    `- **Confidence Thresholds:** ${brief.runNotes.confidenceThresholds}`,
  ];

  if (brief.runNotes.questionsAsked.length > 0) {
    lines.push(`- **Clarifying Questions & User Answers:**`);
    for (const qa of brief.runNotes.questionsAsked) {
      lines.push(`  - *Q:* ${qa.question} → *A:* ${qa.answer}`);
    }
  } else {
    lines.push(`- **Clarifying Questions:** Skipped (request was specific enough).`);
  }

  if (brief.runNotes.assumptions.length > 0) {
    lines.push(`- **Assumptions & Caveats:**`);
    for (const a of brief.runNotes.assumptions) {
      lines.push(`  - ${a}`);
    }
  }

  return lines.join("\n");
}
