import createIntlMiddleware from "next-intl/middleware";
import { NextResponse, type NextRequest } from "next/server";
import { routing } from "@/i18n/routing";
import { refreshSession } from "@/lib/supabase/proxy";

const handleI18nRouting = createIntlMiddleware(routing);

const PROTECTED_SEGMENTS = new Set(["app", "admin"]);
const GUEST_ONLY_SEGMENTS = new Set(["login", "register"]);

/**
 * Proxy responsibilities (NOT a security boundary — authorisation is re-checked on the server):
 * 1. Locale routing (next-intl).
 * 2. Supabase session refresh.
 * 3. Redirect anonymous users away from /[locale]/app and /[locale]/admin.
 */
export async function proxy(request: NextRequest) {
  const response = handleI18nRouting(request);
  // Locale redirects (e.g. "/" -> "/pt-BR") are returned as-is.
  if (response.headers.has("location")) return response;

  const claims = await refreshSession(request, response);
  const [, locale, segment] = request.nextUrl.pathname.split("/");

  if (!claims && segment && PROTECTED_SEGMENTS.has(segment)) {
    const url = request.nextUrl.clone();
    url.pathname = `/${locale}/login`;
    url.search = "";
    url.searchParams.set("next", request.nextUrl.pathname);
    return withCookies(NextResponse.redirect(url), response);
  }
  if (claims && segment && GUEST_ONLY_SEGMENTS.has(segment)) {
    const url = request.nextUrl.clone();
    url.pathname = `/${locale}/app/dashboard`;
    url.search = "";
    return withCookies(NextResponse.redirect(url), response);
  }
  return response;
}

function withCookies(target: NextResponse, source: NextResponse) {
  for (const cookie of source.cookies.getAll()) target.cookies.set(cookie);
  return target;
}

export const config = {
  matcher: ["/((?!api|auth|_next|_vercel|.*\\..*).*)"],
};
