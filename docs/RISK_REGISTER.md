# Risk Register

Scale: Probability (L/M/H) × Impact (L/M/H). Owner: PO = Paloma (product owner), ENG = engineering.

| ID | Risk | P | I | Mitigation | Owner | Status |
|---|---|---|---|---|---|---|
| R-01 | **Meta Business Verification / Tech Provider / App Review** delays or rejection (WhatsApp + Instagram) blocks launch | H | H | Start now; legal entity + website + privacy policy ready; build LINE + sandbox first; record demo video early | PO | Open |
| R-02 | WhatsApp policy on AI providers: assistant considered "general-purpose" | M | H | Strict business scope, refusal of off-topic, handoff, documented purpose; review policy text before submission | ENG/PO | Open |
| R-03 | **Instagram cannot send proactive messages** (reminders) | H (certain) | M | Fallback to verified WA/LINE identity; ask client for alternative channel at booking; notify professional | ENG | Accepted by design |
| R-04 | WhatsApp template costs (utility/marketing) erode margins; who pays? | H | M | Decide billing model D-07; meter template sends; include allowance per plan; pass-through option | PO | Open |
| R-05 | LINE push quota of the professional's plan exhausted (free = 200/month) | M | M | Show quota; prefer reply messages; reminder consolidation; warn at 80% | ENG | Open |
| R-06 | Stripe cannot cleanly bill both BRL and JPY from one entity | M | H | Decide D-04 with accountant; provider abstraction with multi-account support | PO | Open |
| R-07 | LGPD/APPI non-compliance (processor role, health data, international transfer to OpenAI/US) | M | H | Legal review before beta; minimisation; restricted memory; DPA; disclosures | PO | Open |
| R-08 | AI hallucinating prices/slots/confirmations | M | H | Tools as only source; output guard verifying claims; eval suite; supervised as default mode | ENG | Open |
| R-09 | Prompt injection / private memory leakage | M | H | Allowlist context builder; property tests; tools derive ids from run context | ENG | Open |
| R-10 | Double booking under concurrency | L | H | Exclusion constraint + advisory lock + concurrency tests | ENG | Mitigated by design |
| R-11 | Japanese quality (keigo, tone) below customer expectations | M | H | Native reviewer for UI and AI evals; formality presets | PO | Open |
| R-12 | Scope too large for MVP (33 P0 capabilities, 3 channels) | H | H | Phase gates; ship private beta with LINE + WhatsApp first if Instagram review lags (D-09) | PO | Open |
| R-13 | Postgres-based jobs insufficient at scale | L | M | Monitor job lag; swap to managed queue behind the same worker interface | ENG | Accepted |
| R-14 | Vercel/Supabase costs grow with usage (AI tokens dominate) | M | M | Usage metering + entitlements + alerts | ENG | Open |
| R-15 | Single region latency for the other market | M | L | Async messaging tolerant; edge caching for public pages | ENG | Accepted |
| R-16 | Professionals must create/handle provider accounts (complex onboarding, esp. LINE console) | H | M | Step-by-step guides with screenshots in both languages; connection health checks | PO/ENG | Open |
| R-17 | Provider API/policy changes after implementation | M | M | Contract tests; version pinning; quarterly review | ENG | Open |
| R-18 | Proposed plan prices not viable vs. AI + template costs | M | H | Unit-economics model before pricing approval | PO | Open |
| R-19 | WhatsApp number migration: professional's existing number tied to WhatsApp Business app | M | M | Evaluate Meta "coexistence" onboarding; otherwise new number | ENG | Open |
| R-20 | Reliance on a single AI vendor | L | M | Provider abstraction; second provider evaluated in Phase 10 | ENG | Accepted |
