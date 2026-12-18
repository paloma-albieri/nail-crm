// Registers the AI and automation job runners (in this order) so they join the messaging worker tick (src/lib/jobs.ts).
import "@/modules/ai";
import "@/modules/automations";
import { runWorkersOnce, workerAuthorized } from "@/modules/messaging";

/** Called every minute by pg_cron/pg_net or the host's cron (ADR-0004). Bearer-protected; 404 when not configured. */
export async function POST(request: Request) {
  if (!workerAuthorized(request.headers.get("authorization"))) return new Response(null, { status: 404 });
  const result = await runWorkersOnce();
  return Response.json(result);
}
