import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";

export function Textarea({ className, ...props }: ComponentProps<"textarea">) {
  return (
    <textarea
      className={cn(
        "border-input bg-surface text-foreground placeholder:text-muted-foreground aria-invalid:border-destructive block min-h-24 w-full rounded-md border px-3 py-2 text-base disabled:opacity-50",
        className,
      )}
      {...props}
    />
  );
}
