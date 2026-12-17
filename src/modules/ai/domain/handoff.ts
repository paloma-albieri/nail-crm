/**
 * Deterministic pre-checks before any model call (docs/AI_ARCHITECTURE.md §9). Health/allergy messages are handed
 * to the professional without being sent to the AI provider at all (D-10: the AI never handles health data).
 */
export type HandoffRule =
  "client_asks_human" | "complaint" | "health_topic" | "manual_quote" | "out_of_scope" | "tool_failures";

const HEALTH =
  /(alergi|al[ée]rgic|gr[áa]vid|gesta[çc]|diabet|micose|fungo|infec|inflama|ferid|machuc|sangr|dermat|rem[ée]dio|medicamento|quimioterapia|psor[íi]ase|eczema|アレルギー|妊娠|糖尿|感染|かぶれ|炎症|薬|皮膚科|水虫|出血)/i;
const HUMAN =
  /(\bhumano\b|\batendente\b|pessoa de verdade|pessoa real|falar com (a |o )?(dona|profissional|manicure|voc[êe] mesm[ao])|人と話|担当者|スタッフと話|オーナーと話|本人と)/i;
const COMPLAINT =
  /(reclama|p[ée]ssimo|horr[íi]vel|absurdo|decepcionad|insatisfeit|estragou|quebrou|苦情|最悪|ひどい|不満)/i;

export function preCheckHandoff(text: string, rules: Partial<Record<HandoffRule, boolean>>): HandoffRule | null {
  const on = (r: HandoffRule) => rules[r] !== false;
  if (on("health_topic") && HEALTH.test(text)) return "health_topic";
  if (on("client_asks_human") && HUMAN.test(text)) return "client_asks_human";
  if (on("complaint") && COMPLAINT.test(text)) return "complaint";
  return null;
}

/** Health words in a memory suggestion: refused (only the professional records restricted memory). */
export const mentionsHealth = (text: string) => HEALTH.test(text);
