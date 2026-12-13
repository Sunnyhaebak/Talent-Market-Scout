import React, { useEffect, useState } from "react";
import { BriefReport } from "./BriefReport";
import type { SampleRunEntry } from "../types";

export const SamplesView: React.FC = () => {
  const [samples, setSamples] = useState<SampleRunEntry[]>([]);
  const [selectedId, setSelectedId] = useState<string>("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    fetch("/api/samples")
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.json();
      })
      .then((data: { samples?: SampleRunEntry[] }) => {
        if (!active) return;
        const list = data.samples ?? [];
        setSamples(list);
        if (list.length > 0) setSelectedId(list[0].id);
        setLoading(false);
      })
      .catch((err) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : "Failed to load samples");
        setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  if (loading) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-8 text-sm text-slate-600">
        Loading committed sample runs...
      </div>
    );
  }

  if (error) {
    return (
      <div className="bg-white border border-red-200 rounded-xl p-8 text-sm text-red-700">
        Could not load sample runs: {error}
      </div>
    );
  }

  const current = samples.find((s) => s.id === selectedId) ?? samples[0];

  return (
    <div className="space-y-6">
      <div className="bg-white border border-slate-200 rounded-xl p-6 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-[#1E174E]">
            Committed Sample Runs
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Recorded end-to-end runs stored in the repository’s <code className="font-mono text-xs">samples/</code> directory: one clear request and one ambiguous request triggering the clarifying pause.
          </p>
        </div>

        <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
          {samples.map((s) => (
            <button
              key={s.id}
              type="button"
              onClick={() => setSelectedId(s.id)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                s.id === current?.id
                  ? "bg-white text-[#1E174E] shadow-sm"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              {s.id === "01_clear_data_analyst_bangalore"
                ? "01 · Clear: Data Analyst, Bangalore"
                : s.id === "02_ambiguous_engineer_texas"
                ? "02 · Ambiguous: Engineer, Texas"
                : s.id}
            </button>
          ))}
        </div>
      </div>

      {current?.transcript && (
        <section className="bg-white border border-slate-200 rounded-xl p-6">
          <div className="flex flex-wrap items-center gap-4 text-xs text-slate-600 mb-3">
            <span>
              Clarifying Pause Triggered:{" "}
              <strong className="text-slate-900">
                {current.transcript.clarificationTriggered
                  ? "Yes (interrupt + resume)"
                  : "No (skipped)"}
              </strong>
            </span>
            <span aria-hidden="true">·</span>
            <span>
              Retries Used:{" "}
              <strong className="font-mono text-slate-900 tabular-nums">
                {current.transcript.retriesUsed}
              </strong>
            </span>
            <span aria-hidden="true">·</span>
            <span>
              Postings Analysed:{" "}
              <strong className="font-mono text-slate-900 tabular-nums">
                {current.transcript.postingsAnalysed}
              </strong>
            </span>
          </div>

          {current.transcript.questionsAsked.length > 0 && (
            <div className="pt-3 border-t border-slate-100 space-y-1.5 text-xs">
              {current.transcript.questionsAsked.map((q, idx) => (
                <div key={idx} className="text-slate-700">
                  <span className="font-semibold text-slate-900">
                    Q{idx + 1}:
                  </span>{" "}
                  {q}{" "}
                  <span className="text-[#312480] font-medium">
                    → {current.transcript?.answersProvided?.[q] ?? "—"}
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {current?.brief && (
        <BriefReport brief={current.brief} markdown={current.markdown} />
      )}
    </div>
  );
};
