import "server-only";
import { getServerEnv } from "@/config/server-env";
import { decryptCredentials, encryptCredentials, parseKey, type CredentialKey } from "@/lib/crypto/credentials";

function keys(): CredentialKey[] {
  const env = getServerEnv();
  if (!env.CREDENTIALS_ENCRYPTION_KEY) return [];
  return [parseKey(env.CREDENTIALS_ENCRYPTION_KEY, env.CREDENTIALS_ENCRYPTION_KEY_ID)];
}

export function credentialsConfigured(): boolean {
  return keys().length > 0;
}

export function sealCredentials(value: Record<string, string>) {
  const [current] = keys();
  if (!current) throw new Error("CREDENTIALS_ENCRYPTION_KEY is not configured");
  return encryptCredentials(value, current);
}

export function openCredentials(ciphertext: string | null, keyId: string | null): Record<string, string> {
  if (!ciphertext || !keyId) return {};
  return decryptCredentials(ciphertext, keyId, keys());
}
