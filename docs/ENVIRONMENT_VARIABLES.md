# Environment Variables

Real values live only in Vercel / Supabase / GitHub secrets. `.env.example` contains names and fake values.
Config is validated at boot with Zod (`src/config/env.ts`); the app refuses to start with invalid/missing values, and
`MESSAGING_SANDBOX_ENABLED=true` or `AI_PROVIDER=sandbox` in `production` is a fatal error.

| Variable | Scope | Required in | Owner | Notes |
|---|---|---|---|---|
| NEXT_PUBLIC_APP_URL | public | all | eng | base URL for links/webhooks |
| APP_ENV | server | all | eng | development/preview/staging/production |
| DEFAULT_LOCALE | server | all | eng | pt-BR |
| NEXT_PUBLIC_SUPABASE_URL | public | all | eng | |
| NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY | public | all | eng | Supabase publishable key (`sb_publishable_…`); RLS protects data |
| SUPABASE_SECRET_KEY | **server secret** | all | eng | Supabase secret key (`sb_secret_…`), bypasses RLS; workers/webhooks only; `server-only` import guard + lint rule |
| SUPABASE_DB_URL | secret | CI/local | eng | tests & migrations |
| CREDENTIALS_ENCRYPTION_KEY / _KEY_ID | **secret** | all | eng | AES-256-GCM key for provider credentials; rotation by key id |
| CRON_SECRET, WORKER_SHARED_SECRET | secret | all | eng | HMAC for internal endpoints |
| AI_PROVIDER (`sandbox`\|`openai`), OPENAI_API_KEY, OPENAI_MODEL_RECEPTIONIST | secret/config | staging, prod | eng | with `openai`, key and model are required; model id is config only; real model not validated yet |
| AI_DATA_SCOPE (`synthetic`\|`real`) | config | all | eng | default `synthetic`: an external provider only sees playground runs and sandbox-channel conversations. `real` needs DPA + legal review + Paloma's approval |
| AI_MONTHLY_TOKEN_LIMIT | config | all | eng | per-workspace monthly token cap; above it the AI hands off |
| AI_MAX_TOOL_CALLS_PER_TURN, AI_MAX_OUTPUT_TOKENS | config | all | eng | abuse limits |
| META_APP_ID, META_APP_SECRET, META_WEBHOOK_VERIFY_TOKEN, META_GRAPH_API_VERSION | secret/config | staging, prod | ops | Meta app |
| WHATSAPP_EMBEDDED_SIGNUP_CONFIG_ID | config | staging, prod | ops | Embedded Signup |
| INSTAGRAM_APP_ID, INSTAGRAM_APP_SECRET | secret | staging, prod | ops | Instagram Login |
| LINE_WEBHOOK_BASE_PATH | config | all | eng | per-workspace secrets are in DB (encrypted) |
| MESSAGING_SANDBOX_ENABLED | config | all | eng | false in production |
| STRIPE_SECRET_KEY, STRIPE_WEBHOOK_SECRET, NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY | secret/public | staging, prod | ops | |
| RESEND_API_KEY, EMAIL_FROM | secret/config | staging, prod | ops | also configured as Supabase Auth SMTP |
| SENTRY_DSN, NEXT_PUBLIC_SENTRY_DSN | config | staging, prod | eng | empty = Sentry disabled |
| SENTRY_ORG, SENTRY_PROJECT, SENTRY_AUTH_TOKEN | build secret | CI (staging, prod) | eng | source map upload only; token never in the runtime env |
| LOG_LEVEL | config | all | eng | |

Rotation: provider secrets yearly or on incident; encryption key rotation re-encrypts `channel_connections` in a
background job using `credentials_key_id`.

Local development: copy the values printed by `pnpm db:start` / `supabase status -o env` into `.env.local` (git-ignored).
