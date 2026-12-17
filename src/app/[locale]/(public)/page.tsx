import { CalendarCheck, HeartHandshake, MessageCircle } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { buttonVariants } from "@/components/ui/button";
import { Link } from "@/i18n/navigation";

export default async function HomePage() {
  const t = await getTranslations("home");
  const highlights = [
    { icon: CalendarCheck, label: t("highlights.scheduling") },
    { icon: HeartHandshake, label: t("highlights.memory") },
    { icon: MessageCircle, label: t("highlights.assistant") },
  ];
  return (
    <section className="mx-auto max-w-4xl px-4 py-16 text-center md:py-24">
      <h1 className="font-display text-foreground text-4xl leading-tight font-medium md:text-5xl">{t("title")}</h1>
      <p className="text-muted-foreground mx-auto mt-5 max-w-2xl text-lg">{t("subtitle")}</p>
      <div className="mt-8 flex flex-col justify-center gap-3 sm:flex-row">
        <Link href="/register" className={buttonVariants({ size: "lg" })}>
          {t("cta")}
        </Link>
        <Link href="/login" className={buttonVariants({ size: "lg", variant: "outline" })}>
          {t("secondaryCta")}
        </Link>
      </div>
      <ul className="mt-14 grid gap-4 sm:grid-cols-3">
        {highlights.map(({ icon: Icon, label }) => (
          <li key={label} className="border-border bg-surface rounded-lg border p-5 text-left">
            <Icon aria-hidden className="text-accent size-6" />
            <p className="mt-3 font-medium">{label}</p>
          </li>
        ))}
      </ul>
    </section>
  );
}
