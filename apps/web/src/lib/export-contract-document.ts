import { seaTermExplanatoryNote, SEA_ONLY_INCOTERMS } from "./exports";

/** Dados do contrato como a API devolve em /exports/contracts/:id/document. */
export type ContractDocumentData = {
  code: string;
  product: string;
  quantityKg: number;
  unitPrice: number | null;
  priceUnit: string;
  currency: string;
  incoterm: string | null;
  shipmentFrom: string | null;
  shipmentTo: string | null;
  notes: string | null;
  createdAt: string;
  buyerName: string;
  buyerCountry: string;
  buyerAddress: string | null;
  buyerCity: string | null;
  buyerTaxId: string | null;
  buyerContact: string | null;
  buyerRepresentative: string | null;
  sellerName: string;
  sellerTaxId: string | null;
  orderFreight: number | null;
  /** Subtotal do pedido ligado: se bate com a mercadoria do contrato, os valores do pedido estão na moeda do contrato. */
  orderSubtotal?: number | null;
  orderCurrency: string | null;
  paymentTerms: string | null;
  incotermLocation: string | null;
  exportShipment: { mode?: string | null; origin?: string | null; destination?: string | null } | null;
};

export type Bilingual = { en: string; pt: string };
export type ContractRow = { label: Bilingual; value: Bilingual; total?: boolean };
export type ContractClause = { title: Bilingual; body: Bilingual };

/** Foro e local de assinatura da Bispo. */
export const SELLER_CITY = { en: "Londrina, State of Paraná, Brazil", pt: "Londrina, Paraná, Brasil", short: "Londrina, PR, Brazil" };

const KG_PER_LB = 0.45359237;
const UNIT: Record<string, Bilingual> = {
  PER_KG: { en: "per kg", pt: "por kg" },
  PER_LB: { en: "per lb", pt: "por libra (lb)" },
  PER_BAG_60KG: { en: "per 60 kg bag", pt: "por saca de 60 kg" },
  TOTAL: { en: "lump sum", pt: "valor total" },
};
const MODE: Record<string, Bilingual> = {
  AIR: { en: "air", pt: "aéreo" },
  SEA: { en: "ocean", pt: "marítimo" },
  ROAD: { en: "road", pt: "rodoviário" },
};
const MONTHS_EN = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const MONTHS_PT = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];

const SMALL = new Set(["de", "da", "do", "das", "dos", "e", "of", "the"]);
/** "são josé dos campos" → "São José dos Campos". */
export function placeName(value: string | null | undefined) {
  return String(value ?? "")
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .map((word, i) => (i > 0 && SMALL.has(word.toLowerCase()) ? word.toLowerCase() : word.charAt(0).toUpperCase() + word.slice(1)))
    .join(" ");
}

function dateParts(iso: string | null | undefined) {
  const match = String(iso ?? "").match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!match) return null;
  return { y: Number(match[1]), m: Number(match[2]) - 1, d: Number(match[3]) };
}
export function longDate(iso: string | null | undefined): Bilingual {
  const p = dateParts(iso);
  if (!p) return { en: "—", pt: "—" };
  return { en: `${p.d} ${MONTHS_EN[p.m]} ${p.y}`, pt: `${p.d} de ${MONTHS_PT[p.m]} de ${p.y}` };
}
function shipmentWindow(from: string | null, to: string | null): Bilingual {
  const a = dateParts(from);
  const b = dateParts(to);
  if (!a && !b) return { en: "To be agreed", pt: "A combinar" };
  if (a && b && a.y === b.y && a.m === b.m && a.d !== b.d)
    return { en: `${a.d}–${b.d} ${MONTHS_EN[a.m]} ${a.y}`, pt: `${a.d} a ${b.d} de ${MONTHS_PT[a.m]} de ${a.y}` };
  if (a && b && (a.d !== b.d || a.m !== b.m || a.y !== b.y)) {
    const x = longDate(from);
    const y = longDate(to);
    return { en: `${x.en} – ${y.en}`, pt: `${x.pt} a ${y.pt}` };
  }
  return longDate(from ?? to);
}

export function money(value: number, currency: string): Bilingual {
  const code = currency || "BRL";
  const fmt = (locale: string) => {
    try {
      return new Intl.NumberFormat(locale, { style: "currency", currency: code, currencyDisplay: "code" }).format(value).replace(/ /g, " ");
    } catch {
      return `${code} ${value.toFixed(2)}`;
    }
  };
  return { en: fmt("en-US"), pt: fmt("pt-BR") };
}

/** Valor da mercadoria a partir do preço e da unidade do contrato. */
export function goodsTotal(quantityKg: number, unitPrice: number | null, priceUnit: string) {
  if (unitPrice == null) return null;
  const qty = Number(quantityKg) || 0;
  const total =
    priceUnit === "PER_LB" ? (qty / KG_PER_LB) * unitPrice : priceUnit === "PER_BAG_60KG" ? (qty / 60) * unitPrice : priceUnit === "TOTAL" ? unitPrice : qty * unitPrice;
  return Math.round(total * 100) / 100;
}

/** Local do Incoterm: origem para E/F, destino para C/D (Incoterms 2020). */
function namedPlace(d: ContractDocumentData, term: string) {
  if (d.incotermLocation?.trim()) return placeName(d.incotermLocation);
  const fromOrigin = /^(EXW|FCA|FAS|FOB)$/.test(term);
  return placeName(fromOrigin ? d.exportShipment?.origin : d.exportShipment?.destination);
}

function paymentTerms(raw: string | null): Bilingual {
  const text = String(raw ?? "").trim();
  if (!text || /vista|antecip|advance|cash/i.test(text))
    return { en: "100% in advance, before shipment", pt: "100% antecipado, antes do embarque" };
  return { en: text, pt: text };
}

export function buildContractDocument(d: ContractDocumentData) {
  const currency = d.currency || "BRL";
  const term = String(d.incoterm ?? "").trim().toUpperCase();
  const place = term ? namedPlace(d, term) : "";
  const mode = d.exportShipment?.mode ?? null;
  const modeName = mode ? MODE[mode] : null;
  const goods = goodsTotal(d.quantityKg, d.unitPrice, d.priceUnit);
  const freight = Number(d.orderFreight ?? 0) > 0 ? Number(d.orderFreight) : 0;
  // Pedido com a moeda marcada diferente, mas com os mesmos valores do contrato
  // (ex.: R$ 130/kg lançado como USD): vale a moeda do contrato.
  const sameNumbers = goods != null && d.orderSubtotal != null && Math.abs(Number(d.orderSubtotal) - goods) < 0.01;
  const freightCurrency = sameNumbers ? currency : d.orderCurrency || currency;
  const sameCurrency = freightCurrency === currency;
  const total = goods != null && freight && sameCurrency ? Math.round((goods + freight) * 100) / 100 : goods;
  const unit = UNIT[d.priceUnit] ?? UNIT.PER_KG!;
  const kg = new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 }).format(d.quantityKg);
  const kgPt = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 2 }).format(d.quantityKg);
  const origin = placeName(d.exportShipment?.origin);
  const destination = placeName(d.exportShipment?.destination);

  const rows: ContractRow[] = [
    { label: { en: "Product", pt: "Produto" }, value: { en: d.product, pt: d.product } },
    { label: { en: "Quantity", pt: "Quantidade" }, value: { en: `${kg} kg`, pt: `${kgPt} kg` } },
  ];
  if (d.unitPrice != null) {
    const price = money(d.unitPrice, currency);
    rows.push({ label: { en: "Unit price", pt: "Preço unitário" }, value: { en: `${price.en} ${unit.en}`, pt: `${price.pt} ${unit.pt}` } });
  }
  if (goods != null) rows.push({ label: { en: "Goods", pt: "Mercadoria" }, value: money(goods, currency) });
  if (freight) {
    const label = modeName ? { en: `${modeName.en === "ocean" ? "Ocean" : modeName.en === "air" ? "Air" : "Road"} freight and insurance`, pt: `Frete ${modeName.pt} e seguro` } : { en: "Freight and insurance", pt: "Frete e seguro" };
    rows.push({ label, value: money(freight, freightCurrency) });
  }
  if (total != null) rows.push({ label: { en: "Total payable", pt: "Total a pagar" }, value: money(total, currency), total: true });
  if (term) {
    const via = modeName ? ` · ${modeName.en} shipment · embarque ${modeName.pt}` : "";
    const incoterm = `${[term, place].filter(Boolean).join(" ")} — Incoterms® 2020${via}`;
    rows.push({ label: { en: "Incoterm", pt: "Incoterm" }, value: { en: incoterm, pt: incoterm } });
  }
  if (origin && destination) rows.push({ label: { en: "Route", pt: "Rota" }, value: { en: `${origin} → ${destination}`, pt: `${origin} → ${destination}` } });
  rows.push({ label: { en: "Shipment", pt: "Embarque" }, value: shipmentWindow(d.shipmentFrom, d.shipmentTo) });
  const pay = paymentTerms(d.paymentTerms);
  rows.push({ label: { en: "Payment", pt: "Pagamento" }, value: pay });

  const clauses: ContractClause[] = [];
  clauses.push({
    title: { en: "Object", pt: "Objeto" },
    body: {
      en: "The Seller sells and the Buyer buys the coffee described above, in the quantity, price and conditions set out in this contract.",
      pt: "O Vendedor vende e o Comprador compra o café descrito acima, na quantidade, preço e condições deste contrato.",
    },
  });

  if (total != null) {
    const t = money(total, currency);
    const g = goods != null ? money(goods, currency) : null;
    const f = freight ? money(freight, freightCurrency) : null;
    const split = g && f
      ? { en: ` comprises the goods (${g.en}) and the freight and insurance (${f.en}), shown as separate lines on the commercial invoice, and`, pt: ` é composto pela mercadoria (${g.pt}) e pelo frete e seguro (${f.pt}), em linhas separadas na fatura comercial, e` }
      : { en: "", pt: "" };
    clauses.push({
      title: { en: "Price and payment", pt: "Preço e pagamento" },
      body: {
        en: `The total amount of ${t.en}${split.en} shall be paid by bank transfer to the Seller's account: ${pay.en.charAt(0).toLowerCase()}${pay.en.slice(1)}. Bank charges on the Buyer's side are borne by the Buyer.`,
        pt: `O valor total de ${t.pt}${split.pt} será pago por transferência bancária para a conta do Vendedor: ${pay.pt.charAt(0).toLowerCase()}${pay.pt.slice(1)}. Tarifas bancárias do lado do Comprador ficam a cargo do Comprador.`,
      },
    });
  }

  if (term) {
    const sellerCarries = /^(CPT|CIP|CFR|CIF|DAP|DPU|DDP)$/.test(term);
    const insured = /^(CIP|CIF)$/.test(term);
    const carriage = modeName ? { en: `${modeName.en} freight`, pt: `frete ${modeName.pt}` } : { en: "freight", pt: "frete" };
    let en = `Delivery ${term} ${place}, Incoterms® 2020.`;
    let pt = `Entrega ${term} ${place}, Incoterms® 2020.`;
    if (sellerCarries) {
      en += ` The Seller shall contract the ${carriage.en}${insured ? " and the cargo insurance" : ""} to ${place}`;
      pt += ` O Vendedor contrata o ${carriage.pt}${insured ? " e o seguro da carga" : ""} até ${place}`;
      if (freight) {
        en += "; its cost is borne by the Buyer as stated in the price clause.";
        pt += "; o custo é do Comprador, conforme a cláusula de preço.";
      } else {
        en += ", at the Seller's cost, included in the price.";
        pt += ", por conta do Vendedor, já incluído no preço.";
      }
    } else {
      en += ` The Buyer shall contract the ${carriage.en} and nominate the carrier to the Seller.`;
      pt += ` O Comprador contrata o ${carriage.pt} e indica o transportador ao Vendedor.`;
    }
    if (mode && mode !== "SEA" && SEA_ONLY_INCOTERMS.has(term)) {
      en += ` ${seaTermExplanatoryNote(mode, term, place) ?? ""}`;
      const meaning: Record<string, string> = {
        CIF: `o Vendedor contrata e paga o ${carriage.pt} e o seguro até ${place}`,
        CFR: `o Vendedor contrata e paga o ${carriage.pt} até ${place}, sem seguro`,
        FOB: `o Vendedor entrega a mercadoria ao transportador indicado pelo Comprador em ${place}`,
        FAS: `o Vendedor entrega a mercadoria ao transportador indicado pelo Comprador em ${place}`,
      };
      pt += ` Nota explicativa: embora o ${term} seja definido para transporte marítimo nas Incoterms® 2020, as partes concordam em aplicá-lo a este embarque ${modeName?.pt ?? ""}, ou seja, ${meaning[term]}; o risco passa ao Comprador na entrega ao primeiro transportador.`;
    } else if (/^(EXW|FCA|FAS|FOB|CPT|CIP|CFR|CIF)$/.test(term)) {
      en += " Risk passes to the Buyer upon handover to the first carrier in Brazil.";
      pt += " O risco passa ao Comprador na entrega ao primeiro transportador no Brasil.";
    } else {
      en += ` Risk passes to the Buyer upon delivery at ${place}.`;
      pt += ` O risco passa ao Comprador na entrega em ${place}.`;
    }
    clauses.push({ title: { en: "Delivery, freight and insurance", pt: "Entrega, frete e seguro" }, body: { en, pt } });
  }

  clauses.push(
    term === "DDP"
      ? {
          title: { en: "Import duties and customs", pt: "Tributos de importação e alfândega" },
          body: {
            en: "Export and import clearance, duties and taxes are the Seller's responsibility, as provided by DDP.",
            pt: "O desembaraço de exportação e de importação, os tributos e as taxas são responsabilidade do Vendedor, conforme o DDP.",
          },
        }
      : {
          title: { en: "Import duties and customs", pt: "Tributos de importação e alfândega" },
          body: {
            en: "Export documents and Brazilian export clearance are the Seller's responsibility. Import duties, taxes, sanitary requirements and customs clearance in the destination country are the Buyer's responsibility.",
            pt: "Os documentos e o desembaraço de exportação no Brasil são responsabilidade do Vendedor. Tributos de importação, exigências sanitárias e o desembaraço no país de destino são responsabilidade do Comprador.",
          },
        },
    {
      title: { en: "Quality", pt: "Qualidade" },
      body: {
        en: "The coffee shall match the description above and the approved sample, if any, packed in sealed bags labelled with the roast date. Any quality claim must be made in writing within 10 days of arrival, with photographs and the bag codes.",
        pt: "O café deve corresponder à descrição acima e à amostra aprovada, se houver, em embalagens lacradas com a data de torra no rótulo. Reclamações de qualidade devem ser feitas por escrito em até 10 dias da chegada, com fotos e os códigos das embalagens.",
      },
    },
    {
      title: { en: "Force majeure", pt: "Força maior" },
      body: {
        en: "Neither party is liable for delays caused by events beyond its reasonable control, such as carrier cancellations, strikes or acts of authority. The affected party shall notify the other promptly and the shipment date will be extended accordingly.",
        pt: "Nenhuma das partes responde por atrasos causados por eventos fora do seu controle razoável, como cancelamentos do transportador, greves ou atos de autoridade. A parte afetada avisará a outra prontamente e a data de embarque será prorrogada na mesma medida.",
      },
    },
    {
      title: { en: "Law and jurisdiction", pt: "Lei e foro" },
      body: {
        en: `This contract is governed by the laws of Brazil. The parties elect the courts of ${SELLER_CITY.en} to settle any dispute. In case of divergence between the versions, the Portuguese text prevails.`,
        pt: `Este contrato é regido pelas leis do Brasil. As partes elegem o foro de ${SELLER_CITY.pt} para resolver qualquer divergência. Havendo diferença entre as versões, prevalece o texto em português.`,
      },
    },
  );

  return {
    rows,
    clauses,
    notes: d.notes?.trim() || null,
    date: longDate(d.createdAt),
  };
}
