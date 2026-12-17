import { MailCheck } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { AuthCard } from "@/components/layouts/auth-card";
import { Link } from "@/i18n/navigation";

export async function generateMetadata() {
  const t = await getTranslations("auth");
  return { title: t("checkEmailTitle") };
}

export default async function CheckEmailPage() {
  const t = await getTranslations();
  return (
    <AuthCard title={t("auth.checkEmailTitle")}>
      <div className="flex flex-col items-center gap-4 text-center">
        <MailCheck aria-hidden className="text-accent size-10" />
        <p className="text-muted-foreground">{t("auth.checkEmailBody")}</p>
        <Link href="/login" className="text-primary underline">
          {t("nav.login")}
        </Link>
      </div>
    </AuthCard>
  );
}
