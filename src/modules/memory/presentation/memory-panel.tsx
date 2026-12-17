"use client";

import { Bot, EyeOff, Lock, Pencil, Plus, Sparkles } from "lucide-react";
import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { ConfirmActionButton } from "@/components/shared/action-button";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import type { ErrorCode } from "@/lib/result";
import {
  archiveMemoryAction,
  revealRestrictedAction,
  reviewMemoryAction,
  saveMemoryAction,
} from "../application/actions";
import { parseRules } from "../domain/rules";
import type { MemoryRow } from "../domain/types";
import type { MemoryInput } from "../schemas";
import { MemoryForm } from "./memory-form";

const EMPTY: MemoryInput = {
  category: "aesthetic_preference",
  visibility: "personalization",
  title: "",
  content: "",
  ruleType: "",
  ruleMinutes: "",
  ruleServiceIds: [],
};

function toDefaults(m: MemoryRow): MemoryInput {
  const rule = parseRules(m.structuredValue ? [m.structuredValue] : [])[0];
  const serviceIds = rule && "appliesTo" in rule ? (rule.appliesTo?.serviceIds ?? []) : [];
  return {
    category: m.category,
    visibility: m.visibility,
    title: m.title,
    // Restricted text is never sent to the browser with the list; it has to be typed again to be changed.
    content: m.content ?? "",
    ruleType:
      rule &&
      (rule.type === "additional_appointment_duration" ||
        rule.type === "requires_manual_approval" ||
        rule.type === "do_not_contact_proactively")
        ? rule.type
        : "",
    ruleMinutes: rule?.type === "additional_appointment_duration" ? rule.minutes : "",
    ruleServiceIds: serviceIds,
    expectedVersion: m.version,
  };
}

/** Customer memory on the client page: pending AI suggestions, approved items, add/edit, reveal restricted. */
export function MemoryPanel(props: {
  clientId: string;
  memories: MemoryRow[];
  services: { id: string; name: string }[];
  canWrite: boolean;
  hasSensitiveConsent: boolean;
}) {
  const t = useTranslations();
  const [editing, setEditing] = useState<string | "new" | null>(null);
  const pending = props.memories.filter((m) => m.approvalStatus === "pending");
  const approved = props.memories.filter((m) => m.approvalStatus === "approved");

  return (
    <div className="space-y-4">
      {pending.length ? (
        <section aria-labelledby="memory-suggestions" className="space-y-2">
          <h3 id="memory-suggestions" className="flex items-center gap-2 text-sm font-semibold">
            <Sparkles aria-hidden className="size-4" /> {t("memory.suggestions")}
          </h3>
          <ul className="space-y-2">
            {pending.map((m) => (
              <li key={m.id} className="border-border rounded-md border p-3">
                <MemoryItem memory={m} />
                {props.canWrite ? <ReviewButtons memoryId={m.id} /> : null}
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {!props.hasSensitiveConsent ? (
        <p className="text-muted-foreground text-xs">{t("memory.restrictedNeedsConsent")}</p>
      ) : null}

      {approved.length === 0 && editing !== "new" ? (
        <p className="text-muted-foreground text-sm">{t("memory.empty")}</p>
      ) : (
        <ul className="space-y-2">
          {approved.map((m) =>
            editing === m.id ? (
              <li key={m.id} className="border-border rounded-md border p-3">
                <MemoryForm
                  idPrefix={`mem-${m.id}`}
                  action={saveMemoryAction.bind(null, props.clientId, m.id)}
                  defaults={toDefaults(m)}
                  services={props.services}
                  submitLabel={t("memory.save")}
                  onDone={() => setEditing(null)}
                  onCancel={() => setEditing(null)}
                />
              </li>
            ) : (
              <li key={m.id} className="border-border rounded-md border p-3">
                <MemoryItem memory={m} />
                {props.canWrite ? (
                  <div className="mt-2 flex flex-wrap gap-2">
                    <Button size="sm" variant="outline" onClick={() => setEditing(m.id)}>
                      <Pencil aria-hidden /> {t("memory.edit")}
                    </Button>
                    <ConfirmActionButton
                      label={t("memory.archive")}
                      title={t("memory.archiveTitle")}
                      description={t("memory.archiveDescription")}
                      confirmLabel={t("memory.archive")}
                      action={() => archiveMemoryAction(m.id)}
                    />
                  </div>
                ) : null}
              </li>
            ),
          )}
        </ul>
      )}

      {props.canWrite ? (
        editing === "new" ? (
          <div className="border-border rounded-md border p-3">
            <MemoryForm
              idPrefix="mem-new"
              action={saveMemoryAction.bind(null, props.clientId, null)}
              defaults={EMPTY}
              services={props.services}
              submitLabel={t("memory.add")}
              onDone={() => setEditing(null)}
              onCancel={() => setEditing(null)}
            />
          </div>
        ) : (
          <Button variant="outline" onClick={() => setEditing("new")}>
            <Plus aria-hidden /> {t("memory.add")}
          </Button>
        )
      ) : null}
    </div>
  );
}

function MemoryItem({ memory }: { memory: MemoryRow }) {
  const t = useTranslations("memory");
  const rule = parseRules(memory.structuredValue ? [memory.structuredValue] : [])[0];
  return (
    <div className="space-y-1">
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-medium">{memory.title}</span>
        <Badge>{t(`categories.${memory.category}`)}</Badge>
        <Badge
          tone={
            memory.visibility === "restricted" ? "warning" : memory.visibility === "private" ? "neutral" : "primary"
          }
        >
          {memory.visibility === "restricted" ? (
            <Lock aria-hidden />
          ) : memory.visibility === "private" ? (
            <EyeOff aria-hidden />
          ) : null}
          {t(`visibilities.${memory.visibility}`)}
        </Badge>
        {memory.source === "ai_suggestion" ? (
          <Badge tone="primary">
            <Bot aria-hidden /> {t("fromAi")}
          </Badge>
        ) : null}
      </div>
      {memory.visibility === "restricted" ? (
        <RestrictedText memoryId={memory.id} />
      ) : memory.content ? (
        <p className="text-sm whitespace-pre-wrap">{memory.content}</p>
      ) : null}
      {rule ? (
        <p className="text-muted-foreground text-xs">
          {rule.type === "additional_appointment_duration"
            ? t("ruleSummary.extraMinutes", { minutes: rule.minutes })
            : t(`ruleSummary.${rule.type}`)}
        </p>
      ) : null}
    </div>
  );
}

function RestrictedText({ memoryId }: { memoryId: string }) {
  const t = useTranslations();
  const [text, setText] = useState<string | null>(null);
  const [error, setError] = useState<ErrorCode | null>(null);
  const [pending, start] = useTransition();
  if (text !== null)
    return (
      <div className="space-y-1">
        <p className="text-sm whitespace-pre-wrap">{text}</p>
        <Button size="sm" variant="ghost" onClick={() => setText(null)}>
          {t("memory.hide")}
        </Button>
      </div>
    );
  return (
    <div className="space-y-1">
      {error ? <Alert tone="destructive">{t(`errors.${error}`)}</Alert> : null}
      <Button
        size="sm"
        variant="outline"
        disabled={pending}
        onClick={() =>
          start(async () => {
            setError(null);
            const r = await revealRestrictedAction(memoryId);
            if (r.ok) setText(r.data.text);
            else setError(r.error.code);
          })
        }
      >
        <Lock aria-hidden /> {t("memory.reveal")}
      </Button>
      <p className="text-muted-foreground text-xs">{t("memory.revealAudited")}</p>
    </div>
  );
}

function ReviewButtons({ memoryId }: { memoryId: string }) {
  const t = useTranslations();
  const router = useRouter();
  const [error, setError] = useState<ErrorCode | null>(null);
  const [pending, start] = useTransition();
  const run = (approve: boolean) =>
    start(async () => {
      setError(null);
      const r = await reviewMemoryAction(memoryId, approve);
      if (r.ok) router.refresh();
      else setError(r.error.code);
    });
  return (
    <div className="mt-2 space-y-2">
      {error ? <Alert tone="destructive">{t(`errors.${error}`)}</Alert> : null}
      <div className="flex gap-2">
        <Button size="sm" disabled={pending} onClick={() => run(true)}>
          {t("memory.approve")}
        </Button>
        <Button size="sm" variant="outline" disabled={pending} onClick={() => run(false)}>
          {t("memory.reject")}
        </Button>
      </div>
    </div>
  );
}
