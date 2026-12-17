import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";

export function Input({ className, ...props }: ComponentProps<"input">) {
  return (
    <input
      className={cn(
        "border-input bg-surface text-foreground placeholder:text-muted-foreground aria-invalid:border-destructive block min-h-11 w-full rounded-md border px-3 text-base disabled:opacity-50",
        className,
      )}
      {...props}
    />
  );
}
