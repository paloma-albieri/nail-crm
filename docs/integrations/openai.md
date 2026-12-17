# OpenAI — Setup (Phase 6)

1. OpenAI organisation + project for Nail CRM; separate API keys per environment; usage limits configured.
2. Review data controls (API data retention / zero-data-retention eligibility) and sign the DPA — **approval required
   before sending real client data** (new processor, international transfer; see PRIVACY.md).
3. Choose models at Phase 6 from the official model list (receptionist: tool-calling + structured outputs, good
   Japanese; classifier: small/cheap). Store ids in `OPENAI_MODEL_*`; never hard-code.
4. Budget alerts aligned with plan entitlements (tokens per workspace).
5. Fallback: provider abstraction allows adding another provider later without touching business rules.
