import { getLocale, getTranslations } from "next-intl/server";
import { redirect } from "next/navigation";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardDescription, CardTitle } from "@/components/ui/card";
import { Link } from "@/i18n/navigation";
import { ProfileForm } from "@/modules/auth";
import { ServiceForm, listAddons, listServices, pickLocalized, serviceDefaults } from "@/modules/services";
import {
  AppointmentRulesForm,
  BusinessInfoForm,
  RegionalSettingsForm,
  WorkingHoursForm,
  defaultWeek,
  fromAvailabilityRules,
  getAvailabilityRules,
  getBusinessSettings,
  getWorkspaceContext,
  timezoneLabel,
} from "@/modules/workspaces";
import {
  saveAppointmentRulesStep,
  saveBusinessInfoStep,
  savePersonalInfoStep,
  saveRegionalSettingsStep,
  saveServiceStep,
  saveWorkingHoursStep,
} from "../application/actions";
import { getOnboardingProgress } from "../application/state";
import {
  AVAILABLE_STEPS,
  ONBOARDING_STEPS,
  SKIPPABLE_STEPS,
  nextStep,
  requiresWorkspace,
  toSlug,
  type OnboardingStep,
} from "../domain/steps";
import { OnboardingStepper } from "./onboarding-stepper";
import { SkipStepButton } from "./skip-step-button";

/** Renders one onboarding step with the stepper. Resumable: every step reads its saved state from the database. */
export async function OnboardingStepView({ step }: { step: OnboardingStep }) {
  const locale = await getLocale();
  const resolved = await getWorkspaceContext();
  if (!resolved) redirect(`/${locale}/login`);
  const { user, context: ctx } = resolved;
  if (!ctx && requiresWorkspace(step)) redirect(`/${locale}/app/onboarding/business-info`);

  const [t, progress] = await Promise.all([getTranslations(), getOnboardingProgress(ctx)]);
  const index = ONBOARDING_STEPS.indexOf(step) + 1;
  const readOnly = ctx ? !ctx.canWrite : false;
  const skip =
    ctx && SKIPPABLE_STEPS.has(step) && AVAILABLE_STEPS.has(step) ? <SkipStepButton step={step} /> : undefined;
  const continueLabel = t("onboarding.saveAndContinue");

  let body;
  switch (step) {
    case "personal_info":
      body = (
        <ProfileForm
          action={savePersonalInfoStep}
          submitLabel={continueLabel}
          defaults={{ displayName: user.displayName ?? "", uiLocale: user.uiLocale === "ja-JP" ? "ja-JP" : "pt-BR" }}
        />
      );
      break;
    case "business_info": {
      const settings = ctx ? await getBusinessSettings(ctx) : null;
      body = (
        <BusinessInfoForm
          action={saveBusinessInfoStep}
          submitLabel={continueLabel}
          defaults={{ name: ctx?.workspace.name ?? "", description: settings?.description ?? "" }}
        />
      );
      break;
    }
    case "regional_settings":
      body = (
        <RegionalSettingsForm
          action={saveRegionalSettingsStep}
          submitLabel={continueLabel}
          disabled={readOnly}
          defaults={{
            countryCode: ctx!.workspace.countryCode,
            locale: ctx!.workspace.locale,
            currency: ctx!.workspace.currency,
            timezone: ctx!.workspace.timezone,
          }}
        />
      );
      break;
    case "services": {
      const [services, addons] = await Promise.all([listServices(ctx!), listAddons(ctx!)]);
      const active = services.filter((s) => s.isActive);
      body = (
        <div className="space-y-6">
          {active.length > 0 ? (
            <div className="space-y-3">
              <p className="text-sm font-medium">{t("onboarding.servicesSoFar")}</p>
              <ul className="text-muted-foreground list-inside list-disc text-sm">
                {active.map((s) => (
                  <li key={s.id}>{pickLocalized(s.name, locale)}</li>
                ))}
              </ul>
              <SkipStepButton step={step} mode="continue" />
              <p className="text-muted-foreground border-border border-t pt-4 text-sm">
                {t("onboarding.addAnotherService")}
              </p>
            </div>
          ) : null}
          <ServiceForm
            action={saveServiceStep}
            submitLabel={continueLabel}
            disabled={readOnly}
            currency={ctx!.workspace.currency}
            defaults={serviceDefaults(null, locale, ctx!.workspace.currency)}
            addons={addons.map((a) => ({ id: a.id, label: pickLocalized(a.name, locale), detail: "" }))}
            footer={active.length === 0 ? skip : undefined}
          />
        </div>
      );
      break;
    }
    case "working_hours": {
      const rules = await getAvailabilityRules(ctx!);
      body = (
        <WorkingHoursForm
          action={saveWorkingHoursStep}
          submitLabel={continueLabel}
          disabled={readOnly}
          days={rules.length ? fromAvailabilityRules(rules) : defaultWeek()}
          timezoneLabel={timezoneLabel(locale, ctx!.workspace.timezone)}
          footer={skip}
        />
      );
      break;
    }
    case "appointment_rules": {
      const s = await getBusinessSettings(ctx!);
      body = (
        <AppointmentRulesForm
          action={saveAppointmentRulesStep}
          submitLabel={continueLabel}
          disabled={readOnly}
          footer={skip}
          defaults={{
            minLeadMinutes: s.minLeadMinutes,
            maxLeadDays: s.maxLeadDays,
            slotGranularityMinutes: s.slotGranularityMinutes,
            pendingHoldMinutes: s.pendingHoldMinutes,
            autoConfirm: s.autoConfirm,
            cancellationNoticeHours: s.cancellationNoticeHours,
            rescheduleNoticeHours: s.rescheduleNoticeHours,
            expectedVersion: s.version,
          }}
        />
      );
      break;
    }
    default: {
      // Steps whose module ships in a later phase: honest placeholder, never a fake "connected" state.
      const next = nextStep(progress);
      body = (
        <div className="space-y-4">
          <Alert tone="info">{t("onboarding.unavailableBody")}</Alert>
          <Button asChild variant="outline">
            <Link href={next ? `/app/onboarding/${toSlug(next)}` : "/app/dashboard"}>
              {next ? t("onboarding.goToNext") : t("onboarding.goToDashboard")}
            </Link>
          </Button>
        </div>
      );
    }
  }

  return (
    <div className="mx-auto grid max-w-5xl gap-6 lg:grid-cols-[18rem_1fr]">
      <aside className="order-2 lg:order-1">
        <OnboardingStepper current={step} progress={progress} hasWorkspace={Boolean(ctx)} />
      </aside>
      <Card className="order-1 lg:order-2">
        <p className="text-muted-foreground text-xs font-medium tracking-wide uppercase">
          {t("onboarding.stepOf", { current: index, total: 12 })}
        </p>
        <CardTitle className="mt-1">
          <span id="step-title">{t(`onboarding.steps.${step}.title`)}</span>
        </CardTitle>
        <CardDescription>{t(`onboarding.steps.${step}.description`)}</CardDescription>
        {readOnly ? (
          <Alert tone="warning" className="mt-4">
            {t("errors.WORKSPACE_READ_ONLY")}
          </Alert>
        ) : null}
        <div className="mt-6">{body}</div>
      </Card>
    </div>
  );
}
