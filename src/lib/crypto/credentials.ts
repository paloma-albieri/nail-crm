import "server-only";
import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

/**
 * Provider credentials at rest (ADR-0008): AES-256-GCM with a 12-byte random IV.
 * Layout: version byte (1) | iv (12) | auth tag (16) | ciphertext. Stored as Postgres bytea (hex "\x…").
 * The key never leaves server code; plaintext credentials are never logged or returned to the browser.
 */
const VERSION = 1;

export type CredentialKey = { id: string; key: Buffer };

export function parseKey(base64: string, id: string): CredentialKey {
  const key = Buffer.from(base64, "base64");
  if (key.length !== 32) throw new Error("CREDENTIALS_ENCRYPTION_KEY must be 32 bytes (base64)");
  return { id, key };
}

export function encryptCredentials(
  value: Record<string, string>,
  k: CredentialKey,
): { ciphertext: string; keyId: string } {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", k.key, iv);
  // The key id is authenticated so a blob cannot be replayed under another key.
  cipher.setAAD(Buffer.from(k.id));
  const body = Buffer.concat([cipher.update(JSON.stringify(value), "utf8"), cipher.final()]);
  const out = Buffer.concat([Buffer.from([VERSION]), iv, cipher.getAuthTag(), body]);
  return { ciphertext: `\\x${out.toString("hex")}`, keyId: k.id };
}

export function decryptCredentials(ciphertext: string, keyId: string, keys: CredentialKey[]): Record<string, string> {
  const k = keys.find((x) => x.id === keyId);
  if (!k) throw new Error("unknown credentials key id");
  const raw = Buffer.from(ciphertext.startsWith("\\x") ? ciphertext.slice(2) : ciphertext, "hex");
  if (raw[0] !== VERSION || raw.length < 30) throw new Error("unsupported credentials blob");
  const decipher = createDecipheriv("aes-256-gcm", k.key, raw.subarray(1, 13));
  decipher.setAAD(Buffer.from(k.id));
  decipher.setAuthTag(raw.subarray(13, 29));
  const text = Buffer.concat([decipher.update(raw.subarray(29)), decipher.final()]).toString("utf8");
  return JSON.parse(text) as Record<string, string>;
}
