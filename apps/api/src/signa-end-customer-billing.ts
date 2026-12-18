import { normalizeTaxId } from "@bbos/shared";
import { assessCustomerFiscalReadiness } from "./customer-fiscal-readiness";

/**
 * Signa can have the NF-e issued straight to one of its own clients (the
 * commercial end customer it registered in the portal). The NF goes to that
 * client; the receivable stays with Signa, at Signa's price.
 */
export const SIGNA_END_CUSTOMER_RECIPIENT = "end-customer";

export type SignaEndCustomerRow = {
  name?: string | null;
  taxId?: string | null;
  postalCode?: string | null;
  street?: string | null;
  number?: string | null;
  district?: string | null;
  complement?: string | null;
  city?: string | null;
  state?: string | null;
  stateRegistration?: string | null;
  email?: string | null;
  phone?: string | null;
};

export type FiscalCustomerData = {
  name: string;
  legalName: string | null;
  taxId: string;
  postalCode: string | null;
  address: string | null;
  addressNumber: string | null;
  addressComplement: string | null;
  district: string | null;
  city: string | null;
  state: string | null;
  stateRegistration: string | null;
  stateRegistrationType: "NUMBER" | "EXEMPT" | "NON_TAXPAYER" | "NOT_DECLARED";
  email: string | null;
  phone: string | null;
};

const clean = (value: unknown) => {
  const text = String(value ?? "").trim();
  return text || null;
};

/** The Signa client as a fiscal Customer (same CNPJ/CPF, address and IE). */
export function fiscalCustomerFromEndCustomer(row: SignaEndCustomerRow): FiscalCustomerData {
  const taxId = normalizeTaxId(String(row.taxId ?? ""));
  const isCnpj = taxId.length === 14;
  const ie = clean(row.stateRegistration)?.toUpperCase() ?? null;
  const stateRegistrationType = !isCnpj || ie === "NAO CONTRIBUINTE"
    ? "NON_TAXPAYER"
    : ie === "ISENTO"
      ? "EXEMPT"
      : ie
        ? "NUMBER"
        : "NOT_DECLARED";
  const name = clean(row.name) ?? "";
  return {
    name,
    legalName: isCnpj ? name || null : null,
    taxId,
    postalCode: clean(row.postalCode)?.replace(/\D/g, "") ?? null,
    address: clean(row.street),
    addressNumber: clean(row.number),
    addressComplement: clean(row.complement),
    district: clean(row.district),
    city: clean(row.city),
    state: clean(row.state)?.toUpperCase() ?? null,
    stateRegistration: stateRegistrationType === "NUMBER" ? ie : null,
    stateRegistrationType,
    email: clean(row.email),
    phone: clean(row.phone),
  };
}

/** Each Signa client with what still blocks the NF-e in its name (empty = ready). */
export function withFiscalIssues<T extends SignaEndCustomerRow>(rows: T[]): Array<T & { fiscalIssues: string[] }> {
  return rows.map((row) => ({ ...row, fiscalIssues: endCustomerFiscalIssues(row) }));
}

/** What is missing before the NF-e can go to this Signa client (empty = ready). */
export function endCustomerFiscalIssues(row: SignaEndCustomerRow): string[] {
  const data = fiscalCustomerFromEndCustomer(row);
  const issues = assessCustomerFiscalReadiness(data).issues;
  if (data.stateRegistrationType === "NOT_DECLARED") {
    return [...issues.filter((issue) => issue !== "situação da inscrição estadual"), "inscrição estadual (número, isento ou não contribuinte)"];
  }
  return issues;
}

export function endCustomerFiscalMessage(row: SignaEndCustomerRow): string | null {
  const issues = endCustomerFiscalIssues(row);
  if (!issues.length) return null;
  return `Para a NF sair no nome de ${String(row.name ?? "").trim() || "este cliente"}, complete o cadastro dele: ${issues.join(", ")}.`;
}
