import type { ReactNode } from "react";
import { AppShell } from "@/components/layouts/app-shell";

/** Authentication is enforced per page via requireUser() (Data Access Layer), not only by the proxy. */
export default function ProfessionalAppLayout({ children }: { children: ReactNode }) {
  return <AppShell>{children}</AppShell>;
}
