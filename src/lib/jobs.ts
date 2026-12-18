import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/types/database";

/**
 * Extra background job runners executed by every messaging worker tick (cron, post-webhook, inline kicks).
 * Lets a module that depends on messaging (the AI receptionist) plug its queue into the same tick without
 * messaging importing it. Stored on globalThis so separately bundled entry points share one registry.
 */
type Db = SupabaseClient<Database>;
export type JobRunner = {
  name: string;
  /** `inline` = right after a user action (process debounced work now instead of waiting for the next tick). */
  run: (db: Db, workerId: string, opts: { inline: boolean }) => Promise<{ produced: number }>;
};

const KEY = Symbol.for("nail-crm.job-runners");
const registry = ((globalThis as Record<symbol, unknown>)[KEY] ??= new Map<string, JobRunner>()) as Map<
  string,
  JobRunner
>;

export function registerJobRunner(runner: JobRunner): void {
  registry.set(runner.name, runner);
}

/** Runs every registered runner; returns how many outbound items they produced in total. */
export async function runRegisteredJobs(db: Db, workerId: string, opts: { inline: boolean }): Promise<number> {
  let produced = 0;
  for (const runner of registry.values()) produced += (await runner.run(db, workerId, opts)).produced;
  return produced;
}
