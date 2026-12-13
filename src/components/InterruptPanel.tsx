import React, { useEffect, useState } from "react";
import { ArrowRight, Loader2, PauseCircle } from "lucide-react";
import type { ActiveInterrupt, SearchPlan, SupportedCurrency } from "../types";
import { CurrencySelect, FIELD_INPUT_CLASS } from "./FormFields";

interface InterruptPanelProps {
  interrupt: ActiveInterrupt;
  currentCurrency: SupportedCurrency;
  isLoading: boolean;
  onResumeClarification: (
    answers: Record<string, string>,
    preferredCurrency: SupportedCurrency
  ) => void;
  onResumePlanApproval: (updatedPlan: SearchPlan) => void;
}

export const InterruptPanel: React.FC<InterruptPanelProps> = ({
  interrupt,
  currentCurrency,
  isLoading,
  onResumeClarification,
  onResumePlanApproval,
}) => {
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [preferredCurrency, setPreferredCurrency] =
    useState<SupportedCurrency>(currentCurrency);

  const [titleVariantsText, setTitleVariantsText] = useState("");
  const [planLocation, setPlanLocation] = useState("");
  const [dateRangeDays, setDateRangeDays] = useState(30);
  const [broadenedLocation, setBroadenedLocation] = useState("");

  useEffect(() => {
    setPreferredCurrency(currentCurrency);
    if (interrupt.type === "clarification") {
      const initial: Record<string, string> = {};
      interrupt.questions.forEach((q) => {
        initial[q] = "";
      });
      setAnswers(initial);
    } else if (interrupt.type === "plan_approval") {
      setTitleVariantsText(interrupt.searchPlan.titleVariants.join(", "));
      setPlanLocation(interrupt.searchPlan.location);
      setDateRangeDays(interrupt.searchPlan.dateRangeDays);
      setBroadenedLocation(interrupt.searchPlan.broadenedLocation);
    }
  }, [interrupt, currentCurrency]);

  if (interrupt.type === "clarification") {
    const handleFillExample = () => {
      const next: Record<string, string> = {};
      interrupt.questions.forEach((q, idx) => {
        if (idx === 0) {
          next[q] = "Backend Software Engineer (Python, Go, distributed systems)";
        } else if (idx === 1) {
          next[q] = "Austin, Texas (hybrid or remote within Texas)";
        } else {
          next[q] = "Mid-to-Senior level (3–7 years)";
        }
      });
      setAnswers(next);
    };

    const handleSubmit = (e: React.FormEvent) => {
      e.preventDefault();
      onResumeClarification(answers, preferredCurrency);
    };

    return (
      <section className="bg-white border border-amber-300 rounded-xl p-6 lg:p-8">
        <div className="flex flex-wrap items-start justify-between gap-4 pb-5 mb-6 border-b border-slate-200">
          <div className="flex-1 min-w-[260px]">
            <div className="flex items-center gap-2 text-amber-800 text-xs font-semibold mb-1.5">
              <PauseCircle className="w-4 h-4" />
              <span>Human-in-the-Loop Pause · Step 2 Clarifying Questions</span>
            </div>
            <h2 className="text-xl font-bold text-[#1E174E]">
              Clarify details for “{interrupt.role}” in “{interrupt.location}”
            </h2>
            {interrupt.reasons.length > 0 && (
              <p className="mt-1.5 text-sm text-slate-600">
                {interrupt.reasons.join(" · ")}
              </p>
            )}
          </div>

          <button
            type="button"
            onClick={handleFillExample}
            disabled={isLoading}
            className="px-3 py-1.5 text-xs font-medium text-[#2A206A] bg-[#EEF0FA] hover:bg-[#E2E5F6] rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            Fill Sample Answers
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-5">
          {interrupt.questions.map((question, idx) => (
            <div key={question}>
              <label
                htmlFor={`clarify-q-${idx}`}
                className="block text-sm font-medium text-slate-900 mb-1.5"
              >
                {idx + 1}. {question}
              </label>
              <input
                id={`clarify-q-${idx}`}
                type="text"
                value={answers[question] ?? ""}
                onChange={(e) =>
                  setAnswers({ ...answers, [question]: e.target.value })
                }
                placeholder="Type your clarification (or leave broad if flexible)..."
                className={FIELD_INPUT_CLASS}
              />
            </div>
          ))}

          <div className="pt-2 flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-2.5">
              <label
                htmlFor="clarify-currency"
                className="text-xs font-medium text-slate-600"
              >
                Output Currency:
              </label>
              <CurrencySelect
                id="clarify-currency"
                value={preferredCurrency}
                onChange={setPreferredCurrency}
                compact
                showSymbols={false}
              />
            </div>

            <button
              type="submit"
              disabled={isLoading}
              className="px-5 py-2.5 bg-[#312480] hover:bg-[#251A63] disabled:bg-slate-300 text-white text-sm font-medium rounded-lg transition-colors inline-flex items-center gap-2 whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#372992] focus-visible:ring-offset-2"
            >
              {isLoading ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Resuming Thread...</span>
                </>
              ) : (
                <>
                  <span>Resume Agent Run</span>
                  <ArrowRight className="w-4 h-4" />
                </>
              )}
            </button>
          </div>
        </form>
      </section>
    );
  }

  // Second HITL pause: Search plan approval & editing
  const handlePlanSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const variants = titleVariantsText
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    onResumePlanApproval({
      ...interrupt.searchPlan,
      titleVariants:
        variants.length > 0 ? variants : interrupt.searchPlan.titleVariants,
      location: planLocation.trim() || interrupt.searchPlan.location,
      dateRangeDays,
      broadenedLocation:
        broadenedLocation.trim() || interrupt.searchPlan.broadenedLocation,
    });
  };

  return (
    <section className="bg-white border border-amber-300 rounded-xl p-6 lg:p-8">
      <div className="pb-5 mb-6 border-b border-slate-200">
        <div className="flex items-center gap-2 text-amber-800 text-xs font-semibold mb-1.5">
          <PauseCircle className="w-4 h-4" />
          <span>Human-in-the-Loop Pause · Search Plan Review</span>
        </div>
        <h2 className="text-xl font-bold text-slate-900">
          Approve or adjust the search plan before fetching job postings
        </h2>
        <p className="mt-1.5 text-sm text-slate-600">
          {interrupt.searchPlan.rationale}
        </p>
      </div>

      <form onSubmit={handlePlanSubmit} className="space-y-4">
        <div>
          <label
            htmlFor="plan-variants"
            className="block text-xs font-medium text-slate-700 mb-1"
          >
            Title Variants (comma-separated)
          </label>
          <input
            id="plan-variants"
            type="text"
            value={titleVariantsText}
            onChange={(e) => setTitleVariantsText(e.target.value)}
            className={FIELD_INPUT_CLASS}
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div>
            <label
              htmlFor="plan-location"
              className="block text-xs font-medium text-slate-700 mb-1"
            >
              Primary Location
            </label>
            <input
              id="plan-location"
              type="text"
              value={planLocation}
              onChange={(e) => setPlanLocation(e.target.value)}
              className={FIELD_INPUT_CLASS}
            />
          </div>

          <div>
            <label
              htmlFor="plan-broadened-loc"
              className="block text-xs font-medium text-slate-700 mb-1"
            >
              Broadened Fallback Location
            </label>
            <input
              id="plan-broadened-loc"
              type="text"
              value={broadenedLocation}
              onChange={(e) => setBroadenedLocation(e.target.value)}
              className={FIELD_INPUT_CLASS}
            />
          </div>

          <div>
            <label
              htmlFor="plan-days"
              className="block text-xs font-medium text-slate-700 mb-1"
            >
              Recency Window (Days)
            </label>
            <input
              id="plan-days"
              type="number"
              min={7}
              max={90}
              value={dateRangeDays}
              onChange={(e) => setDateRangeDays(Number(e.target.value) || 30)}
              className={`${FIELD_INPUT_CLASS} tabular-nums`}
            />
          </div>
        </div>

        <div className="pt-2 flex justify-end">
          <button
            type="submit"
            disabled={isLoading}
            className="px-5 py-2.5 bg-[#312480] hover:bg-[#251A63] disabled:bg-slate-300 text-white text-sm font-medium rounded-lg transition-colors inline-flex items-center gap-2 whitespace-nowrap"
          >
            {isLoading ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Fetching Postings...</span>
              </>
            ) : (
              <>
                <span>Approve &amp; Fetch Postings</span>
                <ArrowRight className="w-4 h-4" />
              </>
            )}
          </button>
        </div>
      </form>
    </section>
  );
};
