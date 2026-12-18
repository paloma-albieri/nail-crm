import { BellRing, Building2, CalendarClock, ChevronRight, MessagesSquare, ScrollText, UserRound } from "lucide-react";
import { getLocale, getTranslations } from "next-intl/server";
import { Suspense } from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { Link } from "@/i18n/navigation";
import { requireWorkspace } from "@/modules/workspaces";

export async function generateMetadata() {
  const t = await getTranslations("nav");
  return { title: t("settings") };
}

const SECTIONS = [
  { key: "business", href: "/app/settings/business", icon: Building2 },
  { key: "availability", href: "/app/settings/availability", icon: CalendarClock },
  { key: "policies", href: "/app/settings/policies", icon: ScrollText },
  { key: "channels", href: "/app/settings/channels", icon: MessagesSquare },
  { key: "automations", href: "/app/settings/automations", icon: BellRing },
  { key: "account", href: "/app/settings/account", icon: UserRound },
] as const;

export default function SettingsIndex() {
  return (
    <Suspense fallback={<Skeleton className="mx-auto h-80 max-w-3xl" />}>
      <Sections />
    </Suspense>
  );
}

async function Sections() {
  const locale = await getLocale();
  await requireWorkspace(locale);
  const t = await getTranslations();
  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <h1 className="font-display text-3xl font-medium">{t("nav.settings")}</h1>
      <ul className="border-border bg-surface divide-border divide-y rounded-lg border">
        {SECTIONS.map(({ key, href, icon: Icon }) => (
          <li key={key}>
            <Link href={href} className="hover:bg-muted flex min-h-16 items-center gap-4 px-4 py-3">
              <Icon aria-hidden className="text-primary size-5" />
              <span className="flex-1">
                <span className="block font-medium">{t(`settings.${key}.title`)}</span>
                <span className="text-muted-foreground block text-sm">{t(`settings.${key}.description`)}</span>
              </span>
              <ChevronRight aria-hidden className="text-muted-foreground size-4" />
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
