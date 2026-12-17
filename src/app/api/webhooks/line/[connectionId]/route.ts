// Registers the AI job runner so it joins the messaging worker tick (see src/lib/jobs.ts).
import "@/modules/ai";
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
