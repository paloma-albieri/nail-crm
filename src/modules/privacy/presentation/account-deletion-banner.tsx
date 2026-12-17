import { getLocale, getTranslations } from "next-intl/server";
import { Alert } from "@/components/ui/alert";
import { Link } from "@/i18n/navigation";
import { formatInstant } from "@/lib/time";
import { getPendingAccountDeletion } from "../application/account-deletion";

/** Shown on every app page while the account is in its deletion grace period. */
export async function AccountDeletionBanner({ timeZone }: { timeZone: string }) {
  const pending = await getPendingAccountDeletion();
  if (!pending) return null;
  const [t, locale] = await Promise.all([getTranslations("account"), getLocale()]);
  return (
    <Alert tone="warning" className="mb-6">
      {t("bannerBody", { date: formatInstant(pending.dueAt, { locale, timeZone, dateStyle: "long" }) })}{" "}
      <Link href="/app/settings/account" className="font-medium underline underline-offset-4">
        {t("bannerLink")}
      </Link>
    </Alert>
  );
}
