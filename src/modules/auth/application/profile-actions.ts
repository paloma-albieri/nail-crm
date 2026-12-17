"use server";

import { ok } from "@/lib/result";
import { updateProfile } from "./profile";

/** Settings → Account. Changing the UI language moves the professional to the same page in that language. */
export async function updateProfileAction(input: unknown) {
  const result = await updateProfile(input);
  if (!result.ok) return result;
  return ok({ redirectTo: `/${result.data.uiLocale}/app/settings/account?saved=1` });
}
