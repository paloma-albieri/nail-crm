import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/types/database";
import { getOperationalRules, parseRules, ruleExtraMinutes } from "@/modules/memory";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { addDaysToKey, startOfZonedDay } from "@/lib/time";
import { getAvailabilityRules, getBusinessSettings, type WorkspaceContext } from "@/modules/workspaces";
import { findAvailableSlots, timeToMinute } from "../domain/availability";
import type { AppointmentStatus } from "../domain/status";
import { computeBookingTotals } from "../domain/totals";

export type AppointmentListItem = {
  id: string;
  status: AppointmentStatus;
  startAt: string;
  endAt: string;
  blockedUntil: string;
  clientId: string;
  clientName: string;
  itemNames: unknown[];
  totalPriceMinor: number | null;
  currency: "JPY" | "BRL";
  priceIsEstimate: boolean;
  totalDurationMinutes: number;
  holdExpiresAt: string | null;
  version: number;
};

export type AppointmentDetail = AppointmentListItem & {
  notes: string | null;
  cancelReason: string | null;
  source: string;
  rescheduledFromId: string | null;
  items: { type: "service" | "addon"; name: unknown; priceMinor: number | null; durationMinutes: number }[];
  /** Catalog ids of the items (slot search for reschedule uses the same services/add-ons). */
  serviceIds: string[];
  addonIds: string[];
  history: {
    from: AppointmentStatus | null;
    to: AppointmentStatus;
    at: string;
    actor: string;
    reason: string | null;
  }[];
};

export type CalendarBlock = { id: string; kind: string; startAt: string; endAt: string; reason: string | null };

type Db = SupabaseClient<Database>;
type WorkspaceRef = Pick<WorkspaceContext, "workspace">;

const LIST_COLUMNS =
  "id, status, start_at, end_at, blocked_until, client_id, total_price_minor, currency, price_is_estimate, total_duration_minutes, hold_expires_at, version, client:clients(full_name, preferred_name), items:appointment_items(name_snapshot, position)";

type ListRow = {
  id: string;
  status: AppointmentStatus;
  start_at: string;
  end_at: string;
  blocked_until: string;
  client_id: string;
  total_price_minor: number | null;
  currency: string;
  price_is_estimate: boolean;
  total_duration_minutes: number;
  hold_expires_at: string | null;
  version: number;
  client: { full_name: string; preferred_name: string | null } | null;
  items: { name_snapshot: unknown; position: number }[];
};

function toListItem(r: ListRow): AppointmentListItem {
  return {
    id: r.id,
    status: r.status,
    startAt: r.start_at,
    endAt: r.end_at,
    blockedUntil: r.blocked_until,
    clientId: r.client_id,
    clientName: r.client?.preferred_name || r.client?.full_name || "",
    itemNames: [...r.items].sort((a, b) => a.position - b.position).map((i) => i.name_snapshot),
    totalPriceMinor: r.total_price_minor,
    currency: r.currency as "JPY" | "BRL",
    priceIsEstimate: r.price_is_estimate,
    totalDurationMinutes: r.total_duration_minutes,
    holdExpiresAt: r.hold_expires_at,
    version: r.version,
  };
}

/** Appointments overlapping [from, to). Cancelled/expired rows are included only when asked (history views). */
export async function listAppointments(
  ctx: WorkspaceRef,
  range: { from: Date; to: Date },
  opts: { includeInactive?: boolean; db?: Db | undefined } = {},
): Promise<AppointmentListItem[]> {
  const supabase = opts.db ?? (await createSupabaseServerClient());
  let query = supabase
    .from("appointments")
    .select(LIST_COLUMNS)
    .eq("workspace_id", ctx.workspace.id)
    .lt("start_at", range.to.toISOString())
    .gt("end_at", range.from.toISOString())
    .order("start_at")
    .limit(500);
  if (!opts.includeInactive) query = query.eq("blocks_time", true);
  const { data, error } = await query;
  if (error) throw new Error(`failed to load appointments: ${error.code}`);
  return (data as unknown as ListRow[]).map(toListItem);
}

export async function getAppointment(ctx: WorkspaceContext, id: string): Promise<AppointmentDetail | null> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("appointments")
    .select(
      `${LIST_COLUMNS}, notes, cancel_reason, source, rescheduled_from_id, full_items:appointment_items(item_type, service_id, addon_id, name_snapshot, price_minor, duration_minutes, position), history:appointment_status_history(from_status, to_status, occurred_at, actor_type, reason)`,
    )
    .eq("workspace_id", ctx.workspace.id)
    .eq("id", id)
    .maybeSingle();
  if (error) {
    if (error.code === "22P02") return null;
    throw new Error(`failed to load appointment: ${error.code}`);
  }
  if (!data) return null;
  const row = data as unknown as ListRow & {
    notes: string | null;
    cancel_reason: string | null;
    source: string;
    rescheduled_from_id: string | null;
    full_items: {
      item_type: "service" | "addon";
      service_id: string | null;
      addon_id: string | null;
      name_snapshot: unknown;
      price_minor: number | null;
      duration_minutes: number;
      position: number;
    }[];
    history: {
      from_status: AppointmentStatus | null;
      to_status: AppointmentStatus;
      occurred_at: string;
      actor_type: string;
      reason: string | null;
    }[];
  };
  return {
    ...toListItem(row),
    notes: row.notes,
    cancelReason: row.cancel_reason,
    source: row.source,
    rescheduledFromId: row.rescheduled_from_id,
    items: [...row.full_items]
      .sort((a, b) => a.position - b.position)
      .map((i) => ({
        type: i.item_type,
        name: i.name_snapshot,
        priceMinor: i.price_minor,
        durationMinutes: i.duration_minutes,
      })),
    serviceIds: row.full_items.flatMap((i) => (i.service_id ? [i.service_id] : [])),
    addonIds: row.full_items.flatMap((i) => (i.addon_id ? [i.addon_id] : [])),
    history: [...row.history]
      .sort((a, b) => a.occurred_at.localeCompare(b.occurred_at))
      .map((h) => ({ from: h.from_status, to: h.to_status, at: h.occurred_at, actor: h.actor_type, reason: h.reason })),
  };
}

export async function listCalendarBlocks(
  ctx: WorkspaceRef,
  range: { from: Date; to: Date },
  db?: Db,
): Promise<CalendarBlock[]> {
  const supabase = db ?? (await createSupabaseServerClient());
  const { data, error } = await supabase
    .from("calendar_blocks")
    .select("id, kind, period, reason")
    .eq("workspace_id", ctx.workspace.id)
    .filter("period", "ov", `[${range.from.toISOString()},${range.to.toISOString()})`)
    .limit(500);
  if (error) throw new Error(`failed to load calendar blocks: ${error.code}`);
  return data
    .map((b) => {
      const [startAt, endAt] = parseRange(String(b.period));
      return { id: b.id, kind: b.kind, startAt, endAt, reason: b.reason };
    })
    .sort((a, b) => a.startAt.localeCompare(b.startAt));
}

/** Parses a Postgres tstzrange literal like `["2026-12-22 04:00:00+00","2026-12-22 05:00:00+00")`. */
export function parseRange(literal: string): [string, string] {
  const inner = literal.slice(1, -1);
  const [a = "", b = ""] = inner.split(",").map((s) => s.trim().replace(/^"|"$/g, ""));
  return [
    new Date(a.replace(" ", "T").replace(/([+-]\d\d)$/, "$1:00")).toISOString(),
    new Date(b.replace(" ", "T").replace(/([+-]\d\d)$/, "$1:00")).toISOString(),
  ];
}

/**
 * Free start times for a local date (docs/SCHEDULING_ENGINE.md §3). Busy time = blocking appointments
 * (with buffer, ignoring expired holds) + calendar blocks. The professional's own booking may still override rules.
 */
export async function getAvailableSlots(
  ctx: WorkspaceRef,
  q: {
    date: string;
    serviceIds: string[];
    addonIds: string[];
    clientId: string | null;
    excludeAppointmentId: string | null;
  },
  now: Date = new Date(),
  /** Workers pass their own client; AI/client bookings pass the workspace min lead time (BR-036). */
  opts: { db?: Db | undefined; applyMinLead?: boolean } = {},
): Promise<{ slots: string[]; durationMinutes: number; bufferMinutes: number }> {
  const supabase = opts.db ?? (await createSupabaseServerClient());
  const tz = ctx.workspace.timezone;
  const from = startOfZonedDay(q.date, tz);
  const to = startOfZonedDay(addDaysToKey(q.date, 1), tz);
  // Look a little beyond the day so buffers that cross midnight are respected.
  const window = { from: new Date(from.getTime() - 12 * 3_600_000), to: new Date(to.getTime() + 12 * 3_600_000) };

  const [settings, rules, services, addons, client, appts, blocks, memoryRules] = await Promise.all([
    getBusinessSettings(ctx, opts.db),
    getAvailabilityRules(ctx, opts.db),
    supabase
      .from("services")
      .select("id, duration_minutes, buffer_minutes, price_minor, requires_manual_quote")
      .eq("workspace_id", ctx.workspace.id)
      .in("id", q.serviceIds),
    q.addonIds.length
      ? supabase
          .from("service_addons")
          .select("id, duration_minutes, price_minor")
          .eq("workspace_id", ctx.workspace.id)
          .in("id", q.addonIds)
      : Promise.resolve({ data: [], error: null }),
    q.clientId
      ? supabase
          .from("clients")
          .select("extra_minutes_default")
          .eq("workspace_id", ctx.workspace.id)
          .eq("id", q.clientId)
          .maybeSingle()
      : Promise.resolve({ data: null, error: null }),
    listAppointments(ctx, window, { db: opts.db }),
    listCalendarBlocks(ctx, window, opts.db),
    q.clientId ? getOperationalRules(ctx.workspace.id, q.clientId, opts.db) : Promise.resolve([]),
  ]);
  if (services.error || addons.error || client.error) throw new Error("failed to load slot inputs");
  const totals = computeBookingTotals(
    (services.data ?? []).map((s) => ({
      durationMinutes: s.duration_minutes,
      bufferMinutes: s.buffer_minutes,
      priceMinor: s.price_minor,
      requiresManualQuote: s.requires_manual_quote,
    })),
    (addons.data ?? []).map((a) => ({ durationMinutes: a.duration_minutes, priceMinor: a.price_minor })),
    // Same total as `_book_appointment`: client default + approved memory rules for these services (BR-054).
    (client.data?.extra_minutes_default ?? 0) + ruleExtraMinutes(parseRules(memoryRules), q.serviceIds),
  );
  const busy = [
    ...appts
      .filter((a) => a.id !== q.excludeAppointmentId)
      .filter((a) => !(a.holdExpiresAt && new Date(a.holdExpiresAt).getTime() < now.getTime()))
      .map((a) => ({ start: new Date(a.startAt), end: new Date(a.blockedUntil) })),
    ...blocks.map((b) => ({ start: new Date(b.startAt), end: new Date(b.endAt) })),
  ];
  const slots = findAvailableSlots({
    date: q.date,
    timeZone: tz,
    rules: rules.map((r) => ({
      weekday: r.weekday,
      startMinute: timeToMinute(r.start_time),
      endMinute: timeToMinute(r.end_time),
    })),
    busy,
    durationMinutes: totals.durationMinutes,
    bufferMinutes: totals.bufferMinutes,
    granularityMinutes: settings.slotGranularityMinutes,
    now,
    // The professional books for herself: lead time applies to AI/client bookings (BR-036), so only "not in the past".
    minLeadMinutes: opts.applyMinLead ? settings.minLeadMinutes : 0,
    maxLeadDays: settings.maxLeadDays,
  });
  return {
    slots: slots.map((s) => s.toISOString()),
    durationMinutes: totals.durationMinutes,
    bufferMinutes: totals.bufferMinutes,
  };
}

/** Most recent first; includes cancelled and past appointments (client history). */
export async function listClientAppointments(
  ctx: WorkspaceContext,
  clientId: string,
  limit = 50,
): Promise<AppointmentListItem[]> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("appointments")
    .select(LIST_COLUMNS)
    .eq("workspace_id", ctx.workspace.id)
    .eq("client_id", clientId)
    .order("start_at", { ascending: false })
    .limit(limit);
  if (error) throw new Error(`failed to load client appointments: ${error.code}`);
  return (data as unknown as ListRow[]).map(toListItem);
}
