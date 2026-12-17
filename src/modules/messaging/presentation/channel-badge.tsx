import { FlaskConical } from "lucide-react";
import { useTranslations } from "next-intl";
import { Badge } from "@/components/ui/badge";

export function ChannelBadge({ channel }: { channel: "whatsapp" | "instagram" | "line" | "sandbox" }) {
  const t = useTranslations("inbox.channels");
  return (
    <Badge>
      {channel === "sandbox" ? <FlaskConical aria-hidden /> : null}
      {t(channel)}
    </Badge>
  );
}
