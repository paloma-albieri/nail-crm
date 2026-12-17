import { useFormatter, useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import type { ConversationSummary } from "../application/inbox";
import { ChannelBadge } from "./channel-badge";

export function ConversationList(props: {
  conversations: ConversationSummary[];
  timeZone: string;
  emptyLabel: string;
}) {
  const t = useTranslations("inbox");
  const format = useFormatter();
  if (props.conversations.length === 0) return <p className="text-muted-foreground text-sm">{props.emptyLabel}</p>;
  return (
    <ul className="border-border bg-surface divide-border divide-y rounded-lg border">
      {props.conversations.map((c) => (
        <li key={c.id}>
          <Link href={`/app/inbox/${c.id}`} className="hover:bg-muted flex min-h-16 items-start gap-3 px-4 py-3">
            <div className="min-w-0 flex-1 space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className={c.unread > 0 ? "font-semibold" : "font-medium"}>{c.clientName}</span>
                <ChannelBadge channel={c.channel} />
                {c.unread > 0 ? (
                  <span className="bg-primary text-primary-foreground rounded-full px-2 text-xs font-medium">
                    {t("unreadCount", { count: c.unread })}
                  </span>
                ) : null}
              </div>
              <p className="text-muted-foreground truncate text-sm">{c.preview ?? ""}</p>
            </div>
            {c.lastMessageAt ? (
              <time dateTime={c.lastMessageAt} className="text-muted-foreground shrink-0 text-xs">
                {format.dateTime(new Date(c.lastMessageAt), {
                  dateStyle: "short",
                  timeStyle: "short",
                  timeZone: props.timeZone,
                })}
              </time>
            ) : null}
          </Link>
        </li>
      ))}
    </ul>
  );
}
