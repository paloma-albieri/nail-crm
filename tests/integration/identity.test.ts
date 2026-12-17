import { afterAll, describe, expect, it } from "vitest";
import { anonClient, serviceClient, signedInUser, uniqueEmail, PASSWORD } from "./helpers";

const createdWorkspaces: string[] = [];
const createdUsers: string[] = [];

afterAll(async () => {
  const admin = serviceClient();
  if (createdWorkspaces.length) await admin.from("workspaces").delete().in("id", createdWorkspaces);
  for (const id of createdUsers) await admin.auth.admin.deleteUser(id);
});

describe("sign-up bootstrap (handle_new_user trigger)", () => {
  it("creates the profile and records accepted legal documents", async () => {
    const anon = anonClient();
    const { data: docs } = await anon.from("legal_documents").select("id").eq("locale", "ja-JP");
    expect(docs?.length).toBeGreaterThanOrEqual(2);

    const email = uniqueEmail("signup");
    const { data, error } = await anon.auth.signUp({
      email,
      password: PASSWORD,
      options: {
        data: { ui_locale: "ja-JP", display_name: "Yui", accepted_legal_document_ids: docs!.map((d) => d.id) },
      },
    });
    expect(error).toBeNull();
    const userId = data.user!.id;
    createdUsers.push(userId);

    const admin = serviceClient();
    const { data: profile } = await admin.from("profiles").select("*").eq("user_id", userId).single();
    expect(profile).toMatchObject({ ui_locale: "ja-JP", display_name: "Yui", platform_role: null });

    const { count } = await admin
      .from("legal_acceptances")
      .select("*", { count: "exact", head: true })
      .eq("user_id", userId);
    expect(count).toBe(docs!.length);
  });

  it("ignores forged legal document ids and invalid locales", async () => {
    const anon = anonClient();
    const email = uniqueEmail("forged");
    const { data } = await anon.auth.signUp({
      email,
      password: PASSWORD,
      options: {
        data: {
          ui_locale: "xx-XX",
          accepted_legal_document_ids: ["00000000-0000-0000-0000-000000000000", "not-a-uuid"],
        },
      },
    });
    const userId = data.user!.id;
    createdUsers.push(userId);
    const admin = serviceClient();
    const { data: profile } = await admin.from("profiles").select("ui_locale").eq("user_id", userId).single();
    expect(profile?.ui_locale).toBe("pt-BR");
    const { count } = await admin
      .from("legal_acceptances")
      .select("*", { count: "exact", head: true })
      .eq("user_id", userId);
    expect(count).toBe(0);
  });

  it("requires e-mail confirmation before password sign-in", async () => {
    const anon = anonClient();
    const email = uniqueEmail("unconfirmed");
    const { data } = await anon.auth.signUp({ email, password: PASSWORD });
    createdUsers.push(data.user!.id);
    const { error } = await anonClient().auth.signInWithPassword({ email, password: PASSWORD });
    expect(error?.code).toBe("email_not_confirmed");
  });
});

describe("cross-tenant isolation through the public API (T-TEN-02 baseline)", () => {
  it("user B cannot read or modify user A's profile or workspace", async () => {
    const a = await signedInUser("tenant-a", { display_name: "Ana" });
    const b = await signedInUser("tenant-b", { display_name: "Bia" });
    createdUsers.push(a.userId, b.userId);

    const admin = serviceClient();
    const { data: ws } = await admin
      .from("workspaces")
      .insert({
        name: "Studio A",
        slug: `studio-a-${Date.now()}`,
        country_code: "JP",
        locale: "pt-BR",
        currency: "JPY",
        timezone: "Asia/Tokyo",
      })
      .select("id")
      .single();
    createdWorkspaces.push(ws!.id);
    await admin.from("workspace_members").insert({ workspace_id: ws!.id, user_id: a.userId });

    // A sees own workspace
    const { data: aSees } = await a.client.from("workspaces").select("id");
    expect(aSees?.map((w) => w.id)).toEqual([ws!.id]);

    // B sees nothing of A
    const { data: bWorkspaces } = await b.client.from("workspaces").select("id").eq("id", ws!.id);
    expect(bWorkspaces).toEqual([]);
    const { data: bProfiles } = await b.client.from("profiles").select("user_id");
    expect(bProfiles?.map((p) => p.user_id)).toEqual([b.userId]);

    // B's writes against A's data affect nothing
    await b.client.from("workspaces").update({ name: "hacked" }).eq("id", ws!.id);
    await b.client.from("profiles").update({ display_name: "hacked" }).eq("user_id", a.userId);
    const { data: wsAfter } = await admin.from("workspaces").select("name").eq("id", ws!.id).single();
    const { data: profileAfter } = await admin.from("profiles").select("display_name").eq("user_id", a.userId).single();
    expect(wsAfter?.name).toBe("Studio A");
    expect(profileAfter?.display_name).toBe("Ana");

    // B cannot join A's workspace
    const { error: joinError } = await b.client
      .from("workspace_members")
      .insert({ workspace_id: ws!.id, user_id: b.userId });
    expect(joinError).not.toBeNull();

    // Privilege escalation attempt is rejected
    const { error: escalateError } = await b.client
      .from("profiles")
      .update({ platform_role: "platform_admin" })
      .eq("user_id", b.userId);
    expect(escalateError).not.toBeNull();
  });
});
