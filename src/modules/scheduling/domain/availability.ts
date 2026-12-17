import { parseDateKey, weekdayOfKey, zonedParts, zonedWallTimeToUtc } from "@/lib/time";

/**
 * Slot search (docs/SCHEDULING_ENGINE.md §3). Pure and deterministic: `now` is injected.
 * The database still has the final word (exclusion constraint + `_book_appointment` checks); this only
 * proposes candidates that should pass the same rules.
 */
export type WorkingRule = {
  weekday: number;
  startMinute: number;
  endMinute: number;
  validFrom?: string | null;
  validTo?: string | null;
};

export type BusyInterval = { start: Date; end: Date };

export type SlotQuery = {
  /** Local calendar date in the workspace timezone, "YYYY-MM-DD". */
  date: string;
  timeZone: string;
  rules: WorkingRule[];
  busy: BusyInterval[];
  durationMinutes: number;
  bufferMinutes: number;
  granularityMinutes: number;
  now: Date;
  minLeadMinutes: number;
  maxLeadDays: number;
};

const MINUTE = 60_000;

function ruleApplies(rule: WorkingRule, date: string, weekday: number): boolean {
  if (rule.weekday !== weekday) return false;
  if (rule.validFrom && date < rule.validFrom) return false;
  if (rule.validTo && date > rule.validTo) return false;
  return true;
}

/** Local minute-of-day of `instant` if it falls on `date` in `timeZone`; 1440 for the following midnight; else null. */
function localMinuteOn(instant: Date, date: string, timeZone: string, allowNextMidnight: boolean): number | null {
  const p = zonedParts(instant, timeZone);
  const key = `${p.year}-${String(p.month).padStart(2, "0")}-${String(p.day).padStart(2, "0")}`;
  if (key === date) return p.hour * 60 + p.minute;
  if (allowNextMidnight && key > date && p.hour === 0 && p.minute === 0) return 1440;
  return null;
}

export function findAvailableSlots(q: SlotQuery): Date[] {
  const day = parseDateKey(q.date);
  if (!day) throw new RangeError(`invalid date: ${q.date}`);
  if (q.durationMinutes <= 0) return [];
  const granularity = Math.max(5, q.granularityMinutes);
  const weekday = weekdayOfKey(q.date);
  const earliest = q.now.getTime() + q.minLeadMinutes * MINUTE;
  const latest = q.now.getTime() + q.maxLeadDays * 24 * 60 * MINUTE;
  const seen = new Set<number>();
  const slots: Date[] = [];

  for (const rule of q.rules) {
    if (!ruleApplies(rule, q.date, weekday)) continue;
    const first = Math.ceil(rule.startMinute / granularity) * granularity;
    for (let m = first; m + q.durationMinutes <= rule.endMinute; m += granularity) {
      const start = zonedWallTimeToUtc(
        { ...day, hour: Math.floor(m / 60), minute: m % 60 },
        q.timeZone,
      );
      // Skip wall times that do not exist on this date (DST gap): the round trip lands elsewhere.
      if (localMinuteOn(start, q.date, q.timeZone, false) !== m) continue;
      const end = new Date(start.getTime() + q.durationMinutes * MINUTE);
      const endMinute = localMinuteOn(end, q.date, q.timeZone, true);
      if (endMinute === null || endMinute <= m || endMinute > rule.endMinute) continue;
      const t = start.getTime();
      if (t < earliest || t > latest || seen.has(t)) continue;
      const blockedUntil = end.getTime() + q.bufferMinutes * MINUTE;
      const clash = q.busy.some((b) => b.start.getTime() < blockedUntil && t < b.end.getTime());
      if (clash) continue;
      seen.add(t);
      slots.push(start);
    }
  }
  return slots.sort((a, b) => a.getTime() - b.getTime());
}

/** "HH:MM" or "24:00" → minutes. */
export function timeToMinute(value: string): number {
  const [h, m] = value.split(":").map(Number);
  return (h ?? 0) * 60 + (m ?? 0);
}
