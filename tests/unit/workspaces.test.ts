import { describe, expect, it } from "vitest";
import { withLocale } from "@/components/shared/use-action-form";
import { mapDbError } from "@/modules/workspaces/application/db-errors";
import { pickActiveWorkspace } from "@/modules/workspaces/domain/active-workspace";
import { COUNTRIES, TIMEZONES_BY_COUNTRY, defaultRegionalSettings } from "@/modules/workspaces/domain/regional";
import {
  defaultWeek,
  findOverlap,
  fromAvailabilityRules,
  toAvailabilityRules,
  type DaySchedule,
} from "@/modules/workspaces/domain/working-hours";
import {
  appointmentRulesSchema,
  businessInfoSchema,
  regionalSettingsSchema,
  workingHoursSubmitSchema,
} from "@/modules/workspaces/schemas";
import { isValidTimeZone } from "@/lib/time";
import { toFieldErrors } from "@/lib/validation";

describe("pickActiveWorkspace", () => {
  const memberships = [{ workspaceId: "a" }, { workspaceId: "b" }];
  it("honours the preference only when it is one of the user's memberships", () => {
    expect(pickActiveWorkspace(memberships, "b")?.workspaceId).toBe("b");
    expect(pickActiveWorkspace(memberships, "someone-elses-workspace")?.workspaceId).toBe("a");
    expect(pickActiveWorkspace(memberships, undefined)?.workspaceId).toBe("a");
  });
  it("returns null without memberships, whatever the cookie says", () => {
    expect(pickActiveWorkspace([], "a")).toBeNull();
  });
});

describe("regional defaults", () => {
  it("derives first-guess settings from the UI language", () => {
    expect(defaultRegionalSettings("ja-JP")).toEqual({
      countryCode: "JP",
      currency: "JPY",
      timezone: "Asia/Tokyo",
      locale: "ja-JP",
    });
    expect(defaultRegionalSettings("pt-BR").currency).toBe("BRL");
  });
  it("only lists IANA zones the runtime supports", () => {
    for (const c of COUNTRIES) for (const tz of TIMEZONES_BY_COUNTRY[c]) expect(isValidTimeZone(tz)).toBe(true);
  });
});

describe("regionalSettingsSchema", () => {
  it("keeps country, language and currency independent (BR-010)", () => {
    const parsed = regionalSettingsSchema.safeParse({
      countryCode: "JP",
      locale: "pt-BR",
      currency: "JPY",
      timezone: "Asia/Tokyo",
    });
    expect(parsed.success).toBe(true);
  });
  it("rejects a timezone from another country", () => {
    const parsed = regionalSettingsSchema.safeParse({
      countryCode: "JP",
      locale: "ja-JP",
      currency: "JPY",
      timezone: "America/Sao_Paulo",
    });
    expect(parsed.success).toBe(false);
    if (!parsed.success) expect(toFieldErrors(parsed.error).timezone).toEqual(["timezoneCountry"]);
  });
});

describe("businessInfoSchema", () => {
  it("trims and turns an empty description into null", () => {
    expect(businessInfoSchema.parse({ name: "  Studio Ana ", description: "  " })).toEqual({
      name: "Studio Ana",
      description: null,
    });
  });
  it("requires a name", () => {
    expect(businessInfoSchema.safeParse({ name: " ", description: null }).success).toBe(false);
  });
});

describe("appointmentRulesSchema", () => {
  const valid = {
    minLeadMinutes: 120,
    maxLeadDays: 60,
    slotGranularityMinutes: 15,
    pendingHoldMinutes: 120,
    autoConfirm: false,
    cancellationNoticeHours: 24,
    rescheduleNoticeHours: 24,
    expectedVersion: 1,
  };
  it("accepts defaults", () => expect(appointmentRulesSchema.safeParse(valid).success).toBe(true));
  it.each([
    [{ slotGranularityMinutes: 7 }, "slotGranularityMinutes"],
    [{ maxLeadDays: 0 }, "maxLeadDays"],
    [{ cancellationNoticeHours: 200 }, "cancellationNoticeHours"],
    [{ minLeadMinutes: 45 }, "minLeadMinutes"],
  ])("rejects %o", (patch, field) => {
    const parsed = appointmentRulesSchema.safeParse({ ...valid, ...patch });
    expect(parsed.success).toBe(false);
    if (!parsed.success) expect(Object.keys(toFieldErrors(parsed.error))).toContain(field);
  });
});

describe("working hours", () => {
  it("detects overlapping intervals but allows touching ones", () => {
    expect(
      findOverlap([
        { start: "09:00", end: "12:00" },
        { start: "12:00", end: "18:00" },
      ]),
    ).toBe(-1);
    expect(
      findOverlap([
        { start: "13:00", end: "18:00" },
        { start: "09:00", end: "13:30" },
      ]),
    ).toBe(0);
  });

  it("converts the week to DB rules and back", () => {
    const week: DaySchedule[] = defaultWeek();
    week[1] = {
      weekday: 1,
      enabled: true,
      intervals: [
        { start: "13:00", end: "18:00" },
        { start: "09:00", end: "12:00" },
      ],
    };
    const rules = toAvailabilityRules(week);
    expect(rules.filter((r) => r.weekday === 1)).toEqual([
      { weekday: 1, start_time: "09:00", end_time: "12:00" },
      { weekday: 1, start_time: "13:00", end_time: "18:00" },
    ]);
    expect(rules.some((r) => r.weekday === 0)).toBe(false);
    const back = fromAvailabilityRules(
      rules.map((r) => ({ ...r, start_time: `${r.start_time}:00`, end_time: `${r.end_time}:00` })),
    );
    expect(back[1]).toEqual({ weekday: 1, enabled: true, intervals: week[1]!.intervals.slice().reverse() });
    expect(back[0]?.enabled).toBe(false);
  });

  it("validates the submitted week", () => {
    const week = defaultWeek();
    expect(workingHoursSubmitSchema.safeParse({ days: week }).success).toBe(true);

    const closed = week.map((d) => ({ ...d, enabled: false }));
    const noDays = workingHoursSubmitSchema.safeParse({ days: closed });
    expect(noDays.success).toBe(false);
    if (!noDays.success) expect(toFieldErrors(noDays.error).days).toEqual(["atLeastOneDay"]);

    const bad = week.map((d) => (d.weekday === 2 ? { ...d, intervals: [{ start: "18:00", end: "09:00" }] } : d));
    const badParsed = workingHoursSubmitSchema.safeParse({ days: bad });
    expect(badParsed.success).toBe(false);
    if (!badParsed.success) expect(toFieldErrors(badParsed.error)["days.2.intervals.0.end"]).toEqual(["endAfterStart"]);

    const overlap = week.map((d) =>
      d.weekday === 3
        ? {
            ...d,
            intervals: [
              { start: "09:00", end: "12:00" },
              { start: "11:00", end: "15:00" },
            ],
          }
        : d,
    );
    const overlapParsed = workingHoursSubmitSchema.safeParse({ days: overlap });
    expect(overlapParsed.success).toBe(false);
    if (!overlapParsed.success)
      expect(toFieldErrors(overlapParsed.error)["days.3.intervals.1.start"]).toEqual(["overlap"]);
  });

  it("ignores intervals of closed days", () => {
    const week = defaultWeek().map((d) =>
      d.weekday === 0
        ? {
            ...d,
            intervals: [
              { start: "09:00", end: "12:00" },
              { start: "10:00", end: "11:00" },
            ],
          }
        : d,
    );
    expect(workingHoursSubmitSchema.safeParse({ days: week }).success).toBe(true);
  });
});

describe("mapDbError", () => {
  it.each([
    ["42501", undefined, "FORBIDDEN"],
    ["23514", undefined, "VALIDATION_FAILED"],
    ["23P01", undefined, "CONFLICT"],
    ["P0001", "WORKSPACE_LIMIT", "WORKSPACE_LIMIT"],
    ["P0002", undefined, "NOT_FOUND"],
    ["XX000", undefined, "INTERNAL"],
  ])("%s → %s", (code, hint, expected) => {
    expect(mapDbError({ code, hint: hint ?? "" })).toBe(expected);
  });
});

describe("withLocale", () => {
  it("prefixes locale-less paths and keeps localized ones", () => {
    expect(withLocale("/app/dashboard", "ja-JP")).toBe("/ja-JP/app/dashboard");
    expect(withLocale("/pt-BR/app/settings", "ja-JP")).toBe("/pt-BR/app/settings");
  });
});
