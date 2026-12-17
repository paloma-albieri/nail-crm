"use server";

import { fail, ok, type ActionResult } from "@/lib/result";
import { getWorkspaceContext, type WorkspaceContext } from "@/modules/workspaces";
import { slotQuerySchema } from "../schemas";
import {
  bookAppointment,
  createCalendarBlock,
  deleteCalendarBlock,
  rescheduleAppointment,
  transitionAppointment,
} from "./commands";
import { getAvailableSlots } from "./queries";

async function withContext<T>(run: (ctx: WorkspaceContext) => Promise<ActionResult<T>>): Promise<ActionResult<T>> {
  const resolved = await getWorkspaceContext();
  if (!resolved) return fail("SESSION_REQUIRED");
  if (!resolved.context) return fail("NOT_FOUND");
  return run(resolved.context);
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function bookAppointmentAction(input: unknown) {
  return withContext(async (ctx) => {
    const result = await bookAppointment(ctx, input);
    return result.ok ? ok({ redirectTo: `/app/appointments/${result.data.id}?created=1` }) : result;
  });
}

export async function transitionAppointmentAction(input: unknown) {
  return withContext((ctx) => transitionAppointment(ctx, input));
}

export async function rescheduleAppointmentAction(input: unknown) {
  return withContext(async (ctx) => {
    const result = await rescheduleAppointment(ctx, input);
    return result.ok ? ok({ redirectTo: `/app/appointments/${result.data.id}?rescheduled=1` }) : result;
  });
}

export async function createCalendarBlockAction(input: unknown) {
  return withContext(async (ctx) => {
    const result = await createCalendarBlock(ctx, input);
    return result.ok ? ok({ redirectTo: "/app/calendar/blocks?created=1" }) : result;
  });
}

export async function deleteCalendarBlockAction(blockId: string) {
  if (!UUID.test(blockId)) return fail("NOT_FOUND");
  return withContext((ctx) => deleteCalendarBlock(ctx, blockId));
}

/** Read-only slot search for the booking form. */
export async function findSlotsAction(input: unknown) {
  const parsed = slotQuerySchema.safeParse(input);
  if (!parsed.success) return fail("VALIDATION_FAILED");
  return withContext(async (ctx) => ok(await getAvailableSlots(ctx, parsed.data)));
}
