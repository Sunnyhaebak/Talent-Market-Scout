import React from "react";
import { Loader2, Play } from "lucide-react";
import type { RunTraceStep, SupportedCurrency } from "../types";
import { CurrencySelect, FIELD_INPUT_CLASS } from "./FormFields";

export interface IntakeFormValues {
  role: string;
  location: string;
  seniority: string;
  workMode: "Any" | "Remote" | "Hybrid" | "On-site";
  currency: SupportedCurrency;
  requirePlanApproval: boolean;
}

interface IntakeSidebarProps {
  values: IntakeFormValues;
  onChange: (next: IntakeFormValues) => void;
  onSubmit: (e: React.FormEvent) => void;
  onApplyPreset: (preset: Partial<IntakeFormValues>) => void;
  isLoading: boolean;
  storedCurrencyHint: string | null;
  trace: RunTraceStep[];
  threadId: string | null;
  status: "idle" | "interrupted" | "completed";
}

export const IntakeSidebar: React.FC<IntakeSidebarProps> = ({
  values,
  onChange,
  onSubmit,
  onApplyPreset,
  isLoading,
  storedCurrencyHint,
  trace,
  threadId,
  status,
}) => {
  const presets: Array<{ label: string; data: Partial<IntakeFormValues> }> = [
    {
      label: "Data Analyst, Bangalore",
      data: {
        role: "Data Analyst",
        location: "Bangalore",
        seniority: "Mid-level",
        workMode: "Hybrid",
        currency: "INR",
      },
    },
    {
      label: "Engineer, Texas (Ambiguous)",
      data: {
        role: "Engineer",
        location: "Texas",
        seniority: "",
        workMode: "Any",
        currency: "USD",
      },
    },
    {
      label: "Cobol Mainframe, Boise (Niche)",
      data: {
        role: "Cobol Mainframe Developer",
        location: "Boise, Idaho",
        seniority: "Senior",
        workMode: "On-site",
        currency: "USD",
      },
    },
  ];

  return (
    <aside className="w-full lg:w-[370px] shrink-0 flex flex-col gap-6">
      <section className="bg-white border border-slate-200 rounded-xl p-6">
        <div className="mb-5">
          <h2 className="text-base font-semibold text-[#1E174E]">
            Hiring Request Intake
          </h2>
          <p className="mt-1 text-sm text-slate-600">
            Enter a role and target market. Ambiguous requests pause for clarification before querying job boards.
          </p>
        </div>

        <div className="mb-5">
          <div className="text-xs font-medium text-slate-500 mb-2">
            Sample Presets
          </div>
          <div className="flex flex-wrap gap-1.5">
            {presets.map((p) => (
              <button
                key={p.label}
                type="button"
                disabled={isLoading}
                onClick={() => onApplyPreset(p.data)}
                className="px-2.5 py-1.5 text-xs font-medium text-[#2A206A] bg-[#EEF0FA] hover:bg-[#E2E5F6] rounded-md transition-colors whitespace-nowrap disabled:opacity-50"
              >
                {p.label}
              </button>
            ))}
          </div>
        </div>

        <form onSubmit={onSubmit} className="space-y-4">
          <div>
            <label
              htmlFor="scout-role"
              className="block text-xs font-medium text-slate-700 mb-1"
            >
              Role Title <span className="text-red-600">*</span>
            </label>
            <input
              id="scout-role"
              type="text"
              required
              value={values.role}
              onChange={(e) => onChange({ ...values, role: e.target.value })}
              placeholder="e.g. Data Analyst or Engineer"
              className={FIELD_INPUT_CLASS}
            />
          </div>

          <div>
            <label
              htmlFor="scout-location"
              className="block text-xs font-medium text-slate-700 mb-1"
            >
              Target Location <span className="text-red-600">*</span>
            </label>
            <input
              id="scout-location"
              type="text"
              required
              value={values.location}
              onChange={(e) => onChange({ ...values, location: e.target.value })}
              placeholder="e.g. Bangalore, Austin TX, or Remote"
              className={FIELD_INPUT_CLASS}
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label
                htmlFor="scout-seniority"
                className="block text-xs font-medium text-slate-700 mb-1"
              >
                Seniority
              </label>
              <input
                id="scout-seniority"
                type="text"
                value={values.seniority}
                onChange={(e) =>
                  onChange({ ...values, seniority: e.target.value })
                }
                placeholder="e.g. Senior"
                className={FIELD_INPUT_CLASS}
              />
            </div>

            <div>
              <label
                htmlFor="scout-workmode"
                className="block text-xs font-medium text-slate-700 mb-1"
              >
                Work Mode
              </label>
              <select
                id="scout-workmode"
                value={values.workMode}
                onChange={(e) =>
                  onChange({
                    ...values,
                    workMode: e.target.value as IntakeFormValues["workMode"],
                  })
                }
                className={FIELD_INPUT_CLASS}
              >
                <option value="Any">Any</option>
                <option value="Remote">Remote</option>
                <option value="Hybrid">Hybrid</option>
                <option value="On-site">On-site</option>
              </select>
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between mb-1">
              <label
                htmlFor="scout-currency"
                className="block text-xs font-medium text-slate-700"
              >
                Normalization Currency
              </label>
              {storedCurrencyHint && (
                <span className="text-xs text-slate-500">
                  Saved: {storedCurrencyHint}
                </span>
              )}
            </div>
            <CurrencySelect
              id="scout-currency"
              value={values.currency}
              onChange={(currency) => onChange({ ...values, currency })}
            />
          </div>

          <label className="flex items-start gap-2.5 pt-1 cursor-pointer">
            <input
              type="checkbox"
              checked={values.requirePlanApproval}
              onChange={(e) =>
                onChange({ ...values, requirePlanApproval: e.target.checked })
              }
              className="mt-0.5 h-4 w-4 rounded border-slate-300 text-[#312480] focus:ring-[#372992]"
            />
            <span className="text-xs text-slate-600 leading-relaxed">
              Pause to review and edit search plan before querying jobs APIs
            </span>
          </label>

          <button
            type="submit"
            disabled={isLoading || !values.role.trim() || !values.location.trim()}
            className="w-full py-2.5 px-4 bg-[#312480] hover:bg-[#251A63] disabled:bg-slate-300 text-white text-sm font-medium rounded-lg transition-colors flex items-center justify-center gap-2 whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#372992] focus-visible:ring-offset-2"
          >
            {isLoading ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Running LangGraph Agent...</span>
              </>
            ) : (
              <>
                <Play className="w-4 h-4" />
                <span>Run Market Scout</span>
              </>
            )}
          </button>
        </form>
      </section>

      {trace.length > 0 && (
        <section
          aria-label="Graph Execution Trace"
          className="bg-white border border-slate-200 rounded-xl p-6"
        >
          <div className="flex items-center justify-between gap-2 mb-4">
            <h3 className="text-sm font-semibold text-[#1E174E]">
              Graph Execution Trace
            </h3>
            <span className="text-xs font-mono text-slate-500 tabular-nums">
              {status === "interrupted" ? "Paused" : "Completed"}
            </span>
          </div>
          {threadId && (
            <div className="mb-3 pb-3 border-b border-slate-100 text-xs text-slate-500 font-mono truncate">
              Thread: {threadId}
            </div>
          )}
          <ol className="space-y-3">
            {trace.map((step, i) => {
              const badgeClass =
                step.status === "paused"
                  ? "text-amber-800 bg-amber-50 border-amber-200"
                  : step.status === "retrying"
                  ? "text-[#312480] bg-[#EEF0FA] border-indigo-200"
                  : step.status === "error"
                  ? "text-red-800 bg-red-50 border-red-200"
                  : "text-emerald-800 bg-emerald-50 border-emerald-200";
              return (
                <li
                  key={`${step.node}-${i}`}
                  className="text-xs border-b border-slate-100 last:border-b-0 pb-2.5 last:pb-0"
                >
                  <div className="flex items-center justify-between gap-2 mb-1">
                    <span className="font-mono font-medium text-slate-900">
                      {step.node}
                    </span>
                    <span
                      className={`px-1.5 py-0.5 text-[11px] font-medium border rounded ${badgeClass}`}
                    >
                      {step.status}
                    </span>
                  </div>
                  <p className="text-slate-600 leading-relaxed">{step.summary}</p>
                </li>
              );
            })}
          </ol>
        </section>
      )}
    </aside>
  );
};
