import { expect, test } from "@playwright/test";
import { PASSWORD } from "../integration/helpers";
import { cleanup, createUser, login, type TestUser } from "./fixtures";

const copy = {
  "pt-BR": {
    tz: "America/Sao_Paulo",
    serviceName: "Nome em português",
    price: "Preço (BRL)",
    priceValue: "120,00",
    duration: "Duração (minutos)",
    create: "Criar",
    clientName: "Nome completo",
    phone: "Telefone (opcional)",
    register: "Cadastrar",
    client: "Cliente",
    book: "Agendar",
    created: "Agendamento criado.",
    confirmed: "Confirmado",
    otherTime: "Informar outro horário",
    manualTime: "Horário de início",
    taken: "Este horário não está mais livre. Escolha outro.",
    cancel: "Cancelar agendamento",
    cancelled: "Cancelado",
    dayFree: "Dia livre.",
    price120: "R$ 120,00",
  },
  "ja-JP": {
    tz: "Asia/Tokyo",
    serviceName: "日本語の名前",
    price: "料金（JPY）",
    priceValue: "6500",
    duration: "所要時間（分）",
    create: "作成",
    clientName: "氏名",
    phone: "電話番号（任意）",
    register: "登録",
    client: "お客様",
    book: "予約する",
    created: "予約を作成しました。",
    confirmed: "確定",
    otherTime: "時間を直接入力",
    manualTime: "開始時間",
    taken: "この時間はすでに埋まっています。別の時間を選んでください。",
    cancel: "予約をキャンセル",
    cancelled: "キャンセル",
    dayFree: "予定なし",
    price120: "￥6,500",
  },
} as const;

const users: TestUser[] = [];
test.afterAll(async () => cleanup(users));

/** Calendar date N days ahead in a timezone ("YYYY-MM-DD"). */
const dateIn = (days: number, timeZone: string) =>
  new Intl.DateTimeFormat("en-CA", { timeZone }).format(new Date(Date.now() + days * 86_400_000));

for (const locale of ["pt-BR", "ja-JP"] as const) {
  const c = copy[locale];

  test(`[${locale}] service, client, booking, conflict and cancel`, async ({ page }) => {
    const user = await createUser(`sch-${locale}`, locale, { name: "Studio Agenda" });
    users.push(user);
    const hours = await user.client.rpc("set_availability_rules", {
      p_workspace_id: user.workspaceId!,
      p_rules: [0, 1, 2, 3, 4, 5, 6].map((weekday) => ({ weekday, start_time: "09:00", end_time: "18:00" })),
    });
    expect(hours.error).toBeNull();
    await login(page, locale, user.email, PASSWORD);

    // Service
    await page.goto(`/${locale}/app/services/new`);
    await page.getByLabel(c.serviceName).fill("Gel X");
    await page.getByLabel(c.price).fill(c.priceValue);
    await page.getByLabel(c.duration).fill("90");
    await page.getByRole("button", { name: c.create, exact: true }).click();
    await expect(page).toHaveURL(new RegExp(`/${locale}/app/services$`));
    await expect(page.getByText("Gel X")).toBeVisible();
    await expect(page.getByText(c.price120)).toBeVisible();

    // Client (national phone number normalised with the workspace country)
    await page.goto(`/${locale}/app/clients/new`);
    await page.getByLabel(c.clientName).fill("Yui Tanaka");
    await page.getByLabel(c.phone).fill(locale === "ja-JP" ? "090-1234-5678" : "(11) 91234-5678");
    await page.getByRole("button", { name: c.register, exact: true }).click();
    await expect(page).toHaveURL(new RegExp(`/${locale}/app/clients$`));
    await expect(page.getByText(locale === "ja-JP" ? "+819012345678" : "+5511912345678")).toBeVisible();

    // Booking with a suggested slot
    const date = dateIn(8, c.tz);
    await page.goto(`/${locale}/app/appointments/new?date=${date}`);
    await page.getByLabel(c.client, { exact: true }).selectOption({ label: "Yui Tanaka" });
    await page.getByLabel("Gel X").check();
    const first = page.getByRole("radio", { name: "09:00" });
    await expect(first).toBeVisible();
    await first.check({ force: true });
    await page.getByRole("button", { name: c.book, exact: true }).click();
    await expect(page).toHaveURL(new RegExp(`/${locale}/app/appointments/[0-9a-f-]+\\?created=1$`));
    await expect(page.getByText(c.created)).toBeVisible();
    await expect(page.getByText(c.confirmed, { exact: true })).toBeVisible();
    const appointmentUrl = page.url().replace(/\?.*$/, "");

    // The taken slot is no longer offered, and typing it by hand is rejected by the database
    await page.goto(`/${locale}/app/appointments/new?date=${date}`);
    await page.getByLabel(c.client, { exact: true }).selectOption({ label: "Yui Tanaka" });
    await page.getByLabel("Gel X").check();
    await expect(page.getByRole("radio", { name: "11:00" })).toBeVisible();
    await expect(page.getByRole("radio", { name: "09:00" })).toHaveCount(0);
    await page.getByLabel(c.otherTime).check();
    await page.getByLabel(c.manualTime).fill("10:00");
    await page.getByRole("button", { name: c.book, exact: true }).click();
    await expect(page.getByText(c.taken)).toBeVisible();

    // Calendar shows it; cancelling frees the day
    await page.goto(`/${locale}/app/calendar?view=day&date=${date}`);
    await expect(page.getByText("Yui Tanaka")).toBeVisible();
    await page.goto(appointmentUrl);
    await page.getByRole("button", { name: c.cancel }).click();
    await page.getByRole("dialog").getByRole("button", { name: c.cancel }).click();
    await expect(page.getByText(c.cancelled, { exact: true })).toBeVisible();
    await page.goto(`/${locale}/app/calendar?view=day&date=${date}`);
    await expect(page.getByText(c.dayFree)).toBeVisible();
  });
}
