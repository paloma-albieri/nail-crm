// Registers the AI job runner so it joins the messaging worker tick (see src/lib/jobs.ts).
import "@/modules/ai";
import { after } from "next/server";
import { handleInstagramWebhook, metaVerificationChallenge, processAfterWebhook } from "@/modules/messaging";

/** Meta webhook subscription check. */
export function GET(request: Request) {
  const challenge = metaVerificationChallenge(new URL(request.url).searchParams);
  return challenge === null
    ? new Response(null, { status: 403 })
    : new Response(challenge, { status: 200, headers: { "content-type": "text/plain" } });
}

/** Signed with the app secret (X-Hub-Signature-256) over the raw body. */
export async function POST(request: Request) {
  const raw = await request.text();
  const outcome = await handleInstagramWebhook(raw, request.headers.get("x-hub-signature-256"));
  if (outcome.stored > 0) after(processAfterWebhook);
  return new Response(null, { status: outcome.status });
}
