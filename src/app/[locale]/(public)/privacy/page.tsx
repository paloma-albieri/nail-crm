import { getTranslations } from "next-intl/server";
import { Alert } from "@/components/ui/alert";

const LEGAL_VERSION = "2026-12-17";

export async function generateMetadata() {
  const t = await getTranslations("legal");
  return { title: t("privacy") };
}

/** Placeholder: final text requires legal review in Brazil and Japan (docs/PRIVACY.md). */
export default async function Page() {
  const t = await getTranslations("legal");
  return (
    <article className="mx-auto max-w-3xl px-4 py-12">
      <h1 className="font-display text-3xl font-medium">{t("privacy")}</h1>
      <Alert tone="warning" className="mt-6">
        {t("draftNotice", { version: LEGAL_VERSION })}
      </Alert>
    </article>
  );
}
