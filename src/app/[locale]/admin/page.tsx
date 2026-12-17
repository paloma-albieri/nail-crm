import { notFound } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { Suspense } from "react";
import { Card, CardDescription, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { requireUser } from "@/modules/auth";

export default function AdminOverviewPage() {
  return (
    <Suspense fallback={<Skeleton className="h-40" />}>
      <AdminOverview />
    </Suspense>
  );
}

async function AdminOverview() {
  const locale = await getLocale();
  const user = await requireUser(locale);
  // Non-admins get a 404 rather than a hint that the area exists.
  if (!user.isPlatformAdmin) notFound();
  const t = await getTranslations("admin");
  return (
    <Card>
      <CardTitle>{t("overviewTitle")}</CardTitle>
      <CardDescription>{t("overviewBody")}</CardDescription>
    </Card>
  );
}
