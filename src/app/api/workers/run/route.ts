// Registers the AI job runner so it joins the messaging worker tick (see src/lib/jobs.ts).
import "@/modules/ai";
import { runWorkersOnce, workerAuthorized } from "@/modules/messaging";

/** Called every minute by pg_cron/pg_net or the host's cron (ADR-0004). Bearer-protected; 404 when not configured. */
export async function POST(request: Request) {
  if (!workerAuthorized(request.headers.get("authorization"))) return new Response(null, { status: 404 });
  const result = await runWorkersOnce();
  return Response.json(result);
}
