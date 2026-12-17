import { TZDate } from "@date-fns/tz";

/** Returns true when the IANA timezone is supported by the runtime. */
export function isValidTimeZone(timeZone: string): boolean {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone });
    return true;
  } catch {
    return false;
  }
}

/**
 * Formats a UTC instant in the workspace timezone (BR-032).
 * Instants are always stored in UTC; presentation always names the zone explicitly.
 */
export function formatInstant(
  instant: Date | string,
  options: {
    locale: string;
    timeZone: string;
    dateStyle?: "full" | "long" | "medium" | "short";
    timeStyle?: "short" | "medium";
  },
): string {
  const date = typeof instant === "string" ? new Date(instant) : instant;
  if (Number.isNaN(date.getTime())) throw new RangeError("invalid instant");
  if (!isValidTimeZone(options.timeZone)) throw new RangeError(`invalid time zone: ${options.timeZone}`);
  return new Intl.DateTimeFormat(options.locale, {
    timeZone: options.timeZone,
    dateStyle: options.dateStyle ?? "medium",
    ...(options.timeStyle ? { timeStyle: options.timeStyle } : {}),
  }).format(date);
}

/** Converts a wall-clock time in a timezone (e.g. 2026-12-20 14:00 Asia/Tokyo) to a UTC Date. */
export function zonedWallTimeToUtc(
  wall: { year: number; month: number; day: number; hour: number; minute: number },
  timeZone: string,
): Date {
  if (!isValidTimeZone(timeZone)) throw new RangeError(`invalid time zone: ${timeZone}`);
  const zoned = new TZDate(wall.year, wall.month - 1, wall.day, wall.hour, wall.minute, 0, timeZone);
  return new Date(zoned.getTime());
}

export type ZonedParts = { year: number; month: number; day: number; hour: number; minute: number; weekday: number };

const partsFormatters = new Map<string, Intl.DateTimeFormat>();

/** Wall-clock parts of a UTC instant in a timezone. `weekday` uses 0 = Sunday (Postgres `extract(dow)`). */
export function zonedParts(instant: Date, timeZone: string): ZonedParts {
  let fmt = partsFormatters.get(timeZone);
  if (!fmt) {
    if (!isValidTimeZone(timeZone)) throw new RangeError(`invalid time zone: ${timeZone}`);
    fmt = new Intl.DateTimeFormat("en-US", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
      weekday: "short",
    });
    partsFormatters.set(timeZone, fmt);
  }
  const map: Record<string, string> = {};
  for (const p of fmt.formatToParts(instant)) map[p.type] = p.value;
  const WD: Record<string, number> = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };
  return {
    year: Number(map.year),
    month: Number(map.month),
    day: Number(map.day),
    hour: Number(map.hour),
    minute: Number(map.minute),
    weekday: WD[map.weekday ?? ""] ?? 0,
  };
}

/** "YYYY-MM-DD" of an instant in a timezone. */
export function zonedDateKey(instant: Date, timeZone: string): string {
  const p = zonedParts(instant, timeZone);
  return `${p.year}-${String(p.month).padStart(2, "0")}-${String(p.day).padStart(2, "0")}`;
}

const DATE_KEY = /^(\d{4})-(\d{2})-(\d{2})$/;

/** Parses "YYYY-MM-DD" (calendar date, no timezone). Returns null when invalid. */
export function parseDateKey(key: string): { year: number; month: number; day: number } | null {
  const m = DATE_KEY.exec(key);
  if (!m) return null;
  const [year, month, day] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const probe = new Date(Date.UTC(year, month - 1, day));
  if (probe.getUTCFullYear() !== year || probe.getUTCMonth() !== month - 1 || probe.getUTCDate() !== day) return null;
  return { year, month, day };
}

/** Adds calendar days to a "YYYY-MM-DD" key (timezone-free arithmetic). */
export function addDaysToKey(key: string, days: number): string {
  const d = parseDateKey(key);
  if (!d) throw new RangeError(`invalid date key: ${key}`);
  const probe = new Date(Date.UTC(d.year, d.month - 1, d.day + days));
  return probe.toISOString().slice(0, 10);
}

/** Weekday (0 = Sunday) of a calendar date key. */
export function weekdayOfKey(key: string): number {
  const d = parseDateKey(key);
  if (!d) throw new RangeError(`invalid date key: ${key}`);
  return new Date(Date.UTC(d.year, d.month - 1, d.day)).getUTCDay();
}

/** UTC instant of local midnight for a date key in a timezone (start of that local day). */
export function startOfZonedDay(key: string, timeZone: string): Date {
  const d = parseDateKey(key);
  if (!d) throw new RangeError(`invalid date key: ${key}`);
  return zonedWallTimeToUtc({ ...d, hour: 0, minute: 0 }, timeZone);
}

/** "14:30" style time of an instant in a timezone, in the viewer locale. */
export function formatTimeOfDay(instant: Date | string, locale: string, timeZone: string): string {
  const date = typeof instant === "string" ? new Date(instant) : instant;
  return new Intl.DateTimeFormat(locale, { timeZone, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(
    date,
  );
}

/** Long weekday + date of a "YYYY-MM-DD" key (calendar date, rendered without timezone shifts). */
export function formatDateKey(key: string, locale: string, style: "full" | "long" | "medium" = "full"): string {
  const d = parseDateKey(key);
  if (!d) throw new RangeError(`invalid date key: ${key}`);
  return new Intl.DateTimeFormat(locale, { timeZone: "UTC", dateStyle: style }).format(
    new Date(Date.UTC(d.year, d.month - 1, d.day, 12)),
  );
}
