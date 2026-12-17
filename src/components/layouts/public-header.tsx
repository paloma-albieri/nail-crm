import { getTranslations } from "next-intl/server";
import { buttonVariants } from "@/components/ui/button";
import { LanguageSwitcher } from "@/components/shared/language-switcher";
import { Link } from "@/i18n/navigation";

export async function PublicHeader() {
  const t = await getTranslations();
  return (
    <header className="border-border bg-surface/80 border-b">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-3">
        <Link href="/" className="font-display text-foreground text-xl font-medium">
          {t("common.appName")}
        </Link>
        <nav aria-label={t("nav.mainNavigation")} className="text-muted-foreground hidden gap-6 text-sm md:flex">
          <Link href="/features" className="hover:text-foreground">
            {t("nav.features")}
          </Link>
          <Link href="/pricing" className="hover:text-foreground">
            {t("nav.pricing")}
          </Link>
          <Link href="/help" className="hover:text-foreground">
            {t("nav.help")}
          </Link>
        </nav>
        <div className="flex items-center gap-2">
          <LanguageSwitcher />
          <Link href="/login" className={buttonVariants({ variant: "ghost", size: "sm" })}>
            {t("nav.login")}
          </Link>
          <Link href="/register" className={buttonVariants({ size: "sm" })}>
            {t("nav.register")}
          </Link>
        </div>
      </div>
    </header>
  );
}

export async function PublicFooter() {
  const t = await getTranslations();
  return (
    <footer className="border-border border-t">
      <div className="text-muted-foreground mx-auto flex max-w-6xl flex-wrap gap-4 px-4 py-6 text-sm">
        <span>© Nail CRM</span>
        <Link href="/terms" className="hover:text-foreground">
          {t("legal.terms")}
        </Link>
        <Link href="/privacy" className="hover:text-foreground">
          {t("legal.privacy")}
        </Link>
        <Link href="/help" className="hover:text-foreground">
          {t("nav.help")}
        </Link>
      </div>
    </footer>
  );
}
