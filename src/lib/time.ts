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
