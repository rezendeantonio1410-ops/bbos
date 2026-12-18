import { isValidCnpj as isValidSharedCnpj, normalizeCnpj } from "@bbos/shared";
/**
 * Commercial end-customer form rules for the Signa portal. Mirrors the API
 * validation (apps/api/src/partner-end-customer-input.ts); the API remains the
 * authority. Never used for fiscal recipients.
 */
export type SignaEndCustomerForm = {
  name: string;
  taxId: string;
  postalCode: string;
  street: string;
  number: string;
  district: string;
  complement: string;
  city: string;
  state: string;
  /** Digits, ISENTO or NAO CONTRIBUINTE (needed for the NF-e in the client's name). */
  stateRegistration?: string;
  /** Where the NF-e (DANFE/XML) is sent. */
  email?: string;
  phone?: string;
};

export const emptySignaEndCustomerForm: SignaEndCustomerForm = {
  name: "", taxId: "", postalCode: "", street: "", number: "",
  district: "", complement: "", city: "", state: "", stateRegistration: "", email: "", phone: "",
};

/** CPF: 11 numbers with valid check digits. */
export function isValidCpf(value: string): boolean {
  const d = value.replace(/\D/g, "");
  if (d.length !== 11 || /^(\d)\1+$/.test(d)) return false;
  const check = (length: number) => {
    let sum = 0;
    for (let i = 0; i < length; i += 1) sum += Number(d[i]) * (length + 1 - i);
    const rest = (sum * 10) % 11;
    return rest === 10 ? 0 : rest;
  };
  return check(9) === Number(d[9]) && check(10) === Number(d[10]);
}

/** 11 numbers and no letters = CPF; anything else is read as CNPJ. */
export const looksLikeCpf = (value: string) => !/[A-Za-z]/.test(value) && value.replace(/\D/g, "").length === 11;

/** CNPJ or CPF mask while typing. */
export function formatTaxId(value: string): string {
  const d = value.replace(/\D/g, "");
  if (!/[A-Za-z]/.test(value) && d.length <= 11 && d.length > 0 && value.replace(/[^0-9A-Za-z]/g, "").length <= 11) {
    const parts = [d.slice(0, 3), d.slice(3, 6), d.slice(6, 9), d.slice(9, 11)];
    let out = parts[0] ?? "";
    if (parts[1]) out += `.${parts[1]}`;
    if (parts[2]) out += `.${parts[2]}`;
    if (parts[3]) out += `-${parts[3]}`;
    return out;
  }
  return formatCnpj(value);
}

/** What the NF-e in this client's name still needs, in plain words (mirrors the API). */
export function signaClientNfChecklist(form: SignaEndCustomerForm): Array<{ label: string; ok: boolean; optional?: boolean }> {
  const cpf = looksLikeCpf(form.taxId);
  const ie = normalizeStateRegistration(form.stateRegistration ?? "");
  return [
    { label: cpf ? "CPF válido" : "CNPJ válido", ok: cpf ? isValidCpf(form.taxId) : isValidCnpj(normalizeCnpj(form.taxId)) },
    { label: cpf ? "Nome completo" : "Razão social", ok: form.name.trim().length >= 2 },
    { label: "CEP, rua, número e bairro", ok: digits(form.postalCode).length === 8 && Boolean(form.street.trim() && form.number.trim() && form.district.trim()) },
    { label: "Cidade e UF", ok: Boolean(form.city.trim()) && brazilianStates.has(form.state.trim().toUpperCase()) },
    { label: "Inscrição estadual (número, isento ou não contribuinte)", ok: cpf || Boolean(ie) },
    { label: "E-mail para receber a NF", ok: /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test((form.email ?? "").trim()), optional: true },
  ];
}

const digits = (value: string) => value.replace(/\D/g, "");

export function isValidCnpj(value: string): boolean {
  return isValidSharedCnpj(value);
}

/** Progressive mask while typing; accepts letters of the new CNPJ format. */
export function formatCnpj(value: string): string {
  const c = normalizeCnpj(value).slice(0, 14);
  const parts = [c.slice(0, 2), c.slice(2, 5), c.slice(5, 8), c.slice(8, 12), c.slice(12, 14)];
  let out = parts[0] ?? "";
  if (parts[1]) out += `.${parts[1]}`;
  if (parts[2]) out += `.${parts[2]}`;
  if (parts[3]) out += `/${parts[3]}`;
  if (parts[4]) out += `-${parts[4]}`;
  return out;
}

const brazilianStates = new Set([
  "AC", "AL", "AP", "AM", "BA", "CE", "DF", "ES", "GO", "MA", "MT", "MS", "MG", "PA",
  "PB", "PR", "PE", "PI", "RJ", "RN", "RS", "RO", "RR", "SC", "SP", "SE", "TO",
]);

export function normalizeStateRegistration(value: string): string {
  const upper = value.trim().toUpperCase();
  if (upper === "ISENTO" || upper === "ISENTA") return "ISENTO";
  if (/^N[AÃ]O[ _-]?CONTRIBUINTE$/.test(upper)) return "NAO CONTRIBUINTE";
  return upper.replace(/[.\-\/\s]/g, "");
}

/** Returns the normalized payload or the first message to show the user. */
export function validateSignaEndCustomerForm(
  form: SignaEndCustomerForm,
): { ok: true; payload: SignaEndCustomerForm } | { ok: false; error: string } {
  const payload: SignaEndCustomerForm = {
    name: form.name.trim(),
    taxId: looksLikeCpf(form.taxId) ? digits(form.taxId) : normalizeCnpj(form.taxId),
    postalCode: digits(form.postalCode),
    street: form.street.trim(),
    number: form.number.trim(),
    district: form.district.trim(),
    complement: form.complement.trim(),
    city: form.city.trim(),
    state: form.state.trim().toUpperCase(),
    stateRegistration: normalizeStateRegistration(form.stateRegistration ?? ""),
    email: (form.email ?? "").trim().toLowerCase(),
    phone: (form.phone ?? "").trim(),
  };
  if (payload.name.length < 2) return { ok: false, error: "Informe o nome ou a razão social." };
  if (looksLikeCpf(form.taxId)) {
    if (!isValidCpf(payload.taxId)) return { ok: false, error: "CPF inválido. Confira os 11 números." };
  } else if (!isValidCnpj(payload.taxId)) return { ok: false, error: "CNPJ inválido. Confira os 14 caracteres (números e, no formato novo, letras)." };
  if (payload.postalCode.length !== 8) return { ok: false, error: "Informe um CEP com 8 dígitos." };
  if (!payload.street) return { ok: false, error: "Informe a rua." };
  if (!payload.number) return { ok: false, error: "Informe o número (use S/N se não houver)." };
  if (!payload.district) return { ok: false, error: "Informe o bairro." };
  if (!payload.city) return { ok: false, error: "Informe a cidade." };
  if (!brazilianStates.has(payload.state)) return { ok: false, error: "Informe uma UF válida." };
  if (payload.stateRegistration && payload.stateRegistration !== "ISENTO" && payload.stateRegistration !== "NAO CONTRIBUINTE" && !/^[0-9A-Z]{2,14}$/.test(payload.stateRegistration))
    return { ok: false, error: "Inscrição estadual: informe só números (até 14), ISENTO ou não contribuinte." };
  if (payload.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(payload.email)) return { ok: false, error: "Informe um e-mail válido." };
  return { ok: true, payload };
}
