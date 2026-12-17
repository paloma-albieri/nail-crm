/**
 * Fails if pt-BR and ja-JP message files do not have exactly the same keys,
 * or if any value is empty. Run in CI: `pnpm i18n:check`.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";

type Json = { [key: string]: Json | string };

function flatten(obj: Json, prefix = ""): Map<string, string> {
  const out = new Map<string, string>();
  for (const [key, value] of Object.entries(obj)) {
    const path = prefix ? `${prefix}.${key}` : key;
    if (typeof value === "string") out.set(path, value);
    else for (const [k, v] of flatten(value, path)) out.set(k, v);
  }
  return out;
}

const locales = ["pt-BR", "ja-JP"] as const;
const maps = locales.map((l) =>
  flatten(JSON.parse(readFileSync(join(process.cwd(), "messages", `${l}.json`), "utf8")) as Json),
);
const [base, ...rest] = maps;
let problems = 0;
rest.forEach((m, i) => {
  for (const key of base!.keys())
    if (!m.has(key)) {
      console.error(`missing in ${locales[i + 1]}: ${key}`);
      problems++;
    }
  for (const key of m.keys())
    if (!base!.has(key)) {
      console.error(`missing in ${locales[0]}: ${key}`);
      problems++;
    }
});
maps.forEach((m, i) => {
  for (const [key, value] of m)
    if (value.trim() === "") {
      console.error(`empty value in ${locales[i]}: ${key}`);
      problems++;
    }
});
if (problems > 0) {
  console.error(`i18n check failed with ${problems} problem(s).`);
  process.exit(1);
}
console.log(`i18n check passed: ${base!.size} keys in ${locales.length} locales.`);
