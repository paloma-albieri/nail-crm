import { z } from "zod";

export const lineConnectSchema = z.object({
  channelSecret: z.string().trim().min(16, "required").max(100, "tooLong"),
  channelAccessToken: z.string().trim().min(20, "required").max(500, "tooLong"),
});
export type LineConnectInput = z.input<typeof lineConnectSchema>;

export const sendMessageSchema = z.object({
  body: z.string().trim().min(1, "required").max(4096, "tooLong"),
  idempotencyKey: z.uuid(),
});

export const simulateInboundSchema = z.object({
  text: z.string().trim().min(1, "required").max(1000, "tooLong"),
  persona: z.enum(["1", "2", "3"]).default("1"),
});
export type SimulateInboundInput = z.input<typeof simulateInboundSchema>;
