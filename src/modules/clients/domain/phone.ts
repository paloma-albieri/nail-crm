/**
 * Phone normalisation to E.164 for the two launch markets (BR-040 identities use E.164).
 * Accepts "+81 90-1234-5678", "090-1234-5678" (JP national), "(11) 91234-5678" (BR national).
 * Returns null when the input cannot be normalised; never guesses another country.
 */
export function normalizePhone(input: string, countryCode: "JP" | "BR"): string | null {
  const trimmed = input.trim();
  if (trimmed === "") return null;
  const digits = trimmed.replace(/[^\d+]/g, "");
  let e164: string;
  if (digits.startsWith("+")) {
    e164 = `+${digits.slice(1).replace(/\D/g, "")}`;
  } else if (digits.startsWith("00")) {
    e164 = `+${digits.slice(2)}`;
  } else if (countryCode === "JP") {
    // National JP numbers start with a trunk 0 that is dropped after +81.
    if (!digits.startsWith("0")) return null;
    e164 = `+81${digits.slice(1)}`;
  } else {
    // BR: optional trunk 0, then 2-digit area code + 8/9-digit number.
    const national = digits.startsWith("0") ? digits.slice(1) : digits;
    if (national.length !== 10 && national.length !== 11) return null;
    e164 = `+55${national}`;
  }
  return /^\+[1-9]\d{6,14}$/.test(e164) ? e164 : null;
}
