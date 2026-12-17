import { cva, type VariantProps } from "class-variance-authority";
import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";

const alertVariants = cva("rounded-md border px-4 py-3 text-sm", {
  variants: {
    tone: {
      info: "border-border bg-muted text-foreground",
      success: "border-success/30 bg-success/5 text-success",
      warning: "border-warning-fill/60 bg-warning-fill/10 text-foreground",
      destructive: "border-destructive/30 bg-destructive/5 text-destructive",
    },
  },
  defaultVariants: { tone: "info" },
});

export function Alert({ className, tone, ...props }: ComponentProps<"div"> & VariantProps<typeof alertVariants>) {
  const role = tone === "destructive" ? "alert" : "status";
  return <div role={role} className={cn(alertVariants({ tone }), className)} {...props} />;
}
