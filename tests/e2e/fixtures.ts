import { expect, type Page } from "@playwright/test";
import { serviceClient, signedInUser } from "../integration/helpers";

/**
 * Test-only helpers. They use the local Supabase admin API (SUPABASE_SECRET_KEY from the local stack in
 * .env.local / CI env) to create confirmed throwaway users quickly. Never pointed at a real project.
 */
export type TestUser = Awaited<ReturnType<typeof signedInUser>>;

export async function createUser(tag: string, uiLocale: "pt-BR" | "ja-JP", withWorkspace?: { name: string }) {
  const user = await signedInUser(`e2e-${tag}`, { ui_locale: uiLocale, display_name: "Ana" });
  let workspaceId: string | null = null;
  if (withWorkspace) {
    const jp = uiLocale === "ja-JP";
    const { data, error } = await user.client.rpc("create_workspace", {
      p_name: withWorkspace.name,
      p_country_code: jp ? "JP" : "BR",
      p_locale: uiLocale,
      p_currency: jp ? "JPY" : "BRL",
      p_timezone: jp ? "Asia/Tokyo" : "America/Sao_Paulo",
    });
    if (error) throw error;
    workspaceId = data;
  }
  return { ...user, workspaceId };
}

export async function cleanup(users: { userId: string }[]) {
  const admin = serviceClient();
  for (const u of users) {
    const { data } = await admin.from("workspace_members").select("workspace_id").eq("user_id", u.userId);
    const ids = (data ?? []).map((m) => m.workspace_id);
    if (ids.length) await admin.from("workspaces").delete().in("id", ids);
    await admin.auth.admin.deleteUser(u.userId);
  }
}

export async function login(page: Page, locale: "pt-BR" | "ja-JP", email: string, password: string) {
  await page.goto(`/${locale}/login`);
  await page.getByLabel(locale === "pt-BR" ? "E-mail" : "メールアドレス").fill(email);
  await page.getByLabel(locale === "pt-BR" ? "Senha" : "パスワード", { exact: true }).fill(password);
  await page.getByRole("button", { name: locale === "pt-BR" ? "Entrar" : "ログイン", exact: true }).click();
  await expect(page).not.toHaveURL(/\/login/);
}
