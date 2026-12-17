import { ChevronLeft } from "lucide-react";
import { getTranslations } from "next-intl/server";
import type { ReactNode } from "react";
import { Link } from "@/i18n/navigation";

/** Common frame for settings sub-pages. */
export async function SettingsFrame({
  title,
  description,
  children,
}: {
  title: string;
  description?: string;
  children: ReactNode;
}) {
  const t = await getTranslations("settings");
  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div>
        <Link href="/app/settings" className="text-primary inline-flex min-h-11 items-center gap-1 text-sm">
          <ChevronLeft aria-hidden className="size-4" /> {t("back")}
        </Link>
        <h1 className="font-display text-3xl font-medium">{title}</h1>
        {description ? <p className="text-muted-foreground mt-1 text-sm">{description}</p> : null}
      </div>
      {children}
    </div>
  );
}
