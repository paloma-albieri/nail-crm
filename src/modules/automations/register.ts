import "server-only";
import { registerJobRunner } from "@/lib/jobs";
import { processNotificationJobs } from "./application/runner";

/**
 * Plugs automation messages into the messaging worker tick. Registered after the AI runner (imported later), so an
 * AI booking's own chat reply is queued first and the duplicate check can see it.
 */
registerJobRunner({
  name: "automations",
  run: (db, workerId) => processNotificationJobs(db, workerId),
});
