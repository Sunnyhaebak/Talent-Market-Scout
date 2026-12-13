import { tool } from "@langchain/core/tools";
import { z } from "zod";
import {
  extractDeterministicSkills,
  inferCurrencyForLocation,
  parseAndNormalizeSalary,
} from "./analytics.ts";
import type { JobPosting, SupportedCurrency } from "./schemas.ts";

export interface JobsToolResult {
  sourceName: string;
  queryUsed: string;
  locationUsed: string;
  postings: JobPosting[];
  warnings: string[];
}

// Short-lived in-memory HTTP cache so broadening retries don't trigger rate limits (e.g. Arbeitnow 429).
const responseCache = new Map<
  string,
  { expiresAt: number; status: number; body: string }
>();

async function fetchJsonCached(
  url: string,
  timeoutMs = 8000,
  maxAttempts = 2
): Promise<{ ok: boolean; status: number; data: any }> {
  const cached = responseCache.get(url);
  if (cached && cached.expiresAt > Date.now()) {
    return {
      ok: cached.status >= 200 && cached.status < 300,
      status: cached.status,
      data: JSON.parse(cached.body),
    };
  }

  let lastErr: unknown;
  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    try {
      const res = await fetch(url, {
        headers: {
          "User-Agent": "TalentMarketScoutAgent/1.0",
          Accept: "application/json",
        },
        signal: AbortSignal.timeout(timeoutMs),
      });

      if (res.status === 429 || res.status >= 500) {
        if (attempt < maxAttempts - 1) {
          await new Promise((r) => setTimeout(r, 600 * (attempt + 1)));
          continue;
        }
        return { ok: false, status: res.status, data: null };
      }

      const text = await res.text();
      if (res.ok) {
        responseCache.set(url, {
          expiresAt: Date.now() + 60_000,
          status: res.status,
          body: text,
        });
      }
      return {
        ok: res.ok,
        status: res.status,
        data: res.ok ? JSON.parse(text) : null,
      };
    } catch (err) {
      lastErr = err;
      if (attempt < maxAttempts - 1) {
        await new Promise((r) => setTimeout(r, 500 * (attempt + 1)));
      }
    }
  }

  throw lastErr instanceof Error
    ? lastErr
    : new Error("Upstream jobs API request failed");
}

function stripHtml(html: string): string {
  return html
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ")
    .trim();
}

function inferAdzunaCountry(location: string): string {
  const loc = location.toLowerCase();
  if (/\b(india|bangalore|bengaluru|mumbai|delhi|hyderabad|pune|chennai|noida)\b/.test(loc)) return "in";
  if (/\b(uk|united kingdom|london|manchester|edinburgh)\b/.test(loc)) return "gb";
  if (/\b(germany|berlin|munich|frankfurt|hamburg)\b/.test(loc)) return "de";
  if (/\b(canada|toronto|vancouver|montreal)\b/.test(loc)) return "ca";
  if (/\b(australia|sydney|melbourne)\b/.test(loc)) return "au";
  return "us";
}

// Strip clarifying parentheticals (e.g. "(open to hybrid or remote)") so Adzuna's `where=` filter matches cleanly.
function sanitizeAdzunaLocation(location: string): string {
  const cleaned = location
    .replace(/\([^)]*\)/g, " ")
    .replace(/\b(hybrid or remote|remote within [a-z\s]+|open to remote|anywhere|worldwide|global)\b/gi, " ")
    .replace(/\s+/g, " ")
    .replace(/^[,;\s]+|[,;\s]+$/g, "")
    .trim();
  return !cleaned || /^remote$/i.test(cleaned) ? "" : cleaned;
}

function matchesLocationSoft(
  postingLoc: string,
  requestedLocation: string,
  isRemote: boolean
): boolean {
  const req = requestedLocation.toLowerCase().trim();
  if (!req || /\b(anywhere|global|worldwide)\b/.test(req)) return true;
  if (req === "remote" && isRemote) return true;

  const pLoc = postingLoc.toLowerCase();
  const tokens = req.split(/[,\s]+/).map((t) => t.trim()).filter((t) => t.length >= 2);
  if (tokens.some((t) => pLoc.includes(t))) return true;

  const regionMatchers: Array<[string[], RegExp]> = [
    [
      ["bangalore", "bengaluru", "india", "mumbai", "hyderabad", "pune", "delhi"],
      /\b(india|apac|asia|worldwide|anywhere|global|remote)\b/,
    ],
    [
      ["us", "usa", "texas", "austin", "dallas", "houston", "california", "ny", "seattle", "boise", "idaho"],
      /\b(usa|us|united states|north america|americas|worldwide|anywhere)\b/,
    ],
    [
      ["germany", "berlin", "munich", "europe", "eu", "uk", "london"],
      /\b(germany|europe|eu|uk|emea|worldwide|anywhere)\b/,
    ],
  ];

  return regionMatchers.some(
    ([cityTokens, boardPattern]) =>
      tokens.some((t) => cityTokens.includes(t)) && boardPattern.test(pLoc)
  );
}

const SENIORITY_STOP_WORDS = new Set([
  "senior", "junior", "mid", "lead", "staff", "principal", "associate", "remote", "hybrid", "full", "time",
]);

const TITLE_ALIASES: Record<string, string[]> = {
  analyst: ["analyst", "analytics", "bi", "intelligence"],
  engineer: ["engineer", "developer", "swe", "programmer", "architect"],
  developer: ["developer", "engineer", "swe", "programmer"],
  backend: ["backend", "back-end", "server", "api", "python", "go", "java", "distributed"],
  data: ["data", "analytics", "bi", "sql", "etl", "ml"],
};

function matchesRoleKeywords(title: string, description: string, query: string): boolean {
  const tokens = query
    .toLowerCase()
    .split(/\s+/)
    .map((w) => w.replace(/[^a-z0-9+#.-]/g, ""))
    .filter((w) => w.length >= 2);

  const core = tokens.filter((t) => !SENIORITY_STOP_WORDS.has(t));
  const checkTokens = core.length > 0 ? core : tokens;
  if (checkTokens.length === 0) return true;

  // Require at least one role keyword or title synonym directly in the job title to avoid false description-only hits.
  const titleLower = title.toLowerCase();
  const hasTitleAnchor = checkTokens.some(
    (t) => titleLower.includes(t) || TITLE_ALIASES[t]?.some((a) => titleLower.includes(a))
  );
  if (!hasTitleAnchor) return false;

  if (checkTokens.every((t) => titleLower.includes(t))) return true;
  const combined = `${titleLower} ${description.toLowerCase().slice(0, 600)}`;
  const hitCount = checkTokens.filter((t) => combined.includes(t)).length;
  return hitCount >= Math.max(1, Math.ceil(checkTokens.length * 0.7));
}

function buildNumericSalaryRaw(
  minVal: unknown,
  maxVal: unknown,
  currency: string,
  suffix = ""
): string {
  const min = Number(minVal);
  const max = Number(maxVal);
  const validMin = Number.isFinite(min) && min > 0 ? Math.round(min) : null;
  const validMax = Number.isFinite(max) && max > 0 ? Math.round(max) : null;
  if (!validMin && !validMax) return "";
  if (validMin && validMax && validMax > validMin) {
    return `${currency} ${validMin} - ${validMax}${suffix}`;
  }
  return `${currency} ${(validMin ?? validMax)!}${suffix}`;
}

interface BuildPostingInput {
  id: string;
  title: string;
  company: string;
  location: string;
  remote: boolean;
  salaryRaw: string;
  fallbackCurrency: SupportedCurrency;
  targetCurrency: SupportedCurrency;
  postedAt: string;
  url: string;
  source: string;
  description: string;
  apiTags?: unknown[];
}

function buildPosting(input: BuildPostingInput): JobPosting {
  const parsed = input.salaryRaw
    ? parseAndNormalizeSalary(input.salaryRaw, input.targetCurrency, input.fallbackCurrency)
    : null;
  const tags = Array.isArray(input.apiTags) ? input.apiTags.map(String) : [];

  return {
    id: input.id,
    title: input.title || "Untitled Role",
    company: input.company || "Confidential Employer",
    location: input.location,
    remote: input.remote,
    salaryRaw: input.salaryRaw,
    salaryMinAnnual: parsed?.minAnnual ?? null,
    salaryMaxAnnual: parsed?.maxAnnual ?? null,
    salaryCurrency: input.targetCurrency,
    postedAt: input.postedAt,
    url: input.url,
    source: input.source,
    descriptionSnippet: input.description.slice(0, 350),
    skillsExtracted: Array.from(
      new Set([...tags, ...extractDeterministicSkills(`${input.title} ${input.description}`)])
    ),
  };
}

/**
 * Shared adapter wrapper that guarantees HTTP errors or timeouts return clean warnings instead of crashing the graph.
 */
async function runBoardQuery(
  sourceName: string,
  query: string,
  location: string,
  fetcher: (warnings: string[]) => Promise<{ postings: JobPosting[]; locationUsed?: string }>
): Promise<JobsToolResult> {
  const warnings: string[] = [];
  try {
    const { postings, locationUsed } = await fetcher(warnings);
    return {
      sourceName,
      queryUsed: query,
      locationUsed: locationUsed || location,
      postings,
      warnings,
    };
  } catch (err) {
    warnings.push(`${sourceName} error: ${err instanceof Error ? err.message : String(err)}`);
    return {
      sourceName,
      queryUsed: query,
      locationUsed: location,
      postings: [],
      warnings,
    };
  }
}

function queryAdzuna(
  query: string,
  location: string,
  targetCurrency: SupportedCurrency,
  limit: number
): Promise<JobsToolResult> {
  return runBoardQuery("Adzuna API", query, location, async (warnings) => {
    const appId = process.env.ADZUNA_APP_ID?.trim();
    const appKey = process.env.ADZUNA_APP_KEY?.trim();
    if (!appId || !appKey) return { postings: [] };

    const country = inferAdzunaCountry(location);
    const whereParam = sanitizeAdzunaLocation(location);
    const whereQuery = whereParam ? `&where=${encodeURIComponent(whereParam)}` : "";
    const url = `https://api.adzuna.com/v1/api/jobs/${country}/search/1?app_id=${encodeURIComponent(
      appId
    )}&app_key=${encodeURIComponent(appKey)}&results_per_page=${Math.min(
      50,
      limit
    )}&what=${encodeURIComponent(query)}${whereQuery}&content-type=application/json`;

    const res = await fetchJsonCached(url);
    if (!res.ok) {
      warnings.push(`Adzuna HTTP ${res.status} for "${query}" in "${whereParam || country}"`);
      return { postings: [] };
    }

    const fallbackCurrency = inferCurrencyForLocation(location);
    const items = ((res.data ?? {}) as { results?: Array<Record<string, any>> }).results ?? [];
    const postings = items.map((item) => {
      const title = String(item.title ?? "Untitled Role");
      const desc = stripHtml(String(item.description ?? "")).slice(0, 1200);
      return buildPosting({
        id: `adzuna_${item.id ?? Math.random().toString(36).slice(2)}`,
        title,
        company: String(item.company?.display_name ?? "Confidential Employer"),
        location: String(item.location?.display_name ?? (whereParam || location)),
        remote: /remote/i.test(`${title} ${desc}`),
        salaryRaw: buildNumericSalaryRaw(item.salary_min, item.salary_max, fallbackCurrency),
        fallbackCurrency,
        targetCurrency,
        postedAt: String(item.created ?? ""),
        url: String(item.redirect_url ?? ""),
        source: "Adzuna API",
        description: desc,
      });
    });

    return { postings, locationUsed: whereParam || location };
  });
}

function queryRemotive(
  query: string,
  location: string,
  targetCurrency: SupportedCurrency,
  limit: number
): Promise<JobsToolResult> {
  return runBoardQuery("Remotive API", query, location, async (warnings) => {
    const url = `https://remotive.com/api/remote-jobs?search=${encodeURIComponent(
      query
    )}&limit=${Math.min(100, Math.max(30, limit))}`;
    const res = await fetchJsonCached(url);
    if (!res.ok) {
      warnings.push(`Remotive HTTP ${res.status}`);
      return { postings: [] };
    }

    const jobs = ((res.data ?? {}) as { jobs?: Array<Record<string, any>> }).jobs ?? [];
    const postings: JobPosting[] = [];
    for (const job of jobs) {
      const title = String(job.title ?? "");
      const desc = stripHtml(String(job.description ?? ""));
      const jobLoc = String(job.candidate_required_location ?? "Worldwide");
      if (!matchesRoleKeywords(title, desc, query) || !matchesLocationSoft(jobLoc, location, true)) {
        continue;
      }
      postings.push(
        buildPosting({
          id: `remotive_${job.id}`,
          title,
          company: String(job.company_name ?? "Unknown"),
          location: jobLoc,
          remote: true,
          salaryRaw: String(job.salary ?? "").trim(),
          fallbackCurrency: "USD",
          targetCurrency,
          postedAt: String(job.publication_date ?? ""),
          url: String(job.url ?? ""),
          source: "Remotive API",
          description: desc,
          apiTags: job.tags,
        })
      );
    }
    return { postings: postings.slice(0, limit) };
  });
}

function queryArbeitnow(
  query: string,
  location: string,
  targetCurrency: SupportedCurrency,
  limit: number
): Promise<JobsToolResult> {
  return runBoardQuery("Arbeitnow API", query, location, async (warnings) => {
    const postings: JobPosting[] = [];
    for (const page of [1, 2]) {
      const res = await fetchJsonCached(`https://www.arbeitnow.com/api/job-board-api?page=${page}`);
      if (!res.ok) {
        warnings.push(`Arbeitnow HTTP ${res.status} on page ${page}`);
        break;
      }
      const items = ((res.data ?? {}) as { data?: Array<Record<string, any>> }).data ?? [];
      for (const job of items) {
        const title = String(job.title ?? "");
        const desc = stripHtml(String(job.description ?? ""));
        const jobLoc = String(job.location ?? "");
        const isRemote = Boolean(job.remote);
        if (!matchesRoleKeywords(title, desc, query) || !matchesLocationSoft(jobLoc, location, isRemote)) {
          continue;
        }
        postings.push(
          buildPosting({
            id: `arbeitnow_${job.slug ?? Math.random().toString(36).slice(2)}`,
            title,
            company: String(job.company_name ?? "Unknown"),
            location: isRemote ? `${jobLoc} (Remote)` : jobLoc,
            remote: isRemote,
            salaryRaw: "",
            fallbackCurrency: "EUR",
            targetCurrency,
            postedAt: job.created_at ? new Date(Number(job.created_at) * 1000).toISOString() : "",
            url: String(job.url ?? ""),
            source: "Arbeitnow API",
            description: desc,
            apiTags: job.tags,
          })
        );
      }
      if (postings.length >= limit) break;
    }
    return { postings: postings.slice(0, limit) };
  });
}

function queryJobicy(
  query: string,
  location: string,
  targetCurrency: SupportedCurrency,
  limit: number
): Promise<JobsToolResult> {
  return runBoardQuery("Jobicy API", query, location, async (warnings) => {
    const primaryTag =
      query.toLowerCase().split(/\s+/).find((t) => t.length >= 3 && !SENIORITY_STOP_WORDS.has(t)) ||
      query;
    const url = `https://jobicy.com/api/v2/remote-jobs?count=${Math.min(
      50,
      Math.max(25, limit)
    )}&tag=${encodeURIComponent(primaryTag)}`;
    const res = await fetchJsonCached(url);
    if (!res.ok) {
      warnings.push(`Jobicy HTTP ${res.status}`);
      return { postings: [] };
    }

    const jobs = ((res.data ?? {}) as { jobs?: Array<Record<string, any>> }).jobs ?? [];
    const postings: JobPosting[] = [];
    for (const job of jobs) {
      const title = String(job.jobTitle ?? "");
      const desc = stripHtml(`${String(job.jobExcerpt ?? "")} ${String(job.jobDescription ?? "")}`);
      const jobLoc = String(job.jobGeo ?? "Anywhere");
      if (!matchesRoleKeywords(title, desc, query) || !matchesLocationSoft(jobLoc, location, true)) {
        continue;
      }
      const sCurr = (String(job.salaryCurrency || "USD").toUpperCase() as SupportedCurrency) || "USD";
      postings.push(
        buildPosting({
          id: `jobicy_${job.id}`,
          title,
          company: String(job.companyName ?? "Unknown"),
          location: jobLoc,
          remote: true,
          salaryRaw: buildNumericSalaryRaw(job.annualSalaryMin, job.annualSalaryMax, sCurr, " / year"),
          fallbackCurrency: sCurr,
          targetCurrency,
          postedAt: String(job.pubDate ?? ""),
          url: String(job.url ?? ""),
          source: "Jobicy API",
          description: desc,
        })
      );
    }
    return { postings: postings.slice(0, limit) };
  });
}

function queryHimalayas(
  query: string,
  location: string,
  targetCurrency: SupportedCurrency,
  limit: number
): Promise<JobsToolResult> {
  return runBoardQuery("Himalayas API", query, location, async (warnings) => {
    const res = await fetchJsonCached("https://himalayas.app/jobs/api?limit=50");
    if (!res.ok) {
      warnings.push(`Himalayas HTTP ${res.status}`);
      return { postings: [] };
    }

    const jobs = ((res.data ?? {}) as { jobs?: Array<Record<string, any>> }).jobs ?? [];
    const postings: JobPosting[] = [];
    for (const job of jobs) {
      const title = String(job.title ?? "");
      const desc = stripHtml(`${String(job.excerpt ?? "")} ${String(job.description ?? "")}`);
      const locArr = Array.isArray(job.locationRestrictions)
        ? job.locationRestrictions.map(String)
        : [];
      const jobLoc = locArr.length > 0 ? locArr.join(", ") : "Worldwide";
      if (!matchesRoleKeywords(title, desc, query) || !matchesLocationSoft(jobLoc, location, true)) {
        continue;
      }
      const sCurr = (String(job.currency || "USD").toUpperCase() as SupportedCurrency) || "USD";
      postings.push(
        buildPosting({
          id: `himalayas_${job.guid ?? Math.random().toString(36).slice(2)}`,
          title,
          company: String(job.companyName ?? "Unknown"),
          location: jobLoc,
          remote: true,
          salaryRaw: buildNumericSalaryRaw(job.minSalary, job.maxSalary, sCurr, " / year"),
          fallbackCurrency: sCurr,
          targetCurrency,
          postedAt: job.pubDate ? new Date(Number(job.pubDate) * 1000).toISOString() : "",
          url: String(job.applicationLink ?? job.guid ?? ""),
          source: "Himalayas API",
          description: desc,
        })
      );
    }
    return { postings: postings.slice(0, limit) };
  });
}

function queryRemoteOK(
  query: string,
  location: string,
  targetCurrency: SupportedCurrency,
  limit: number
): Promise<JobsToolResult> {
  return runBoardQuery("RemoteOK API", query, location, async (warnings) => {
    const res = await fetchJsonCached("https://remoteok.com/api");
    if (!res.ok) {
      warnings.push(`RemoteOK HTTP ${res.status}`);
      return { postings: [] };
    }

    const items = Array.isArray(res.data) ? res.data : [];
    const postings: JobPosting[] = [];
    for (const job of items) {
      if (!job || typeof job !== "object" || !job.position) continue;
      const title = String(job.position ?? "");
      const desc = stripHtml(String(job.description ?? ""));
      const jobLoc = String(job.location ?? "Worldwide").trim() || "Worldwide";
      if (!matchesRoleKeywords(title, desc, query) || !matchesLocationSoft(jobLoc, location, true)) {
        continue;
      }
      postings.push(
        buildPosting({
          id: `remoteok_${job.id ?? Math.random().toString(36).slice(2)}`,
          title,
          company: String(job.company ?? "Unknown"),
          location: jobLoc,
          remote: true,
          salaryRaw: buildNumericSalaryRaw(job.salary_min, job.salary_max, "USD", " / year"),
          fallbackCurrency: "USD",
          targetCurrency,
          postedAt: String(job.date ?? ""),
          url: String(job.url ?? job.apply_url ?? ""),
          source: "RemoteOK API",
          description: desc,
          apiTags: job.tags,
        })
      );
    }
    return { postings: postings.slice(0, limit) };
  });
}

/**
 * Executes all configured job-board adapters in parallel and returns normalized postings.
 */
export async function executeJobsApiSearch(params: {
  query: string;
  location: string;
  targetCurrency: SupportedCurrency;
  limit?: number;
}): Promise<{
  postings: JobPosting[];
  sources: string[];
  warnings: string[];
}> {
  const limit = params.limit ?? 40;
  const results = await Promise.all([
    queryAdzuna(params.query, params.location, params.targetCurrency, limit),
    queryRemoteOK(params.query, params.location, params.targetCurrency, limit),
    queryRemotive(params.query, params.location, params.targetCurrency, limit),
    queryJobicy(params.query, params.location, params.targetCurrency, limit),
    queryArbeitnow(params.query, params.location, params.targetCurrency, limit),
    queryHimalayas(params.query, params.location, params.targetCurrency, limit),
  ]);

  const postings = results.flatMap((r) => r.postings);
  const sources = results
    .filter((r) => r.postings.length > 0 || r.sourceName !== "Adzuna API")
    .map((r) => r.sourceName);
  const warnings = results.flatMap((r) => r.warnings);

  return {
    postings,
    sources: Array.from(new Set(sources)),
    warnings,
  };
}

/**
 * LangChain tool (@tool equivalent) bound to GeminiChatModel so the model decides query/location calls.
 */
export const searchJobsApiTool = tool(
  async (input) => {
    const res = await executeJobsApiSearch({
      query: input.query,
      location: input.location,
      targetCurrency: input.currency as SupportedCurrency,
      limit: input.limit,
    });
    return JSON.stringify({
      count: res.postings.length,
      sources: res.sources,
      warnings: res.warnings,
      postings: res.postings,
    });
  },
  {
    name: "search_jobs_api",
    description:
      "Search live public job boards (Adzuna API if configured, RemoteOK, Remotive, Jobicy, Arbeitnow, Himalayas) for open job postings matching a role query and location.",
    schema: z.object({
      query: z.string().describe("Job role or title variant to search, e.g. 'Data Analyst'."),
      location: z.string().describe("City, state, country, or 'Remote'."),
      currency: z.enum(["USD", "INR", "EUR", "GBP", "CAD", "AUD"]).default("USD"),
      limit: z.number().int().min(5).max(80).default(40),
    }),
  }
);
