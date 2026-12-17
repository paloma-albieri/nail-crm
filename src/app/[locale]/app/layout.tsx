// Registers the AI job runner so it joins the messaging worker tick (see src/lib/jobs.ts).
import "@/modules/ai";
import type { ReactNode } from "react";
import { AppShell } from "@/components/layouts/app-shell";

/** Authentication is enforced per page via requireUser() (Data Access Layer), not only by the proxy. */
export default function ProfessionalAppLayout({ children }: { children: ReactNode }) {
  return <AppShell>{children}</AppShell>;
}
