/**
 * Checkout data rules for the online store. Stricter than the server minimum
 * because incomplete addresses (no number, no phone) already caused failed
 * deliveries. Pure functions so they can be tested without a browser.
 */
const digits = (value: string) => value.replace(/\D/g, "");

/** Valid Brazilian area codes (ANATEL). */
const DDD = new Set([
  11, 12, 13, 14, 15, 16, 17, 18, 19, 21, 22, 24, 27, 28, 31, 32, 33, 34, 35, 37, 38,
  41, 42, 43, 44, 45, 46, 47, 48, 49, 51, 53, 54, 55, 61, 62, 63, 64, 65, 66, 67, 68, 69,
  71, 73, 74, 75, 77, 79, 81, 82, 83, 84, 85, 86, 87, 88, 89, 91, 92, 93, 94, 95, 96, 97, 98, 99,
]);

export type CheckoutFields = {
  name: string;
  email: string;
  phone: string;
  cpf: string;
  postalCode: string;
  street: string;
  number: string;
  complement: string;
  district: string;
  city: string;
  state: string;
};

export type CheckoutErrors = Partial<Record<keyof CheckoutFields, string>>;

export const NO_NUMBER = "S/N";

const UF = new Set([
  "AC", "AL", "AP", "AM", "BA", "CE", "DF", "ES", "GO", "MA", "MT", "MS", "MG", "PA",
  "PB", "PR", "PE", "PI", "RJ", "RN", "RS", "RO", "RR", "SC", "SP", "SE", "TO",
]);

export function validFullName(name: string) {
  const words = name.trim().split(/\s+/).filter((word) => /\p{L}{2,}/u.test(word));
  return words.length >= 2;
}

/** Mobile with valid DDD: 11 digits, third digit 9, not all repeated. */
export function validMobile(phone: string) {
  const value = digits(phone);
  if (value.length !== 11) return false;
  if (!DDD.has(Number(value.slice(0, 2)))) return false;
  if (value[2] !== "9") return false;
  return !/^(\d)\1+$/.test(value.slice(2));
}

export function validCpf(value: string) {
  const cpf = digits(value);
  if (cpf.length !== 11 || /^(\d)\1{10}$/.test(cpf)) return false;
  const check = (size: number) => {
    let sum = 0;
    for (let i = 0; i < size; i++) sum += Number(cpf[i]) * (size + 1 - i);
    const rest = (sum * 10) % 11;
    return rest === 10 ? 0 : rest;
  };
  return check(9) === Number(cpf[9]) && check(10) === Number(cpf[10]);
}

/** House number: digits with optional letter/complement ("12", "12A", "1200-B") or S/N. */
export function validHouseNumber(number: string) {
  const value = number.trim().toUpperCase();
  if (value === NO_NUMBER) return true;
  return /^\d{1,6}[A-Z]?(?:[-\s]?[A-Z0-9]{1,4})?$/.test(value);
}

/** Numbers a CEP covers, read from the Correios note ("de 1001/1002 ao fim", "até 999 - lado ímpar"). */
export type CepNumberRange = { min: number; max: number | null; parity: "odd" | "even" | null };

export function parseCepRange(note: string | null | undefined): CepNumberRange | null {
  const text = String(note ?? "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  if (!text) return null;
  const parity = /lado impar/.test(text) ? "odd" : /lado par/.test(text) ? "even" : null;
  const pair = (raw: string) => raw.split("/").map(Number).filter(Number.isFinite);
  const from = text.match(/\bde\s+(\d+(?:\/\d+)?)/);
  const to = text.match(/\b(?:a|ate)\s+(\d+(?:\/\d+)?)/);
  if (!from && !to) return parity ? { min: 0, max: null, parity } : null;
  const min = from ? Math.min(...pair(from[1]!)) : 0;
  const max = to && !/ao fim/.test(text) ? Math.max(...pair(to[1]!)) : null;
  return { min, max, parity };
}

/** Message when the house number is outside what the CEP covers; null when fine. */
export function numberOutsideCep(number: string, range: CepNumberRange | null | undefined): string | null {
  const value = Number(number.trim().match(/^\d+/)?.[0]);
  if (!range || !Number.isFinite(value) || number.trim().toUpperCase() === NO_NUMBER) return null;
  const span = range.max === null ? `a partir do ${range.min}` : range.min > 0 ? `do ${range.min} ao ${range.max}` : `até o ${range.max}`;
  const side = range.parity === "odd" ? " (lado ímpar)" : range.parity === "even" ? " (lado par)" : "";
  const outside =
    value < range.min ||
    (range.max !== null && value > range.max) ||
    (range.parity === "odd" && value % 2 === 0) ||
    (range.parity === "even" && value % 2 === 1);
  return outside ? `Este CEP vale para os números ${span}${side} desta rua. Confira o número ou o CEP.` : null;
}

/** Five-digit house numbers are rare in cities: ask the customer to confirm. */
export function unusualHouseNumber(number: string) {
  const value = Number(number.trim().match(/^\d+/)?.[0]);
  return Number.isFinite(value) && value >= 10000;
}

export function checkoutErrors(
  fields: CheckoutFields,
  context: { range?: CepNumberRange | null; numberConfirmed?: boolean } = {},
): CheckoutErrors {
  const errors: CheckoutErrors = {};
  if (!validFullName(fields.name)) errors.name = "Escreva nome e sobrenome de quem recebe.";
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(fields.email.trim())) errors.email = "Confira o e-mail.";
  if (!validMobile(fields.phone)) errors.phone = "Informe um celular com DDD, por exemplo (43) 99999-9999.";
  if (!validCpf(fields.cpf)) errors.cpf = "Confira o CPF.";
  if (digits(fields.postalCode).length !== 8) errors.postalCode = "CEP inválido.";
  if (fields.street.trim().length < 3) errors.street = "Informe a rua.";
  if (!fields.number.trim()) errors.number = "Informe o número ou marque “Sem número”.";
  else if (!validHouseNumber(fields.number)) errors.number = "Use só o número da casa (ex.: 120 ou 120A). Apartamento vai no complemento.";
  else {
    const outside = numberOutsideCep(fields.number, context.range);
    if (outside) errors.number = outside;
    else if (unusualHouseNumber(fields.number) && !context.numberConfirmed)
      errors.number = `O número ${fields.number.trim()} é incomum. Confira e marque “Confirmo o número” se estiver certo.`;
  }
  if (fields.district.trim().length < 2) errors.district = "Informe o bairro.";
  if (fields.city.trim().length < 2) errors.city = "Informe a cidade.";
  if (!UF.has(fields.state.trim().toUpperCase())) errors.state = "UF inválida.";
  return errors;
}

/** One line the customer can check before paying. */
export function deliverySummary(fields: CheckoutFields) {
  const cep = digits(fields.postalCode);
  const street = [fields.street.trim(), fields.number.trim()].filter(Boolean).join(", ");
  const line1 = [street, fields.complement.trim()].filter(Boolean).join(" – ");
  const line2 = [fields.district.trim(), `${fields.city.trim()}/${fields.state.trim().toUpperCase()}`].filter(Boolean).join(" · ");
  return { line1, line2, cep: cep.length === 8 ? `${cep.slice(0, 5)}-${cep.slice(5)}` : cep };
}

/** Free shipping applies only to the South and Southeast (CEP ranges). */
export function freeShippingRegion(postalCode: string) {
  const cep = digits(postalCode);
  if (cep.length < 5) return null;
  const prefix = Number(cep.slice(0, 5));
  const southeast = prefix >= 1000 && prefix <= 39999; // SP, RJ, ES, MG
  const south = prefix >= 80000 && prefix <= 99999; // PR, SC, RS
  return southeast || south;
}
