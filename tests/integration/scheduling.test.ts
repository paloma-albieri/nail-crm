import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { serviceClient, signedInUser } from "./helpers";

/** Scheduling through the real API (PostgREST + RLS + RPCs). docs/TESTING_STRATEGY.md T-SCH-01/02, T-TEN-*. */
type User = Awaited<ReturnType<typeof signedInUser>>;
let a: User;
let b: User;
let wsA: string;
let wsB: string;
let serviceId: string;
let clientId: string;

/** 10:00 Tokyo on a weekday at least 7 days ahead (inside lead times, inside working hours). */
function tokyoAt(daysAhead: number, hour: number, minute = 0): string {
  const base = new Date(Date.now() + daysAhead * 86_400_000);
  const ymd = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Tokyo" }).format(base); // YYYY-MM-DD
  return new Date(`${ymd}T${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}:00+09:00`).toISOString();
}

beforeAll(async () => {
  [a, b] = await Promise.all([
    signedInUser("sch-a", { ui_locale: "ja-JP" }),
    signedInUser("sch-b", { ui_locale: "pt-BR" }),
  ]);
  const [ra, rb] = await Promise.all([
    a.client.rpc("create_workspace", {
      p_name: "Studio A",
      p_country_code: "JP",
      p_locale: "ja-JP",
      p_currency: "JPY",
      p_timezone: "Asia/Tokyo",
    }),
    b.client.rpc("create_workspace", {
      p_name: "Studio B",
      p_country_code: "BR",
      p_locale: "pt-BR",
      p_currency: "BRL",
      p_timezone: "America/Sao_Paulo",
    }),
  ]);
  expect(ra.error).toBeNull();
  expect(rb.error).toBeNull();
  wsA = ra.data!;
  wsB = rb.data!;
  const hours = await a.client.rpc("set_availability_rules", {
    p_workspace_id: wsA,
    p_rules: [0, 1, 2, 3, 4, 5, 6].map((weekday) => ({ weekday, start_time: "09:00", end_time: "21:00" })),
  });
  expect(hours.error).toBeNull();
  const svc = await a.client
    .from("services")
    .insert({
      workspace_id: wsA,
      currency: "BRL", // ignored: the trigger forces the workspace currency (BR-021)
      name: { "ja-JP": "ジェルネイル" },
      price_minor: 6500,
      duration_minutes: 60,
      buffer_minutes: 15,
    })
    .select("id, currency")
    .single();
  expect(svc.error).toBeNull();
  expect(svc.data!.currency).toBe("JPY");
  serviceId = svc.data!.id;
  const cl = await a.client
    .from("clients")
    .insert({ workspace_id: wsA, full_name: "Test Client" })
    .select("id")
    .single();
  expect(cl.error).toBeNull();
  clientId = cl.data!.id;
});

afterAll(async () => {
  const admin = serviceClient();
  await admin.from("workspaces").delete().in("id", [wsA, wsB].filter(Boolean));
  for (const u of [a, b]) if (u) await admin.auth.admin.deleteUser(u.userId);
});

const book = (start: string, key: string) =>
  a.client.rpc("book_appointment", {
    p_workspace_id: wsA,
    p_client_id: clientId,
    p_service_ids: [serviceId],
    p_addon_ids: [],
    p_start_at: start,
    p_idempotency_key: key,
  });

describe("double booking (T-SCH-01)", () => {
  it("50 concurrent bookings of the same slot: exactly one succeeds", async () => {
    const start = tokyoAt(8, 10);
    const results = await Promise.all(Array.from({ length: 50 }, (_, i) => book(start, `race-${i}-${Date.now()}`)));
    const ok = results.filter((r) => !r.error);
    const conflicts = results.filter((r) => r.error?.code === "23P01");
    expect(ok).toHaveLength(1);
    expect(conflicts).toHaveLength(49);
    const { count } = await a.client
      .from("appointments")
      .select("id", { count: "exact", head: true })
      .eq("start_at", start)
      .eq("blocks_time", true);
    expect(count).toBe(1);
  });

  it("the buffer blocks the next slot; the first free start is end + buffer", async () => {
    const taken = await book(tokyoAt(8, 11), "buffer-overlap-1");
    expect(taken.error?.code).toBe("23P01"); // 10:00 + 60 min + 15 min buffer = 11:15
    const free = await book(tokyoAt(8, 11, 15), "buffer-touch-1");
    expect(free.error).toBeNull();
  });
});

describe("idempotency (T-SCH-02)", () => {
  it("concurrent retries with the same key create a single appointment", async () => {
    const start = tokyoAt(9, 14);
    const results = await Promise.all(Array.from({ length: 10 }, () => book(start, "same-key-retry-1")));
    const ids = new Set(results.map((r) => r.data?.id));
    expect(results.every((r) => !r.error)).toBe(true);
    expect(ids.size).toBe(1);
  });
});

describe("cross-tenant isolation (T-TEN-01/02)", () => {
  it("B cannot read A's catalog, clients or appointments", async () => {
    for (const table of [
      "services",
      "service_addons",
      "clients",
      "appointments",
      "appointment_items",
      "calendar_blocks",
    ] as const) {
      const { data, error } = await b.client.from(table).select("workspace_id").eq("workspace_id", wsA);
      expect(error).toBeNull();
      expect(data).toEqual([]);
    }
  });

  it("B cannot book, block or edit in A", async () => {
    const booking = await b.client.rpc("book_appointment", {
      p_workspace_id: wsA,
      p_client_id: clientId,
      p_service_ids: [serviceId],
      p_addon_ids: [],
      p_start_at: tokyoAt(10, 10),
      p_idempotency_key: "b-in-a-0001",
    });
    expect(booking.error?.code).toBe("42501");
    const block = await b.client.rpc("create_calendar_block", {
      p_workspace_id: wsA,
      p_kind: "manual",
      p_start_at: tokyoAt(10, 12),
      p_end_at: tokyoAt(10, 13),
    });
    expect(block.error?.code).toBe("42501");
    const upd = await b.client.from("services").update({ price_minor: 1 }).eq("id", serviceId).select();
    expect(upd.data).toEqual([]);
    const ins = await b.client.from("clients").insert({ workspace_id: wsA, full_name: "intruder" }).select();
    expect(ins.error).not.toBeNull();
  });

  it("users cannot write appointments directly, only through the RPCs", async () => {
    const direct = await a.client
      .from("appointments")
      .update({ total_price_minor: 1 })
      .eq("workspace_id", wsA)
      .select();
    expect(direct.error?.code).toBe("42501");
  });
});
