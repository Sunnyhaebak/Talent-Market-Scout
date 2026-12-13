import React, { useState } from "react";
import { Check, Copy, Download, ExternalLink } from "lucide-react";
import { formatMiddle50Band, formatMoney } from "../lib/format";
import type {
  ConfidenceLevel,
  HiringOutlookLabel,
  JobPosting,
  MarketBrief,
} from "../types";

interface BriefReportProps {
  brief: MarketBrief;
  markdown: string;
  postings?: JobPosting[];
}

const OUTLOOK_STYLES: Record<HiringOutlookLabel, string> = {
  Favourable: "bg-emerald-50 text-emerald-800 border-emerald-200",
  Competitive: "bg-amber-50 text-amber-800 border-amber-200",
  "Hard to fill": "bg-red-50 text-red-800 border-red-200",
};

const CONFIDENCE_STYLES: Record<ConfidenceLevel, string> = {
  High: "bg-emerald-50 text-emerald-800 border-emerald-200",
  Medium: "bg-amber-50 text-amber-800 border-amber-200",
  Low: "bg-slate-100 text-slate-700 border-slate-200",
};

type BriefViewTab = "executive" | "markdown" | "json" | "postings";

export const BriefReport: React.FC<BriefReportProps> = ({
  brief,
  markdown,
  postings = [],
}) => {
  const [viewTab, setViewTab] = useState<BriefViewTab>("executive");
  const [copied, setCopied] = useState(false);
  const [copiedJd, setCopiedJd] = useState(false);

  const copyText = async (
    text: string,
    setter: React.Dispatch<React.SetStateAction<boolean>>
  ) => {
    try {
      await navigator.clipboard.writeText(text);
      setter(true);
      setTimeout(() => setter(false), 1800);
    } catch {
      // ignore clipboard denial in restricted iframe
    }
  };

  const jdLeadText = [
    `Role Title: ${brief.recommendations.suggestedTitle}`,
    `Location: ${brief.location} (${brief.workMode})`,
    `Seniority: ${brief.seniority || "All levels"}`,
    `Target Compensation Band: ${brief.recommendations.salaryBand}`,
    `Priority Skills to Highlight: ${brief.recommendations.topSkillsToLead
      .map((s) => s.skill)
      .join(", ")}`,
    `Market Summary: ${brief.summary}`,
  ].join("\n");

  const handleDownload = (content: string, filename: string, mime: string) => {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  const slug = `${brief.role}-${brief.location}`
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "");

  const m = brief.metrics;
  const middle50Text = formatMiddle50Band(m, brief.currency);

  return (
    <div className="space-y-6">
      {/* Executive JD & Market Brief Header */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="bg-gradient-to-r from-[#241B61] via-[#3A2B8F] to-[#5F41B2] px-6 lg:px-8 py-6 text-white flex flex-wrap items-start justify-between gap-4">
          <div className="max-w-2xl">
            <div className="flex flex-wrap items-center gap-2 text-xs text-indigo-100/90 mb-1.5">
              <span>{brief.seniority || "All Seniority"}</span>
              <span aria-hidden="true">·</span>
              <span>{brief.workMode}</span>
              <span aria-hidden="true">·</span>
              <span>{brief.currency}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">
                {new Date(brief.generatedAt).toLocaleString()}
              </span>
            </div>
            <h1 className="text-2xl font-bold tracking-tight text-white">
              {brief.role} — {brief.location}
            </h1>
          </div>

          <div
            className={`px-3.5 py-2 border rounded-lg text-left max-w-xs ${
              OUTLOOK_STYLES[brief.hiringOutlook.label]
            }`}
          >
            <div className="text-xs font-semibold uppercase tracking-wide">
              Hiring Outlook: {brief.hiringOutlook.label}
            </div>
            <p className="text-xs mt-0.5 leading-snug opacity-90">
              {brief.hiringOutlook.reason}
            </p>
          </div>
        </div>

        <div className="p-6 lg:p-8">
          <p className="text-[15px] leading-relaxed text-slate-700 max-w-[75ch]">
            {brief.summary}
          </p>

          {/* 4-Column Tabular Metrics Strip */}
          <div className="mt-6 pt-6 border-t border-slate-200 grid grid-cols-2 lg:grid-cols-4 gap-6">
            <div>
              <div className="text-xs text-slate-500">Postings Analysed</div>
              <div className="mt-1 text-2xl font-bold text-[#1E174E] font-mono tabular-nums">
                {m.totalPostingsAnalysed}
              </div>
              <div className="mt-0.5 text-xs text-slate-500 tabular-nums">
                {m.recentPostings7dPct}% posted in 7d
              </div>
            </div>

            <div>
              <div className="text-xs text-slate-500">
                Median Annual Pay ({brief.currency})
              </div>
              <div className="mt-1 text-2xl font-bold text-[#1E174E] font-mono tabular-nums">
                {formatMoney(m.medianAnnualPay, brief.currency)}
              </div>
              <div className="mt-0.5 text-xs text-slate-500">
                Normalized annual
              </div>
            </div>

            <div>
              <div className="text-xs text-slate-500">Middle 50% (P25–P75)</div>
              <div className="mt-1 text-lg font-bold text-[#1E174E] font-mono tabular-nums">
                {middle50Text}
              </div>
              <div className="mt-0.5 text-xs text-slate-500">
                Interquartile band
              </div>
            </div>

            <div>
              <div className="text-xs text-slate-500">Pay Disclosure Share</div>
              <div className="mt-1 text-2xl font-bold text-[#1E174E] font-mono tabular-nums">
                {m.payDisclosureSharePct}%
              </div>
              <div className="mt-0.5 text-xs text-slate-500 tabular-nums">
                {m.disclosedPayCount} of {m.totalPostingsAnalysed} postings
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Toolbar: Segmented Output Switch & Export Actions */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div
          role="tablist"
          aria-label="Brief View Format"
          className="inline-flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg"
        >
          {(
            [
              { id: "executive", label: "Executive Brief" },
              { id: "markdown", label: "Markdown" },
              { id: "json", label: "Structured JSON" },
              ...(postings.length > 0
                ? [{ id: "postings", label: `Source Postings (${postings.length})` }]
                : []),
            ] as Array<{ id: BriefViewTab; label: string }>
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={viewTab === tab.id}
              onClick={() => setViewTab(tab.id)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                viewTab === tab.id
                  ? "bg-white text-slate-900 shadow-sm"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => copyText(markdown, setCopied)}
            className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            {copied ? (
              <>
                <Check className="w-3.5 h-3.5 text-emerald-700" />
                <span>Copied Markdown</span>
              </>
            ) : (
              <>
                <Copy className="w-3.5 h-3.5" />
                <span>Copy Markdown</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={() =>
              handleDownload(markdown, `${slug}-brief.md`, "text/markdown")
            }
            className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Download .md</span>
          </button>

          <button
            type="button"
            onClick={() =>
              handleDownload(
                JSON.stringify(brief, null, 2),
                `${slug}-brief.json`,
                "application/json"
              )
            }
            className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Download .json</span>
          </button>
        </div>
      </div>

      {viewTab === "executive" && (
        <div className="space-y-6">
          {/* Evidence-Backed Insights */}
          <section className="bg-white border border-slate-200 rounded-xl p-6 lg:p-8">
            <h2 className="text-base font-semibold text-slate-900 mb-4">
              Market Insights &amp; Confidence Grading
            </h2>
            <div className="divide-y divide-slate-200">
              {brief.insights.map((ins, idx) => (
                <article key={idx} className="py-4 first:pt-0 last:pb-0">
                  <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
                    <h3 className="text-sm font-semibold text-slate-900">
                      {ins.title}
                    </h3>
                    <div className="flex items-center gap-2 text-xs">
                      <span
                        className={`px-2 py-0.5 font-medium border rounded ${
                          CONFIDENCE_STYLES[ins.confidence]
                        }`}
                      >
                        {ins.confidence} Confidence
                      </span>
                      <span className="font-mono text-slate-500 tabular-nums">
                        {ins.postingsBehind} postings
                      </span>
                    </div>
                  </div>
                  <p className="text-sm text-slate-700 leading-relaxed">
                    {ins.finding}
                  </p>
                  <p className="mt-1 text-xs text-slate-500">
                    Basis: {ins.confidenceRationale}
                  </p>
                </article>
              ))}
            </div>
          </section>

          {/* Recommendations + Employers Grid */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <section className="bg-white border border-slate-200 rounded-xl p-6">
              <div className="flex items-center justify-between gap-3 mb-4">
                <h2 className="text-base font-semibold text-[#1E174E]">
                  Job Description Recommendations
                </h2>
                <button
                  type="button"
                  onClick={() => copyText(jdLeadText, setCopiedJd)}
                  className="px-2.5 py-1 text-xs font-medium text-[#2A206A] bg-[#EEF0FA] hover:bg-[#E2E5F6] rounded-md inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
                >
                  {copiedJd ? (
                    <>
                      <Check className="w-3 h-3 text-emerald-700" />
                      <span>Copied JD Lead</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3 h-3" />
                      <span>Copy JD Lead</span>
                    </>
                  )}
                </button>
              </div>

              <dl className="space-y-3 text-sm pb-5 mb-5 border-b border-slate-200">
                <div>
                  <dt className="text-xs font-medium text-slate-500">
                    Suggested Job Title
                  </dt>
                  <dd className="mt-0.5 font-semibold text-[#1E174E]">
                    {brief.recommendations.suggestedTitle}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs font-medium text-slate-500">
                    Recommended Salary Band
                  </dt>
                  <dd className="mt-0.5 font-semibold text-[#1E174E] font-mono tabular-nums">
                    {brief.recommendations.salaryBand}
                  </dd>
                </div>
              </dl>

              <h3 className="text-xs font-semibold text-slate-700 uppercase tracking-wide mb-3">
                Top Skills to Lead With (Once Per Posting)
              </h3>
              {brief.recommendations.topSkillsToLead.length === 0 ? (
                <p className="text-sm text-slate-500">
                  No consistent technical skill tags extracted from this sample.
                </p>
              ) : (
                <ul className="space-y-2.5">
                  {brief.recommendations.topSkillsToLead.map((sk) => (
                    <li key={sk.skill}>
                      <div className="flex items-center justify-between text-xs mb-1">
                        <span className="font-medium text-slate-800">
                          {sk.skill}
                        </span>
                        <span className="font-mono text-slate-600 tabular-nums">
                          {sk.postingCount} postings ({sk.sharePct}%)
                        </span>
                      </div>
                      <div className="w-full h-1.5 bg-[#EEF0FA] rounded-full overflow-hidden">
                        <div
                          className="h-full bg-[#312480] rounded-full"
                          style={{ width: `${Math.min(100, sk.sharePct)}%` }}
                        />
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <section className="bg-white border border-slate-200 rounded-xl p-6">
              <h2 className="text-base font-semibold text-[#1E174E] mb-4">
                Top Hiring Employers &amp; Run Notes
              </h2>

              <div className="mb-5 pb-5 border-b border-slate-200">
                <h3 className="text-xs font-semibold text-slate-700 uppercase tracking-wide mb-2.5">
                  Active Employers in Sample
                </h3>
                {m.topEmployers.length === 0 ? (
                  <p className="text-sm text-slate-500">
                    No employer breakdown available.
                  </p>
                ) : (
                  <div className="divide-y divide-slate-100">
                    {m.topEmployers.map((emp) => (
                      <div
                        key={emp.name}
                        className="py-2 flex items-center justify-between text-sm"
                      >
                        <span className="text-slate-800 font-medium">
                          {emp.name}
                        </span>
                        <span className="font-mono text-xs text-slate-600 tabular-nums">
                          {emp.count} open
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="space-y-3 text-xs text-slate-600">
                <div className="flex flex-wrap items-center gap-2 text-slate-700">
                  <span>
                    Retries used:{" "}
                    <strong className="font-mono tabular-nums">
                      {brief.runNotes.retriesUsed}/2
                    </strong>
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>
                    Batches:{" "}
                    <strong className="font-mono tabular-nums">
                      {brief.runNotes.batchesProcessed}
                    </strong>
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>
                    Sources: {brief.runNotes.apiSources.join(", ") || "None"}
                  </span>
                </div>

                {brief.runNotes.questionsAsked.length > 0 && (
                  <div className="pt-2">
                    <div className="font-semibold text-slate-800 mb-1.5">
                      Clarifying Questions &amp; Answers
                    </div>
                    <ul className="space-y-1.5">
                      {brief.runNotes.questionsAsked.map((qa, i) => (
                        <li key={i} className="leading-relaxed">
                          <span className="text-slate-500">Q:</span> {qa.question}{" "}
                          <span className="text-slate-900 font-medium">
                            → {qa.answer}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                {brief.runNotes.assumptions.length > 0 && (
                  <div className="pt-2">
                    <div className="font-semibold text-slate-800 mb-1">
                      Assumptions &amp; Caveats
                    </div>
                    <ul className="list-disc pl-4 space-y-1">
                      {brief.runNotes.assumptions.map((a, i) => (
                        <li key={i}>{a}</li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            </section>
          </div>
        </div>
      )}

      {viewTab === "markdown" && (
        <section className="bg-white border border-slate-200 rounded-xl p-6">
          <pre className="text-xs font-mono text-slate-800 whitespace-pre-wrap leading-relaxed overflow-x-auto">
            {markdown}
          </pre>
        </section>
      )}

      {viewTab === "json" && (
        <section className="bg-white border border-slate-200 rounded-xl p-6">
          <pre className="text-xs font-mono text-slate-800 whitespace-pre-wrap leading-relaxed overflow-x-auto">
            {JSON.stringify(brief, null, 2)}
          </pre>
        </section>
      )}

      {viewTab === "postings" && (
        <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-[#262063] text-xs font-semibold text-white">
                  <th className="py-3 px-4">Role &amp; Company</th>
                  <th className="py-3 px-4">Location</th>
                  <th className="py-3 px-4 text-right">Normalized Pay</th>
                  <th className="py-3 px-4">Skills</th>
                  <th className="py-3 px-4">Source</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {postings.map((p) => (
                  <tr key={p.id} className="hover:bg-[#F7F8FD]">
                    <td className="py-3 px-4">
                      <div className="font-medium text-slate-900 flex items-center gap-1.5">
                        <span>{p.title}</span>
                        {p.url && (
                          <a
                            href={p.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            aria-label={`Open ${p.title} posting`}
                            className="text-[#312480] hover:text-[#1E174E]"
                          >
                            <ExternalLink className="w-3 h-3" />
                          </a>
                        )}
                      </div>
                      <div className="text-slate-500 mt-0.5">{p.company}</div>
                    </td>
                    <td className="py-3 px-4 text-slate-700">{p.location}</td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-800">
                      {p.salaryMinAnnual
                        ? `${formatMoney(p.salaryMinAnnual, brief.currency)}${
                            p.salaryMaxAnnual &&
                            p.salaryMaxAnnual > p.salaryMinAnnual
                              ? `–${formatMoney(p.salaryMaxAnnual, brief.currency)}`
                              : ""
                          }`
                        : "—"}
                    </td>
                    <td className="py-3 px-4 text-slate-600 max-w-xs">
                      {(p.skillsExtracted ?? []).slice(0, 5).join(", ") || "—"}
                    </td>
                    <td className="py-3 px-4 text-slate-500 whitespace-nowrap">
                      {p.source}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
};
