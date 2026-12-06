type EmailItem = {
  name?: string;
  sku?: string;
  quantity?: number;
  grind?: string;
  unitPriceCents?: number;
  totalCents?: number;
  weightGrams?: number;
};

export type CustomerEmailPayload = {
  title?: string;
  detail?: string;
  orderCode?: string;
  eventType?: string;
  trackingUrl?: string | null;
  paymentUrl?: string | null;
  customer?: { name?: string; phone?: string; email?: string };
  delivery?: {
    street?: string;
    number?: string;
    complement?: string;
    district?: string;
    city?: string;
    state?: string;
    postalCode?: string;
  };
  items?: EmailItem[];
  subtotalCents?: number;
  shippingCents?: number;
  totalCents?: number;
  freightResponsibility?: string;
  shippingServiceName?: string;
  carrierName?: string;
  estimatedDeliveryDays?: number;
};

export type PartnerOrderConfirmedEmailPayload = {
  partnerName?: string;
  orderCode?: string;
  orderStatus?: string;
  orderType?: string;
  customerName?: string;
  customerLegalName?: string;
  customerTradeName?: string;
  customerSegment?: string;
  customerTaxId?: string;
  customerEmail?: string;
  customerPhone?: string;
  customerAddress?: string;
  packageQuantity?: number;
  commissionMode?: "PERCENTAGE" | "PER_PACKAGE";
  commissionPercent?: number;
  commissionPerPackageCents?: number;
  commissionAmountCents?: number;
  totalCents?: number;
  subtotalCents?: number;
  discountCents?: number;
  freightCents?: number;
  orderDate?: string;
  expectedDeliveryDate?: string;
  paymentType?: string;
  paymentTerms?: string;
  freightResponsibility?: string;
  shippingServiceName?: string;
  carrierName?: string;
  customerReference?: string;
  notes?: string;
  acceptedByName?: string;
  acceptedAt?: string;
  items?: EmailItem[];
};

/** Confirmação do pedido para o distribuidor Signa: datas, itens e condições. */
export type SignaOrderConfirmedEmailPayload = PartnerOrderConfirmedEmailPayload & {
  confirmedAt?: string;
  portalUrl?: string | null;
};

function partnerItemRows(items: EmailItem[]) {
  return items
    .map((item) => {
      const quantity = Number(item.quantity || 0);
      const total = Number(
        item.totalCents ?? Number(item.unitPriceCents || 0) * quantity,
      );
      return `<tr><td style="padding:17px 0;border-top:1px solid #E0EAE9"><div style="font:700 15px/22px Arial,sans-serif;color:#0E191D">${escapeHtml(item.name || "Produto Bispo")}</div>${item.sku ? `<div style="padding-top:3px;font:10px/16px Arial,sans-serif;color:#626B69">${escapeHtml(item.sku)}</div>` : ""}<div style="padding-top:5px;font:12px/19px Arial,sans-serif;color:#626B69">${escapeHtml(quantity)} × ${escapeHtml(money(item.unitPriceCents))}</div></td><td align="right" valign="top" style="padding:21px 0 17px;border-top:1px solid #E0EAE9;font:700 14px Arial,sans-serif;color:#0E191D;white-space:nowrap">${escapeHtml(money(total))}</td></tr>`;
    })
    .join("");
}

const escapeHtml = (value: unknown) =>
  String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");

const money = (cents: unknown) =>
  new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(
    Number(cents || 0) / 100,
  );

const digits = (value: unknown) => String(value ?? "").replace(/\D/g, "");
const postalCode = (value: unknown) => {
  const normalized = digits(value);
  return normalized.length === 8
    ? `${normalized.slice(0, 5)}-${normalized.slice(5)}`
    : String(value ?? "");
};

const statusIndex: Record<string, number> = {
  ORDER_RECEIVED: 0,
  ORDER_CONFIRMED: 0,
  PAYMENT_AWAITING: 0,
  PAYMENT_CONFIRMED: 0,
  PREPARING: 1,
  INVOICE_AUTHORIZED: 2,
  SHIPMENT_CREATED: 2,
  SHIPPED: 3,
  OUT_FOR_DELIVERY: 3,
  DELIVERED: 4,
};

const sensoryNotes: Record<string, string> = {
  caramelo:
    "Caramelo e chocolate em uma xícara equilibrada — um café para transformar o cotidiano em ritual.",
  "doce de leite":
    "Açúcar mascavo, doce de leite e a lembrança de alfajor em uma experiência vibrante.",
  tangerina:
    "Uma leitura luminosa, cítrica e elegante, escolhida para trazer frescor à xícara.",
  singular:
    "Um perfil de identidade marcante, com complexidade e acabamento prolongado.",
  sublime:
    "Uma experiência épica, rara em expressão e precisa em cada camada sensorial.",
  essencial:
    "Equilíbrio e conforto para o café de todos os dias, sem abrir mão da origem.",
  intenso:
    "Estrutura, presença e uma doçura profunda para uma xícara de personalidade.",
  raros:
    "Uma seleção de disponibilidade limitada, construída para revelar o extraordinário da origem.",
};

const steps = [
  "Confirmado",
  "Em preparo",
  "NF emitida",
  "A caminho",
  "Entregue",
];

function stepCells(eventType: string) {
  const current = statusIndex[eventType] ?? 0;
  return steps
    .map((label, index) => {
      const complete = index < current;
      const active = index === current;
      const dot = complete ? "#E0EAE9" : active ? "#FFFFFF" : "#0E191D";
      const border = complete || active ? "#FFFFFF" : "#84908f";
      const color = index <= current ? "#FFFFFF" : "#9AA3A1";
      const weight = active ? "700" : "500";
      return `<td width="20%" valign="top" style="padding:0 5px 0 0;color:${color};font-family:Arial,sans-serif;font-size:11px;line-height:15px;font-weight:${weight};text-transform:uppercase;letter-spacing:.7px"><span style="display:block;width:15px;height:15px;border-radius:50%;background:${dot};border:3px solid ${border};margin:0 0 12px;box-sizing:border-box"></span>${escapeHtml(label)}</td>`;
    })
    .join("");
}

function itemRows(items: EmailItem[]) {
  return items
    .map((item) => {
      const price = Number(
        item.totalCents ??
          Number(item.unitPriceCents || 0) * Number(item.quantity || 1),
      );
      return `<tr><td style="padding:18px 0;border-top:1px solid #E0EAE9"><div style="font-family:Georgia,'Times New Roman',serif;font-size:21px;line-height:27px;color:#0E191D">${escapeHtml(item.name || "Café Bispo")}</div><div style="padding-top:5px;font-family:Arial,sans-serif;font-size:12px;line-height:19px;color:#626B69">${escapeHtml(item.quantity || 1)} × ${escapeHtml(item.grind || "Grãos")}${item.weightGrams ? ` · ${escapeHtml(item.weightGrams)} g` : ""}</div></td><td align="right" valign="top" style="padding:21px 0 18px;border-top:1px solid #E0EAE9;font-family:Arial,sans-serif;font-size:14px;color:#0E191D;white-space:nowrap">${escapeHtml(money(price))}</td></tr>`;
    })
    .join("");
}

export function renderCustomerEmail(
  payload: CustomerEmailPayload,
  assets: { logoUrl: string; sealUrl: string },
) {
  const customerFirstName =
    String(payload.customer?.name || "")
      .trim()
      .split(/\s+/)[0] || "Olá";
  const items = Array.isArray(payload.items) ? payload.items : [];
  const firstItem = String(items[0]?.name || "").toLowerCase();
  const note =
    sensoryNotes[firstItem] ||
    "Escolhido com critério, preparado com cuidado e acompanhado até chegar à sua xícara.";
  const delivery = payload.delivery || {};
  const address = [delivery.street, delivery.number, delivery.complement]
    .filter(Boolean)
    .join(", ");
  const place = [
    delivery.district,
    delivery.city && delivery.state
      ? `${delivery.city}/${delivery.state}`
      : delivery.city,
  ]
    .filter(Boolean)
    .join(" · ");
  const deliveryTitle =
    payload.freightResponsibility === "PICKUP"
      ? "Retirada na Bispo Coffees"
      : payload.freightResponsibility === "CUSTOMER_CARRIER"
        ? "Transportadora do distribuidor"
        : payload.shippingServiceName || "Entrega";
  const deliveryDetail =
    payload.freightResponsibility === "CUSTOMER_CARRIER"
      ? "Contratação, custo, seguro e risco por conta do distribuidor"
      : payload.freightResponsibility === "PICKUP"
        ? "Agendamento após liberação financeira e fiscal"
        : payload.estimatedDeliveryDays
          ? `Até ${payload.estimatedDeliveryDays} dias úteis`
          : "";
  const destinationTitle =
    payload.freightResponsibility === "PICKUP" ? "Retirada" : "Destino";
  const destinationBody =
    payload.freightResponsibility === "PICKUP"
      ? "Bispo Coffees · Londrina, Paraná"
      : `${escapeHtml(address)}<br>${escapeHtml(place)}<br>CEP ${escapeHtml(postalCode(delivery.postalCode))}`;
  const paymentAction = payload.paymentUrl
    ? `<tr><td style="padding:0 42px 18px"><a href="${escapeHtml(payload.paymentUrl)}" style="display:block;background:#087568;color:#FFFFFF;text-decoration:none;text-align:center;padding:17px 22px;font-family:Arial,sans-serif;font-size:11px;line-height:16px;letter-spacing:1.7px;text-transform:uppercase">Abrir pagamento Pix&nbsp;&nbsp;→</a></td></tr>`
    : "";
  const tracking = payload.trackingUrl
    ? `<tr><td style="padding:0 42px 42px"><a href="${escapeHtml(payload.trackingUrl)}" style="display:block;background:#0A0A0A;color:#FFFFFF;text-decoration:none;text-align:center;padding:17px 22px;font-family:Arial,sans-serif;font-size:11px;line-height:16px;letter-spacing:1.7px;text-transform:uppercase">Acompanhar meu pedido&nbsp;&nbsp;→</a></td></tr>`
    : "";
  const orderSummary = items.length
    ? `<tr><td style="padding:42px 42px 0"><div style="font-family:Arial,sans-serif;font-size:10px;line-height:14px;letter-spacing:2px;text-transform:uppercase;color:#0E191D">Sua escolha</div><table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="margin-top:18px">${itemRows(items)}<tr><td colspan="2" style="border-top:1px solid #E0EAE9"></td></tr></table></td></tr>
      <tr><td style="padding:28px 42px 0"><table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#E0EAE9;border-left:3px solid #0E191D"><tr><td style="padding:20px 22px"><div style="font-family:Arial,sans-serif;font-size:10px;line-height:14px;letter-spacing:1.7px;text-transform:uppercase;color:#0E191D">Uma leitura de José e Suzi</div><div style="padding-top:8px;font-family:Georgia,'Times New Roman',serif;font-size:15px;line-height:23px;font-style:italic;color:#0E191D">${escapeHtml(note)}</div></td></tr></table></td></tr>
      <tr><td style="padding:31px 42px 0"><table role="presentation" width="100%" cellspacing="0" cellpadding="0"><tr><td width="50%" valign="top" style="padding:0 18px 25px 0"><div style="font:10px Arial,sans-serif;letter-spacing:1.5px;text-transform:uppercase;color:#626B69">${escapeHtml(destinationTitle)}</div><div style="padding-top:8px;font:13px/21px Arial,sans-serif;color:#0E191D">${destinationBody}</div></td><td width="50%" valign="top" style="padding:0 0 25px 18px"><div style="font:10px Arial,sans-serif;letter-spacing:1.5px;text-transform:uppercase;color:#626B69">Envio</div><div style="padding-top:8px;font:13px/21px Arial,sans-serif;color:#0E191D">${escapeHtml(deliveryTitle)}${payload.carrierName ? `<br>${escapeHtml(payload.carrierName)}` : ""}${deliveryDetail ? `<br>${escapeHtml(deliveryDetail)}` : ""}</div></td></tr></table></td></tr>
      <tr><td style="padding:0 42px 31px"><table role="presentation" width="100%" cellspacing="0" cellpadding="0"><tr><td style="padding:5px 0;font:13px Arial,sans-serif;color:#626B69">Produto</td><td align="right" style="padding:5px 0;font:13px Arial,sans-serif;color:#0E191D">${escapeHtml(money(payload.subtotalCents))}</td></tr><tr><td style="padding:5px 0;font:13px Arial,sans-serif;color:#626B69">Entrega</td><td align="right" style="padding:5px 0;font:13px Arial,sans-serif;color:#0E191D">${escapeHtml(money(payload.shippingCents))}</td></tr><tr><td style="padding:17px 0 5px;border-top:1px solid #E0EAE9;font:20px Georgia,'Times New Roman',serif;color:#0E191D">Total</td><td align="right" style="padding:17px 0 5px;border-top:1px solid #E0EAE9;font:20px Georgia,'Times New Roman',serif;color:#0E191D">${escapeHtml(money(payload.totalCents))}</td></tr></table></td></tr>`
    : "";

  return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapeHtml(payload.title || "Seu pedido Bispo")}</title></head><body style="margin:0;padding:0;background:#F1EEE8;color:#0E191D"><div style="display:none;max-height:0;overflow:hidden;opacity:0">${escapeHtml(payload.detail)}&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;</div><table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#F1EEE8"><tr><td align="center" style="padding:24px 10px"><table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:620px;background:#FFFFFF">
    <tr><td colspan="3" style="height:4px;background:#0E191D;font-size:0;line-height:0">&nbsp;</td></tr>
    <tr><td colspan="3" style="padding:25px 38px;background:#FFFFFF"><table role="presentation" width="100%" cellspacing="0" cellpadding="0"><tr><td width="72" valign="middle"><img src="${escapeHtml(assets.sealUrl)}" width="62" height="62" alt="Selo Bispo True Coffee" style="display:block;border:0;border-radius:50%"></td><td valign="middle"><img src="${escapeHtml(assets.logoUrl)}" width="168" alt="Bispo True Coffee" style="display:block;border:0;width:168px;max-width:100%;height:auto"></td><td align="right" valign="middle" style="font:9px/15px Arial,sans-serif;letter-spacing:1.5px;text-transform:uppercase;color:#626B69">Escolhido<br>na origem</td></tr></table></td></tr>
    <tr><td colspan="3" style="padding:43px 42px 38px;background:#0A0A0A;color:#FFFFFF"><div style="font:10px/14px Arial,sans-serif;letter-spacing:2px;text-transform:uppercase;color:#E0EAE9">${escapeHtml(payload.title || "Seu pedido Bispo")}</div><h1 style="margin:18px 0 17px;font-family:Georgia,'Times New Roman',serif;font-size:36px;line-height:42px;font-weight:400;color:#FFFFFF">Seu café já começou<br>a jornada.</h1><div style="font:14px/23px Arial,sans-serif;color:#E0EAE9">${escapeHtml(customerFirstName)}, ${escapeHtml(payload.detail || "acompanharemos cada etapa até o café chegar a você.")}</div><table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="margin-top:27px;border-top:1px solid #3E484B"><tr><td style="padding-top:16px;font:11px/16px Arial,sans-serif;letter-spacing:.8px;text-transform:uppercase;color:#FFFFFF">${escapeHtml(payload.orderCode)}</td><td align="right" style="padding-top:16px;font:11px/16px Arial,sans-serif;color:#AEB8B6">Escolhido por José e Suzi</td></tr></table></td></tr>
    <tr><td colspan="3" style="padding:33px 42px 40px;background:#0E191D"><div style="margin-bottom:26px;font:700 12px/17px Arial,sans-serif;letter-spacing:2.2px;text-transform:uppercase;color:#FFFFFF">A jornada do seu pedido</div><table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="border-top:2px solid #84908F"><tr>${stepCells(String(payload.eventType || "ORDER_RECEIVED"))}</tr></table></td></tr>
    <tr><td colspan="3"><table role="presentation" width="100%" cellspacing="0" cellpadding="0">${orderSummary}${paymentAction}${tracking}<tr><td style="padding:0 42px 32px;text-align:center;font:11px/18px Arial,sans-serif;color:#626B69">Se precisar, responda a este e-mail.<br>Será um prazer cuidar da sua escolha.</td></tr></table></td></tr>
    <tr><td colspan="3" style="padding:25px 42px;background:#E0EAE9"><table role="presentation" width="100%" cellspacing="0" cellpadding="0"><tr><td style="font:500 13px Arial,sans-serif;letter-spacing:2px;color:#0E191D">BISPO</td><td align="right" style="font:9px/15px Arial,sans-serif;letter-spacing:.4px;text-transform:uppercase;color:#52605D">José &amp; Suzi · Bispo Coffees<br>True Coffee · Londrina, Paraná</td></tr></table></td></tr>
  </table></td></tr></table></body></html>`;
}

export function renderOperationsOrderEmail(
  payload: CustomerEmailPayload,
  assets: { logoUrl: string; sealUrl: string },
) {
  const items = Array.isArray(payload.items) ? payload.items : [];
  const customer = payload.customer || {};
  const delivery = payload.delivery || {};
  const address = [delivery.street, delivery.number, delivery.complement]
    .filter(Boolean)
    .join(", ");
  const place = [
    delivery.district,
    delivery.city && delivery.state
      ? `${delivery.city}/${delivery.state}`
      : delivery.city,
  ]
    .filter(Boolean)
    .join(" · ");
  const tracking = payload.trackingUrl
    ? `<tr><td style="padding:0 42px 38px"><a href="${escapeHtml(payload.trackingUrl)}" style="display:block;background:#0E191D;color:#FFFFFF;text-decoration:none;text-align:center;padding:17px 22px;font-family:Arial,sans-serif;font-size:11px;line-height:16px;letter-spacing:1.7px;text-transform:uppercase">Abrir pedido&nbsp;&nbsp;→</a></td></tr>`
    : "";
  const rows = items.length
    ? itemRows(items)
    : `<tr><td style="padding:18px 0;border-top:1px solid #E0EAE9;font:14px Arial,sans-serif;color:#626B69">Itens não informados</td></tr>`;

  return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Pedido pago · preparar ${escapeHtml(payload.orderCode)}</title></head><body style="margin:0;padding:0;background:#F1EEE8;color:#0E191D"><div style="display:none;max-height:0;overflow:hidden;opacity:0">Pagamento aprovado. Pedido liberado para preparo.&nbsp;&zwnj;&nbsp;&zwnj;</div><table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#F1EEE8"><tr><td align="center" style="padding:24px 10px"><table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:620px;background:#FFFFFF">
    <tr><td style="height:4px;background:#0E191D;font-size:0;line-height:0">&nbsp;</td></tr>
    <tr><td style="padding:25px 38px"><table role="presentation" width="100%" cellspacing="0" cellpadding="0"><tr><td width="72"><img src="${escapeHtml(assets.sealUrl)}" width="62" height="62" alt="Selo Bispo True Coffee" style="display:block;border:0;border-radius:50%"></td><td valign="middle"><img src="${escapeHtml(assets.logoUrl)}" width="168" alt="Bispo True Coffee" style="display:block;border:0;width:168px;max-width:100%;height:auto"></td><td align="right" valign="middle" style="font:9px/15px Arial,sans-serif;letter-spacing:1.5px;text-transform:uppercase;color:#626B69">Aviso<br>operacional</td></tr></table></td></tr>
    <tr><td style="padding:43px 42px 38px;background:#0A0A0A;color:#FFFFFF"><div style="font:10px/14px Arial,sans-serif;letter-spacing:2px;text-transform:uppercase;color:#E0EAE9">Pagamento aprovado</div><h1 style="margin:18px 0 17px;font-family:Georgia,'Times New Roman',serif;font-size:36px;line-height:42px;font-weight:400;color:#FFFFFF">Pedido liberado<br>para preparo.</h1><div style="font:14px/23px Arial,sans-serif;color:#E0EAE9">Separe, prepare e encaminhe o pedido conforme os dados abaixo.</div><div style="margin-top:25px;padding-top:16px;border-top:1px solid #3E484B;font:700 12px/17px Arial,sans-serif;letter-spacing:1px;text-transform:uppercase;color:#FFFFFF">${escapeHtml(payload.orderCode)}</div></td></tr>
    <tr><td style="padding:38px 42px 0"><div style="font:10px/14px Arial,sans-serif;letter-spacing:2px;text-transform:uppercase;color:#0E191D">Preparar</div><table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="margin-top:18px">${rows}<tr><td colspan="2" style="border-top:1px solid #E0EAE9"></td></tr></table></td></tr>
    <tr><td style="padding:30px 42px 24px"><table role="presentation" width="100%" cellspacing="0" cellpadding="0"><tr><td width="50%" valign="top" style="padding-right:18px"><div style="font:10px Arial,sans-serif;letter-spacing:1.5px;text-transform:uppercase;color:#626B69">Cliente</div><div style="padding-top:8px;font:13px/21px Arial,sans-serif;color:#0E191D">${escapeHtml(customer.name || "Não informado")}<br>${escapeHtml(customer.phone || "")}${customer.email ? `<br>${escapeHtml(customer.email)}` : ""}</div></td><td width="50%" valign="top" style="padding-left:18px"><div style="font:10px Arial,sans-serif;letter-spacing:1.5px;text-transform:uppercase;color:#626B69">Entrega</div><div style="padding-top:8px;font:13px/21px Arial,sans-serif;color:#0E191D">${escapeHtml(address)}<br>${escapeHtml(place)}${delivery.postalCode ? `<br>CEP ${escapeHtml(postalCode(delivery.postalCode))}` : ""}</div></td></tr></table></td></tr>
    <tr><td style="padding:0 42px 31px"><table role="presentation" width="100%" cellspacing="0" cellpadding="0"><tr><td style="padding:17px 0 5px;border-top:1px solid #E0EAE9;font:20px Georgia,'Times New Roman',serif;color:#0E191D">Total pago</td><td align="right" style="padding:17px 0 5px;border-top:1px solid #E0EAE9;font:20px Georgia,'Times New Roman',serif;color:#0E191D">${escapeHtml(money(payload.totalCents))}</td></tr></table></td></tr>
    ${tracking}
    <tr><td style="padding:25px 42px;background:#E0EAE9"><table role="presentation" width="100%" cellspacing="0" cellpadding="0"><tr><td style="font:500 13px Arial,sans-serif;letter-spacing:2px;color:#0E191D">BISPO</td><td align="right" style="font:9px/15px Arial,sans-serif;letter-spacing:.4px;text-transform:uppercase;color:#52605D">Equipe Bispo Coffees<br>True Coffee · Londrina, Paraná</td></tr></table></td></tr>
  </table></td></tr></table></body></html>`;
}

export function renderCustomerAccessEmail(
  payload: { code: string; expiresInMinutes: number },
  assets: { logoUrl: string; sealUrl: string },
) {
  return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Seu código de acesso · Bispo Coffees</title></head><body style="margin:0;padding:0;background:#F1EEE8;color:#0E191D"><div style="display:none;max-height:0;overflow:hidden;opacity:0">Seu acesso seguro à Minha Bispo.&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;</div><table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#F1EEE8"><tr><td align="center" style="padding:24px 10px"><table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:620px;background:#FFFFFF">
    <tr><td style="height:4px;background:#0E191D;font-size:0;line-height:0">&nbsp;</td></tr>
    <tr><td style="padding:25px 38px"><table role="presentation" width="100%" cellspacing="0" cellpadding="0"><tr><td width="72" valign="middle"><img src="${escapeHtml(assets.sealUrl)}" width="62" height="62" alt="Selo Bispo True Coffee" style="display:block;border:0;border-radius:50%"></td><td valign="middle"><img src="${escapeHtml(assets.logoUrl)}" width="168" alt="Bispo True Coffee" style="display:block;border:0;width:168px;max-width:100%;height:auto"></td><td align="right" valign="middle" style="font:9px/15px Arial,sans-serif;letter-spacing:1.5px;text-transform:uppercase;color:#626B69">Minha<br>Bispo</td></tr></table></td></tr>
    <tr><td style="padding:43px 42px 38px;background:#0A0A0A;color:#FFFFFF"><div style="font:10px/14px Arial,sans-serif;letter-spacing:2px;text-transform:uppercase;color:#E0EAE9">Acesso protegido</div><h1 style="margin:18px 0 17px;font-family:Georgia,'Times New Roman',serif;font-size:36px;line-height:42px;font-weight:400;color:#FFFFFF">Sua relação com o café<br>continua aqui.</h1><div style="font:14px/23px Arial,sans-serif;color:#E0EAE9">Use o código abaixo para entrar na sua área do cliente.</div></td></tr>
    <tr><td style="padding:42px"><div style="font:10px/14px Arial,sans-serif;letter-spacing:2px;text-transform:uppercase;color:#626B69">Seu código de acesso</div><div style="margin:18px 0 22px;padding:24px 18px;background:#0E191D;color:#FFFFFF;text-align:center;font:500 34px/42px Arial,sans-serif;letter-spacing:10px">${escapeHtml(payload.code)}</div><div style="font:13px/21px Arial,sans-serif;color:#626B69">Este código vale por ${escapeHtml(payload.expiresInMinutes)} minutos e só pode ser usado uma vez. Se você não solicitou o acesso, ignore esta mensagem.</div></td></tr>
    <tr><td style="padding:0 42px 32px;text-align:center;font:11px/18px Arial,sans-serif;color:#626B69">Nunca compartilhe este código.<br>Se precisar, responda a este e-mail.</td></tr>
    <tr><td style="padding:25px 42px;background:#E0EAE9"><table role="presentation" width="100%" cellspacing="0" cellpadding="0"><tr><td style="font:500 13px Arial,sans-serif;letter-spacing:2px;color:#0E191D">BISPO</td><td align="right" style="font:9px/15px Arial,sans-serif;letter-spacing:.4px;text-transform:uppercase;color:#52605D">José &amp; Suzi · Bispo Coffees<br>True Coffee · Londrina, Paraná</td></tr></table></td></tr>
  </table></td></tr></table></body></html>`;
}

export function renderPartnerOrderConfirmedEmail(
  payload: PartnerOrderConfirmedEmailPayload,
  assets: { logoUrl: string; sealUrl: string },
) {
  const items = Array.isArray(payload.items) ? payload.items : [];
  const rows = items.length
    ? partnerItemRows(items)
    : `<tr><td style="padding:18px 0;border-top:1px solid #E0EAE9;font:14px Arial,sans-serif;color:#626B69">Itens não informados</td></tr>`;
  const partnerName = String(payload.partnerName || "Parceiro").trim();
  const packageQuantity = Number(payload.packageQuantity || 0);
  const commissionRule =
    payload.commissionMode === "PER_PACKAGE"
      ? `${packageQuantity} pacote${packageQuantity === 1 ? "" : "s"} × ${money(payload.commissionPerPackageCents)} por pacote`
      : `${Number(payload.commissionPercent || 0).toLocaleString("pt-BR", {
          maximumFractionDigits: 4,
        })}% sobre os produtos`;
  const orderDate = payload.orderDate
    ? new Intl.DateTimeFormat("pt-BR", {
        timeZone: "America/Sao_Paulo",
      }).format(new Date(payload.orderDate))
    : "—";
  const payment =
    payload.paymentTerms || payload.paymentType || "Não informado";
  const freight =
    payload.freightResponsibility === "PICKUP"
      ? "Retirada na Bispo Coffees"
      : payload.freightResponsibility === "CUSTOMER_CARRIER"
        ? payload.carrierName
          ? `Transportadora do cliente · ${payload.carrierName}`
          : "Transportadora por conta do cliente"
        : payload.shippingServiceName || payload.carrierName || "Entrega Bispo";

  return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Confirmação do pedido ${escapeHtml(payload.orderCode)}</title></head><body style="margin:0;padding:0;background:#F1EEE8;color:#0E191D"><div style="display:none;max-height:0;overflow:hidden;opacity:0">Confirmação do pedido e da comissão comercial registrada.&nbsp;&zwnj;&nbsp;&zwnj;</div><table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#F1EEE8"><tr><td align="center" style="padding:24px 10px"><table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:620px;background:#FFFFFF">
    <tr><td style="height:4px;background:#0E191D;font-size:0;line-height:0">&nbsp;</td></tr>
    <tr><td style="padding:25px 38px"><table role="presentation" width="100%" cellspacing="0" cellpadding="0"><tr><td width="72"><img src="${escapeHtml(assets.sealUrl)}" width="62" height="62" alt="Selo Bispo True Coffee" style="display:block;border:0;border-radius:50%"></td><td valign="middle"><img src="${escapeHtml(assets.logoUrl)}" width="168" alt="Bispo True Coffee" style="display:block;border:0;width:168px;max-width:100%;height:auto"></td><td align="right" valign="middle" style="font:9px/15px Arial,sans-serif;letter-spacing:1.5px;text-transform:uppercase;color:#626B69">Aviso ao<br>parceiro</td></tr></table></td></tr>
    <tr><td style="padding:43px 42px 38px;background:#0A0A0A;color:#FFFFFF"><div style="font:10px/14px Arial,sans-serif;letter-spacing:2px;text-transform:uppercase;color:#E0EAE9">Confirmação comercial</div><h1 style="margin:18px 0 17px;font-family:Georgia,'Times New Roman',serif;font-size:36px;line-height:42px;font-weight:400;color:#FFFFFF">Pedido confirmado<br>com sucesso.</h1><div style="font:14px/23px Arial,sans-serif;color:#E0EAE9">Prezado(a) ${escapeHtml(partnerName)}, informamos que o pedido abaixo foi confirmado. Apresentamos, para sua conferência, os dados da operação e da comissão registrada.</div><div style="margin-top:25px;padding-top:16px;border-top:1px solid #3E484B;font:700 12px/17px Arial,sans-serif;letter-spacing:1px;text-transform:uppercase;color:#FFFFFF">${escapeHtml(payload.orderCode)}</div></td></tr>
    <tr><td style="padding:38px 42px 0"><table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#E7F3EF"><tr><td width="60%" valign="top" style="padding:20px 22px"><div style="font:10px Arial,sans-serif;letter-spacing:1.5px;text-transform:uppercase;color:#087568">Cliente</div><div style="padding-top:8px;font:16px/22px Arial,sans-serif;color:#0E191D;font-weight:700">${escapeHtml(payload.customerName || "Não informado")}</div></td><td width="20%" valign="top" style="padding:20px 10px"><div style="font:10px Arial,sans-serif;letter-spacing:1.5px;text-transform:uppercase;color:#087568">Data</div><div style="padding-top:8px;font:14px/22px Arial,sans-serif;color:#0E191D">${escapeHtml(orderDate)}</div></td><td width="20%" valign="top" align="right" style="padding:20px 22px 20px 10px"><div style="font:10px Arial,sans-serif;letter-spacing:1.5px;text-transform:uppercase;color:#087568">Pacotes</div><div style="padding-top:8px;font:16px/22px Arial,sans-serif;color:#0E191D;font-weight:700">${escapeHtml(packageQuantity)}</div></td></tr></table></td></tr>
    <tr><td style="padding:27px 42px 0"><table role="presentation" width="100%" cellspacing="0" cellpadding="0"><tr><td width="50%" valign="top" style="padding-right:18px"><div style="font:10px Arial,sans-serif;letter-spacing:1.5px;text-transform:uppercase;color:#626B69">Pagamento</div><div style="padding-top:7px;font:13px/20px Arial,sans-serif;color:#0E191D">${escapeHtml(payment)}</div></td><td width="50%" valign="top" style="padding-left:18px"><div style="font:10px Arial,sans-serif;letter-spacing:1.5px;text-transform:uppercase;color:#626B69">Entrega</div><div style="padding-top:7px;font:13px/20px Arial,sans-serif;color:#0E191D">${escapeHtml(freight)}</div></td></tr></table></td></tr>
    <tr><td style="padding:30px 42px 0"><div style="font:10px/14px Arial,sans-serif;letter-spacing:2px;text-transform:uppercase;color:#0E191D">Cópia do pedido do cliente</div><table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="margin-top:18px">${rows}<tr><td colspan="2" style="border-top:1px solid #E0EAE9"></td></tr></table></td></tr>
    <tr><td style="padding:27px 42px 0"><table role="presentation" width="100%" cellspacing="0" cellpadding="0"><tr><td style="padding:5px 0;font:13px Arial,sans-serif;color:#626B69">Subtotal</td><td align="right" style="padding:5px 0;font:13px Arial,sans-serif;color:#0E191D">${escapeHtml(money(payload.subtotalCents))}</td></tr><tr><td style="padding:5px 0;font:13px Arial,sans-serif;color:#626B69">Desconto</td><td align="right" style="padding:5px 0;font:13px Arial,sans-serif;color:#0E191D">- ${escapeHtml(money(payload.discountCents))}</td></tr><tr><td style="padding:5px 0;font:13px Arial,sans-serif;color:#626B69">Frete</td><td align="right" style="padding:5px 0;font:13px Arial,sans-serif;color:#0E191D">${escapeHtml(money(payload.freightCents))}</td></tr><tr><td style="padding:17px 0 5px;border-top:1px solid #E0EAE9;font:20px Georgia,'Times New Roman',serif;color:#0E191D">Total do pedido</td><td align="right" style="padding:17px 0 5px;border-top:1px solid #E0EAE9;font:20px Georgia,'Times New Roman',serif;color:#0E191D">${escapeHtml(money(payload.totalCents))}</td></tr></table></td></tr>
    <tr><td style="padding:28px 42px 0"><table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#0E191D"><tr><td style="padding:24px 25px;color:#FFFFFF"><div style="font:10px Arial,sans-serif;letter-spacing:1.7px;text-transform:uppercase;color:#BFD8D2">Comissão referente a este pedido</div><div style="padding-top:10px;font:14px/22px Arial,sans-serif;color:#FFFFFF">${escapeHtml(commissionRule)}</div></td><td align="right" valign="middle" style="padding:24px 25px;font:27px Georgia,'Times New Roman',serif;color:#FFFFFF;white-space:nowrap">${escapeHtml(money(payload.commissionAmountCents))}</td></tr></table></td></tr>
    <tr><td style="padding:22px 42px 38px"><table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="border:1px solid #D8DFDC"><tr><td width="44" valign="middle" style="padding:17px 0 17px 18px;font:22px Arial,sans-serif;color:#087568">↧</td><td style="padding:17px 18px"><div style="font:700 12px/18px Arial,sans-serif;color:#0E191D">Pedido-${escapeHtml(payload.orderCode)}.pdf</div><div style="padding-top:3px;font:11px/17px Arial,sans-serif;color:#626B69">A cópia completa do pedido do cliente está anexada a este e-mail.</div></td></tr></table><div style="padding-top:18px;font:12px/19px Arial,sans-serif;color:#626B69">O pagamento da comissão seguirá o fluxo financeiro da Bispo Coffees, conforme as condições comerciais acordadas. Em caso de dúvida ou divergência, responda a esta mensagem.</div></td></tr>
    <tr><td style="padding:25px 42px;background:#E0EAE9"><table role="presentation" width="100%" cellspacing="0" cellpadding="0"><tr><td style="font:500 13px Arial,sans-serif;letter-spacing:2px;color:#0E191D">BISPO</td><td align="right" style="font:9px/15px Arial,sans-serif;letter-spacing:.4px;text-transform:uppercase;color:#52605D">Atenciosamente,<br>Equipe Comercial · Bispo Coffees<br>True Coffee · Londrina, Paraná</td></tr></table></td></tr>
  </table></td></tr></table></body></html>`;
}

const brDate = (value: unknown, withWeekday = false) => {
  if (!value) return "—";
  const date = new Date(String(value));
  if (Number.isNaN(date.getTime())) return "—";
  // Datas sem horário (previsão) ficam no dia gravado; com horário, no fuso de Brasília.
  const dateOnly = /T00:00:00(\.000)?Z$/.test(date.toISOString());
  return new Intl.DateTimeFormat("pt-BR", { timeZone: dateOnly ? "UTC" : "America/Sao_Paulo", day: "2-digit", month: "2-digit", year: "numeric", ...(withWeekday ? { weekday: "long" } : {}) }).format(date);
};

export function renderSignaOrderConfirmedEmail(
  payload: SignaOrderConfirmedEmailPayload,
  assets: { logoUrl: string; sealUrl: string },
) {
  const items = Array.isArray(payload.items) ? payload.items : [];
  const rows = items.length
    ? partnerItemRows(items)
    : `<tr><td style="padding:18px 0;border-top:1px solid #E0EAE9;font:14px Arial,sans-serif;color:#626B69">Itens não informados</td></tr>`;
  const packages = items.reduce((total, item) => total + Number(item.quantity || 0), 0);
  const pickup = payload.freightResponsibility === "PICKUP";
  const expectedLabel = pickup ? "Retirada prevista" : "Expedição prevista";
  const freight = pickup
    ? "Retirada na Bispo Coffees · Londrina/PR"
    : payload.freightResponsibility === "CUSTOMER_CARRIER"
      ? payload.carrierName ? `Transportadora da Signa · ${payload.carrierName}` : "Transportadora por conta da Signa"
      : payload.shippingServiceName || payload.carrierName || "Entrega Bispo";
  const payment = payload.paymentTerms || payload.paymentType || "Conforme condição comercial";
  const dateCell = (label: string, value: string, strong = false) =>
    `<td width="33%" valign="top" style="padding:18px 14px 18px 0"><div style="font:10px Arial,sans-serif;letter-spacing:1.5px;text-transform:uppercase;color:#087568">${escapeHtml(label)}</div><div style="padding-top:8px;font:${strong ? "700 17px/23px" : "15px/23px"} Arial,sans-serif;color:#0E191D">${escapeHtml(value)}</div></td>`;
  const step = (label: string, done: boolean) =>
    `<td width="20%" valign="top" style="padding:0 5px 0 0;font:11px/15px Arial,sans-serif;letter-spacing:.6px;text-transform:uppercase;color:${done ? "#FFFFFF" : "#9AA3A1"};font-weight:${done ? 700 : 500}"><span style="display:block;width:13px;height:13px;border-radius:50%;background:${done ? "#E0EAE9" : "#0E191D"};border:3px solid ${done ? "#FFFFFF" : "#84908f"};margin:0 0 10px;box-sizing:border-box"></span>${escapeHtml(label)}</td>`;
  const portal = payload.portalUrl
    ? `<tr><td style="padding:0 42px 30px"><a href="${escapeHtml(payload.portalUrl)}" style="display:block;background:#0A0A0A;color:#FFFFFF;text-decoration:none;text-align:center;padding:17px 22px;font:11px/16px Arial,sans-serif;letter-spacing:1.7px;text-transform:uppercase">Acompanhar no portal&nbsp;&nbsp;→</a></td></tr>`
    : "";
  return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Pedido ${escapeHtml(payload.orderCode)} confirmado</title></head><body style="margin:0;padding:0;background:#F1EEE8;color:#0E191D"><div style="display:none;max-height:0;overflow:hidden;opacity:0">${escapeHtml(expectedLabel)}: ${escapeHtml(brDate(payload.expectedDeliveryDate))}. Itens, datas e condições do pedido.&nbsp;&zwnj;&nbsp;&zwnj;</div><table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#F1EEE8"><tr><td align="center" style="padding:24px 10px"><table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:620px;background:#FFFFFF">
    <tr><td style="height:4px;background:#0E191D;font-size:0;line-height:0">&nbsp;</td></tr>
    <tr><td style="padding:25px 38px"><table role="presentation" width="100%" cellspacing="0" cellpadding="0"><tr><td width="72"><img src="${escapeHtml(assets.sealUrl)}" width="62" height="62" alt="Selo Bispo True Coffee" style="display:block;border:0;border-radius:50%"></td><td valign="middle"><img src="${escapeHtml(assets.logoUrl)}" width="168" alt="Bispo True Coffee" style="display:block;border:0;width:168px;max-width:100%;height:auto"></td><td align="right" valign="middle" style="font:9px/15px Arial,sans-serif;letter-spacing:1.5px;text-transform:uppercase;color:#626B69">Confirmação<br>de pedido</td></tr></table></td></tr>
    <tr><td style="padding:40px 42px 34px;background:#0A0A0A;color:#FFFFFF"><div style="font:10px/14px Arial,sans-serif;letter-spacing:2px;text-transform:uppercase;color:#E0EAE9">Pedido ${escapeHtml(payload.orderCode)}</div><h1 style="margin:16px 0 15px;font-family:Georgia,'Times New Roman',serif;font-size:34px;line-height:40px;font-weight:400;color:#FFFFFF">Pedido confirmado.</h1><div style="font:14px/23px Arial,sans-serif;color:#E0EAE9">Prezados(as) da ${escapeHtml(payload.partnerName || "Signa Coffee")}, confirmamos o pedido abaixo. O café entra agora na nossa programação de torra e embalagem.</div></td></tr>
    <tr><td style="padding:28px 42px 30px;background:#0E191D"><table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="border-top:2px solid #84908F"><tr>${step("Confirmado", true)}${step("Em produção", false)}${step("Embalado", false)}${step("NF emitida", false)}${step(pickup ? "Retirado" : "Enviado", false)}</tr></table></td></tr>
    <tr><td style="padding:30px 42px 0"><table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#E7F3EF"><tr><td style="padding:0 0 0 22px"><table role="presentation" width="100%" cellspacing="0" cellpadding="0"><tr>${dateCell("Pedido feito em", brDate(payload.orderDate))}${dateCell("Confirmado em", brDate(payload.confirmedAt))}${dateCell(expectedLabel, brDate(payload.expectedDeliveryDate), true)}</tr></table></td></tr></table></td></tr>
    <tr><td style="padding:24px 42px 0"><table role="presentation" width="100%" cellspacing="0" cellpadding="0"><tr><td width="50%" valign="top" style="padding-right:18px"><div style="font:10px Arial,sans-serif;letter-spacing:1.5px;text-transform:uppercase;color:#626B69">Retirada / entrega</div><div style="padding-top:7px;font:13px/20px Arial,sans-serif;color:#0E191D">${escapeHtml(freight)}</div></td><td width="50%" valign="top" style="padding-left:18px"><div style="font:10px Arial,sans-serif;letter-spacing:1.5px;text-transform:uppercase;color:#626B69">Pagamento</div><div style="padding-top:7px;font:13px/20px Arial,sans-serif;color:#0E191D">${escapeHtml(payment)}</div></td></tr>${payload.customerReference ? `<tr><td colspan="2" style="padding-top:16px"><div style="font:10px Arial,sans-serif;letter-spacing:1.5px;text-transform:uppercase;color:#626B69">Sua referência</div><div style="padding-top:7px;font:13px/20px Arial,sans-serif;color:#0E191D">${escapeHtml(payload.customerReference)}</div></td></tr>` : ""}</table></td></tr>
    <tr><td style="padding:30px 42px 0"><div style="font:10px/14px Arial,sans-serif;letter-spacing:2px;text-transform:uppercase;color:#0E191D">Itens · ${escapeHtml(packages)} pacote${packages === 1 ? "" : "s"}</div><table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="margin-top:14px">${rows}<tr><td colspan="2" style="border-top:1px solid #E0EAE9"></td></tr></table></td></tr>
    <tr><td style="padding:22px 42px 28px"><table role="presentation" width="100%" cellspacing="0" cellpadding="0"><tr><td style="padding:5px 0;font:13px Arial,sans-serif;color:#626B69">Subtotal</td><td align="right" style="padding:5px 0;font:13px Arial,sans-serif;color:#0E191D">${escapeHtml(money(payload.subtotalCents))}</td></tr>${Number(payload.discountCents || 0) > 0 ? `<tr><td style="padding:5px 0;font:13px Arial,sans-serif;color:#626B69">Desconto</td><td align="right" style="padding:5px 0;font:13px Arial,sans-serif;color:#0E191D">- ${escapeHtml(money(payload.discountCents))}</td></tr>` : ""}${Number(payload.freightCents || 0) > 0 ? `<tr><td style="padding:5px 0;font:13px Arial,sans-serif;color:#626B69">Frete</td><td align="right" style="padding:5px 0;font:13px Arial,sans-serif;color:#0E191D">${escapeHtml(money(payload.freightCents))}</td></tr>` : ""}<tr><td style="padding:16px 0 5px;border-top:1px solid #E0EAE9;font:20px Georgia,'Times New Roman',serif;color:#0E191D">Total do pedido</td><td align="right" style="padding:16px 0 5px;border-top:1px solid #E0EAE9;font:20px Georgia,'Times New Roman',serif;color:#0E191D">${escapeHtml(money(payload.totalCents))}</td></tr></table></td></tr>
    ${portal}
    <tr><td style="padding:0 42px 34px;font:12px/19px Arial,sans-serif;color:#626B69">A cópia do pedido em PDF está anexada. A nota fiscal segue em outro e-mail, com PDF e XML, assim que for emitida. Em caso de dúvida, responda a esta mensagem.</td></tr>
    <tr><td style="padding:25px 42px;background:#E0EAE9"><table role="presentation" width="100%" cellspacing="0" cellpadding="0"><tr><td style="font:500 13px Arial,sans-serif;letter-spacing:2px;color:#0E191D">BISPO</td><td align="right" style="font:9px/15px Arial,sans-serif;letter-spacing:.4px;text-transform:uppercase;color:#52605D">Atenciosamente,<br>Equipe Bispo Coffees<br>True Coffee · Londrina, Paraná</td></tr></table></td></tr>
  </table></td></tr></table></body></html>`;
}
