import { applyCnpjRecord, type CnpjRegistryRecord } from "./cnpj-registry";

/** A lookup prepares editable data; saving remains an explicit user action. */
export function applyCustomerRegistryRecord<T extends { stateRegistration: string; stateRegistrationType: string }>(
  current: T,
  record: CnpjRegistryRecord,
  context: { previous?: CnpjRegistryRecord | null; overwrite?: boolean } = {},
): T {
  const filled = applyCnpjRecord<Record<string, string>>(current as unknown as Record<string, string>, record, {
    legalName: "legalName",
    tradeName: "tradeName",
    name: (r) => r.tradeName || r.legalName,
    postalCode: "postalCode",
    address: "street",
    addressNumber: "number",
    addressComplement: "complement",
    district: "district",
    city: "city",
    state: "state",
    email: "email",
    phone: (r) => (r.phone && /^\d{2}9\d{8}$/.test(r.phone) ? r.phone : null),
    stateRegistration: (r) => r.suggestedStateRegistration ?? null,
  }, context) as unknown as T;
  // Explicitly applying the registry must update the number and its type
  // together. Otherwise the API discards the IE for EXEMPT/NON_TAXPAYER.
  if (record.suggestedStateRegistration && (context.overwrite || !current.stateRegistrationType)) {
    return { ...filled, stateRegistrationType: "NUMBER" };
  }
  // An automatic lookup must not silently change an approved fiscal status.
  if (current.stateRegistrationType === "EXEMPT" || current.stateRegistrationType === "NON_TAXPAYER") {
    return { ...filled, stateRegistration: current.stateRegistration };
  }
  return filled;
}
