import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardDescription, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState, ErrorState } from "@/components/shared/state-panels";
import { formatMoney } from "@/lib/money";

/** Development-only component showcase (P1-05). Returns 404 in production builds. */
export default async function DevUiPage() {
  if (process.env.NODE_ENV === "production" && process.env.ENABLE_DEV_UI !== "true") notFound();
  const t = await getTranslations();
  return (
    <main id="main" className="mx-auto max-w-4xl space-y-8 px-4 py-10">
      <h1 className="font-display text-3xl font-medium">{t("dev.uiTitle")}</h1>
      <section className="flex flex-wrap gap-3">
        <Button>Primary</Button>
        <Button variant="secondary">Secondary</Button>
        <Button variant="outline">Outline</Button>
        <Button variant="ghost">Ghost</Button>
        <Button variant="destructive">Destructive</Button>
        <Button variant="link">Link</Button>
      </section>
      <section className="flex flex-wrap gap-2">
        <Badge>Neutral</Badge>
        <Badge tone="primary">Primary</Badge>
        <Badge tone="success">Confirmado</Badge>
        <Badge tone="warning">Pendente</Badge>
        <Badge tone="destructive">Cancelado</Badge>
        <Badge tone="warning">{t("dev.sandbox")}</Badge>
      </section>
      <section className="grid gap-4 md:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="demo-input">{t("auth.email")}</Label>
          <Input id="demo-input" placeholder="ana@example.com" />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="demo-select">{t("common.language")}</Label>
          <Select id="demo-select" defaultValue="pt-BR">
            <option value="pt-BR">Português</option>
            <option value="ja-JP">日本語</option>
          </Select>
        </div>
      </section>
      <Card>
        <CardTitle>
          {formatMoney({ amountMinor: 7900, currency: "BRL" }, "pt-BR")} ·{" "}
          {formatMoney({ amountMinor: 2980, currency: "JPY" }, "ja-JP")}
        </CardTitle>
        <CardDescription>Card</CardDescription>
      </Card>
      <div className="space-y-3">
        <Alert>Info</Alert>
        <Alert tone="success">Success</Alert>
        <Alert tone="warning">Warning</Alert>
        <Alert tone="destructive">Error</Alert>
      </div>
      <Skeleton className="h-12" />
      <div className="grid gap-4 md:grid-cols-2">
        <EmptyState title="Empty state" description="Nothing here yet." />
        <ErrorState title={t("errors.genericTitle")} description={t("errors.INTERNAL")} />
      </div>
    </main>
  );
}
