import "server-only";
import { registerJobRunner } from "@/lib/jobs";
import { processAiTurnJobs } from "./application/runner";

/** Plugs AI turns into the messaging worker tick (cron, post-webhook and inline kicks). Idempotent. */
registerJobRunner({
  name: "ai-receptionist",
  run: (db, workerId, opts) => processAiTurnJobs(db, workerId, { inline: opts.inline }),
});
