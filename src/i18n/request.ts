import { notFound } from "next/navigation";
import { getRequestConfig } from "next-intl/server";
import { isAppLocale, routing, type AppLocale } from "./routing";

async function readRootLocale(): Promise<string | undefined> {
  try {
    const rootParams = await import("next/root-params");
    return await rootParams.locale();
  } catch {
    // Root params are unavailable in Server Actions and Route Handlers; callers pass `locale` explicitly there.
    return undefined;
  }
}

export default getRequestConfig(async ({ locale: explicitLocale }) => {
  const candidate = explicitLocale ?? (await readRootLocale()) ?? routing.defaultLocale;
  if (!isAppLocale(candidate)) notFound();
  const locale: AppLocale = candidate;
  return {
    locale,
    messages: (await import(`../../messages/${locale}.json`)).default,
    timeZone: locale === "ja-JP" ? "Asia/Tokyo" : "America/Sao_Paulo",
  };
});
