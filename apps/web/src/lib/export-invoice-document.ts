import { longDate, money, placeName, type Bilingual } from "./export-contract-document";

/** Invoice congelada como a API guarda em ExportInvoice.snapshot. */
export type InvoiceSnapshot = {
  code: string;
  issuedOn: string;
  contractCode: string;
  currency: string;
  exchangeRate: number | null;
  exchangeRateDate: string | null;
  contractCurrency: string;
  exporter: { name: string; taxId: string | null; address: string | null };
  consignee: { name: string; taxId: string | null; address: string | null; city: string | null; country: string | null };
  notifyParty: string | null;
  incoterm: string | null;
  incotermLocation: string | null;
  mode: string | null;
  origin: string | null;
  destination: string | null;
  shipmentFrom: string | null;
  shipmentTo: string | null;
  paymentTerms: string | null;
  awb: string | null;
  item: { lot: string; product: string; hsCode: string; packages: number; packageType: string; netKg: number; grossKg: number; quantityKg: number; unitPricePerKg: number };
  goods: number;
  freight: number;
  total: number;
  totalInWords: string;
  brlEquivalent: number | null;
  bankDetails: string | null;
  fdaRegistration: string | null;
};

export const PACKAGE_LABEL: Record<string, Bilingual> = {
  BAGS: { en: "bags", pt: "sacos" },
  CARTONS: { en: "cartons", pt: "caixas de papelão" },
  BOXES: { en: "boxes", pt: "caixas" },
  PALLETS: { en: "pallets", pt: "paletes" },
};
const MODE: Record<string, Bilingual> = { AIR: { en: "Air", pt: "Aéreo" }, SEA: { en: "Ocean", pt: "Marítimo" }, ROAD: { en: "Road", pt: "Rodoviário" } };
const COUNTRY: Record<string, Bilingual> = {
  US: { en: "United States", pt: "Estados Unidos" }, BR: { en: "Brazil", pt: "Brasil" }, CA: { en: "Canada", pt: "Canadá" },
  GB: { en: "United Kingdom", pt: "Reino Unido" }, DE: { en: "Germany", pt: "Alemanha" }, JP: { en: "Japan", pt: "Japão" },
  PT: { en: "Portugal", pt: "Portugal" }, IT: { en: "Italy", pt: "Itália" }, FR: { en: "France", pt: "França" }, ES: { en: "Spain", pt: "Espanha" },
};

export const num = (value: number, digits = 2) => new Intl.NumberFormat("en-US", { minimumFractionDigits: digits, maximumFractionDigits: digits }).format(value);

export function invoiceView(s: InvoiceSnapshot) {
  const country = s.consignee.country ? COUNTRY[s.consignee.country.toUpperCase()] ?? { en: s.consignee.country, pt: s.consignee.country } : null;
  const place = placeName(s.incotermLocation || (s.incoterm && /^(EXW|FCA|FAS|FOB)$/.test(s.incoterm) ? s.origin : s.destination));
  const shipment = s.shipmentFrom || s.shipmentTo ? longDate(s.shipmentFrom ?? s.shipmentTo) : { en: "To be agreed", pt: "A combinar" };
  const shipmentEnd = s.shipmentTo && s.shipmentTo !== s.shipmentFrom ? longDate(s.shipmentTo) : null;
  const pay = String(s.paymentTerms ?? "").trim();
  const payment = !pay || /vista|antecip|advance|cash/i.test(pay) ? { en: "100% before shipment", pt: "100% antes do embarque" } : { en: pay, pt: pay };
  return {
    date: longDate(s.issuedOn),
    country,
    incoterm: s.incoterm ? `${[s.incoterm, place].filter(Boolean).join(" ")} · Incoterms® 2020` : "—",
    mode: s.mode ? MODE[s.mode] ?? null : null,
    route: s.origin && s.destination ? `${placeName(s.origin)} → ${placeName(s.destination)}` : null,
    shipment: shipmentEnd ? { en: `${shipment.en} – ${shipmentEnd.en}`, pt: `${shipment.pt} a ${shipmentEnd.pt}` } : shipment,
    payment,
    packages: PACKAGE_LABEL[s.item.packageType] ?? PACKAGE_LABEL.BAGS!,
    goods: money(s.goods, s.currency),
    freight: money(s.freight, s.currency),
    total: money(s.total, s.currency),
  };
}
