import type { PostgrestError } from "@supabase/supabase-js";
import type { ErrorCode } from "@/lib/result";

/** Maps Postgres / PostgREST error codes raised by our RPCs and constraints to stable API error codes. */
export function mapDbError(error: Pick<PostgrestError, "code" | "hint">): ErrorCode {
  switch (error.code) {
    case "42501":
      return "FORBIDDEN";
    case "23514":
    case "22023":
    case "22007":
    case "22P02":
      return "VALIDATION_FAILED";
    case "23P01":
    case "23505":
      return "CONFLICT";
    case "P0001":
      if (error.hint === "WORKSPACE_LIMIT") return "WORKSPACE_LIMIT";
      if (error.hint === "CURRENCY_LOCKED") return "CURRENCY_LOCKED";
      return "CONFLICT";
    case "P0002":
      return "NOT_FOUND";
    default:
      return "INTERNAL";
  }
}
