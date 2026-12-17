import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { PASSWORD } from "../integration/helpers";
import { cleanup, createUser, login, type TestUser } from "./fixtures";

/** Phase 5: sandbox channel → simulated client message → unified inbox → manual reply (T-INB-01). */
const copy = {
  "pt-BR": {
    activate: "Ativar canal de teste",
    connected: "Conectado",
    awaiting: "Aguardando aprovação da Meta",
    clientMessage: "Mensagem da cliente",
    simulate: "Simular mensagem",
    persona: "Cliente Teste 1",
    composer: "Sua mensagem",
    send: "Enviar",
    sent: "Enviada",
    resolve: "Marcar como resolvida",
    resolvedFilter: "Resolvidas",
    unread: "1 nova",
  },
  "ja-JP": {
    activate: "テストチャネルを有効にする",
    connected: "接続済み",
    awaiting: "Metaの承認待ち",
    clientMessage: "お客様のメッセージ",
    simulate: "メッセージをシミュレーション",
    persona: "Cliente Teste 1",
    composer: "返信メッセージ",
    send: "送信",
    sent: "送信済み",
    resolve: "解決済みにする",
    resolvedFilter: "解決済み",
    unread: "1件の新着",
  },
} as const;

const users: TestUser[] = [];
test.afterAll(async () => cleanup(users));

const axe = async (page: Page) => {
  await expect(page).toHaveTitle(/.+/);
  const r = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
  return r.violations.filter((v) => v.impact === "serious" || v.impact === "critical").map((v) => v.id);
};

for (const locale of ["pt-BR", "ja-JP"] as const) {
  const c = copy[locale];

  test(`[${locale}] sandbox conversation: receive, reply, resolve`, async ({ page }) => {
    const user = await createUser(`inbox-${locale}`, locale, { name: "Studio Inbox" });
    users.push(user);
    await login(page, locale, user.email, PASSWORD);

    await page.goto(`/${locale}/app/settings/channels`);
    // WhatsApp/Instagram are never presented as connected before Meta approval.
    await expect(page.getByText(c.awaiting).first()).toBeVisible();
    expect(await axe(page)).toEqual([]);
    await page.getByRole("button", { name: c.activate }).click();
    await expect(page.getByText(c.connected, { exact: true })).toBeVisible();

    await page.goto(`/${locale}/app/inbox`);
    await page.getByLabel(c.clientMessage).fill("Oi! Tem horário amanhã?");
    await page.getByRole("button", { name: c.simulate }).click();
    await expect(page).toHaveURL(/\/app\/inbox\/[0-9a-f-]{36}$/);
    await expect(page.getByRole("heading", { name: c.persona })).toBeVisible();
    await expect(page.getByText("Oi! Tem horário amanhã?")).toBeVisible();
    expect(await axe(page)).toEqual([]);

    await page.getByRole("textbox", { name: c.composer, exact: true }).fill("Tenho às 15h!");
    await page.getByRole("button", { name: c.send, exact: true }).click();
    await expect(page.getByText("Tenho às 15h!")).toBeVisible();
    await expect(page.getByText(c.sent).last()).toBeVisible({ timeout: 15_000 });

    await page.getByRole("button", { name: c.resolve }).click();
    await page.goto(`/${locale}/app/inbox?filter=resolved`);
    await expect(page.getByRole("link", { name: new RegExp(c.persona) })).toBeVisible();
    expect(await axe(page)).toEqual([]);
  });
}
