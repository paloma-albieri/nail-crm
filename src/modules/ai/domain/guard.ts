/**
 * Output guard (docs/AI_ARCHITECTURE.md §8): the reply may only state prices, times and booking confirmations that
 * a tool returned in this run. Provider-agnostic: it reads the final text, so it also covers a model that ignores
 * instructions. A violation triggers one regeneration, then a handoff.
 */
export type Evidence = {
  /** `${currency}:${amountMinor}` of every price a tool returned. */
  prices: Set<string>;
  /** "HH:MM" (workspace local time) of every slot, appointment and opening hour a tool returned. */
  times: Set<string>;
  /** A create_appointment in this run returned status confirmed. */
  bookingConfirmed: boolean;
};

export const emptyEvidence = (): Evidence => ({ prices: new Set(), times: new Set(), bookingConfirmed: false });

export type GuardViolation = "unbacked_price" | "unbacked_time" | "unbacked_confirmation" | "empty" | "too_long";

const BRL = /R\$\s?(\d{1,3}(?:\.\d{3})*|\d+)(?:,(\d{1,2}))?/g;
const JPY = /(?:[¥￥]\s?(\d{1,3}(?:,\d{3})+|\d+))|(?:(\d{1,3}(?:,\d{3})+|\d+)\s?円)/g;
const TIME = /\b([01]?\d|2[0-3])(?::([0-5]\d)|h([0-5]\d)?)(?![\d])/g;
const TIME_JA = /([01]?\d|2[0-3])時(?:([0-5]?\d)分|半)?/g;
const CONFIRMATION =
  /(est[áa]\s+confirmad[oa]|foi\s+confirmad[oa]|agendamento\s+confirmado|hor[áa]rio\s+confirmado|confirmei|予約(を)?確定|確定いたしました|確定しました|ご予約が完了)/i;

export function moneyKey(currency: "BRL" | "JPY", amountMinor: number): string {
  return `${currency}:${amountMinor}`;
}

export function extractPrices(text: string): string[] {
  const out: string[] = [];
  for (const m of text.matchAll(BRL)) {
    const units = Number(m[1]!.replace(/\./g, ""));
    const cents = Number((m[2] ?? "0").padEnd(2, "0"));
    out.push(moneyKey("BRL", units * 100 + cents));
  }
  for (const m of text.matchAll(JPY)) {
    out.push(moneyKey("JPY", Number((m[1] ?? m[2])!.replace(/,/g, ""))));
  }
  return out;
}

const hhmm = (h: string, m: string | undefined) => `${h.padStart(2, "0")}:${(m ?? "00").padStart(2, "0")}`;

export function extractTimes(text: string): string[] {
  const out: string[] = [];
  for (const m of text.matchAll(TIME)) out.push(hhmm(m[1]!, m[2] ?? m[3]));
  for (const m of text.matchAll(TIME_JA)) out.push(hhmm(m[1]!, m[0].endsWith("半") ? "30" : m[2]));
  return out;
}

export function checkReply(text: string, evidence: Evidence, maxChars = 4096): GuardViolation[] {
  const violations: GuardViolation[] = [];
  if (!text.trim()) return ["empty"];
  if (text.length > maxChars) violations.push("too_long");
  if (extractPrices(text).some((p) => !evidence.prices.has(p))) violations.push("unbacked_price");
  if (extractTimes(text).some((t) => !evidence.times.has(t))) violations.push("unbacked_time");
  if (CONFIRMATION.test(text) && !evidence.bookingConfirmed) violations.push("unbacked_confirmation");
  return violations;
}
