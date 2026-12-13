import "dotenv/config";
import fs from "node:fs";
import path from "node:path";
import { Command, scoutGraph } from "../server/agent/graph.ts";

async function runClearSample() {
  const threadId = "sample-clear-data-analyst-bangalore";
  const input = {
    role: "Data Analyst",
    location: "Bangalore",
    seniority: "Mid-level",
    workMode: "Hybrid" as const,
    currency: "INR" as const,
    userId: "sample-runner",
    requirePlanApproval: false,
  };

  console.log("Running Sample 1 (Clear Request): Data Analyst, Bangalore...");
  const result = await scoutGraph.invoke(input, {
    configurable: { thread_id: threadId },
  });

  const outDir = path.resolve(
    process.cwd(),
    "samples/01_clear_data_analyst_bangalore"
  );
  fs.mkdirSync(outDir, { recursive: true });
  fs.writeFileSync(
    path.join(outDir, "brief.json"),
    JSON.stringify(result.brief, null, 2)
  );
  fs.writeFileSync(path.join(outDir, "brief.md"), result.briefMarkdown || "");
  fs.writeFileSync(
    path.join(outDir, "transcript.json"),
    JSON.stringify(
      {
        input,
        clarificationTriggered:
          (result.clarifyingQuestions?.length ?? 0) > 0,
        questionsAsked: result.clarifyingQuestions ?? [],
        answersProvided: result.clarifyingAnswers ?? {},
        retriesUsed: result.retryCount ?? 0,
        postingsAnalysed: result.dedupedPostings?.length ?? 0,
        trace: result.trace ?? [],
      },
      null,
      2
    )
  );
  console.log(
    `Sample 1 complete: ${result.dedupedPostings?.length ?? 0} postings analysed.`
  );
}

async function runAmbiguousSample() {
  const threadId = "sample-ambiguous-engineer-texas";
  const input = {
    role: "Engineer",
    location: "Texas",
    seniority: "",
    workMode: "Any" as const,
    currency: "USD" as const,
    userId: "sample-runner",
    requirePlanApproval: false,
  };

  console.log("Running Sample 2 (Ambiguous Request): Engineer, Texas...");
  await scoutGraph.invoke(input, {
    configurable: { thread_id: threadId },
  });

  const pausedSnapshot = await scoutGraph.getState({
    configurable: { thread_id: threadId },
  });
  const pendingInterrupts = (pausedSnapshot.tasks ?? []).flatMap(
    (t: any) => t.interrupts ?? []
  );
  const interruptPayload = pendingInterrupts[0]?.value ?? null;
  const questions: string[] = interruptPayload?.questions ?? [];
  console.log("Paused at interrupt() with questions:", questions);

  const simulatedUserResponses = [
    "Backend Software Engineer (Python / Go / distributed systems)",
    "Austin, Texas (open to hybrid or remote within Texas)",
    "Mid-to-Senior level (3–7 years experience)",
  ];

  const answers: Record<string, string> = {};
  questions.forEach((q, idx) => {
    answers[q] =
      simulatedUserResponses[idx] ||
      "Mid-to-Senior Backend Software Engineer in Austin, Texas";
  });

  const resumed = await scoutGraph.invoke(
    new Command({ resume: { answers, preferredCurrency: "USD" } }),
    { configurable: { thread_id: threadId } }
  );

  const outDir = path.resolve(
    process.cwd(),
    "samples/02_ambiguous_engineer_texas"
  );
  fs.mkdirSync(outDir, { recursive: true });
  fs.writeFileSync(
    path.join(outDir, "brief.json"),
    JSON.stringify(resumed.brief, null, 2)
  );
  fs.writeFileSync(path.join(outDir, "brief.md"), resumed.briefMarkdown || "");
  fs.writeFileSync(
    path.join(outDir, "transcript.json"),
    JSON.stringify(
      {
        input,
        clarificationTriggered: true,
        interruptPayload,
        questionsAsked: questions,
        answersProvided: answers,
        retriesUsed: resumed.retryCount ?? 0,
        postingsAnalysed: resumed.dedupedPostings?.length ?? 0,
        trace: resumed.trace ?? [],
      },
      null,
      2
    )
  );
  console.log(
    `Sample 2 complete: ${resumed.dedupedPostings?.length ?? 0} postings analysed.`
  );
}

async function main() {
  await runClearSample();
  await runAmbiguousSample();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
