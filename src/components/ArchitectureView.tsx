import React, { useEffect, useState } from "react";
import type { GraphSpecResponse } from "../types";

export const ArchitectureView: React.FC = () => {
  const [spec, setSpec] = useState<GraphSpecResponse | null>(null);

  useEffect(() => {
    fetch("/api/graph-spec")
      .then((r) => r.json())
      .then((data: GraphSpecResponse) => setSpec(data))
      .catch(() => {});
  }, []);

  return (
    <div className="space-y-6">
      <section className="bg-white border border-slate-200 rounded-xl p-6 lg:p-8">
        <h1 className="text-xl font-bold text-[#1E174E]">
          LangGraph StateGraph Topology
        </h1>
        <p className="mt-1 text-sm text-slate-600 max-w-3xl">
          Explicit stateful workflow built with <code className="font-mono text-xs">@langchain/langgraph</code>, <code className="font-mono text-xs">MemorySaver</code> thread checkpointing, <code className="font-mono text-xs">InMemoryStore</code> cross-run preference memory, <code className="font-mono text-xs">interrupt()</code> / <code className="font-mono text-xs">Command(resume)</code> pauses, and <code className="font-mono text-xs">Send</code> parallel batch analysis.
        </p>

        {/* Clean inline SVG topology diagram */}
        <div className="mt-6 overflow-x-auto pb-2">
          <svg
            viewBox="0 0 980 260"
            className="w-full min-w-[760px] h-auto"
            role="img"
            aria-label="Talent Market Scout LangGraph Workflow Diagram"
          >
            <defs>
              <marker
                id="arrow"
                viewBox="0 0 10 10"
                refX="9"
                refY="5"
                markerWidth="6"
                markerHeight="6"
                orient="auto-start-reverse"
              >
                <path d="M 0 1 L 10 5 L 0 9 z" fill="#64748B" />
              </marker>
            </defs>

            {/* Primary Flow Nodes */}
            <g fontFamily="Plus Jakarta Sans, sans-serif" fontSize="11" fontWeight="600">
              <rect x="14" y="34" width="110" height="44" rx="8" fill="#F8FAFC" stroke="#CBD5E1" />
              <text x="69" y="60" textAnchor="middle" fill="#1E174E">intake_request</text>

              <rect x="154" y="34" width="118" height="44" rx="8" fill="#EEF0FA" stroke="#A5B4FC" />
              <text x="213" y="60" textAnchor="middle" fill="#312480">assess_clarity</text>

              <rect x="154" y="138" width="118" height="44" rx="8" fill="#FFFBEB" stroke="#FCD34D" />
              <text x="213" y="157" textAnchor="middle" fill="#92400E">clarify_with_user</text>
              <text x="213" y="172" textAnchor="middle" fontSize="9.5" fill="#B45309">interrupt()</text>

              <rect x="312" y="34" width="112" height="44" rx="8" fill="#F8FAFC" stroke="#CBD5E1" />
              <text x="368" y="60" textAnchor="middle" fill="#1E174E">plan_search</text>

              <rect x="312" y="138" width="112" height="44" rx="8" fill="#FFFBEB" stroke="#FCD34D" />
              <text x="368" y="157" textAnchor="middle" fill="#92400E">approve_plan</text>
              <text x="368" y="172" textAnchor="middle" fontSize="9.5" fill="#B45309">optional pause</text>

              <rect x="464" y="34" width="128" height="44" rx="8" fill="#EEF0FA" stroke="#A5B4FC" />
              <text x="528" y="54" textAnchor="middle" fill="#312480">fetch_postings</text>
              <text x="528" y="69" textAnchor="middle" fontSize="9.5" fill="#4338CA">@tool + dedupe</text>

              <rect x="464" y="138" width="128" height="44" rx="8" fill="#F8FAFC" stroke="#CBD5E1" />
              <text x="528" y="157" textAnchor="middle" fill="#1E174E">broaden_search</text>
              <text x="528" y="172" textAnchor="middle" fontSize="9.5" fill="#64748B">max 2 retries</text>

              <rect x="636" y="34" width="132" height="44" rx="8" fill="#F0FDF4" stroke="#86EFAC" />
              <text x="702" y="54" textAnchor="middle" fill="#166534">analyze_batch</text>
              <text x="702" y="69" textAnchor="middle" fontSize="9.5" fill="#15803D">LangGraph Send()</text>

              <rect x="812" y="34" width="150" height="44" rx="8" fill="#262063" />
              <text x="887" y="54" textAnchor="middle" fill="#FFFFFF">merge_and_write</text>
              <text x="887" y="69" textAnchor="middle" fontSize="9.5" fill="#CBD5E1">JSON + Markdown</text>
            </g>

            {/* Edges */}
            <g stroke="#64748B" strokeWidth="1.5" fill="none" markerEnd="url(#arrow)">
              <line x1="124" y1="56" x2="152" y2="56" />
              <line x1="272" y1="56" x2="310" y2="56" />
              <line x1="196" y1="78" x2="196" y2="136" />
              <path d="M 272 160 L 292 160 L 292 70 L 310 70" />
              <line x1="424" y1="56" x2="462" y2="56" />
              <line x1="368" y1="78" x2="368" y2="136" />
              <path d="M 424 160 L 444 160 L 444 70 L 462 70" />
              <line x1="592" y1="56" x2="634" y2="56" />
              <line x1="506" y1="78" x2="506" y2="136" />
              <line x1="550" y1="138" x2="550" y2="80" />
              <line x1="768" y1="56" x2="810" y2="56" />
            </g>

            <g fontFamily="DM Sans, sans-serif" fontSize="10" fill="#64748B">
              <text x="291" y="46" textAnchor="middle">clear</text>
              <text x="172" y="112" textAnchor="end">ambiguous</text>
              <text x="613" y="46" textAnchor="middle">enough</text>
              <text x="488" y="112" textAnchor="end">&lt; 8</text>
            </g>
          </svg>
        </div>
      </section>

      {spec && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <section className="bg-white border border-slate-200 rounded-xl p-6">
            <h2 className="text-base font-semibold text-[#1E174E] mb-4">
              Graph Nodes &amp; Routing
            </h2>
            <div className="divide-y divide-slate-100">
              {spec.nodes.map((n) => (
                <div key={n.id} className="py-3 first:pt-0 last:pb-0">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-xs font-semibold text-slate-900">
                      {n.id}
                    </span>
                    <span className="text-[11px] font-medium text-slate-500">
                      {n.type}
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-slate-600 leading-relaxed">
                    {n.description}
                  </p>
                </div>
              ))}
            </div>
          </section>

          <section className="bg-white border border-slate-200 rounded-xl p-6">
            <h2 className="text-base font-semibold text-[#1E174E] mb-4">
              Typed ScoutState Schema (Field-by-Field)
            </h2>
            <div className="divide-y divide-slate-100 mb-6">
              {spec.stateFields.map((f) => (
                <div key={f.field} className="py-3 first:pt-0 last:pb-0">
                  <div className="font-mono text-xs font-semibold text-[#312480]">
                    {f.field}
                  </div>
                  <p className="mt-1 text-xs text-slate-600 leading-relaxed">
                    {f.purpose}
                  </p>
                </div>
              ))}
            </div>

            <div className="pt-4 border-t border-slate-200">
              <h3 className="text-xs font-semibold text-slate-800 uppercase tracking-wide mb-1.5">
                Calibrated Confidence Thresholds
              </h3>
              <p className="text-xs text-slate-600 leading-relaxed">
                {spec.confidenceThresholds}
              </p>
            </div>
          </section>
        </div>
      )}
    </div>
  );
};
