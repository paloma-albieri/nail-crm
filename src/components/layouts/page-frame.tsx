import { ChevronLeft } from "lucide-react";
import type { ReactNode } from "react";
import { Link } from "@/i18n/navigation";
import { cn } from "@/lib/utils";

/** Common frame for app pages: optional back link, title, description and header actions. */
export function PageFrame(props: {
  title: string;
  description?: string;
  back?: { href: string; label: string };
  actions?: ReactNode;
  width?: "md" | "lg" | "xl";
  children: ReactNode;
}) {
  const width = { md: "max-w-3xl", lg: "max-w-4xl", xl: "max-w-6xl" }[props.width ?? "md"];
  return (
    <div className={cn("mx-auto space-y-6", width)}>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          {props.back ? (
            <Link href={props.back.href} className="text-primary inline-flex min-h-11 items-center gap-1 text-sm">
              <ChevronLeft aria-hidden className="size-4" /> {props.back.label}
            </Link>
          ) : null}
          <h1 className="font-display text-3xl font-medium">{props.title}</h1>
          {props.description ? <p className="text-muted-foreground mt-1 text-sm">{props.description}</p> : null}
        </div>
        {props.actions ? <div className="flex flex-wrap gap-2">{props.actions}</div> : null}
      </div>
      {props.children}
    </div>
  );
}
