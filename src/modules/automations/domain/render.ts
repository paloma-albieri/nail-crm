/** Pure template rendering shared by the worker and the editor preview (no message catalogues imported). */
export const TEMPLATE_VARIABLES = [
  "client_name",
  "service_list",
  "date",
  "time",
  "business_name",
  "reschedule_hint",
] as const;
export type TemplateVariable = (typeof TEMPLATE_VARIABLES)[number];

const VARIABLE = /\{([a-z_]+)\}/g;

/** Unknown variables (anything in braces that is not documented). Empty array = valid. */
export function unknownVariables(body: string): string[] {
  const known = new Set<string>(TEMPLATE_VARIABLES);
  return [...body.matchAll(VARIABLE)].map((m) => m[1]!).filter((v) => !known.has(v));
}

/** Variables in order of appearance (WhatsApp template parameters follow this order). */
export function variablesInOrder(body: string): TemplateVariable[] {
  return [...body.matchAll(VARIABLE)].map((m) => m[1] as TemplateVariable);
}

/** Fills the variables. Values are plain text from our own records; nothing is interpreted. */
export function renderTemplate(body: string, values: Record<TemplateVariable, string>): string {
  return body
    .replace(VARIABLE, (whole, name: string) =>
      (TEMPLATE_VARIABLES as readonly string[]).includes(name) ? values[name as TemplateVariable] : whole,
    )
    .replace(/[ \t]+\n/g, "\n")
    .trim();
}
