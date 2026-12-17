import { AlertTriangle, Inbox } from "lucide-react";
import type { ReactNode } from "react";

export function EmptyState({
  title,
  description,
  action,
}: {
  title: string;
  description?: string;
  action?: ReactNode;
}) {
  return (
    <div className="border-border bg-surface flex flex-col items-center rounded-lg border border-dashed px-6 py-10 text-center">
      <Inbox aria-hidden className="text-accent size-8" />
      <p className="text-foreground mt-3 font-medium">{title}</p>
      {description ? <p className="text-muted-foreground mt-1 max-w-sm text-sm">{description}</p> : null}
      {action ? <div className="mt-4">{action}</div> : null}
    </div>
  );
}

export function ErrorState({
  title,
  description,
  action,
}: {
  title: string;
  description?: string;
  action?: ReactNode;
}) {
  return (
    <div
      role="alert"
      className="border-destructive/30 bg-surface flex flex-col items-center rounded-lg border px-6 py-10 text-center"
    >
      <AlertTriangle aria-hidden className="text-destructive size-8" />
      <p className="text-foreground mt-3 font-medium">{title}</p>
      {description ? <p className="text-muted-foreground mt-1 max-w-sm text-sm">{description}</p> : null}
      {action ? <div className="mt-4">{action}</div> : null}
    </div>
  );
}
