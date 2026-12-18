import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { PASSWORD } from "../integration/helpers";
import { cleanup, createUser, login, type TestUser } from "./fixtures";

/**
 * Phase 7: automation settings (rule on/off, custom text with preview) and the confirmation reaching a sandbox
 * client's conversation, visible in the inbox and in the activity log.
 */
const copy = {
  "pt-BR": {
    followup: "Pós-atendimento",
    enabled: "Ativada",
    save: "Salvar",
    saved: "Alterações salvas.",
    editMessage: "Editar mensagem",
    text: "Texto",
    saveText: "Salvar texto",
    custom: "Personalizado",
    newText: "Oi, {client_name}! Horário confirmado no {business_name}: {date}, {time}.",
    previewStart: "Oi, Ana! Horário confirmado no Studio Auto:",
    activate: "Ativar canal de teste",
    connected: "Conectado",
    clientMessage: "Mensagem da cliente",
    simulate: "Simular mensagem",
    sentText: "Oi, Cliente Teste 1! Horário confirmado no Studio Auto:",
    automationLabel: "Automação ·",
    activityLink: "Ver próximos envios e histórico",
    sentBadge: "Enviada",
    confirmationTitle: "Confirmação do agendamento",
  },
  "ja-JP": {
    followup: "施術後のフォロー",
    enabled: "有効",
    save: "保存",
    saved: "変更を保存しました。",
    editMessage: "メッセージを編集",
    text: "文面",
    saveText: "文面を保存",
    custom: "カスタマイズ済み",
    newText: "{client_name}様 {business_name}のご予約：{date} {time}",
    previewStart: "山田 花子様 Studio Autoのご予約：",
    activate: "テストチャネルを有効にする",
    connected: "接続済み",
    clientMessage: "お客様のメッセージ",
    simulate: "メッセージをシミュレーション",
    sentText: "Cliente Teste 1様 Studio Autoのご予約：",
    automationLabel: "自動 ·",
    activityLink: "送信予定と履歴を見る",
    sentBadge: "送信済み",
    confirmationTitle: "予約確定のお知らせ",
  },
} as const;

const users: TestUser[] = [];
test.afterAll(async () => cleanup(users));

const axe = async (page: Page) => {
  await expect(page).toHaveTitle(/.+/);
  const r = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
  const bad = r.violations.filter((v) => v.impact === "serious" || v.impact === "critical");
  for (const v of bad) console.log("AXE", v.id, JSON.stringify(v.nodes.slice(0, 3).map((n) => n.html)));
  return bad.map((v) => v.id);
};

for (const locale of ["pt-BR", "ja-JP"] as const) {
  const c = copy[locale];

  test(`[${locale}] configure automations and send a confirmation to a sandbox client`, async ({ page }) => {
    test.setTimeout(120_000);
    const user = await createUser(`auto-${locale}`, locale, { name: "Studio Auto" });
    users.push(user);
    const ws = user.workspaceId!;
    const service = await user.client
      .from("services")
      .insert({
        workspace_id: ws,
        name: { "pt-BR": "Gel", "ja-JP": "ジェル" },
        price_minor: locale === "ja-JP" ? 6000 : 12000,
        currency: locale === "ja-JP" ? "JPY" : "BRL",
        duration_minutes: 60,
      })
      .select("id")
      .single();
    expect(service.error).toBeNull();
    await login(page, locale, user.email, PASSWORD);

    // Rules: turn the follow-up on.
    await page.goto(`/${locale}/app/settings/automations`);
    expect(await axe(page)).toEqual([]);
    const followup = page.getByRole("region", { name: c.followup });
    await followup.getByLabel(c.enabled).check();
    await followup.getByRole("button", { name: c.save, exact: true }).click();
    await expect(followup.getByText(c.saved)).toBeVisible();

    // Custom confirmation text with live preview.
    await page.goto(`/${locale}/app/settings/automations/appointment_confirmation`);
    const editor = page.locator("#tpl-" + locale);
    await editor.fill(c.newText);
    await expect(page.getByText(c.previewStart)).toBeVisible();
    await page
      .getByRole("button", { name: c.saveText })
      .nth(locale === "pt-BR" ? 0 : 1)
      .click();
    await expect(page.getByText(c.custom)).toBeVisible();
    expect(await axe(page)).toEqual([]);

    // Sandbox client writes, the professional books, the confirmation goes out on the next worker tick.
    await page.goto(`/${locale}/app/settings/channels`);
    await page.getByRole("button", { name: c.activate }).click();
    await expect(page.getByText(c.connected, { exact: true })).toBeVisible();
    await page.goto(`/${locale}/app/inbox`);
    await page.getByLabel(c.clientMessage).fill("Oi");
    await page.getByRole("button", { name: c.simulate }).click();
    await expect(page).toHaveURL(/\/app\/inbox\/[0-9a-f-]{36}$/);
    const conversationUrl = page.url();
    const conv = await user.client.from("conversations").select("client_id").eq("workspace_id", ws).single();
    const start = new Date(Date.now() + 3 * 86_400_000);
    start.setUTCMinutes(0, 0, 0);
    const booked = await user.client.rpc("book_appointment", {
      p_workspace_id: ws,
      p_client_id: conv.data!.client_id,
      p_service_ids: [service.data!.id],
      p_addon_ids: [],
      p_start_at: start.toISOString(),
      p_idempotency_key: `e2e-auto-${Date.now()}`,
      p_override: true,
    });
    expect(booked.error).toBeNull();
    await page.goto(`/${locale}/app/inbox`);
    await page.getByLabel(c.clientMessage).fill("Obrigada");
    await page.getByRole("button", { name: c.simulate }).click();
    await expect(async () => {
      await page.goto(conversationUrl);
      await expect(page.getByText(c.sentText)).toBeVisible({ timeout: 2_000 });
    }).toPass({ timeout: 30_000 });
    await expect(page.getByText(c.automationLabel).first()).toBeVisible();
    expect(await axe(page)).toEqual([]);

    // Activity log.
    await page.goto(`/${locale}/app/settings/automations`);
    await page.getByRole("link", { name: c.activityLink }).click();
    const entry = page.getByRole("listitem").filter({ hasText: c.confirmationTitle }).filter({ hasText: c.sentBadge });
    await expect(entry.first()).toBeVisible();
    expect(await axe(page)).toEqual([]);
  });
}
