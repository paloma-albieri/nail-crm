/**
 * Appointment state machine (docs/SCHEDULING_ENGINE.md §5, BR-034).
 * Mirrors `public.appointment_transition_allowed()`; the database is the authority, this copy drives the UI.
 */
export const APPOINTMENT_STATUSES = [
  "requested",
  "pending_approval",
  "confirmed",
  "completed",
  "cancelled",
  "no_show",
  "rejected",
  "expired",
] as const;
export type AppointmentStatus = (typeof APPOINTMENT_STATUSES)[number];

const TRANSITIONS: Record<AppointmentStatus, readonly AppointmentStatus[]> = {
  requested: ["pending_approval", "confirmed", "expired", "cancelled"],
  pending_approval: ["confirmed", "rejected", "expired", "cancelled"],
  confirmed: ["completed", "no_show", "cancelled"],
  completed: [],
  cancelled: [],
  no_show: [],
  rejected: [],
  expired: [],
};

export function canTransition(from: AppointmentStatus, to: AppointmentStatus): boolean {
  return TRANSITIONS[from].includes(to);
}

/** Statuses that hold calendar time (mirrors the generated `blocks_time` column). */
export function blocksTime(status: AppointmentStatus): boolean {
  return status === "requested" || status === "pending_approval" || status === "confirmed";
}

export function isTerminal(status: AppointmentStatus): boolean {
  return TRANSITIONS[status].length === 0;
}

/** Actions a professional can take from the appointment screen, given status and time. Expiry is system-only. */
export function availableActions(
  status: AppointmentStatus,
  startAt: Date,
  now: Date,
): ("confirm" | "reject" | "cancel" | "complete" | "no_show" | "reschedule")[] {
  const started = startAt.getTime() <= now.getTime();
  const actions: ("confirm" | "reject" | "cancel" | "complete" | "no_show" | "reschedule")[] = [];
  if (canTransition(status, "confirmed")) actions.push("confirm");
  if (canTransition(status, "rejected")) actions.push("reject");
  if (started && canTransition(status, "completed")) actions.push("complete");
  if (started && canTransition(status, "no_show")) actions.push("no_show");
  if (blocksTime(status)) actions.push("reschedule");
  if (canTransition(status, "cancelled")) actions.push("cancel");
  return actions;
}
