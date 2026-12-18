// Registers the AI and automation job runners (in this order) so they join the messaging worker tick (src/lib/jobs.ts).
import "@/modules/ai";
import "@/modules/automations";
import { after } from "next/server";
import { handleLineWebhook, processAfterWebhook } from "@/modules/messaging";

/** LINE Messaging API webhook, one URL per connection (shown on the channels page). */
export async function POST(request: Request, { params }: { params: Promise<{ connectionId: string }> }) {
  const { connectionId } = await params;
  const raw = await request.text();
  const outcome = await handleLineWebhook(connectionId, raw, request.headers.get("x-line-signature"));
  if (outcome.stored > 0) after(processAfterWebhook);
  return new Response(null, { status: outcome.status });
}
