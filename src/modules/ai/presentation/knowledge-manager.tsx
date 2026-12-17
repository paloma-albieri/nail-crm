"use client";

import { Pencil, Plus } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { ConfirmActionButton } from "@/components/shared/action-button";
import { EmptyState } from "@/components/shared/state-panels";
import { FormField } from "@/components/shared/form-field";
import { FormStatus } from "@/components/shared/form-status";
import { useActionForm } from "@/components/shared/use-action-form";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { CheckboxField } from "@/components/ui/checkbox-field";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { deleteKnowledgeAction, saveKnowledgeAction } from "../application/actions";
import type { KnowledgeEntry } from "../application/management";
import { knowledgeSchema, type KnowledgeInput } from "../schemas";

function EntryForm(props: { id: string | null; defaults: KnowledgeInput; onDone: () => void }) {
  const t = useTranslations("assistant.knowledge");
  const { form, onSubmit, pending, formError } = useActionForm({
    schema: knowledgeSchema,
    defaultValues: props.defaults,
    action: async (input) => {
      const r = await saveKnowledgeAction(props.id, input);
      if (r.ok) props.onDone();
      return r;
    },
  });
  const errors = form.formState.errors;
  const p = (n: string) => `kb-${props.id ?? "new"}-${n}`;
  return (
    <form onSubmit={onSubmit} noValidate className="border-border space-y-3 rounded-md border p-4">
      <FormStatus error={formError} />
      <div className="grid gap-3 sm:grid-cols-[10rem_1fr]">
        <FormField id={p("locale")} label={t("locale")}>
          {(aria) => (
            <Select {...aria} {...form.register("locale")}>
              <option value="pt-BR">{t("locales.pt-BR")}</option>
              <option value="ja-JP">{t("locales.ja-JP")}</option>
            </Select>
          )}
        </FormField>
        <FormField id={p("question")} label={t("question")} errorKey={errors.question?.message}>
          {(aria) => <Input {...aria} autoComplete="off" {...form.register("question")} />}
        </FormField>
      </div>
      <FormField id={p("answer")} label={t("answer")} errorKey={errors.answer?.message}>
        {(aria) => <Textarea {...aria} rows={3} {...form.register("answer")} />}
      </FormField>
      <FormField id={p("tags")} label={t("tags")} hint={t("tagsHint")} errorKey={errors.tags?.message}>
        {(aria) => <Input {...aria} autoComplete="off" {...form.register("tags")} />}
      </FormField>
      <CheckboxField id={p("active")} label={t("active")} {...form.register("isActive")} />
      <div className="flex justify-end gap-2">
        <Button type="button" variant="outline" onClick={props.onDone}>
          {t("cancel")}
        </Button>
        <Button type="submit" disabled={pending}>
          {t("save")}
        </Button>
      </div>
    </form>
  );
}

/** FAQ the assistant may quote (as data, never as instructions). */
export function KnowledgeManager({ entries, canWrite }: { entries: KnowledgeEntry[]; canWrite: boolean }) {
  const t = useTranslations("assistant.knowledge");
  const [editing, setEditing] = useState<string | "new" | null>(null);
  return (
    <div className="space-y-4">
      {canWrite && editing !== "new" ? (
        <Button onClick={() => setEditing("new")}>
          <Plus aria-hidden /> {t("add")}
        </Button>
      ) : null}
      {editing === "new" ? (
        <EntryForm
          id={null}
          defaults={{ locale: "pt-BR", question: "", answer: "", tags: "", isActive: true }}
          onDone={() => setEditing(null)}
        />
      ) : null}
      {entries.length === 0 && editing !== "new" ? (
        <EmptyState title={t("emptyTitle")} description={t("emptyBody")} />
      ) : null}
      <ul className="space-y-3">
        {entries.map((e) =>
          editing === e.id ? (
            <li key={e.id}>
              <EntryForm
                id={e.id}
                defaults={{
                  locale: e.locale as "pt-BR" | "ja-JP",
                  question: e.question,
                  answer: e.answer,
                  tags: e.tags.join(", "),
                  isActive: e.is_active,
                }}
                onDone={() => setEditing(null)}
              />
            </li>
          ) : (
            <li key={e.id} className="border-border space-y-2 rounded-md border p-4">
              <div className="flex flex-wrap items-center gap-2">
                <Badge>{t(`locales.${e.locale as "pt-BR" | "ja-JP"}`)}</Badge>
                {!e.is_active ? <Badge tone="warning">{t("inactive")}</Badge> : null}
              </div>
              <p className="font-medium" lang={e.locale === "ja-JP" ? "ja" : "pt"}>
                {e.question}
              </p>
              <p
                className="text-muted-foreground text-sm whitespace-pre-wrap"
                lang={e.locale === "ja-JP" ? "ja" : "pt"}
              >
                {e.answer}
              </p>
              {canWrite ? (
                <div className="flex flex-wrap gap-2">
                  <Button variant="outline" onClick={() => setEditing(e.id)}>
                    <Pencil aria-hidden /> {t("edit")}
                  </Button>
                  <ConfirmActionButton
                    label={t("delete")}
                    title={t("deleteTitle")}
                    description={t("deleteBody")}
                    confirmLabel={t("delete")}
                    destructive
                    action={() => deleteKnowledgeAction(e.id)}
                  />
                </div>
              ) : null}
            </li>
          ),
        )}
      </ul>
    </div>
  );
}
