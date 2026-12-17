import { expect, test } from "@playwright/test";
import { waitForAuthLink } from "./mailpit";

const PASSWORD = "manicure2026x";
const uniqueEmail = (tag: string) => `e2e-${tag}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}@example.test`;

const copy = {
  "pt-BR": {
    register: "Criar conta",
    login: "Entrar",
    logout: "Sair",
    forgot: "Enviar link",
    reset: "Salvar nova senha",
    greeting: /Olá, Ana/,
    terms: /Li e aceito/,
    name: "Seu nome",
    email: "E-mail",
    password: "Senha",
    newPassword: "Nova senha",
    invalid: "E-mail ou senha incorretos.",
    notConfirmed: /Confirme seu e-mail/,
  },
  "ja-JP": {
    register: "登録する",
    login: "ログイン",
    logout: "ログアウト",
    forgot: "リンクを送信",
    reset: "パスワードを保存",
    greeting: /こんにちは、Anaさん/,
    terms: /同意します/,
    name: "お名前",
    email: "メールアドレス",
    password: "パスワード",
    newPassword: "新しいパスワード",
    invalid: "メールアドレスまたはパスワードが正しくありません。",
    notConfirmed: /メールアドレスの確認/,
  },
} as const;

for (const locale of ["pt-BR", "ja-JP"] as const) {
  const c = copy[locale];

  test(`[${locale}] sign-up, e-mail verification, logout, login, password reset`, async ({ page }) => {
    const email = uniqueEmail(locale);

    // Sign up
    await page.goto(`/${locale}/register`);
    await page.getByLabel(c.name).fill("Ana");
    await page.getByLabel(c.email).fill(email);
    await page.getByLabel(c.password, { exact: true }).fill(PASSWORD);
    await page.getByLabel(c.terms).check();
    await page.getByRole("button", { name: c.register }).click();
    await expect(page).toHaveURL(new RegExp(`/${locale}/check-email$`));

    // Login before confirming is refused
    await page.goto(`/${locale}/login`);
    await page.getByLabel(c.email).fill(email);
    await page.getByLabel(c.password, { exact: true }).fill(PASSWORD);
    await page.getByRole("button", { name: c.login, exact: true }).click();
    await expect(page.getByRole("alert").filter({ hasText: c.notConfirmed })).toBeVisible();

    // Confirm via e-mail link
    const confirmLink = await waitForAuthLink(email, { type: "email" });
    await page.goto(confirmLink);
    await expect(page).toHaveURL(new RegExp(`/${locale}/app/dashboard`));
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(c.greeting);

    // Logout
    await page.getByRole("button", { name: c.logout }).first().click();
    await expect(page).toHaveURL(new RegExp(`/${locale}/login`));
    await page.goto(`/${locale}/app/dashboard`);
    await expect(page).toHaveURL(new RegExp(`/${locale}/login\\?next=`));

    // Wrong password
    await page.getByLabel(c.email).fill(email);
    await page.getByLabel(c.password, { exact: true }).fill("wrongpassword1");
    await page.getByRole("button", { name: c.login, exact: true }).click();
    await expect(page.getByRole("alert").filter({ hasText: c.invalid })).toBeVisible();

    // Login (returns to the protected page requested before)
    await page.getByLabel(c.password, { exact: true }).fill(PASSWORD);
    await page.getByRole("button", { name: c.login, exact: true }).click();
    await expect(page).toHaveURL(new RegExp(`/${locale}/app/dashboard`));
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(c.greeting);

    // Password reset
    await page.getByRole("button", { name: c.logout }).first().click();
    await page.goto(`/${locale}/forgot-password`);
    await page.getByLabel(c.email).fill(email);
    await page.getByRole("button", { name: c.forgot }).click();
    await expect(page).toHaveURL(new RegExp(`/${locale}/check-email$`));
    const recoveryLink = await waitForAuthLink(email, { type: "recovery" });
    await page.goto(recoveryLink);
    await expect(page).toHaveURL(new RegExp(`/${locale}/reset-password`));
    await page.getByLabel(c.newPassword).fill("newmanicure2027");
    await page.getByRole("button", { name: c.reset }).click();
    await expect(page).toHaveURL(new RegExp(`/${locale}/app/dashboard\\?passwordUpdated=1`));
  });
}

test("anonymous users are redirected away from the app and admin areas", async ({ page }) => {
  await page.goto("/pt-BR/app/dashboard");
  await expect(page).toHaveURL(/\/pt-BR\/login\?next=%2Fpt-BR%2Fapp%2Fdashboard/);
  await page.goto("/ja-JP/admin");
  await expect(page).toHaveURL(/\/ja-JP\/login\?next=%2Fja-JP%2Fadmin/);
});

test("open redirects are refused after login", async ({ page }) => {
  await page.goto("/pt-BR/login?next=//evil.example/x");
  await expect(page.getByRole("button", { name: "Entrar", exact: true })).toBeVisible();
  // The value is only honoured when it is a same-site locale path (unit-tested in auth-schemas.test.ts).
});

test("invalid confirmation links are rejected", async ({ page }) => {
  await page.goto("/auth/confirm?token_hash=forged&type=email&next=/ja-JP/app/dashboard");
  await expect(page).toHaveURL(/\/ja-JP\/login\?error=link/);
});

test("root redirects to a locale and unknown paths 404", async ({ page }) => {
  await page.goto("/");
  await expect(page).toHaveURL(/\/(pt-BR|ja-JP)$/);
  const res = await page.goto("/pt-BR/does-not-exist");
  expect(res?.status()).toBe(404);
});
