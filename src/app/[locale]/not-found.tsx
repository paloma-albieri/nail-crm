import { getTranslations } from "next-intl/server";
import { ErrorState } from "@/components/shared/state-panels";
import { buttonVariants } from "@/components/ui/button";
import { Link } from "@/i18n/navigation";

export default async function NotFound() {
  const t = await getTranslations();
  return (
    <main id="main" className="mx-auto max-w-md px-4 py-20">
      <ErrorState
        title={t("errors.notFoundTitle")}
        description={t("errors.notFoundBody")}
        action={
          <Link href="/" className={buttonVariants({ variant: "outline" })}>
            {t("common.backToHome")}
          </Link>
        }
      />
    </main>
  );
}
