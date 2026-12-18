import {
  CalendarDays,
  Home,
  LogOut,
  Menu,
  MessageCircle,
  Settings,
  Sparkles,
  Users,
  Wallet,
  Scissors,
} from "lucide-react";
import { getLocale, getTranslations } from "next-intl/server";
import { Suspense, type ReactNode } from "react";
import { Badge } from "@/components/ui/badge";
import { LanguageSwitcher } from "@/components/shared/language-switcher";
import { signOutAction } from "@/modules/auth";
import { AccountDeletionBanner } from "@/modules/privacy";
import { getWorkspaceContext } from "@/modules/workspaces";
import { NavLink } from "./nav-link";

type NavItem = { key: string; href?: string; icon: typeof Home };

/** Items without href belong to later phases and are shown as "coming soon" (not links to empty pages). */
const SIDEBAR: NavItem[] = [
  { key: "dashboard", href: "/app/dashboard", icon: Home },
  { key: "calendar", href: "/app/calendar", icon: CalendarDays },
  { key: "inbox", href: "/app/inbox", icon: MessageCircle },
  { key: "clients", href: "/app/clients", icon: Users },
  { key: "services", href: "/app/services", icon: Scissors },
  { key: "assistant", href: "/app/assistant", icon: Sparkles },
  { key: "finance", icon: Wallet },
  { key: "settings", href: "/app/settings", icon: Settings },
];

const BOTTOM: NavItem[] = [
  { key: "dashboard", href: "/app/dashboard", icon: Home },
  { key: "calendar", href: "/app/calendar", icon: CalendarDays },
  { key: "inbox", href: "/app/inbox", icon: MessageCircle },
  { key: "clients", href: "/app/clients", icon: Users },
  { key: "more", href: "/app/settings", icon: Menu },
];

export async function AppShell({ children }: { children: ReactNode }) {
  const [t, locale] = await Promise.all([getTranslations(), getLocale()]);
  return (
    <div className="min-h-dvh md:flex">
      <aside className="border-border bg-surface hidden w-64 shrink-0 flex-col border-r md:flex">
        <div className="font-display px-5 py-5 text-xl font-medium">{t("common.appName")}</div>
        <nav aria-label={t("nav.mainNavigation")} className="flex-1 space-y-1 px-3">
          {SIDEBAR.map((item) => (
            <NavEntry key={item.key} item={item} label={t(`nav.${item.key}`)} soon={t("common.comingSoon")} />
          ))}
        </nav>
        <div className="border-border space-y-3 border-t p-4">
          <LanguageSwitcher />
          <form action={signOutAction}>
            <input type="hidden" name="locale" value={locale} />
            <button
              type="submit"
              className="hover:bg-muted inline-flex min-h-11 w-full items-center gap-2 rounded-md px-3 text-sm"
            >
              <LogOut aria-hidden className="size-4" /> {t("nav.logout")}
            </button>
          </form>
        </div>
      </aside>

      <div className="flex min-h-dvh flex-1 flex-col pb-20 md:pb-0">
        <header className="border-border bg-surface flex items-center justify-between border-b px-4 py-3 md:hidden">
          <span className="font-display text-lg font-medium">{t("common.appName")}</span>
          <form action={signOutAction}>
            <input type="hidden" name="locale" value={locale} />
            <button
              type="submit"
              aria-label={t("nav.logout")}
              className="hover:bg-muted inline-flex size-11 items-center justify-center rounded-md"
            >
              <LogOut aria-hidden className="size-5" />
            </button>
          </form>
        </header>
        <main id="main" className="flex-1 px-4 py-6 md:px-8">
          <Suspense fallback={null}>
            <WorkspaceBanners />
          </Suspense>
          {children}
        </main>
      </div>

      <nav
        aria-label={t("nav.mainNavigation")}
        className="border-border bg-surface fixed inset-x-0 bottom-0 z-30 grid grid-cols-5 border-t md:hidden"
      >
        {BOTTOM.map(({ key, href, icon: Icon }) => {
          const content = (
            <>
              <Icon aria-hidden className="size-5" />
              <span className="text-[11px]">{t(`nav.${key}`)}</span>
            </>
          );
          return href ? (
            <NavLink
              key={key}
              href={href}
              className="text-muted-foreground flex min-h-14 flex-col items-center justify-center gap-0.5"
              activeClassName="text-primary font-medium"
            >
              {content}
            </NavLink>
          ) : (
            <span
              key={key}
              aria-disabled="true"
              title={t("common.comingSoon")}
              className="text-muted-foreground flex min-h-14 flex-col items-center justify-center gap-0.5"
            >
              {content}
            </span>
          );
        })}
      </nav>
    </div>
  );
}

function NavEntry({ item, label, soon }: { item: NavItem; label: string; soon: string }) {
  const Icon = item.icon;
  if (item.href) {
    return (
      <NavLink
        href={item.href}
        className="text-foreground hover:bg-muted flex min-h-11 items-center gap-3 rounded-md px-3 text-sm"
        activeClassName="bg-muted font-medium"
      >
        <Icon aria-hidden className="size-4" /> {label}
      </NavLink>
    );
  }
  return (
    <span
      aria-disabled="true"
      className="text-muted-foreground flex min-h-11 items-center justify-between gap-3 rounded-md px-3 text-sm"
    >
      <span className="flex items-center gap-3">
        <Icon aria-hidden className="size-4" /> {label}
      </span>
      <Badge>{soon}</Badge>
    </span>
  );
}

/** Request-time notices (account deletion grace period). Rendered inside Suspense (cacheComponents). */
async function WorkspaceBanners() {
  const resolved = await getWorkspaceContext();
  if (!resolved?.context) return null;
  return <AccountDeletionBanner timeZone={resolved.context.workspace.timezone} />;
}
