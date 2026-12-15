/**
 * Commercial invoice a partir do contrato de exportação. Tudo aqui é puro
 * (sem banco): recebe os dados do contrato e o que foi digitado no embarque,
 * devolve o documento congelado que vai para o cliente e o despachante.
 */
import { ExportInputError } from "./export-input";

const KG_PER_LB = 0.45359237;
export const PACKAGE_TYPES = ["BAGS", "CARTONS", "BOXES", "PALLETS"] as const;
export type PackageType = (typeof PACKAGE_TYPES)[number];

const fail = (message: string): never => {
  throw new ExportInputError(message);
};
const round2 = (n: number) => Math.round(n * 100) / 100;

function text(value: unknown, label: string, max: number, required = false) {
  const v = typeof value === "string" ? value.trim() : value == null ? "" : String(value).trim();
  if (!v) return required ? fail(`Informe ${label}.`) : null;
  if (v.length > max) fail(`${label[0]!.toUpperCase()}${label.slice(1)} tem mais de ${max} caracteres.`);
  return v;
}
function positive(value: unknown, label: string, { max = 1_000_000, integer = false } = {}) {
  const raw = typeof value === "string" ? value.replace(/\s/g, "").replace(/\.(?=\d{3}(\D|$))/g, "").replace(",", ".") : value;
  const n = Number(raw);
  if (raw === "" || raw == null || !Number.isFinite(n) || n <= 0) return fail(`Informe ${label}.`);
  if (n > max) fail(`${label[0]!.toUpperCase()}${label.slice(1)} está alto demais.`);
  if (integer && !Number.isInteger(n)) fail(`${label[0]!.toUpperCase()}${label.slice(1)} deve ser um número inteiro.`);
  return n;
}

/** O que a pessoa digita na hora de gerar. */
export function parseInvoiceInput(input: Record<string, unknown>) {
  const packageType = String(input.packageType ?? "BAGS").toUpperCase();
  if (!(PACKAGE_TYPES as readonly string[]).includes(packageType)) fail("Tipo de embalagem inválido.");
  const netKg = positive(input.netKg, "o peso líquido");
  const grossKg = positive(input.grossKg, "o peso bruto");
  if (grossKg < netKg) fail("O peso bruto não pode ser menor que o líquido.");
  const hsCode = text(input.hsCode, "o código HS", 12, true) as string;
  if (!/^\d{4}(\.\d{2}){0,2}$/.test(hsCode)) fail("Código HS inválido (ex.: 0901.21).");
  const currency = String(input.currency ?? "").toUpperCase();
  if (!/^[A-Z]{3}$/.test(currency)) fail("Escolha a moeda da invoice.");
  const rate = input.exchangeRate == null || input.exchangeRate === "" ? null : positive(input.exchangeRate, "a cotação do dólar", { max: 100 });
  const rateDate = text(input.exchangeRateDate, "a data da cotação", 10);
  if (rateDate && !/^\d{4}-\d{2}-\d{2}$/.test(rateDate)) fail("Data da cotação inválida.");
  return {
    currency,
    exchangeRate: rate,
    exchangeRateDate: rateDate,
    packages: positive(input.packages, "o número de volumes", { max: 100_000, integer: true }),
    packageType: packageType as PackageType,
    netKg,
    grossKg,
    hsCode,
    lot: text(input.lot, "o lote", 80, true) as string,
    awb: text(input.awb, "o AWB / conhecimento", 60),
    notifyParty: text(input.notifyParty, "o notify party", 300),
    exporterAddress: text(input.exporterAddress, "o endereço do exportador", 300),
    bankDetails: text(input.bankDetails, "os dados bancários", 600),
    fdaRegistration: text(input.fdaRegistration, "o registro FDA", 40),
  };
}
export type InvoiceInput = ReturnType<typeof parseInvoiceInput>;

/** Contrato como /exports/contracts/:id/document devolve (só o que a invoice usa). */
export type InvoiceContract = {
  code: string;
  product: string;
  quantityKg: number;
  unitPrice: number | null;
  priceUnit: string;
  currency: string;
  incoterm: string | null;
  shipmentFrom: string | null;
  shipmentTo: string | null;
  updatedAt: string | Date;
  buyerName: string;
  buyerCountry: string | null;
  buyerAddress: string | null;
  buyerCity: string | null;
  buyerTaxId: string | null;
  sellerName: string;
  sellerTaxId: string | null;
  orderFreight: number | null;
  orderSubtotal?: number | null;
  orderCurrency: string | null;
  paymentTerms: string | null;
  incotermLocation: string | null;
  exportShipment: { mode?: string | null; origin?: string | null; destination?: string | null } | null;
};

/** Código HS sugerido: café torrado (0901.21) ou verde (0901.11). */
export function suggestedHsCode(product: string) {
  return /verde|green|cru\b|raw/i.test(product) ? "0901.11" : "0901.21";
}

export function contractGoods(quantityKg: number, unitPrice: number | null, priceUnit: string) {
  if (unitPrice == null) return null;
  const qty = Number(quantityKg) || 0;
  const total =
    priceUnit === "PER_LB" ? (qty / KG_PER_LB) * unitPrice : priceUnit === "PER_BAG_60KG" ? (qty / 60) * unitPrice : priceUnit === "TOTAL" ? unitPrice : qty * unitPrice;
  return round2(total);
}

/** Moedas que a invoice pode usar: a do contrato e, entre real e dólar, a outra (com cotação). */
export function invoiceCurrencies(contractCurrency: string) {
  const c = (contractCurrency || "BRL").toUpperCase();
  return c === "BRL" ? ["USD", "BRL"] : c === "USD" ? ["USD", "BRL"] : [c];
}

/** Converte entre real e dólar; a cotação é sempre "1 USD = X BRL". */
function convert(amount: number, from: string, to: string, rate: number | null) {
  if (from === to) return amount;
  if (!rate) return fail("Informe a cotação do dólar para converter a moeda.");
  if (from === "BRL" && to === "USD") return amount / rate;
  if (from === "USD" && to === "BRL") return amount * rate;
  return fail(`Não dá para converter ${from} em ${to}.`);
}

const ONES = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve", "thirteen", "fourteen", "fifteen", "sixteen", "seventeen", "eighteen", "nineteen"];
const TENS = ["", "", "twenty", "thirty", "forty", "fifty", "sixty", "seventy", "eighty", "ninety"];
function below1000(n: number): string {
  const h = Math.floor(n / 100);
  const r = n % 100;
  const tens = r < 20 ? ONES[r]! : `${TENS[Math.floor(r / 10)]}${r % 10 ? `-${ONES[r % 10]}` : ""}`;
  return [h ? `${ONES[h]} hundred` : "", r || !h ? tens : ""].filter(Boolean).join(" ");
}
/** 1755.5 → "One thousand seven hundred fifty-five and 50/100". */
export function amountInWords(value: number) {
  const whole = Math.floor(round2(value));
  const cents = Math.round((round2(value) - whole) * 100);
  const parts: string[] = [];
  const scales: Array<[number, string]> = [[1_000_000_000, "billion"], [1_000_000, "million"], [1000, "thousand"], [1, ""]];
  let rest = whole;
  for (const [size, name] of scales) {
    const chunk = Math.floor(rest / size);
    rest %= size;
    if (chunk) parts.push(`${below1000(chunk)}${name ? ` ${name}` : ""}`);
  }
  const words = parts.length ? parts.join(" ") : "zero";
  const text = `${words}${cents ? ` and ${String(cents).padStart(2, "0")}/100` : ""}`;
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** Só o que entra na invoice: mudar a situação do contrato não pede invoice nova. */
export function contractFingerprint(c: InvoiceContract) {
  return JSON.stringify([c.product, Number(c.quantityKg), c.unitPrice == null ? null : Number(c.unitPrice), c.priceUnit, c.currency, c.incoterm,
    c.shipmentFrom, c.shipmentTo, c.buyerName, c.buyerAddress, c.buyerCity, Number(c.orderFreight ?? 0), c.incotermLocation]);
}

/**
 * Monta o documento congelado. Valores do contrato são convertidos para a moeda
 * escolhida pela cotação informada; o frete do pedido ligado entra separado.
 */
export function buildInvoiceSnapshot(contract: InvoiceContract, input: InvoiceInput, meta: { code: string; issuedOn: string }) {
  const contractCurrency = (contract.currency || "BRL").toUpperCase();
  if (!invoiceCurrencies(contractCurrency).includes(input.currency)) fail(`A invoice deste contrato pode sair em ${invoiceCurrencies(contractCurrency).join(" ou ")}.`);
  const goodsInContract = contractGoods(contract.quantityKg, contract.unitPrice, contract.priceUnit);
  if (goodsInContract == null) fail("O contrato não tem preço. Edite o contrato antes de gerar a invoice.");
  const needsRate = input.currency !== contractCurrency;
  const rate = needsRate ? input.exchangeRate : null;

  // Frete do pedido: se o pedido repete os valores do contrato, vale a moeda do contrato.
  const freightRaw = Number(contract.orderFreight ?? 0) > 0 ? Number(contract.orderFreight) : 0;
  const sameNumbers = contract.orderSubtotal != null && Math.abs(Number(contract.orderSubtotal) - goodsInContract!) < 0.01;
  const freightCurrency = (sameNumbers ? contractCurrency : contract.orderCurrency || contractCurrency).toUpperCase();

  const goods = round2(convert(goodsInContract!, contractCurrency, input.currency, rate));
  const freight = freightRaw ? round2(convert(freightRaw, freightCurrency, input.currency, input.exchangeRate)) : 0;
  const total = round2(goods + freight);
  const qty = Number(contract.quantityKg) || 0;
  const unitPricePerKg = qty ? Math.round((goods / qty) * 10000) / 10000 : 0;
  const brlEquivalent = input.currency === "USD" && input.exchangeRate ? round2(total * input.exchangeRate) : null;

  return {
    code: meta.code,
    issuedOn: meta.issuedOn,
    contractCode: contract.code,
    currency: input.currency,
    exchangeRate: input.exchangeRate,
    exchangeRateDate: input.exchangeRateDate,
    contractCurrency,
    exporter: { name: contract.sellerName, taxId: contract.sellerTaxId, address: input.exporterAddress },
    consignee: { name: contract.buyerName, taxId: contract.buyerTaxId, address: contract.buyerAddress, city: contract.buyerCity, country: contract.buyerCountry },
    notifyParty: input.notifyParty,
    incoterm: contract.incoterm ? String(contract.incoterm).toUpperCase() : null,
    incotermLocation: contract.incotermLocation,
    mode: contract.exportShipment?.mode ?? null,
    origin: contract.exportShipment?.origin ?? null,
    destination: contract.exportShipment?.destination ?? null,
    shipmentFrom: contract.shipmentFrom,
    shipmentTo: contract.shipmentTo,
    paymentTerms: contract.paymentTerms,
    awb: input.awb,
    item: {
      lot: input.lot,
      product: contract.product,
      hsCode: input.hsCode,
      packages: input.packages,
      packageType: input.packageType,
      netKg: input.netKg,
      grossKg: input.grossKg,
      quantityKg: qty,
      unitPricePerKg,
    },
    goods,
    freight,
    total,
    totalInWords: amountInWords(total),
    brlEquivalent,
    bankDetails: input.bankDetails,
    fdaRegistration: input.fdaRegistration,
    source: contractFingerprint(contract),
  };
}
export type InvoiceSnapshot = ReturnType<typeof buildInvoiceSnapshot>;

/** PTAX de venda do dólar (Banco Central): procura do dia para trás, até 7 dias. */
export async function fetchPtax(today = new Date(), fetcher: typeof fetch = fetch) {
  for (let back = 0; back < 7; back += 1) {
    const day = new Date(today.getTime() - back * 86_400_000);
    const mm = String(day.getUTCMonth() + 1).padStart(2, "0");
    const dd = String(day.getUTCDate()).padStart(2, "0");
    const url = `https://olinda.bcb.gov.br/olinda/servico/PTAX/versao/v1/odata/CotacaoDolarDia(dataCotacao=@dataCotacao)?@dataCotacao='${mm}-${dd}-${day.getUTCFullYear()}'&$format=json`;
    try {
      const response = await fetcher(url, { signal: AbortSignal.timeout(5000) });
      if (!response.ok) return null;
      const body = (await response.json()) as { value?: Array<{ cotacaoVenda?: number }> };
      const value = body.value?.at(-1)?.cotacaoVenda;
      if (typeof value === "number" && value > 0) return { value, date: `${day.getUTCFullYear()}-${mm}-${dd}` };
    } catch {
      return null;
    }
  }
  return null;
}
