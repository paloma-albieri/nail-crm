const MAILPIT_URL = process.env.MAILPIT_URL ?? "http://127.0.0.1:54324";

type MailpitSummary = { ID: string; Subject: string; Created: string };

/** Polls Mailpit (local Supabase mail catcher) for the newest e-mail to `to` and returns the first /auth/confirm link. */
export async function waitForAuthLink(
  to: string,
  options: { type: "email" | "recovery"; timeoutMs?: number } = { type: "email" },
): Promise<string> {
  const deadline = Date.now() + (options.timeoutMs ?? 20_000);
  while (Date.now() < deadline) {
    const res = await fetch(`${MAILPIT_URL}/api/v1/search?query=${encodeURIComponent(`to:"${to}"`)}`);
    if (res.ok) {
      const body = (await res.json()) as { messages: MailpitSummary[] };
      for (const summary of body.messages ?? []) {
        const message = (await (await fetch(`${MAILPIT_URL}/api/v1/message/${summary.ID}`)).json()) as { HTML: string };
        const match = message.HTML.match(/href="([^"]*\/auth\/confirm\?[^"]*)"/);
        if (match?.[1]) {
          const link = match[1].replaceAll("&amp;", "&");
          if (link.includes(`type=${options.type}`)) return link;
        }
      }
    }
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error(`no ${options.type} e-mail for ${to}`);
}
