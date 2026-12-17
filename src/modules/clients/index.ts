export { normalizePhone } from "./domain/phone";
export {
  CHANNELS,
  CONSENT_PURPOSES,
  clientSchema,
  consentSchema,
  identitySchema,
  type Channel,
  type ClientInput,
  type ConsentPurpose,
} from "./schemas";
export { saveClient } from "./application/commands";
export { getClient, searchClients, type ClientSummary } from "./application/queries";
export {
  addIdentity,
  canRevertMerge,
  crmErrorCode,
  dismissDuplicate,
  eraseClient,
  exportClient,
  listCurrentConsents,
  listDuplicates,
  listIdentities,
  listMergeEvents,
  mergeClients,
  recordConsent,
  removeIdentity,
  revertMerge,
  MERGE_REVERT_DAYS,
  type ClientIdentity,
  type CurrentConsent,
  type DuplicatePair,
  type MergeEvent,
} from "./application/crm";
export {
  addIdentityAction,
  dismissDuplicateAction,
  eraseClientAction,
  exportClientAction,
  mergeClientsAction,
  quickCreateClientAction,
  recordConsentAction,
  removeIdentityAction,
  revertMergeAction,
  saveClientAction,
} from "./application/actions";
export { ClientForm } from "./presentation/client-form";
export { ConsentsPanel } from "./presentation/consents-panel";
export { DuplicatesList } from "./presentation/duplicates-list";
export { IdentitiesPanel } from "./presentation/identities-panel";
export { PrivacyPanel, type MergeHistoryItem } from "./presentation/privacy-panel";
