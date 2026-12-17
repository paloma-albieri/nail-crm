"use client";

import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { FormField } from "@/components/shared/form-field";
import { FormStatus } from "@/components/shared/form-status";
import { useActionForm } from "@/components/shared/use-action-form";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardDescription, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import type { ErrorCode } from "@/lib/result";
import { cancelAccountDeletionAction, requestAccountDeletionAction } from "../application/actions";
import { accountDeletionSchema } from "../schemas";

/** Settings → Account: request (with e-mail confirmation) or cancel account deletion during the grace period. */
export function AccountDeletionCard({ pendingDueDate }: { pendingDueDate: string | null }) {
  const t = useTranslations("account");
  return (
    <Card className="border-destructive/30">
      <CardTitle>{t("deleteTitle")}</CardTitle>
      {pendingDueDate ? <PendingDeletion dueDate={pendingDueDate} /> : <RequestDeletion />}
      <p className="text-muted-foreground mt-4 text-xs">{t("deleteLegalNote")}</p>
    </Card>
  );
}

function RequestDeletion() {
  const t = useTranslations("account");
  const tc = useTranslations("common");
  const [open, setOpen] = useState(false);
  const { form, onSubmit, pending, formError } = useActionForm({
    schema: accountDeletionSchema,
    defaultValues: { confirmEmail: "" },
    action: requestAccountDeletionAction,
  });
  return (
    <>
      <CardDescription>{t("deleteBody")}</CardDescription>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogTrigger asChild>
          <Button variant="destructive" className="mt-4">
            {t("deleteButton")}
          </Button>
        </DialogTrigger>
        <DialogContent closeLabel={tc("close")}>
          <DialogTitle>{t("deleteDialogTitle")}</DialogTitle>
          <DialogDescription>{t("deleteDialogBody")}</DialogDescription>
          {/* On success the page refreshes and this card switches to the pending state. */}
          <form onSubmit={onSubmit} noValidate className="mt-4 space-y-4">
            <FormStatus error={formError} />
            <FormField
              id="confirmEmail"
              label={t("confirmEmailLabel")}
              errorKey={form.formState.errors.confirmEmail?.message}
            >
              {(aria) => <Input {...aria} type="email" autoComplete="off" {...form.register("confirmEmail")} />}
            </FormField>
            <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
              <Button type="button" variant="outline" onClick={() => setOpen(false)}>
                {tc("cancel")}
              </Button>
              <Button type="submit" variant="destructive" disabled={pending}>
                {t("deleteConfirm")}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}

function PendingDeletion({ dueDate }: { dueDate: string }) {
  const t = useTranslations("account");
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<ErrorCode | null>(null);
  return (
    <div className="mt-2 space-y-4">
      <Alert tone="warning">{t("pendingBody", { date: dueDate })}</Alert>
      <FormStatus error={error} />
      <Button
        variant="outline"
        disabled={pending}
        onClick={() =>
          startTransition(async () => {
            const result = await cancelAccountDeletionAction();
            if (result.ok) router.refresh();
            else setError(result.error.code);
          })
        }
      >
        {t("cancelDeletion")}
      </Button>
    </div>
  );
}
