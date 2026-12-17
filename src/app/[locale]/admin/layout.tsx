import { getTranslations } from "next-intl/server";
import type { ReactNode } from "react";
import { LanguageSwitcher } from "@/components/shared/language-switcher";

/** Platform admin shell. Access is enforced in each page (platform_admin + MFA planned for Phase 9). */
export default async function AdminLayout({ children }: { children: ReactNode }) {
  const t = await getTranslations();
  return (
    <div className="min-h-dvh">
      <header className="border-border bg-foreground text-background flex items-center justify-between border-b px-4 py-3">
        <span className="font-display text-lg">{t("nav.adminArea")}</span>
        <LanguageSwitcher />
      </header>
      <main id="main" className="mx-auto max-w-5xl px-4 py-8">
        {children}
      </main>
    </div>
  );
}
