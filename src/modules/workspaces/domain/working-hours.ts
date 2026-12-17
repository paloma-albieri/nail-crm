/** Weekly working hours in the workspace timezone. Weekday 0 = Sunday (same as Postgres `extract(dow)`). */
export const WEEKDAYS = [0, 1, 2, 3, 4, 5, 6] as const;
export type Weekday = (typeof WEEKDAYS)[number];

export const MAX_INTERVALS_PER_DAY = 4;

export type TimeInterval = { start: string; end: string };
export type DaySchedule = { weekday: Weekday; enabled: boolean; intervals: TimeInterval[] };
export type AvailabilityRule = { weekday: Weekday; start_time: string; end_time: string };

const HHMM = /^([01]\d|2[0-3]):([0-5]\d)$|^24:00$/;

export function isTime(value: string): boolean {
  return HHMM.test(value);
}

export function toMinutes(value: string): number {
  const [h, m] = value.split(":").map(Number);
  return (h ?? 0) * 60 + (m ?? 0);
}

/** Returns the index of the first interval that overlaps an earlier one, or -1. Touching intervals are allowed. */
export function findOverlap(intervals: TimeInterval[]): number {
  const sorted = intervals
    .map((iv, index) => ({ ...iv, index }))
    .sort((a, b) => toMinutes(a.start) - toMinutes(b.start));
  for (let i = 1; i < sorted.length; i += 1) {
    const prev = sorted[i - 1]!;
    const cur = sorted[i]!;
    if (toMinutes(cur.start) < toMinutes(prev.end)) return cur.index;
  }
  return -1;
}

/** Flattens the week into DB rules (only enabled days), sorted by weekday and start time. */
export function toAvailabilityRules(days: DaySchedule[]): AvailabilityRule[] {
  return days
    .filter((d) => d.enabled)
    .flatMap((d) =>
      [...d.intervals]
        .sort((a, b) => toMinutes(a.start) - toMinutes(b.start))
        .map((iv) => ({ weekday: d.weekday, start_time: iv.start, end_time: iv.end })),
    );
}

/** Builds the 7-day editor state from DB rules; days without rules are disabled with a suggested interval. */
export function fromAvailabilityRules(
  rules: { weekday: number; start_time: string; end_time: string }[],
  fallback: TimeInterval = { start: "09:00", end: "18:00" },
): DaySchedule[] {
  return WEEKDAYS.map((weekday) => {
    const intervals = rules
      .filter((r) => r.weekday === weekday)
      .map((r) => ({ start: r.start_time.slice(0, 5), end: r.end_time.slice(0, 5) }))
      .sort((a, b) => toMinutes(a.start) - toMinutes(b.start));
    return { weekday, enabled: intervals.length > 0, intervals: intervals.length ? intervals : [fallback] };
  });
}

/** A sensible first proposal: Tuesday–Saturday, 10:00–19:00. */
export function defaultWeek(): DaySchedule[] {
  return WEEKDAYS.map((weekday) => ({
    weekday,
    enabled: weekday >= 2 && weekday <= 6,
    intervals: [{ start: "10:00", end: "19:00" }],
  }));
}
