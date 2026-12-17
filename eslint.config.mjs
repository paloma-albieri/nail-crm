import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  {
    rules: {
      // Module boundaries (docs/ARCHITECTURE.md §4): other code may only import a module's public index
      // or its shared schemas, never its application/domain/infrastructure/presentation internals.
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              group: [
                "@/modules/*/application/*",
                "@/modules/*/domain/*",
                "@/modules/*/infrastructure/*",
                "@/modules/*/presentation/*",
              ],
              message: "Import from the module's public API (@/modules/<name>) instead of its internals.",
            },
            {
              group: ["@/lib/supabase/service"],
              importNames: ["createSupabaseServiceClient"],
              message:
                "The service-role client bypasses RLS. Use it only in workers/webhooks (add an eslint-disable with justification).",
            },
          ],
        },
      ],
      "@typescript-eslint/no-explicit-any": "error",
      "@typescript-eslint/consistent-type-imports": ["error", { fixStyle: "inline-type-imports" }],
    },
  },
  {
    // Tests may reach into module internals to unit-test them.
    files: ["tests/**"],
    rules: { "no-restricted-imports": "off" },
  },
  globalIgnores([
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    "src/types/database.ts",
    "playwright-report/**",
    "test-results/**",
    "coverage/**",
  ]),
]);

export default eslintConfig;
