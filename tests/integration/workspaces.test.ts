import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { serviceClient, signedInUser } from "./helpers";

/** End-to-end tenant isolation through the real API (PostgREST + RLS + RPCs) for Phase 2 tables. */
type User = Awaited<ReturnType<typeof signedInUser>>;
let a: User;
let b: User;
let wsA: string;
let wsB: string;

beforeAll(async () => {
  [a, b] = await Promise.all([
    signedInUser("ws-a", { ui_locale: "ja-JP" }),
    signedInUser("ws-b", { ui_locale: "pt-BR" }),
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
});

afterAll(async () => {
  const admin = serviceClient();
  await admin.from("workspaces").delete().in("id", [wsA, wsB].filter(Boolean));
  for (const u of [a, b]) if (u) await admin.auth.admin.deleteUser(u.userId);
});

describe("workspace creation", () => {
  it("creates settings and onboarding state, and enforces one workspace per professional", async () => {
    const { data: settings } = await a.client.from("business_settings").select("workspace_id, version").single();
    expect(settings).toEqual({ workspace_id: wsA, version: 1 });
    const { data: onboarding } = await a.client.from("onboarding_progress").select("current_step").single();
    expect(onboarding?.current_step).toBe("regional_settings");
    const second = await a.client.rpc("create_workspace", {
      p_name: "Again",
      p_country_code: "JP",
      p_locale: "ja-JP",
      p_currency: "JPY",
      p_timezone: "Asia/Tokyo",
    });
    expect(second.error?.code).toBe("P0001");
    expect(second.error?.hint).toBe("WORKSPACE_LIMIT");
  });
});

describe("cross-tenant isolation (T-TEN-01/02)", () => {
  it("B cannot read any of A's Phase 2 rows, even filtering by A's workspace id", async () => {
    for (const table of ["business_settings", "availability_rules", "onboarding_progress"] as const) {
      const { data, error } = await b.client.from(table).select("workspace_id").eq("workspace_id", wsA);
      expect(error).toBeNull();
      expect(data).toEqual([]);
    }
    const { data: ws } = await b.client.from("workspaces").select("id").eq("id", wsA);
    expect(ws).toEqual([]);
  });

  it("B cannot write A's settings, hours or onboarding", async () => {
    const update = await b.client
      .from("business_settings")
      .update({ auto_confirm: true })
      .eq("workspace_id", wsA)
      .select();
    expect(update.data).toEqual([]);
    const rules = await b.client.rpc("set_availability_rules", { p_workspace_id: wsA, p_rules: [] });
    expect(rules.error?.code).toBe("42501");
    const step = await b.client.rpc("complete_onboarding_step", { p_workspace_id: wsA, p_step: "regional_settings" });
    expect(step.error?.code).toBe("42501");
    const { data: still } = await a.client.from("business_settings").select("auto_confirm").single();
    expect(still?.auto_confirm).toBe(false);
  });

  it("optimistic concurrency: a stale version updates nothing", async () => {
    const first = await a.client
      .from("business_settings")
      .update({ max_lead_days: 90 })
      .eq("version", 1)
      .select("version");
    expect(first.data).toEqual([{ version: 2 }]);
    const stale = await a.client
      .from("business_settings")
      .update({ max_lead_days: 30 })
      .eq("version", 1)
      .select("version");
    expect(stale.data).toEqual([]);
  });

  it("working hours: atomic replace, overlaps rejected by the database", async () => {
    const ok = await a.client.rpc("set_availability_rules", {
      p_workspace_id: wsA,
      p_rules: [
        { weekday: 2, start_time: "10:00", end_time: "13:00" },
        { weekday: 2, start_time: "14:00", end_time: "19:00" },
      ],
    });
    expect(ok.data).toBe(2);
    const overlap = await a.client.rpc("set_availability_rules", {
      p_workspace_id: wsA,
      p_rules: [
        { weekday: 3, start_time: "10:00", end_time: "13:00" },
        { weekday: 3, start_time: "12:00", end_time: "19:00" },
      ],
    });
    expect(overlap.error?.code).toBe("23P01");
    const { count } = await a.client.from("availability_rules").select("*", { count: "exact", head: true });
    expect(count).toBe(2);
  });
});

describe("account deletion with grace period (BR-111)", () => {
  it("makes the workspace read-only, can be cancelled, and is private to its owner", async () => {
    const requested = await b.client.rpc("request_account_deletion");
    expect(requested.error).toBeNull();
    expect(requested.data?.status).toBe("in_progress");

    const { data: ws } = await b.client.from("workspaces").select("status").single();
    expect(ws?.status).toBe("pending_deletion");
    const write = await b.client
      .from("business_settings")
      .update({ auto_confirm: true })
      .eq("workspace_id", wsB)
      .select();
    expect(write.data).toEqual([]);

    const { data: others } = await a.client.from("privacy_requests").select("id");
    expect(others).toEqual([]);

    const cancelled = await b.client.rpc("cancel_account_deletion");
    expect(cancelled.data?.status).toBe("cancelled");
    const { data: restored } = await b.client.from("workspaces").select("status").single();
    expect(restored?.status).toBe("onboarding");
  });

  it("the purge function is not callable by users", async () => {
    const purge = await a.client.rpc("purge_due_account_deletions");
    expect(purge.error?.code).toBe("42501");
  });
});
