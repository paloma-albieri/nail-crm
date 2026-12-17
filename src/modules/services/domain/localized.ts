/** Localised catalog text stored as `{ "pt-BR": "...", "ja-JP": "..." }` (BR-022). */
export type LocalizedText = Partial<Record<"pt-BR" | "ja-JP", string>>;

export function toLocalizedText(pt: string | null | undefined, ja: string | null | undefined): LocalizedText {
  const out: LocalizedText = {};
  if (pt && pt.trim() !== "") out["pt-BR"] = pt.trim();
  if (ja && ja.trim() !== "") out["ja-JP"] = ja.trim();
  return out;
}

export function asLocalizedText(value: unknown): LocalizedText {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  const v = value as Record<string, unknown>;
  return toLocalizedText(
    typeof v["pt-BR"] === "string" ? v["pt-BR"] : null,
    typeof v["ja-JP"] === "string" ? v["ja-JP"] : null,
  );
}

/** Picks the viewer's locale, then the other locale, so a name is never blank. */
export function pickLocalized(value: unknown, locale: string): string {
  const text = asLocalizedText(value);
  const preferred = locale === "ja-JP" ? text["ja-JP"] : text["pt-BR"];
  return preferred ?? text["pt-BR"] ?? text["ja-JP"] ?? "";
}
