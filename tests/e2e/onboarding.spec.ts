import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { PASSWORD } from "../integration/helpers";
import { cleanup, createUser, login, type TestUser } from "./fixtures";

const copy = {
  "pt-BR": {
    next: "Salvar e continuar",
    save: "Salvar",
    businessName: "Nome do seu negócio",
    description: "Descrição curta",
    country: "País do negócio",
    timezone: "Fuso horário",
    currency: "Moeda",
    skip: "Fazer depois",
    continue: "Continuar configuração",
    tuesday: "terça-feira",
    addInterval: "Adicionar intervalo em terça-feira",
    removeInterval: "Remover intervalo 2 de terça-feira",
    overlap: "Este intervalo se sobrepõe a outro no mesmo dia.",
    autoConfirm: "Confirmar automaticamente clientes novas",
    done: /Você concluiu todas as etapas disponíveis/,
    progress: "3 de 6 etapas disponíveis concluídas.",
    serviceName: "Nome em português",
    servicePrice: "Preço (JPY)",
    saved: "Alterações salvas.",
    workspaceLine: (n: string) => `Espaço: ${n}`,
    deleteButton: "Excluir minha conta",
    confirmEmail: "Seu e-mail",
    deleteConfirm: "Pedir exclusão",
    mismatch: "O e-mail não confere com o da sua conta.",
    pending: /Exclusão agendada para/,
    banner: /Sua conta será excluída em/,
    cancelDeletion: "Cancelar exclusão",
  },
  "ja-JP": {
    next: "保存して次へ",
    save: "保存",
    businessName: "サロン名",
    description: "短い紹介文",
    country: "営業する国",
    timezone: "タイムゾーン",
    currency: "通貨",
    skip: "あとで設定する",
    continue: "設定を続ける",
    tuesday: "火曜日",
    addInterval: "火曜日に時間帯を追加",
    removeInterval: "火曜日の時間帯2を削除",
    overlap: "同じ曜日の別の時間帯と重なっています。",
    autoConfirm: "新規のお客様の予約を自動で確定する",
    done: /現在利用できるステップはすべて完了しました/,
    progress: "利用可能な 6 ステップのうち 3 ステップ完了。",
    serviceName: "日本語の名前",
    servicePrice: "料金（JPY）",
    saved: "変更を保存しました。",
    workspaceLine: (n: string) => `ワークスペース：${n}`,
    deleteButton: "アカウントを削除",
    confirmEmail: "メールアドレス",
    deleteConfirm: "削除を申請",
    mismatch: "アカウントのメールアドレスと一致しません。",
    pending: /に削除される予定です/,
    banner: /アカウントは .* に削除されます/,
    cancelDeletion: "削除をキャンセル",
  },
} as const;

const users: TestUser[] = [];
test.afterAll(async () => cleanup(users));

for (const locale of ["pt-BR", "ja-JP"] as const) {
  const c = copy[locale];

  test(`[${locale}] onboarding: create workspace, resume, working hours, rules, settings`, async ({ page }) => {
    const user = await createUser(`onb-${locale}`, locale);
    users.push(user);
    await login(page, locale, user.email, PASSWORD);

    // Step 1 → 2 → 3
    await expect(page).toHaveURL(new RegExp(`/${locale}/app/onboarding/personal-info$`));
    await page.getByRole("button", { name: c.next }).click();
    await expect(page).toHaveURL(new RegExp(`/${locale}/app/onboarding/business-info$`));
    await page.getByLabel(c.businessName).fill("Studio Ana");
    await page.getByLabel(c.description).fill("Nail art");
    await page.getByRole("button", { name: c.next }).click();
    await expect(page).toHaveURL(new RegExp(`/${locale}/app/onboarding/regional-settings$`));

    // BR-010: a Brazilian professional in Japan — country change suggests that country's zone and currency.
    if (locale === "pt-BR") {
      await page.getByLabel(c.country).selectOption("JP");
      await expect(page.getByLabel(c.timezone)).toHaveValue("Asia/Tokyo");
      await expect(page.getByLabel(c.currency)).toHaveValue("JPY");
    }
    await page.getByRole("button", { name: c.next }).click();
    await expect(page).toHaveURL(new RegExp(`/${locale}/app/onboarding/services$`));

    // Leave and resume from the dashboard
    await page.goto(`/${locale}/app/dashboard`);
    await expect(page.getByText(c.workspaceLine("Studio Ana"))).toBeVisible();
    await expect(page.getByText(c.progress)).toBeVisible();
    await page.getByRole("link", { name: c.continue }).click();
    await expect(page).toHaveURL(new RegExp(`/${locale}/app/onboarding/services$`));

    // Step 4: the first service (both locales ended up in JPY above)
    await page.getByLabel(c.serviceName).fill("Gel");
    await page.getByLabel(c.servicePrice).fill("6500");
    await page.getByRole("button", { name: c.next }).click();
    await expect(page).toHaveURL(new RegExp(`/${locale}/app/onboarding/working-hours$`));

    // Overlapping interval is rejected, then fixed
    await page.getByRole("button", { name: c.addInterval }).click();
    await page.getByRole("button", { name: c.next }).click();
    await expect(page.getByText(c.overlap)).toBeVisible();
    await page.getByRole("button", { name: c.removeInterval }).click();
    await page.getByRole("button", { name: c.next }).click();
    await expect(page).toHaveURL(new RegExp(`/${locale}/app/onboarding/appointment-rules$`));

    // Step 6
    await page.getByLabel(c.autoConfirm).check();
    await page.getByRole("button", { name: c.next }).click();
    await expect(page).toHaveURL(new RegExp(`/${locale}/app/dashboard\\?setup=1$`));
    await expect(page.getByText(c.done).first()).toBeVisible();

    // Settings keep what onboarding saved, and save again
    await page.goto(`/${locale}/app/settings/policies`);
    await expect(page.getByLabel(c.autoConfirm)).toBeChecked();
    await page.getByLabel(c.autoConfirm).uncheck();
    await page.getByRole("button", { name: c.save, exact: true }).click();
    await expect(page.getByText(c.saved)).toBeVisible();
    await page.reload();
    await expect(page.getByLabel(c.autoConfirm)).not.toBeChecked();

    await page.goto(`/${locale}/app/settings/availability`);
    await expect(page.getByLabel(c.tuesday, { exact: true })).toBeChecked();
  });

  test(`[${locale}] account deletion: confirm by e-mail, read-only grace period, cancel`, async ({ page }) => {
    const user = await createUser(`del-${locale}`, locale, { name: "Studio Del" });
    users.push(user);
    await login(page, locale, user.email, PASSWORD);

    await page.goto(`/${locale}/app/settings/account`);
    await page.getByRole("button", { name: c.deleteButton }).click();
    await page.getByLabel(c.confirmEmail).fill("someone-else@example.test");
    await page.getByRole("button", { name: c.deleteConfirm }).click();
    await expect(page.getByText(c.mismatch)).toBeVisible();
    await page.getByLabel(c.confirmEmail).fill(user.email);
    await page.getByRole("button", { name: c.deleteConfirm }).click();
    await expect(page.getByText(c.pending)).toBeVisible();
    await expect(page.getByText(c.banner)).toBeVisible();

    await page.goto(`/${locale}/app/settings/policies`);
    await expect(page.getByLabel(c.autoConfirm)).toBeDisabled();

    await page.goto(`/${locale}/app/settings/account`);
    await page.getByRole("button", { name: c.cancelDeletion }).last().click();
    await expect(page.getByText(c.pending)).toBeHidden();
    await page.goto(`/${locale}/app/settings/policies`);
    await expect(page.getByLabel(c.autoConfirm)).toBeEnabled();
  });
}

test("two workspaces stay isolated end-to-end, even with a forged active-workspace cookie", async ({
  page,
  context,
  baseURL,
}) => {
  const a = await createUser("iso-a", "pt-BR", { name: "Studio Alpha" });
  const b = await createUser("iso-b", "pt-BR", { name: "Studio Beta" });
  users.push(a, b);

  await login(page, "pt-BR", b.email, PASSWORD);
  await page.goto("/pt-BR/app/dashboard");
  await expect(page.getByText("Espaço: Studio Beta")).toBeVisible();

  // The cookie is only a preference; a workspace the user is not a member of is ignored (BR-002).
  await context.addCookies([{ name: "nc_active_workspace", value: a.workspaceId!, url: baseURL! }]);
  await page.reload();
  await expect(page.getByText("Espaço: Studio Beta")).toBeVisible();
  await page.goto("/pt-BR/app/settings/business");
  await expect(page.getByLabel("Nome do seu negócio")).toHaveValue("Studio Beta");
  await expect(page.getByText("Studio Alpha")).toHaveCount(0);
});

test("authenticated app pages have no serious accessibility violations", async ({ page }) => {
  const user = await createUser("a11y", "pt-BR", { name: "Studio A11y" });
  users.push(user);
  await login(page, "pt-BR", user.email, PASSWORD);
  for (const path of [
    "/pt-BR/app/dashboard",
    "/pt-BR/app/onboarding/regional-settings",
    "/pt-BR/app/onboarding/working-hours",
    "/pt-BR/app/onboarding/services",
    "/pt-BR/app/services",
    "/pt-BR/app/services/new",
    "/pt-BR/app/clients",
    "/pt-BR/app/clients/new",
    "/pt-BR/app/clients/duplicates",
    "/pt-BR/app/calendar",
    "/pt-BR/app/calendar?view=week",
    "/pt-BR/app/calendar/blocks",
    "/ja-JP/app/appointments/new",
    "/ja-JP/app/settings",
    "/ja-JP/app/settings/business",
    "/ja-JP/app/settings/policies",
    "/ja-JP/app/settings/account",
  ]) {
    await page.goto(path);
    await expect(page.locator("main h1, main h2").first()).toBeVisible();
    const results = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
      .analyze();
    const serious = results.violations.filter((v) => v.impact === "serious" || v.impact === "critical");
    expect(serious.map((v) => `${path} ${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`)).toEqual([]);
  }
});
