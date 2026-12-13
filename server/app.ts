import "dotenv/config";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import express from "express";
import {
  Command,
  exportThreadCheckpoint,
  getUserPreferences,
  GRAPH_SPEC,
  importThreadCheckpoint,
  scoutGraph,
  type SerializedThreadCheckpoint,
} from "./agent/graph.ts";
import { HiringRequestInputSchema } from "./agent/schemas.ts";

const MODULE_DIR = path.dirname(fileURLToPath(import.meta.url));

function resolveSamplesDir(): string | null {
  const candidates = [
    path.resolve(process.cwd(), "samples"),
    path.resolve(MODULE_DIR, "../samples"),
  ];
  return candidates.find((dir) => fs.existsSync(dir)) ?? null;
}

async function extractGraphOutcome(threadId: string) {
  const snapshot = await scoutGraph.getState({
    configurable: { thread_id: threadId },
  });

  const pendingInterrupts = (snapshot.tasks ?? []).flatMap(
    (t: any) => t.interrupts ?? []
  );
  const activeInterrupt =
    pendingInterrupts.length > 0 ? pendingInterrupts[0].value : null;

  const vals = snapshot.values ?? {};
  const isInterrupted = Boolean(activeInterrupt);

  return {
    threadId,
    status: isInterrupted ? ("interrupted" as const) : ("completed" as const),
    interrupt: activeInterrupt,
    checkpoint: isInterrupted ? exportThreadCheckpoint(threadId) : null,
    nextNodes: snapshot.next ?? [],
    state: {
      role: vals.role ?? "",
      location: vals.location ?? "",
      effectiveRole: vals.effectiveRole ?? "",
      effectiveLocation: vals.effectiveLocation ?? "",
      seniority: vals.seniority ?? "",
      workMode: vals.workMode ?? "Any",
      currency: vals.currency ?? "USD",
      clarityDecision: vals.clarityDecision ?? null,
      clarifyingQuestions: vals.clarifyingQuestions ?? [],
      clarifyingAnswers: vals.clarifyingAnswers ?? {},
      searchPlan: vals.searchPlan ?? null,
      retryCount: vals.retryCount ?? 0,
      postingsCount: Array.isArray(vals.dedupedPostings)
        ? vals.dedupedPostings.length
        : 0,
      postings: Array.isArray(vals.dedupedPostings)
        ? vals.dedupedPostings.slice(0, 100)
        : [],
      apiSourcesQueried: vals.apiSourcesQueried ?? [],
      apiWarnings: vals.apiWarnings ?? [],
      batchesProcessed: Array.isArray(vals.batchExtractions)
        ? vals.batchExtractions.length
        : 0,
      trace: vals.trace ?? [],
      brief: vals.brief ?? null,
      briefMarkdown: vals.briefMarkdown ?? "",
    },
  };
}

function readCommittedSamples() {
  const samplesDir = resolveSamplesDir();
  if (!samplesDir) return [];
  const entries = fs
    .readdirSync(samplesDir, { withFileTypes: true })
    .filter((d) => d.isDirectory())
    .sort((a, b) => a.name.localeCompare(b.name));

  return entries.map((dir) => {
    const dirPath = path.join(samplesDir, dir.name);
    const readJson = (name: string) => {
      const p = path.join(dirPath, name);
      return fs.existsSync(p) ? JSON.parse(fs.readFileSync(p, "utf-8")) : null;
    };
    const mdPath = path.join(dirPath, "brief.md");

    return {
      id: dir.name,
      brief: readJson("brief.json"),
      markdown: fs.existsSync(mdPath) ? fs.readFileSync(mdPath, "utf-8") : "",
      transcript: readJson("transcript.json"),
    };
  });
}

/**
 * Shared Express API app used by both the persistent Node/Render server (server.ts)
 * and the Vercel Serverless handler (api/index.ts).
 */
export function createApiApp() {
  const app = express();
  app.use(express.json({ limit: "2mb" }));

  app.get("/api/health", (_req, res) => {
    res.json({ ok: true });
  });

  app.get("/api/preferences", async (req, res) => {
    try {
      const userId = String(req.query.userId || "default-csm");
      const prefs = await getUserPreferences(userId);
      res.json({ preferences: prefs });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : "Failed to read store",
      });
    }
  });

  app.post("/api/scout/start", async (req, res) => {
    try {
      const parsed = HiringRequestInputSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          error: "Invalid hiring request",
          details: parsed.error.flatten(),
        });
        return;
      }

      const threadId = crypto.randomUUID();
      await scoutGraph.invoke(parsed.data, {
        configurable: { thread_id: threadId },
      });

      res.json(await extractGraphOutcome(threadId));
    } catch (err) {
      console.error("Scout start error:", err);
      res.status(500).json({
        error:
          err instanceof Error
            ? err.message
            : "Failed to run Talent Market Scout graph.",
      });
    }
  });

  app.post("/api/scout/resume", async (req, res) => {
    try {
      const { threadId, resumePayload, checkpoint } = req.body ?? {};
      if (!threadId || typeof threadId !== "string") {
        res.status(400).json({ error: "threadId is required" });
        return;
      }

      if (checkpoint) {
        importThreadCheckpoint(threadId, checkpoint as SerializedThreadCheckpoint);
      }

      await scoutGraph.invoke(new Command({ resume: resumePayload ?? {} }), {
        configurable: { thread_id: threadId },
      });

      res.json(await extractGraphOutcome(threadId));
    } catch (err) {
      console.error("Scout resume error:", err);
      res.status(500).json({
        error:
          err instanceof Error
            ? err.message
            : "Failed to resume Talent Market Scout thread.",
      });
    }
  });

  app.get("/api/samples", (_req, res) => {
    try {
      res.json({ samples: readCommittedSamples() });
    } catch (err) {
      res.status(500).json({
        error:
          err instanceof Error ? err.message : "Failed to load sample runs.",
      });
    }
  });

  app.get("/api/graph-spec", (_req, res) => {
    res.json(GRAPH_SPEC);
  });

  return app;
}
