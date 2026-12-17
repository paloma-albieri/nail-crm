import { beforeAll, describe, expect, it } from "vitest";
import { buildAuthorizedClientContext } from "@/modules/memory/application/queries";
import { renderContextForPrompt } from "@/modules/memory/domain/context";
import { signedInUser } from "./helpers";

/**
 * Customer Memory Engine through the real API (PostgREST + RLS + RPCs).
 * docs/TESTING_STRATEGY.md T-MEM-01/02/03, T-TEN-* for the new tables.
 */
type User = Awaited<ReturnType<typeof signedInUser>>;
let a: User;
let b: User;
let wsA: string;
let clientId: string;
const SECRET_PRIVATE = "PRIVATE-NOTE-7f3a";
const SECRET_RESTRICTED = "ALLERGY-TEXT-91bc";

async function save(u: User, p: Record<string, unknown>) {
  const r = await u.client.rpc("save_client_memory", { p_client_id: clientId, p_memory_id: null, ...p } as never);
  expect(r.error).toBeNull();
  return r.data as unknown as { id: string };
}

beforeAll(async () => {
  [a, b] = await Promise.all([signedInUser("mem-a"), signedInUser("mem-b")]);
  const [ra, rb] = await Promise.all([
    a.client.rpc("create_workspace", {
      p_name: "Studio Mem A",
      p_country_code: "JP",
      p_locale: "ja-JP",
      p_currency: "JPY",
      p_timezone: "Asia/Tokyo",
    }),
    b.client.rpc("create_workspace", {
      p_name: "Studio Mem B",
      p_country_code: "BR",
      p_locale: "pt-BR",
      p_currency: "BRL",
      p_timezone: "America/Sao_Paulo",
    }),
  ]);
  expect(ra.error).toBeNull();
  expect(rb.error).toBeNull();
  wsA = ra.data!;
  const c = await a.client
    .from("clients")
    .insert({ workspace_id: wsA, full_name: "Test Client Mem", preferred_name: "Mika" })
    .select("id")
    .single();
  expect(c.error).toBeNull();
  clientId = c.data!.id;

  for (const purpose of ["ai_processing", "sensitive_data"] as const) {
    const r = await a.client.rpc("record_consent", { p_client_id: clientId, p_purpose: purpose, p_granted: true });
    expect(r.error).toBeNull();
  }
  await save(a, {
    p_category: "shape_preference",
    p_visibility: "personalization",
    p_title: "Almond shape",
    p_content: "Prefers almond",
  });
  await save(a, {
    p_category: "administrative_note",
    p_visibility: "private",
    p_title: "Note",
    p_content: SECRET_PRIVATE,
  });
  await save(a, {
    p_category: "product_restriction",
    p_visibility: "restricted",
    p_title: "Health",
    p_content: SECRET_RESTRICTED,
  });
  await save(a, {
    p_category: "operational_instruction",
    p_visibility: "operational",
    p_title: "Needs more time",
    p_content: "",
    p_structured_value: { schemaVersion: 1, type: "additional_appointment_duration", minutes: 20 },
  });
});

describe("buildAuthorizedClientContext (real database)", () => {
  it("T-MEM-01/02: never includes private or restricted text; restricted becomes a flag", async () => {
    const ctx = await buildAuthorizedClientContext(
      { workspaceId: wsA, clientId, purpose: "reply_generation" },
      a.client,
    );
    expect(ctx).not.toBeNull();
    const dto = JSON.stringify(ctx);
    const prompt = renderContextForPrompt(ctx!);
    for (const secret of [SECRET_PRIVATE, SECRET_RESTRICTED]) {
      expect(dto).not.toContain(secret);
      expect(prompt).not.toContain(secret);
    }
    expect(ctx!.client.displayName).toBe("Mika");
    expect(ctx!.preferences.map((p) => p.text)).toEqual([expect.stringContaining("Almond")]);
    expect(ctx!.operationalFlags).toMatchObject({ extraMinutes: 20, requiresProfessionalHandling: true });
  });

  it("drops preferences as soon as ai_processing consent is withdrawn", async () => {
    const w = await a.client.rpc("record_consent", {
      p_client_id: clientId,
      p_purpose: "ai_processing",
      p_granted: false,
    });
    expect(w.error).toBeNull();
    const ctx = await buildAuthorizedClientContext({ workspaceId: wsA, clientId, purpose: "booking" }, a.client);
    expect(ctx!.preferences).toEqual([]);
    expect(ctx!.operationalFlags.extraMinutes).toBe(20);
    const g = await a.client.rpc("record_consent", {
      p_client_id: clientId,
      p_purpose: "ai_processing",
      p_granted: true,
    });
    expect(g.error).toBeNull();
  });

  it("refuses an unverified identity link (cross-channel only via verified identity)", async () => {
    const ins = await a.client
      .from("client_identities")
      .insert({ workspace_id: wsA, client_id: clientId, channel: "line", external_user_id: `U${Date.now()}` })
      .select("id")
      .single();
    expect(ins.error).toBeNull();
    const ctx = await buildAuthorizedClientContext(
      { workspaceId: wsA, clientId, purpose: "reply_generation", identityId: ins.data!.id },
      a.client,
    );
    expect(ctx).toBeNull();
  });

  it("users cannot mark an identity as channel_verified", async () => {
    const r = await a.client.from("client_identities").insert({
      workspace_id: wsA,
      client_id: clientId,
      channel: "whatsapp",
      external_user_id: `+8190${Date.now() % 1e8}`,
      verification_status: "channel_verified",
    });
    expect(r.error?.code).toBe("42501");
  });

  it("another workspace gets nothing", async () => {
    expect(
      await buildAuthorizedClientContext({ workspaceId: wsA, clientId, purpose: "reply_generation" }, b.client),
    ).toBeNull();
    const mem = await b.client.from("client_memory").select("id").eq("workspace_id", wsA);
    expect(mem.data).toEqual([]);
    const consents = await b.client.from("current_consents").select("purpose").eq("workspace_id", wsA);
    expect(consents.data).toEqual([]);
  });
});

describe("restricted memory and privacy RPCs", () => {
  it("restricted text is not readable from the table, only through the audited reveal (owner)", async () => {
    const rows = await a.client.from("client_memory").select("id, content, visibility").eq("client_id", clientId);
    const restricted = rows.data!.find((r) => r.visibility === "restricted")!;
    expect(restricted.content).toBeNull();
    const direct = await a.client.from("client_memory_restricted" as never).select("*");
    expect(direct.error).not.toBeNull();
    const reveal = await a.client.rpc("reveal_restricted_memory", { p_memory_id: restricted.id });
    expect(reveal.data).toBe(SECRET_RESTRICTED);
    const other = await b.client.rpc("reveal_restricted_memory", { p_memory_id: restricted.id });
    expect(other.error).not.toBeNull();
  });

  it("export contains the client's data; other workspaces cannot export it", async () => {
    const own = await a.client.rpc("export_client_data", { p_client_id: clientId });
    expect(own.error).toBeNull();
    expect(JSON.stringify(own.data)).toContain("Almond");
    const other = await b.client.rpc("export_client_data", { p_client_id: clientId });
    expect(other.error).not.toBeNull();
  });

  it("merge moves memory to the target and revert brings it back", async () => {
    const dup = await a.client
      .from("clients")
      .insert({ workspace_id: wsA, full_name: "Test Client Mem 2" })
      .select("id")
      .single();
    const target = dup.data!.id;
    const merged = await a.client.rpc("merge_clients", { p_source_client_id: clientId, p_target_client_id: target });
    expect(merged.error).toBeNull();
    const moved = await a.client.from("client_memory").select("id").eq("client_id", target);
    expect(moved.data!.length).toBeGreaterThanOrEqual(4);
    const reverted = await a.client.rpc("revert_client_merge", { p_event_id: merged.data!.id });
    expect(reverted.error).toBeNull();
    const back = await a.client.from("client_memory").select("id").eq("client_id", clientId);
    expect(back.data!.length).toBeGreaterThanOrEqual(4);
    const again = await a.client.rpc("revert_client_merge", { p_event_id: merged.data!.id });
    expect(again.error?.hint).toBe("MERGE_NOT_REVERTIBLE");
  });
});
