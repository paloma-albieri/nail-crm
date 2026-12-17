import { describe, expect, it } from "vitest";
import { findAvailableSlots, timeToMinute, type SlotQuery } from "@/modules/scheduling/domain/availability";
import { isOverridable, schedulingErrorCode } from "@/modules/scheduling/domain/errors";
import {
  APPOINTMENT_STATUSES,
  availableActions,
  blocksTime,
  canTransition,
  isTerminal,
} from "@/modules/scheduling/domain/status";
import { computeBookingTotals } from "@/modules/scheduling/domain/totals";
import { bookingSchema, blockSchema } from "@/modules/scheduling/schemas";
import { addDaysToKey, parseDateKey, startOfZonedDay, weekdayOfKey, zonedDateKey, zonedParts } from "@/lib/time";

const base = (over: Partial<SlotQuery>): SlotQuery => ({
  date: "2026-12-22", // Tuesday
  timeZone: "Asia/Tokyo",
  rules: [{ weekday: 2, startMinute: 600, endMinute: 1140 }], // 10:00-19:00
  busy: [],
  durationMinutes: 60,
  bufferMinutes: 0,
  granularityMinutes: 60,
  now: new Date("2026-12-01T00:00:00Z"),
  minLeadMinutes: 0,
  maxLeadDays: 60,
  ...over,
});
const iso = (d: Date[]) => d.map((x) => x.toISOString());

describe("findAvailableSlots (Tokyo, no DST)", () => {
  it("lists hourly slots inside working hours, in UTC", () => {
    const slots = iso(findAvailableSlots(base({})));
    expect(slots[0]).toBe("2026-12-22T01:00:00.000Z"); // 10:00 JST
    expect(slots.at(-1)).toBe("2026-12-22T09:00:00.000Z"); // 18:00 JST, ends 19:00
    expect(slots).toHaveLength(9);
  });

  it("returns nothing on a day without rules", () => {
    expect(findAvailableSlots(base({ date: "2026-12-23" }))).toEqual([]);
  });

  it("respects busy time including the buffer (BR-030)", () => {
    const busy = [{ start: new Date("2026-12-22T03:00:00Z"), end: new Date("2026-12-22T04:30:00Z") }]; // 12:00-13:30
    const slots = iso(findAvailableSlots(base({ busy, bufferMinutes: 30 })));
    // 11:00 would block until 12:30 → overlaps; 13:30 start is allowed (touching).
    expect(slots).not.toContain("2026-12-22T02:00:00.000Z");
    expect(slots).not.toContain("2026-12-22T03:00:00.000Z");
    expect(slots).toContain("2026-12-22T01:00:00.000Z");
    const halfHour = iso(findAvailableSlots(base({ busy, granularityMinutes: 30 })));
    expect(halfHour).toContain("2026-12-22T04:30:00.000Z");
    expect(halfHour).toContain("2026-12-22T02:00:00.000Z"); // 11:00-12:00 touches 12:00 without buffer
  });

  it("applies lead time and max advance with an injected clock", () => {
    const now = new Date("2026-12-22T02:10:00Z"); // 11:10 JST
    const slots = iso(findAvailableSlots(base({ now, minLeadMinutes: 120 })));
    expect(slots[0]).toBe("2026-12-22T05:00:00.000Z"); // 14:00 is the first ≥ 13:10
    expect(findAvailableSlots(base({ maxLeadDays: 1 }))).toEqual([]);
  });

  it("aligns to the granularity and never exceeds the rule end", () => {
    const slots = iso(
      findAvailableSlots(base({ rules: [{ weekday: 2, startMinute: 605, endMinute: 700 }], granularityMinutes: 15 })),
    );
    expect(slots).toEqual(["2026-12-22T01:15:00.000Z", "2026-12-22T01:30:00.000Z"]); // 10:15 and 10:30; 10:45 would end after 11:40
  });

  it("allows a rule that ends at midnight (24:00)", () => {
    const slots = iso(findAvailableSlots(base({ rules: [{ weekday: 2, startMinute: 1380, endMinute: 1440 }] })));
    expect(slots).toEqual(["2026-12-22T14:00:00.000Z"]); // 23:00 JST
  });
});

describe("findAvailableSlots across DST (America/Sao_Paulo, 2018)", () => {
  const sp = (over: Partial<SlotQuery>) =>
    base({ timeZone: "America/Sao_Paulo", now: new Date("2018-10-01T00:00:00Z"), maxLeadDays: 365, ...over });

  it("uses the new offset after DST starts (2018-11-04, -03 → -02)", () => {
    const before = iso(
      findAvailableSlots(sp({ date: "2018-11-03", rules: [{ weekday: 6, startMinute: 600, endMinute: 660 }] })),
    );
    const after = iso(
      findAvailableSlots(sp({ date: "2018-11-04", rules: [{ weekday: 0, startMinute: 600, endMinute: 660 }] })),
    );
    expect(before).toEqual(["2018-11-03T13:00:00.000Z"]);
    expect(after).toEqual(["2018-11-04T12:00:00.000Z"]);
  });

  it("skips wall times that do not exist (00:00-01:00 on 2018-11-04)", () => {
    const slots = findAvailableSlots(
      sp({ date: "2018-11-04", rules: [{ weekday: 0, startMinute: 0, endMinute: 180 }] }),
    );
    const local = slots.map((d) => {
      const p = zonedParts(d, "America/Sao_Paulo");
      return `${p.hour}:${String(p.minute).padStart(2, "0")}`;
    });
    expect(local).not.toContain("0:00");
    expect(local).toContain("1:00");
    expect(new Set(slots.map((s) => s.getTime())).size).toBe(slots.length);
  });

  it("uses the old offset after DST ends (2019-02-17, -02 → -03)", () => {
    const slots = iso(
      findAvailableSlots(sp({ date: "2019-02-17", rules: [{ weekday: 0, startMinute: 600, endMinute: 660 }] })),
    );
    expect(slots).toEqual(["2019-02-17T13:00:00.000Z"]);
  });
});

describe("Tokyo day borders", () => {
  it("a 09:00 JST slot is the previous UTC day", () => {
    const slots = iso(findAvailableSlots(base({ rules: [{ weekday: 2, startMinute: 540, endMinute: 600 }] })));
    expect(slots).toEqual(["2026-12-22T00:00:00.000Z"]);
    expect(zonedDateKey(new Date("2026-12-21T15:30:00Z"), "Asia/Tokyo")).toBe("2026-12-22");
    expect(startOfZonedDay("2026-12-22", "Asia/Tokyo").toISOString()).toBe("2026-12-21T15:00:00.000Z");
  });
});

describe("date keys", () => {
  it("parses, rejects invalid dates and does calendar arithmetic", () => {
    expect(parseDateKey("2026-02-30")).toBeNull();
    expect(parseDateKey("2026-12-22")).toEqual({ year: 2026, month: 12, day: 22 });
    expect(addDaysToKey("2026-12-31", 1)).toBe("2027-01-01");
    expect(weekdayOfKey("2026-12-22")).toBe(2);
    expect(timeToMinute("24:00:00")).toBe(1440);
  });
});

describe("appointment state machine (mirrors SQL)", () => {
  it("allows only documented transitions", () => {
    expect(canTransition("requested", "confirmed")).toBe(true);
    expect(canTransition("confirmed", "completed")).toBe(true);
    expect(canTransition("confirmed", "requested")).toBe(false);
    expect(canTransition("cancelled", "confirmed")).toBe(false);
    for (const s of APPOINTMENT_STATUSES) expect(canTransition(s, s)).toBe(false);
  });
  it("knows which statuses hold time and which are terminal", () => {
    expect(blocksTime("pending_approval")).toBe(true);
    expect(blocksTime("cancelled")).toBe(false);
    expect(isTerminal("no_show")).toBe(true);
    expect(isTerminal("confirmed")).toBe(false);
  });
  it("offers complete / no-show only after the start", () => {
    const start = new Date("2026-12-22T01:00:00Z");
    expect(availableActions("confirmed", start, new Date("2026-12-22T00:00:00Z"))).toEqual(["reschedule", "cancel"]);
    expect(availableActions("confirmed", start, new Date("2026-12-22T02:00:00Z"))).toEqual([
      "complete",
      "no_show",
      "reschedule",
      "cancel",
    ]);
    expect(availableActions("pending_approval", start, start)).toEqual(["confirm", "reject", "reschedule", "cancel"]);
    expect(availableActions("completed", start, start)).toEqual([]);
  });
});

describe("computeBookingTotals (BR-033)", () => {
  it("sums durations and prices, uses the largest buffer, adds client extra minutes", () => {
    expect(
      computeBookingTotals(
        [
          { durationMinutes: 60, priceMinor: 5000, bufferMinutes: 15 },
          { durationMinutes: 30, priceMinor: 1000, bufferMinutes: 10 },
        ],
        [{ durationMinutes: 30, priceMinor: 2000 }],
        15,
      ),
    ).toEqual({ durationMinutes: 135, bufferMinutes: 15, priceMinor: 8000, priceIsEstimate: false });
  });
  it("has no price when a service needs a manual quote", () => {
    expect(
      computeBookingTotals([{ durationMinutes: 60, priceMinor: null, requiresManualQuote: true }], []),
    ).toMatchObject({
      priceMinor: null,
      priceIsEstimate: true,
    });
  });
});

describe("scheduling error mapping", () => {
  it("maps database conflicts and hints to stable codes", () => {
    expect(schedulingErrorCode({ code: "23P01" })).toBe("SLOT_UNAVAILABLE");
    expect(schedulingErrorCode({ code: "P0001", hint: "BLOCKED" })).toBe("SLOT_UNAVAILABLE");
    expect(schedulingErrorCode({ code: "P0001", hint: "OUTSIDE_WORKING_HOURS" })).toBe("OUTSIDE_WORKING_HOURS");
    expect(schedulingErrorCode({ code: "P0001", hint: "VERSION_CONFLICT" })).toBe("VERSION_CONFLICT");
    expect(schedulingErrorCode({ code: "P0002" })).toBe("NOT_FOUND");
    expect(schedulingErrorCode({ code: "XX000" })).toBe("INTERNAL");
    expect(isOverridable("OUTSIDE_WORKING_HOURS")).toBe(true);
    expect(isOverridable("SLOT_UNAVAILABLE")).toBe(false);
  });
});

describe("scheduling schemas", () => {
  const ok = {
    clientId: "00000000-0000-4000-8000-000000000001",
    serviceIds: ["00000000-0000-4000-8000-000000000002"],
    addonIds: [],
    startAt: "2026-12-22T01:00:00.000Z",
    notes: "",
    override: false,
    idempotencyKey: "booking-0000001",
  };
  it("requires at least one service and an idempotency key", () => {
    expect(bookingSchema.safeParse(ok).success).toBe(true);
    expect(bookingSchema.safeParse({ ...ok, serviceIds: [] }).success).toBe(false);
    expect(bookingSchema.safeParse({ ...ok, idempotencyKey: "x" }).success).toBe(false);
  });
  it("rejects a block that ends before it starts", () => {
    const r = blockSchema.safeParse({
      kind: "break",
      startDate: "2026-12-22",
      startTime: "13:00",
      endDate: "2026-12-22",
      endTime: "12:00",
      reason: "",
    });
    expect(r.success).toBe(false);
  });
});
