import "server-only";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import type { WorkspaceContext } from "@/modules/workspaces";
import { asLocalizedText, type LocalizedText } from "../domain/localized";

export type Service = {
  id: string;
  name: LocalizedText;
  description: LocalizedText;
  priceMinor: number | null;
  currency: "JPY" | "BRL";
  durationMinutes: number;
  bufferMinutes: number;
  maintenanceIntervalDays: number | null;
  requiresManualQuote: boolean;
  isActive: boolean;
  archived: boolean;
  addonIds: string[];
  version: number;
};

export type Addon = {
  id: string;
  name: LocalizedText;
  priceMinor: number;
  currency: "JPY" | "BRL";
  durationMinutes: number;
  isActive: boolean;
  archived: boolean;
  version: number;
};

const SERVICE_COLUMNS =
  "id, name, description, price_minor, currency, duration_minutes, buffer_minutes, maintenance_interval_days, requires_manual_quote, is_active, archived_at, version, position, created_at, links:service_addon_links(addon_id)";

type ServiceRow = {
  id: string;
  name: unknown;
  description: unknown;
  price_minor: number | null;
  currency: string;
  duration_minutes: number;
  buffer_minutes: number;
  maintenance_interval_days: number | null;
  requires_manual_quote: boolean;
  is_active: boolean;
  archived_at: string | null;
  version: number;
  links: { addon_id: string }[];
};

function toService(r: ServiceRow): Service {
  return {
    id: r.id,
    name: asLocalizedText(r.name),
    description: asLocalizedText(r.description),
    priceMinor: r.price_minor,
    currency: r.currency as Service["currency"],
    durationMinutes: r.duration_minutes,
    bufferMinutes: r.buffer_minutes,
    maintenanceIntervalDays: r.maintenance_interval_days,
    requiresManualQuote: r.requires_manual_quote,
    isActive: r.is_active,
    archived: r.archived_at !== null,
    addonIds: r.links.map((l) => l.addon_id),
    version: r.version,
  };
}

/** Catalog of the active workspace. RLS scopes rows to the member's workspaces; we also filter explicitly. */
export async function listServices(
  ctx: WorkspaceContext,
  opts: { includeArchived?: boolean } = {},
): Promise<Service[]> {
  const supabase = await createSupabaseServerClient();
  let query = supabase
    .from("services")
    .select(SERVICE_COLUMNS)
    .eq("workspace_id", ctx.workspace.id)
    .order("position")
    .order("created_at");
  if (!opts.includeArchived) query = query.is("archived_at", null);
  const { data, error } = await query;
  if (error) throw new Error(`failed to load services: ${error.code}`);
  return (data as unknown as ServiceRow[]).map(toService);
}

export async function getService(ctx: WorkspaceContext, id: string): Promise<Service | null> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("services")
    .select(SERVICE_COLUMNS)
    .eq("workspace_id", ctx.workspace.id)
    .eq("id", id)
    .maybeSingle();
  if (error) {
    if (error.code === "22P02") return null;
    throw new Error(`failed to load service: ${error.code}`);
  }
  return data ? toService(data as unknown as ServiceRow) : null;
}

export async function listAddons(ctx: WorkspaceContext, opts: { includeArchived?: boolean } = {}): Promise<Addon[]> {
  const supabase = await createSupabaseServerClient();
  let query = supabase
    .from("service_addons")
    .select("id, name, price_minor, currency, duration_minutes, is_active, archived_at, version")
    .eq("workspace_id", ctx.workspace.id)
    .order("position")
    .order("created_at");
  if (!opts.includeArchived) query = query.is("archived_at", null);
  const { data, error } = await query;
  if (error) throw new Error(`failed to load add-ons: ${error.code}`);
  return data.map((r) => ({
    id: r.id,
    name: asLocalizedText(r.name),
    priceMinor: r.price_minor,
    currency: r.currency as Addon["currency"],
    durationMinutes: r.duration_minutes,
    isActive: r.is_active,
    archived: r.archived_at !== null,
    version: r.version,
  }));
}
