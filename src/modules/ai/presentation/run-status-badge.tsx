import { useTranslations } from "next-intl";
import { Badge } from "@/components/ui/badge";
import type { RecentRun } from "../application/management";

const TONE: Record<RecentRun["status"], "neutral" | "success" | "warning" | "destructive"> = {
  running: "neutral",
  replied: "success",
  drafted: "neutral",
  handed_off: "warning",
  skipped: "neutral",
  dropped: "neutral",
  failed: "destructive",
};

export function RunStatusBadge({ status }: { status: RecentRun["status"] }) {
  const t = useTranslations("assistant.runStatus");
  return <Badge tone={TONE[status]}>{t(status)}</Badge>;
}
