import type { ReactNode } from "react";
import { Card, CardDescription, CardTitle } from "@/components/ui/card";

export function AuthCard({
  title,
  subtitle,
  children,
  footer,
}: {
  title: string;
  subtitle?: string;
  children: ReactNode;
  footer?: ReactNode;
}) {
  return (
    <div className="mx-auto w-full max-w-md px-4 py-10 md:py-16">
      <Card>
        <h1 className="sr-only">{title}</h1>
        <CardTitle aria-hidden>{title}</CardTitle>
        {subtitle ? <CardDescription>{subtitle}</CardDescription> : null}
        <div className="mt-6">{children}</div>
      </Card>
      {footer ? <div className="text-muted-foreground mt-4 text-center text-sm">{footer}</div> : null}
    </div>
  );
}
