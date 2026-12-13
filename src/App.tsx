/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useState } from "react";
import { AlertCircle, Compass, Loader2 } from "lucide-react";
import { ArchitectureView } from "./components/ArchitectureView";
import { BriefReport } from "./components/BriefReport";
import {
  IntakeSidebar,
  type IntakeFormValues,
} from "./components/IntakeSidebar";
import { InterruptPanel } from "./components/InterruptPanel";
import { SamplesView } from "./components/SamplesView";
import { TopBar, type AppTab } from "./components/TopBar";
import type { ScoutOutcome, SearchPlan, SupportedCurrency } from "./types";

const DEFAULT_FORM: IntakeFormValues = {
  role: "",
  location: "",
  seniority: "",
  workMode: "Any",
  currency: "USD",
  requirePlanApproval: false,
};

export default function App() {
  const [activeTab, setActiveTab] = useState<AppTab>("workbench");
  const [formValues, setFormValues] = useState<IntakeFormValues>(DEFAULT_FORM);
  const [storedCurrencyHint, setStoredCurrencyHint] = useState<string | null>(
    null
  );
  const [outcome, setOutcome] = useState<ScoutOutcome | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const fetchStoredPreferences = async () => {
    try {
      const res = await fetch("/api/preferences?userId=default-csm");
      if (!res.ok) return;
      const data = (await res.json()) as {
        preferences?: { currency?: SupportedCurrency } | null;
      };
      if (data.preferences?.currency) {
        setStoredCurrencyHint(data.preferences.currency);
        setFormValues((prev) => ({
          ...prev,
          currency: prev.role ? prev.currency : data.preferences!.currency!,
        }));
      }
    } catch {
      // non-fatal
    }
  };

  useEffect(() => {
    fetchStoredPreferences();
  }, []);

  const handleNewRun = () => {
    setActiveTab("workbench");
    setOutcome(null);
    setErrorMsg(null);
    setFormValues((prev) => ({
      ...DEFAULT_FORM,
      currency: (storedCurrencyHint as SupportedCurrency) || prev.currency,
    }));
  };

  const handleApplyPreset = (preset: Partial<IntakeFormValues>) => {
    setFormValues((prev) => ({
      ...prev,
      ...preset,
    }));
    setErrorMsg(null);
  };

  const runScoutAction = async (
    endpoint: string,
    body: Record<string, unknown>,
    fallbackError: string,
    refreshPrefs = true
  ) => {
    setIsLoading(true);
    setErrorMsg(null);
    try {
      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || `Request failed (${res.status})`);
      }
      setOutcome(data as ScoutOutcome);
      if (refreshPrefs) fetchStoredPreferences();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : fallbackError);
    } finally {
      setIsLoading(false);
    }
  };

  const handleStartRun = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formValues.role.trim() || !formValues.location.trim()) return;
    setOutcome(null);
    await runScoutAction(
      "/api/scout/start",
      { ...formValues, userId: "default-csm" },
      "Failed to run Talent Market Scout."
    );
  };

  const handleResumeClarification = async (
    answers: Record<string, string>,
    preferredCurrency: SupportedCurrency
  ) => {
    if (!outcome?.threadId) return;
    await runScoutAction(
      "/api/scout/resume",
      {
        threadId: outcome.threadId,
        checkpoint: outcome.checkpoint,
        resumePayload: { answers, preferredCurrency },
      },
      "Failed to resume paused thread."
    );
  };

  const handleResumePlanApproval = async (updatedPlan: SearchPlan) => {
    if (!outcome?.threadId) return;
    await runScoutAction(
      "/api/scout/resume",
      {
        threadId: outcome.threadId,
        checkpoint: outcome.checkpoint,
        resumePayload: { approved: true, searchPlan: updatedPlan },
      },
      "Failed to approve search plan.",
      false
    );
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#F6F7FB] text-slate-900">
      <TopBar
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        onNewRun={handleNewRun}
      />

      <main className="flex-1 w-full max-w-[1440px] mx-auto px-4 sm:px-6 py-7">
        {activeTab === "workbench" && (
          <div className="flex flex-col lg:flex-row items-start gap-7">
            <IntakeSidebar
              values={formValues}
              onChange={setFormValues}
              onSubmit={handleStartRun}
              onApplyPreset={handleApplyPreset}
              isLoading={isLoading}
              storedCurrencyHint={storedCurrencyHint}
              trace={outcome?.state.trace ?? []}
              threadId={outcome?.threadId ?? null}
              status={outcome?.status ?? "idle"}
            />

            <div className="flex-1 min-w-0 w-full space-y-6">
              {errorMsg && (
                <div
                  role="alert"
                  className="bg-red-50 border border-red-200 rounded-xl p-5 flex items-start gap-3 text-sm text-red-800"
                >
                  <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" />
                  <div>
                    <div className="font-semibold">Run failed</div>
                    <p className="mt-0.5">{errorMsg}</p>
                  </div>
                </div>
              )}

              {isLoading && !outcome && (
                <section className="bg-white border border-slate-200 rounded-xl p-10 flex flex-col items-center justify-center text-center">
                  <Loader2 className="w-7 h-7 text-[#312480] animate-spin mb-3" />
                  <h2 className="text-base font-semibold text-[#1E174E]">
                    Evaluating request &amp; scouting live postings
                  </h2>
                  <p className="mt-1 text-sm text-slate-600 max-w-md">
                    Checking request clarity, querying live job boards via LangChain tools, deduplicating records, and normalizing compensation.
                  </p>
                </section>
              )}

              {!isLoading && !outcome && !errorMsg && (
                <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                  {/* Signature deep indigo header inspired by the Joveo Talent Market Scout spec */}
                  <div className="bg-gradient-to-r from-[#241B61] via-[#3A2B8F] to-[#5F41B2] px-8 py-8 text-white">
                    <div className="inline-flex items-center gap-2 text-xs font-medium text-indigo-100 mb-2.5">
                      <Compass className="w-4 h-4" />
                      <span>Talent Market &amp; Job Description Intelligence</span>
                    </div>
                    <h1 className="text-2xl sm:text-[26px] font-bold tracking-tight text-balance max-w-2xl">
                      Turn any hiring request into a client-ready talent market brief
                    </h1>
                    <p className="mt-2.5 text-sm text-indigo-100/90 leading-relaxed max-w-2xl">
                      Enter a role and location—or pick a preset on the left—to pause cleanly on ambiguous briefs via <code className="font-mono text-xs text-white/95">interrupt()</code>, pull live job postings, and generate compensation bands and JD skill priorities.
                    </p>
                  </div>

                  <div className="p-7 sm:p-8 grid grid-cols-1 sm:grid-cols-3 gap-6 text-xs">
                    <div>
                      <div className="font-semibold text-[#1E174E] mb-1">
                        01. Clarify Before Searching
                      </div>
                      <p className="text-slate-600 leading-relaxed">
                        Ambiguous inputs like “Engineer, Texas” pause cleanly with 1–3 targeted questions and resume on the same thread.
                      </p>
                    </div>
                    <div>
                      <div className="font-semibold text-[#1E174E] mb-1">
                        02. Multi-Source Jobs Tool
                      </div>
                      <p className="text-slate-600 leading-relaxed">
                        Queries Adzuna and live public boards via bound LangChain tools with up to 2 broadening passes.
                      </p>
                    </div>
                    <div>
                      <div className="font-semibold text-[#1E174E] mb-1">
                        03. JD-Ready Brief Output
                      </div>
                      <p className="text-slate-600 leading-relaxed">
                        Produces normalized pay benchmarks, deduplicated JD skills, hiring outlook, and calibrated confidence tags.
                      </p>
                    </div>
                  </div>
                </section>
              )}

              {outcome?.status === "interrupted" && outcome.interrupt && (
                <InterruptPanel
                  interrupt={outcome.interrupt}
                  currentCurrency={outcome.state.currency}
                  isLoading={isLoading}
                  onResumeClarification={handleResumeClarification}
                  onResumePlanApproval={handleResumePlanApproval}
                />
              )}

              {outcome?.status === "completed" && outcome.state.brief && (
                <BriefReport
                  brief={outcome.state.brief}
                  markdown={outcome.state.briefMarkdown}
                  postings={outcome.state.postings}
                />
              )}
            </div>
          </div>
        )}

        {activeTab === "samples" && <SamplesView />}

        {activeTab === "architecture" && <ArchitectureView />}
      </main>
    </div>
  );
}
