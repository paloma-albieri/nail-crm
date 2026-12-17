import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { PASSWORD } from "../integration/helpers";
import { cleanup, createUser, login, type TestUser } from "./fixtures";

/**
 * Phase 6: configure and publish the AI receptionist, add an FAQ, test it in the playground (simulated booking),
 * then let it answer a sandbox client in the inbox and take the conversation over (T-AI-E2E).
 */
const copy = {
  "pt-BR": {
    mode: "Modo da assistente",
    autonomous: "Autônoma",
    saveDraft: "Salvar rascunho",
    publish: "Publicar",
    active: "Versão 1 ativa.",
    addFaq: "Nova pergunta",
    question: "Pergunta",
    answer: "Resposta",
    save: "Salvar",
    playgroundMsg: "Mensagem da cliente",
    send: "Enviar",
    bookPlayground: "Quero agendar gel amanhã às 14h",
    confirmed: /confirmado/,
    activate: "Ativar canal de teste",
    connected: "Conectado",
    clientMessage: "Mensagem da cliente",
    simulate: "Simular mensagem",
    bookLive: "Quero agendar gel amanhã às 15h",
    aiLabel: "IA",
    takeOver: "Assumir conversa",
    human: "Você está respondendo",
  },
  "ja-JP": {
    mode: "アシスタントのモード",
    autonomous: "自動",
    saveDraft: "下書きを保存",
    publish: "公開する",
    active: "バージョン1を使用中。",
    addFaq: "質問を追加",
    question: "質問",
    answer: "回答",
    save: "保存",
    playgroundMsg: "お客様のメッセージ",
    send: "送信",
    bookPlayground: "明日14時にジェルを予約したいです",
    confirmed: /確定/,
    activate: "テストチャネルを有効にする",
    connected: "接続済み",
    clientMessage: "お客様のメッセージ",
    simulate: "メッセージをシミュレーション",
    bookLive: "明日15時にジェルを予約したいです",
    aiLabel: "AI",
    takeOver: "会話を引き継ぐ",
    human: "あなたが対応中",
  },
} as const;

const users: TestUser[] = [];
test.afterAll(async () => cleanup(users));

const axe = async (page: Page) => {
  await expect(page).toHaveTitle(/.+/);
  const r = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
  const bad = r.violations.filter((v) => v.impact === "serious" || v.impact === "critical");
  for (const v of bad)
    console.log("AXE", v.id, JSON.stringify(v.nodes.slice(0, 3).map((n) => [n.html, n.failureSummary])));
  return bad.map((v) => v.id);
};

for (const locale of ["pt-BR", "ja-JP"] as const) {
  const c = copy[locale];

  test(`[${locale}] configure, test in the playground and answer a sandbox client`, async ({ page }) => {
    test.setTimeout(120_000);
    const user = await createUser(`ai-${locale}`, locale, { name: "Studio IA" });
    users.push(user);
    const rules = [0, 1, 2, 3, 4, 5, 6].map((weekday) => ({ weekday, start_time: "06:00", end_time: "22:00" }));
    expect(
      (await user.client.rpc("set_availability_rules", { p_workspace_id: user.workspaceId!, p_rules: rules })).error,
    ).toBeNull();
    expect(
      (await user.client.from("business_settings").update({ auto_confirm: true }).eq("workspace_id", user.workspaceId!))
        .error,
    ).toBeNull();
    expect(
      (
        await user.client.from("services").insert({
          workspace_id: user.workspaceId!,
          name: { "pt-BR": "Gel", "ja-JP": "ジェル" },
          price_minor: locale === "ja-JP" ? 6000 : 12000,
          currency: locale === "ja-JP" ? "JPY" : "BRL",
          duration_minutes: 60,
        })
      ).error,
    ).toBeNull();
    await login(page, locale, user.email, PASSWORD);

    // Settings: choose autonomous, save the draft, publish v1.
    await page.goto(`/${locale}/app/assistant/settings`);
    expect(await axe(page)).toEqual([]);
    await page.getByLabel(c.mode).selectOption({ label: c.autonomous });
    await page.getByRole("button", { name: c.saveDraft }).click();
    await page.getByRole("button", { name: c.publish }).first().click();
    await page.getByRole("dialog").getByRole("button", { name: c.publish }).click();
    await expect(page.getByRole("dialog")).toBeHidden();
    await expect(page.getByRole("button", { name: c.publish })).toHaveCount(0);
    await page.goto(`/${locale}/app/assistant`);
    await expect(page.getByText(c.active)).toBeVisible();
    expect(await axe(page)).toEqual([]);

    // FAQ.
    await page.goto(`/${locale}/app/assistant/knowledge`);
    await page.getByRole("button", { name: c.addFaq }).click();
    await page.getByLabel(c.question).fill(locale === "ja-JP" ? "駐車場はありますか" : "Tem estacionamento?");
    await page.getByLabel(c.answer).fill(locale === "ja-JP" ? "近くにコインパーキングがあります。" : "Sim, na rua.");
    await page.getByRole("button", { name: c.save, exact: true }).click();
    await expect(
      page.getByText(locale === "ja-JP" ? "近くにコインパーキングがあります。" : "Sim, na rua."),
    ).toBeVisible();
    expect(await axe(page)).toEqual([]);

    // Playground: simulated booking, confirmed only because the tool said so.
    await page.goto(`/${locale}/app/assistant/playground`);
    await page.getByLabel(c.playgroundMsg).fill(c.bookPlayground);
    await page.getByRole("button", { name: c.send, exact: true }).click();
    await expect(page.getByRole("list").getByText(c.confirmed)).toBeVisible({ timeout: 20_000 });
    expect(await axe(page)).toEqual([]);

    // Live (sandbox channel): the AI answers the simulated client.
    await page.goto(`/${locale}/app/settings/channels`);
    await page.getByRole("button", { name: c.activate }).click();
    await expect(page.getByText(c.connected, { exact: true })).toBeVisible();
    await page.goto(`/${locale}/app/inbox`);
    await page.getByLabel(c.clientMessage).fill(c.bookLive);
    await page.getByRole("button", { name: c.simulate }).click();
    await expect(page).toHaveURL(/\/app\/inbox\/[0-9a-f-]{36}$/);
    await expect(async () => {
      await page.reload();
      await expect(page.getByText(c.confirmed).first()).toBeVisible({ timeout: 2_000 });
    }).toPass({ timeout: 30_000 });
    await expect(page.getByText(`${c.aiLabel} ·`).first()).toBeVisible();
    expect(await axe(page)).toEqual([]);

    await page.getByRole("button", { name: c.takeOver }).click();
    await expect(page.getByText(c.human)).toBeVisible();
  });
}
