import type { ComponentProps, ReactNode } from "react";

/** Native checkbox with a 44px touch target and a description line. */
export function CheckboxField({
  id,
  label,
  description,
  ...props
}: ComponentProps<"input"> & { id: string; label: ReactNode; description?: ReactNode }) {
  return (
    <div className="flex min-h-11 items-start gap-3">
      <input id={id} type="checkbox" className="accent-primary mt-1 size-5 shrink-0" {...props} />
      <div>
        <label htmlFor={id} className="text-foreground text-sm font-medium">
          {label}
        </label>
        {description ? <p className="text-muted-foreground text-xs">{description}</p> : null}
      </div>
    </div>
  );
}
