import { z } from "zod";

export const accountDeletionSchema = z.object({
  confirmEmail: z.string().trim().toLowerCase().min(1, "required").max(254, "email"),
});
export type AccountDeletionInput = z.input<typeof accountDeletionSchema>;
