import { Ban, CheckCircle2, CircleDashed, Clock, UserX, XCircle } from "lucide-react";
import { useTranslations } from "next-intl";
import { Badge } from "@/components/ui/badge";
import type { AppointmentStatus } from "../domain/status";

const TONE: Record<AppointmentStatus, "neutral" | "primary" | "success" | "warning" | "destructive"> = {
  requested: "warning",
  pending_approval: "warning",
  confirmed: "primary",
  completed: "success",
  cancelled: "neutral",
  no_show: "destructive",
  rejected: "neutral",
  expired: "neutral",
};

const ICON: Record<AppointmentStatus, typeof Clock> = {
  requested: CircleDashed,
  pending_approval: Clock,
  confirmed: CheckCircle2,
  completed: CheckCircle2,
  cancelled: XCircle,
  no_show: UserX,
  rejected: Ban,
  expired: XCircle,
};

/** Status always shown as text + icon, never colour alone. */
export function StatusBadge({ status }: { status: AppointmentStatus }) {
  const t = useTranslations("scheduling.status");
  const Icon = ICON[status];
  return (
    <Badge tone={TONE[status]}>
      <Icon aria-hidden /> {t(status)}
    </Badge>
  );
}
