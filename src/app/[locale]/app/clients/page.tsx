import { Copy, Plus, Search } from "lucide-react";
import { getLocale, getTranslations } from "next-intl/server";
import { Suspense } from "react";
import { PageFrame } from "@/components/layouts/page-frame";
import { EmptyState } from "@/components/shared/state-panels";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Link } from "@/i18n/navigation";
import { searchClients } from "@/modules/clients";
import { requireWorkspace } from "@/modules/workspaces";

export async function generateMetadata() {
  const t = await getTranslations("nav");
  return { title: t("clients") };
}

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

export default function ClientsPage({ searchParams }: { searchParams: SearchParams }) {
  return (
    <Suspense fallback={<Skeleton className="mx-auto h-96 max-w-3xl" />}>
      <Content searchParams={searchParams} />
    </Suspense>
  );
}

async function Content({ searchParams }: { searchParams: SearchParams }) {
  const locale = await getLocale();
  const [ctx, t, params] = await Promise.all([requireWorkspace(locale), getTranslations(), searchParams]);
  const q = typeof params.q === "string" ? params.q : "";
  const clients = await searchClients(ctx, q);
  return (
    <PageFrame
      title={t("nav.clients")}
      description={t("clients.description")}
      actions={
        <>
          <Button asChild variant="outline">
            <Link href="/app/clients/duplicates">
              <Copy aria-hidden /> {t("clients.duplicates.title")}
            </Link>
          </Button>
          {ctx.canWrite ? (
            <Button asChild>
              <Link href="/app/clients/new">
                <Plus aria-hidden /> {t("clients.new")}
              </Link>
            </Button>
          ) : null}
        </>
      }
    >
      <form role="search" className="flex gap-2">
        <label htmlFor="q" className="sr-only">
          {t("clients.search")}
        </label>
        <Input id="q" name="q" type="search" defaultValue={q} placeholder={t("clients.searchPlaceholder")} />
        <Button type="submit" variant="outline" aria-label={t("clients.search")}>
          <Search aria-hidden />
        </Button>
      </form>
      {clients.length === 0 ? (
        <EmptyState
          title={q ? t("clients.noResults") : t("clients.emptyTitle")}
          {...(q ? {} : { description: t("clients.emptyBody") })}
        />
      ) : (
        <ul className="divide-border border-border bg-surface divide-y rounded-lg border">
          {clients.map((c) => (
            <li key={c.id}>
              <Link
                href={`/app/clients/${c.id}`}
                className="hover:bg-muted flex min-h-14 flex-col justify-center px-4 py-2"
              >
                <span className="font-medium">
                  {c.fullName}
                  {c.preferredName ? (
                    <span className="text-muted-foreground font-normal"> ({c.preferredName})</span>
                  ) : null}
                </span>
                {c.phoneE164 ? <span className="text-muted-foreground text-sm tabular-nums">{c.phoneE164}</span> : null}
              </Link>
            </li>
          ))}
        </ul>
      )}
    </PageFrame>
  );
}
