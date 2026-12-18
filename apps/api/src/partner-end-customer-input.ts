import { normalizeCnpj } from "@bbos/shared";
import { isValidCnpj, isValidCpf, validateStateRegistration } from "./supplier-verification";

// Commercial end-customer data stays isolated from fiscal Customer and billing recipients.
export type PartnerEndCustomerPatch = Partial<{
  name: string;
  taxId: string | null;
  postalCode: string | null;
  street: string | null;
  number: string | null;
  district: string | null;
  complement: string | null;
  city: string | null;
  state: string | null;
  stateRegistration: string | null;
  email: string | null;
  phone: string | null;
  notes: string | null;
}>;

export type PartnerEndCustomerInputMode = "create" | "update";

export const partnerEndCustomerFields = [
  "name", "taxId", "postalCode", "street", "number", "district", "complement", "city", "state",
  "stateRegistration", "email", "phone", "notes",
] as const;
type Field = typeof partnerEndCustomerFields[number];

/**
 * Fields that a complete commercial registration must carry. Only the
 * complement is optional. On update, a required field may be omitted (partial
 * change) but can never be cleared.
 */
export const partnerEndCustomerRequiredFields: readonly Field[] = [
  "name", "taxId", "postalCode", "street", "number", "district", "city", "state",
];

const labels: Record<Field, string> = {
  name: "Nome / Razão social", taxId: "CNPJ ou CPF", postalCode: "CEP", street: "Rua",
  number: "Número", district: "Bairro", complement: "Complemento", city: "Cidade", state: "UF",
  stateRegistration: "Inscrição estadual",
  email: "E-mail", phone: "Telefone", notes: "Observações",
};
const maxLength: Partial<Record<Field, number>> = {
  street: 180, number: 30, district: 120, complement: 120, city: 120,
  email: 254, phone: 40, notes: 1000,
};
const brazilianStates = new Set([
  "AC", "AL", "AP", "AM", "BA", "CE", "DF", "ES", "GO", "MA", "MT", "MS", "MG", "PA",
  "PB", "PR", "PE", "PI", "RJ", "RN", "RS", "RO", "RR", "SC", "SP", "SE", "TO",
]);

export function parsePartnerEndCustomerPatch(
  input: unknown,
  mode: PartnerEndCustomerInputMode = "update",
): PartnerEndCustomerPatch {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    throw new Error("Informe os campos do cliente comercial.");
  }
  const source = input as Record<string, unknown>;
  const keys = Object.keys(source);
  if (!keys.length || keys.some(key => !partnerEndCustomerFields.includes(key as Field))) {
    throw new Error("Campos não permitidos no cliente comercial.");
  }
  const values: Record<string, string | null> = {};
  for (const key of keys as Field[]) {
    const raw = source[key];
    if (typeof raw !== "string") throw new Error("Os campos do cliente devem ser textos.");
    const value = raw.trim();
    if (key === "name") {
      if (value.length < 2 || value.length > 180) throw new Error("Informe o nome do cliente (2 a 180 caracteres).");
      values.name = value;
    } else if (key === "taxId") {
      // CNPJ (also the new alphanumeric format) or CPF, so the NF-e can go to a person.
      const cpf = value.replace(/\D/g, "");
      if (value && cpf.length === 11 && !/[A-Za-z]/.test(value)) {
        if (!isValidCpf(cpf)) throw new Error("CPF inválido. Confira os 11 números.");
        values.taxId = cpf;
      } else {
        const cnpj = normalizeCnpj(value);
        if (value && !isValidCnpj(cnpj)) {
          throw new Error("CNPJ inválido. Confira os 14 caracteres (números e, no formato novo, letras).");
        }
        values.taxId = cnpj || null;
      }
    } else if (key === "postalCode") {
      const digits = value.replace(/\D/g, "");
      if (value && digits.length !== 8) throw new Error("Informe um CEP com 8 dígitos.");
      values.postalCode = digits || null;
    } else if (key === "state") {
      const state = value.toUpperCase();
      if (state && !brazilianStates.has(state)) throw new Error("Informe uma UF válida.");
      values.state = state || null;
    } else if (key === "stateRegistration") {
      // Optional and manual (public CNPJ data has no IE): digits or ISENTO.
      const normalized = value.toUpperCase();
      if (normalized === "ISENTO" || normalized === "ISENTA") values.stateRegistration = "ISENTO";
      else if (/^N[AÃ]O[ _-]?CONTRIBUINTE$/.test(normalized)) values.stateRegistration = "NAO CONTRIBUINTE";
      else {
        const digits = normalized.replace(/[.\-/\s]/g, "");
        if (digits && !/^[0-9A-Z]{2,14}$/.test(digits)) {
          throw new Error("Inscrição estadual: informe só números (até 14) ou ISENTO.");
        }
        values.stateRegistration = digits || null;
      }
    } else if (key === "email") {
      if (value && (value.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value))) {
        throw new Error("Informe um e-mail válido.");
      }
      values.email = value.toLowerCase() || null;
    } else {
      if (value.length > (maxLength[key] ?? 120)) {
        throw new Error(`${labels[key]}: texto muito longo.`);
      }
      values[key] = value || null;
    }
  }
  // IE number must fit the UF (same rule the NF-e uses) when both come together.
  const ie = values.stateRegistration;
  if (ie && ie !== "ISENTO" && ie !== "NAO CONTRIBUINTE" && values.state && !validateStateRegistration(ie, values.state)) {
    throw new Error(`Inscrição estadual inválida para ${values.state}. Confira os números.`);
  }
  for (const field of partnerEndCustomerRequiredFields) {
    const present = Object.prototype.hasOwnProperty.call(values, field);
    if ((mode === "create" && !present) || (present && values[field] == null)) {
      throw new Error(`Informe ${labels[field]} do cliente comercial.`);
    }
  }
  return values as PartnerEndCustomerPatch;
}

/**
 * A PostgreSQL unique-index race on the commercial CNPJ must be reported as
 * HTTP 409, not a generic server failure. Prisma raw SQL uses P2010 with
 * the database SQLSTATE inside meta.code; Prisma model calls may use P2002.
 */
export function isPartnerEndCustomerUniqueViolation(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const candidate = error as { code?: unknown; meta?: { code?: unknown } };
  return candidate.code === "23505"
    || candidate.code === "P2002"
    || (candidate.code === "P2010" && candidate.meta?.code === "23505");
}
