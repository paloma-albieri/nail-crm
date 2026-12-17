export { normalizePhone } from "./domain/phone";
export { clientSchema, type ClientInput } from "./schemas";
export { saveClient } from "./application/commands";
export { getClient, searchClients, type ClientSummary } from "./application/queries";
export { quickCreateClientAction, saveClientAction } from "./application/actions";
export { ClientForm } from "./presentation/client-form";
