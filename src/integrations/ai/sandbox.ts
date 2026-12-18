import type { AiGenerateRequest, AiGenerateResult, AiMessage, AiProvider, AiToolCall } from "./types";

/**
 * Deterministic, local AI provider for development, CI and demos (docs/AI_ARCHITECTURE.md §2). It follows simple
 * keyword rules in pt-BR and ja-JP and drives the same tools as a real model, so the whole pipeline (permissions,
 * tool executor, guard, handoff) is exercised without sending data anywhere. It is not a language model: replies
 * are templates built only from tool results of the current turn.
 */

type ToolOutput = { kind?: string; [k: string]: unknown };
type Slot = { startAt: string; time: string; label: string };
type ServiceInfo = { id: string; name: string; manualQuote: boolean; priceLabel: string | null };

const JA = /[\u3040-\u30ff\u4e00-\u9faf]/;

const INTENTS: { intent: string; pt: RegExp; ja: RegExp }[] = [
  {
    intent: "human",
    pt: /\b(humano|atendente|pessoa real|falar com (a|você|vc|ela))\b/i,
    ja: /(人と話|担当者|スタッフと|オーナーと)/,
  },
  { intent: "cancel", pt: /\b(cancelar|desmarcar)\b/i, ja: /(キャンセル|取り消)/ },
  {
    intent: "book",
    pt: /\b(agendar|marcar|reservar|hor[áa]rio|vaga|dispon[íi]vel|disponibilidade)\b/i,
    ja: /(予約|空き|空いて)/,
  },
  { intent: "quote", pt: /\b(quanto custa|pre[çc]o|valor|or[çc]amento)\b/i, ja: /(いくら|料金|値段|見積)/ },
  { intent: "services", pt: /\b(servi[çc]os?|card[áa]pio|op[çc][õo]es)\b/i, ja: /(メニュー|サービス)/ },
  {
    intent: "info",
    pt: /\b(endere[çc]o|onde fica|funcionamento|abre|fecha|pol[íi]tica)\b/i,
    ja: /(住所|場所|営業時間|ポリシー)/,
  },
];

function detectIntent(text: string): string {
  for (const i of INTENTS) if (i.pt.test(text) || i.ja.test(text)) return i.intent;
  return "faq";
}

function addDays(key: string, days: number): string {
  const d = new Date(`${key}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** Date asked by the client, relative to the "Today: YYYY-MM-DD" line of the system prompt. */
export function parseRequestedDate(text: string, today: string): string {
  const iso = text.match(/\b(20\d\d)-(\d\d)-(\d\d)\b/);
  if (iso) return iso[0];
  const year = today.slice(0, 4);
  const br = text.match(/\b(\d{1,2})\/(\d{1,2})\b/);
  if (br) return `${year}-${br[2]!.padStart(2, "0")}-${br[1]!.padStart(2, "0")}`;
  const ja = text.match(/(\d{1,2})月(\d{1,2})日/);
  if (ja) return `${year}-${ja[1]!.padStart(2, "0")}-${ja[2]!.padStart(2, "0")}`;
  if (/depois de amanh[ãa]|明後日/i.test(text)) return addDays(today, 2);
  if (/amanh[ãa]|明日/i.test(text)) return addDays(today, 1);
  if (/\bhoje\b|今日/i.test(text)) return today;
  return addDays(today, 1);
}

/** Time asked by the client ("14h", "14:30", "14時"), as HH:MM, or null. */
export function parseRequestedTime(text: string): string | null {
  const m = text.match(/\b(\d{1,2})(?::(\d{2})|h(\d{2})?)\b/i) ?? text.match(/(\d{1,2})時(?:(\d{1,2})分)?/);
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2] ?? m[3] ?? 0);
  if (h > 23 || min > 59) return null;
  return `${String(h).padStart(2, "0")}:${String(min).padStart(2, "0")}`;
}

function parse(output: string): ToolOutput {
  try {
    const v = JSON.parse(output) as unknown;
    return v && typeof v === "object" ? (v as ToolOutput) : {};
  } catch {
    return {};
  }
}

const T = {
  "pt-BR": {
    handoff: "Vou chamar a profissional para te responder pessoalmente. Ela fala com você em breve!",
    services: "Estes são os serviços disponíveis:",
    slots: (date: string) => `Horários livres em ${date}:`,
    pickSlot: "Qual horário fica melhor para você?",
    noSlots: (date: string) => `Não encontrei horários livres em ${date}. Quer tentar outro dia?`,
    booked: (label: string) => `Prontinho! Seu horário está confirmado para ${label}.`,
    pending: (label: string) => `Reservei ${label} para você. A profissional vai confirmar em breve.`,
    quote: (total: string, mins: number) => `O valor fica em ${total}, com cerca de ${mins} minutos.`,
    manualQuote: "Esse serviço precisa de orçamento da profissional. Vou pedir para ela te responder.",
    noAppointments: "Não encontrei agendamentos futuros no seu nome.",
    cancelled: "Seu agendamento foi cancelado.",
    cancelPending: "Pedi o cancelamento para a profissional. Ela confirma em breve.",
    info: (name: string) => `Aqui é o ${name}.`,
    noAnswer: "Posso ajudar com serviços, preços e agendamentos. O que você gostaria?",
    error: "Tive um problema para consultar isso agora. Vou chamar a profissional.",
    taken: "Esse horário acabou de ser ocupado. Quer ver outros horários?",
  },
  "ja-JP": {
    handoff: "担当者におつなぎします。まもなくご連絡いたします。",
    services: "ご案内できるメニューはこちらです：",
    slots: (date: string) => `${date}の空き時間：`,
    pickSlot: "ご希望のお時間をお知らせください。",
    noSlots: (date: string) => `${date}は空きがございません。別の日はいかがでしょうか。`,
    booked: (label: string) => `${label}でご予約を確定いたしました。`,
    pending: (label: string) => `${label}で仮予約いたしました。担当者より確定のご連絡をいたします。`,
    quote: (total: string, mins: number) => `料金は${total}、所要時間は約${mins}分です。`,
    manualQuote: "こちらのメニューは個別のお見積りとなります。担当者よりご連絡いたします。",
    noAppointments: "今後のご予約は見つかりませんでした。",
    cancelled: "ご予約をキャンセルいたしました。",
    cancelPending: "キャンセルのご依頼を担当者にお伝えしました。",
    info: (name: string) => `${name}です。`,
    noAnswer: "メニュー、料金、ご予約についてご案内できます。",
    error: "ただいま確認できませんでした。担当者におつなぎします。",
    taken: "そのお時間はちょうど埋まってしまいました。別のお時間はいかがでしょうか。",
  },
} as const;

let counter = 0;
const call = (name: string, args: Record<string, unknown>): AiToolCall => ({
  callId: `sbx_${++counter}`,
  name,
  arguments: JSON.stringify(args),
});

function result(text: string | null, toolCalls: AiToolCall[], req: AiGenerateRequest): AiGenerateResult {
  const chars = req.system.length + req.messages.reduce((n, m) => n + JSON.stringify(m).length, 0);
  return {
    text,
    toolCalls,
    usage: { inputTokens: Math.ceil(chars / 4), outputTokens: Math.ceil((text?.length ?? 40) / 4) },
    state: null,
  };
}

export function createSandboxAiProvider(): AiProvider {
  return {
    name: "sandbox",
    model: "sandbox-rules-v1",
    local: true,
    async generate(req) {
      const lastUserIdx = req.messages.findLastIndex((m) => m.role === "user");
      const userText = lastUserIdx >= 0 ? (req.messages[lastUserIdx] as { content: string }).content : "";
      const locale = JA.test(userText) ? "ja-JP" : "pt-BR";
      const t = T[locale];
      const today = req.system.match(/Today: (\d{4}-\d{2}-\d{2})/)?.[1] ?? new Date().toISOString().slice(0, 10);

      // Tool results of this turn, by tool name (latest wins).
      const turn = req.messages.slice(lastUserIdx + 1);
      const calls = new Map<string, string>();
      const results = new Map<string, ToolOutput>();
      for (const m of turn as AiMessage[]) {
        if (m.role === "tool_call") calls.set(m.call.callId, m.call.name);
        if (m.role === "tool_result") results.set(calls.get(m.callId) ?? "", parse(m.output));
      }
      const has = (name: string) => results.has(name);
      const get = (name: string) => results.get(name) ?? {};
      const failed = [...results.values()].find((r) => r.kind === "error" && r.code !== "SLOT_TAKEN");

      if (has("handoff_to_human") || has("request_manual_quote")) {
        return result(has("request_manual_quote") ? t.manualQuote : t.handoff, [], req);
      }
      if (failed) return result(null, [call("handoff_to_human", { reason: "tool_failures" })], req);

      const services = ((get("get_available_services").services as ServiceInfo[] | undefined) ?? []).filter(Boolean);
      const lower = userText.toLowerCase();
      const wanted = services.filter((s) => lower.includes(s.name.toLowerCase()));
      const chosen = wanted.length ? wanted : services.filter((s) => !s.manualQuote).slice(0, 1);

      const intent = detectIntent(userText);
      switch (intent) {
        case "human":
          return result(null, [call("handoff_to_human", { reason: "client_asks_human" })], req);
        case "info": {
          if (!has("get_business_information")) return result(null, [call("get_business_information", {})], req);
          const b = get("get_business_information");
          const lines = [t.info(String(b.name ?? ""))];
          if (typeof b.address === "string" && b.address) lines.push(b.address);
          if (Array.isArray(b.hours)) lines.push(...(b.hours as string[]));
          return result(lines.join("\n"), [], req);
        }
        case "services": {
          if (!has("get_available_services")) return result(null, [call("get_available_services", {})], req);
          const lines = services.map((s) => `• ${s.name}${s.priceLabel ? ` (${s.priceLabel})` : ""}`);
          return result([t.services, ...lines].join("\n"), [], req);
        }
        case "quote": {
          if (!has("get_available_services")) return result(null, [call("get_available_services", {})], req);
          if (wanted.some((s) => s.manualQuote)) {
            return result(null, [call("request_manual_quote", { serviceIds: wanted.map((s) => s.id) })], req);
          }
          if (!has("calculate_appointment_quote")) {
            if (!chosen.length) return result(t.noAnswer, [], req);
            return result(null, [call("calculate_appointment_quote", { serviceIds: chosen.map((s) => s.id) })], req);
          }
          const q = get("calculate_appointment_quote");
          if (q.manualQuote)
            return result(null, [call("request_manual_quote", { serviceIds: chosen.map((s) => s.id) })], req);
          return result(t.quote(String(q.totalLabel ?? ""), Number(q.durationMinutes ?? 0)), [], req);
        }
        case "book": {
          if (!has("get_available_services")) return result(null, [call("get_available_services", {})], req);
          if (!chosen.length) return result(t.noAnswer, [], req);
          if (chosen.some((s) => s.manualQuote)) {
            return result(null, [call("request_manual_quote", { serviceIds: chosen.map((s) => s.id) })], req);
          }
          const date = parseRequestedDate(userText, today);
          const time = parseRequestedTime(userText);
          if (!has("check_availability")) {
            const args = { date, serviceIds: chosen.map((s) => s.id), ...(time ? { around: time } : {}) };
            return result(null, [call("check_availability", args)], req);
          }
          const booking = get("create_appointment");
          if (booking.kind === "booking") {
            const label = String(booking.label ?? "");
            return result(booking.status === "confirmed" ? t.booked(label) : t.pending(label), [], req);
          }
          if (booking.kind === "error") return result(t.taken, [], req);
          const slots = (get("check_availability").slots as Slot[] | undefined) ?? [];
          const dateLabel = String(get("check_availability").dateLabel ?? date);
          if (!slots.length) return result(t.noSlots(dateLabel), [], req);
          const match = time ? slots.find((s) => s.time === time) : undefined;
          if (match) {
            return result(
              null,
              [call("create_appointment", { serviceIds: chosen.map((s) => s.id), startAt: match.startAt })],
              req,
            );
          }
          return result([t.slots(dateLabel), ...slots.map((s) => `• ${s.label}`), t.pickSlot].join("\n"), [], req);
        }
        case "cancel": {
          if (!has("list_my_appointments")) return result(null, [call("list_my_appointments", {})], req);
          const c = get("cancel_appointment");
          if (c.kind === "cancellation")
            return result(c.status === "cancelled" ? t.cancelled : t.cancelPending, [], req);
          const items = (get("list_my_appointments").items as { id: string }[] | undefined) ?? [];
          if (!items.length) return result(t.noAppointments, [], req);
          return result(null, [call("cancel_appointment", { appointmentId: items[0]!.id })], req);
        }
        default: {
          if (!has("search_knowledge"))
            return result(null, [call("search_knowledge", { query: userText.slice(0, 200) })], req);
          const entries = (get("search_knowledge").entries as { answer: string }[] | undefined) ?? [];
          return result(entries[0]?.answer ?? t.noAnswer, [], req);
        }
      }
    },
  };
}
