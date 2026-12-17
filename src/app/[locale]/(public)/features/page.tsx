import { getTranslations } from "next-intl/server";
import { EmptyState } from "@/components/shared/state-panels";

export async function generateMetadata() {
  const t = await getTranslations("pages");
  return { title: t("features") };
}

export default async function Page() {
  const t = await getTranslations("pages");
  return (
    <section className="mx-auto max-w-3xl px-4 py-12">
      <h1 className="font-display text-3xl font-medium">{t("features")}</h1>
      <div className="mt-6">
        <EmptyState title={t("placeholder")} />
      </div>
    </section>
  );
}
