import { createHmac, timingSafeEqual } from "node:crypto";

function safeEqual(a: string, b: string): boolean {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

/** Meta (WhatsApp, Instagram): `X-Hub-Signature-256: sha256=<hex HMAC-SHA256 of the raw body with the app secret>`. */
export function verifyMetaSignature(rawBody: string, header: string | null, appSecret: string): boolean {
  if (!header?.startsWith("sha256=")) return false;
  const expected = createHmac("sha256", appSecret).update(rawBody, "utf8").digest("hex");
  return safeEqual(header.slice(7), expected);
}

/** LINE: `x-line-signature: <base64 HMAC-SHA256 of the raw body with the channel secret>`. */
export function verifyLineSignature(rawBody: string, header: string | null, channelSecret: string): boolean {
  if (!header) return false;
  const expected = createHmac("sha256", channelSecret).update(rawBody, "utf8").digest("base64");
  return safeEqual(header, expected);
}
