"use client";

import { Dialog as DialogPrimitive } from "radix-ui";
import { X } from "lucide-react";
import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";

export const Dialog = DialogPrimitive.Root;
export const DialogTrigger = DialogPrimitive.Trigger;
export const DialogClose = DialogPrimitive.Close;

export function DialogContent({
  className,
  children,
  closeLabel,
  side,
  ...props
}: ComponentProps<typeof DialogPrimitive.Content> & { closeLabel: string; side?: "center" | "bottom" | "right" }) {
  const position =
    side === "bottom"
      ? "inset-x-0 bottom-0 rounded-t-lg"
      : side === "right"
        ? "inset-y-0 right-0 h-full w-full max-w-md"
        : "top-1/2 left-1/2 w-[calc(100%-2rem)] max-w-lg -translate-x-1/2 -translate-y-1/2 rounded-lg";
  return (
    <DialogPrimitive.Portal>
      <DialogPrimitive.Overlay className="bg-foreground/40 fixed inset-0 z-40" />
      <DialogPrimitive.Content
        className={cn("border-border bg-surface fixed z-50 border p-6 shadow-lg", position, className)}
        {...props}
      >
        {children}
        <DialogPrimitive.Close
          className="text-muted-foreground hover:bg-muted absolute top-3 right-3 inline-flex size-11 items-center justify-center rounded-md"
          aria-label={closeLabel}
        >
          <X aria-hidden className="size-4" />
        </DialogPrimitive.Close>
      </DialogPrimitive.Content>
    </DialogPrimitive.Portal>
  );
}

export function DialogTitle({ className, ...props }: ComponentProps<typeof DialogPrimitive.Title>) {
  return <DialogPrimitive.Title className={cn("font-display text-lg font-medium", className)} {...props} />;
}

export function DialogDescription({ className, ...props }: ComponentProps<typeof DialogPrimitive.Description>) {
  return <DialogPrimitive.Description className={cn("text-muted-foreground mt-2 text-sm", className)} {...props} />;
}
