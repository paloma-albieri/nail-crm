import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { PASSWORD } from "../integration/helpers";
import { cleanup, createUser, login, type TestUser } from "./fixtures";

/** Phase 4: customer memory, consent, restricted reveal, duplicates merge and undo (docs/TESTING_STRATEGY.md). */
const copy = {
  "pt-BR": {
    addMemory: "Adicionar memória",
    title: "Título",
    content: "Detalhes",
    visibility: "Quem pode ver",
    category: "Categoria",
    restricted: "Restrita (saúde/alergia)",
    restrictedCategory: "Restrição de produto",
    grant: "Registrar autorização",
    granted: "Autorizado",
    sensitive: "Informações de saúde e alergias",
    reveal: "Mostrar informação restrita",
    consentRequired: "É preciso registrar o consentimento",
    duplicates: "Possíveis duplicadas",
    keep: "Manter este cadastro",
    merge: "Mesclar",
    mergedFrom: "foi mesclada aqui",
    undo: "Desfazer",
    reverted: "desfeita",
  },
  "ja-JP": {
    addMemory: "メモを追加",
    title: "タイトル",
    content: "詳細",
    visibility: "公開範囲",
    category: "カテゴリー",
    restricted: "制限付き（健康・アレルギー）",
    restrictedCategory: "使えない商材",
    grant: "同意を記録",
    granted: "同意あり",
    sensitive: "健康・アレルギー情報",
    reveal: "制限付き情報を表示",
    consentRequired: "お客様の同意を記録してください",
    duplicates: "重複の可能性",
    keep: "こちらを残す",
    merge: "統合",
    mergedFrom: "をここへ統合",
    undo: "取り消す",
    reverted: "取り消し済み",
  },
} as const;

const users: TestUser[] = [];
test.afterAll(async () => cleanup(users));

for (const locale of ["pt-BR", "ja-JP"] as const) {
  const c = copy[locale];

  test(`[${locale}] memory, consent, restricted reveal, merge and undo`, async ({ page }) => {
    const user = await createUser(`crm-${locale}`, locale, { name: "Studio CRM" });
    users.push(user);
    const ins = await user.client
      .from("clients")
      .insert([
        { workspace_id: user.workspaceId!, full_name: "Maria Teste", email: `maria-${locale}@example.test` },
        { workspace_id: user.workspaceId!, full_name: "Maria T.", email: `maria-${locale}@example.test` },
      ])
      .select("id, full_name");
    expect(ins.error).toBeNull();
    const main = ins.data!.find((r) => r.full_name === "Maria Teste")!;
    await login(page, locale, user.email, PASSWORD);

    // Plain memory
    await page.goto(`/${locale}/app/clients/${main.id}`);
    await page.getByRole("button", { name: c.addMemory }).click();
    await page.getByLabel(c.title).fill("Almond shape");
    await page.getByLabel(c.content).fill("Prefers almond, nude tones");
    await page.getByRole("button", { name: c.addMemory }).click();
    await expect(page.getByText("Prefers almond, nude tones")).toBeVisible();

    // Restricted memory needs sensitive_data consent first
    await page.getByRole("button", { name: c.addMemory }).click();
    await page.getByLabel(c.category).selectOption({ label: c.restrictedCategory });
    await page.getByLabel(c.visibility).selectOption({ label: c.restricted });
    await page.getByLabel(c.title).fill("Allergy");
    await page.getByLabel(c.content).fill("Allergy-text-e2e");
    await page.getByRole("button", { name: c.addMemory }).click();
    await expect(page.getByRole("alert").filter({ hasText: c.consentRequired })).toBeVisible();

    const row = page.getByRole("listitem").filter({ hasText: c.sensitive });
    await row.getByRole("button", { name: c.grant }).click();
    await expect(row.getByText(c.granted)).toBeVisible();
    await page.getByRole("button", { name: c.addMemory }).last().click();
    await expect(page.getByRole("button", { name: c.reveal })).toBeVisible();
    // The text is not in the page until revealed (and every reveal is audited).
    await expect(page.getByText("Allergy-text-e2e")).toHaveCount(0);
    await page.getByRole("button", { name: c.reveal }).click();
    await expect(page.getByText("Allergy-text-e2e")).toBeVisible();

    await expect(page).toHaveTitle(/.+/);
    const results = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
      .analyze();
    const serious = results.violations.filter((v) => v.impact === "serious" || v.impact === "critical");
    expect(serious.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`)).toEqual([]);

    // Duplicates: keep "Maria Teste", merge the other one, then undo
    await page.goto(`/${locale}/app/clients/duplicates`);
    await expect(page.getByRole("heading", { name: c.duplicates })).toBeVisible();
    await expect(page).toHaveTitle(/.+/);
    const axeDup = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
      .analyze();
    expect(axeDup.violations.filter((v) => v.impact === "serious" || v.impact === "critical")).toEqual([]);
    await page.getByText("Maria Teste", { exact: true }).locator("..").getByRole("button", { name: c.keep }).click();
    await page.getByRole("dialog").getByRole("button", { name: c.merge }).click();
    await expect(page).toHaveURL(new RegExp(`/app/clients/${main.id}$`));
    await expect(page.getByText(c.mergedFrom)).toBeVisible();
    await page.getByRole("button", { name: c.undo }).click();
    await page.getByRole("dialog").getByRole("button", { name: c.undo }).click();
    await expect(page.getByText(c.reverted)).toBeVisible();
  });
}
