import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import type { Database } from "@/types/database";
import type { WorkspaceContext } from "./context";

/** Read helpers accept an explicit client so server workers (service role) reuse them; default = user session. */
type Db = SupabaseClient<Database>;
type WorkspaceRef = Pick<WorkspaceContext, "workspace">;

export type BusinessSettings = {
  description: string | null;
  address: {
    line1: string | null;
    line2: string | null;
    city: string | null;
    region: string | null;
    postalCode: string | null;
  };
  minLeadMinutes: number;
  maxLeadDays: number;
  slotGranularityMinutes: number;
  pendingHoldMinutes: number;
  autoConfirm: boolean;
  cancellationNoticeHours: number;
  rescheduleNoticeHours: number;
  version: number;
};

const str = (v: unknown): string | null => (typeof v === "string" && v !== "" ? v : null);
const noticeHours = (policy: unknown): number => {
  const value = (policy as { min_notice_hours?: unknown } | null)?.min_notice_hours;
  return typeof value === "number" ? value : 24;
};

export async function getBusinessSettings(ctx: WorkspaceRef, db?: Db): Promise<BusinessSettings> {
  const supabase = db ?? (await createSupabaseServerClient());
  const { data, error } = await supabase
    .from("business_settings")
    .select("*")
    .eq("workspace_id", ctx.workspace.id)
    .single();
  if (error) throw new Error(`failed to load business settings: ${error.code}`);
  const address = (data.address ?? {}) as Record<string, unknown>;
  return {
    description: data.description,
    address: {
      line1: str(address.line1),
      line2: str(address.line2),
      city: str(address.city),
      region: str(address.region),
      postalCode: str(address.postalCode),
    },
    minLeadMinutes: data.min_lead_minutes,
    maxLeadDays: data.max_lead_days,
    slotGranularityMinutes: data.slot_granularity_minutes,
    pendingHoldMinutes: data.pending_hold_minutes,
    autoConfirm: data.auto_confirm,
    cancellationNoticeHours: noticeHours(data.cancellation_policy),
    rescheduleNoticeHours: noticeHours(data.reschedule_policy),
    version: data.version,
  };
}

export async function getAvailabilityRules(ctx: WorkspaceRef, db?: Db) {
  const supabase = db ?? (await createSupabaseServerClient());
  const { data, error } = await supabase
    .from("availability_rules")
    .select("weekday, start_time, end_time")
    .eq("workspace_id", ctx.workspace.id)
    .order("weekday")
    .order("start_time");
  if (error) throw new Error(`failed to load availability rules: ${error.code}`);
  return data;
}
