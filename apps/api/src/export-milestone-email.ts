/**
 * The e-mail an export customer receives at each main movement of the
 * shipment, in British English: short, warm and written as José and Suzi
 * would write it themselves.
 */
import type { Milestone } from "./export-milestones";

export type ExportMilestoneEmailPayload = {
  milestone: Milestone["key"];
  orderCode: string;
  customerName: string;
  destination: string | null;
  destCountry: string | null;
  place: { city: string; label: string; country: string | null } | null;
  carrier: string | null;
  trackingCode: string | null;
  carrierUrl: string | null;
  /** When the carrier reported the movement. */
  at?: string | null;
};

const escapeHtml = (value: unknown) =>
  String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");

const titleCase = (value: string) =>
  value
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(" ");

/** "the United States", "Italy", "the Netherlands". */
export function countryNameEn(code: string | null | undefined) {
  if (!code) return null;
  let name = code;
  try {
    name = new Intl.DisplayNames(["en-GB"], { type: "region" }).of(code.toUpperCase()) ?? code;
  } catch {
    /* keep the code */
  }
  if (name === "United States") return "the United States";
  return /^(United|Netherlands|Philippines|Czech Republic|Dominican Republic|Bahamas)/.test(name) ? `the ${name}` : name;
}

const CARRIER: Record<string, string> = { FEDEX: "FedEx", DHL: "DHL", UPS: "UPS", TNT: "TNT", CORREIOS: "Correios" };

/** Subject, heading and the paragraph that tells the news. */
export function exportMilestoneCopy(p: ExportMilestoneEmailPayload) {
  const carrier = p.carrier ? CARRIER[p.carrier] ?? p.carrier : "the carrier";
  const city = p.destination ? titleCase(p.destination) : null;
  const to = city ? `to ${city}` : "to you";
  const country = countryNameEn(p.destCountry);
  const inCountry = country ? ` in ${country}` : "";
  const place = p.place?.label ?? null;
  const placeCountry = p.place?.country && p.place.country !== p.destCountry ? countryNameEn(p.place.country) : null;
  const where = place ? `${place}${placeCountry ? `, ${placeCountry}` : ""}` : null;

  switch (p.milestone) {
    case "PICKED_UP":
      return {
        subject: `Your order has been collected · ${p.orderCode}`,
        heading: "Your coffee is on its way",
        body: `We are pleased to let you know that ${carrier} has collected your order from us${p.place?.city ? ` in ${p.place.city}` : ""}. It is now beginning its journey ${to}, and we will keep you informed at each main stage along the way.`,
      };
    case "GATEWAY":
      return {
        subject: `Your order has reached ${p.place?.city ?? "the export hub"} · ${p.orderCode}`,
        heading: `Arrived in ${p.place?.city ?? "the export hub"}`,
        body: `Your order has arrived${place ? ` in ${place}` : ""}, where it will be prepared for its international flight.`,
      };
    case "CUSTOMS_BR":
      return {
        subject: `Export clearance under way · ${p.orderCode}`,
        heading: "Export clearance under way",
        body: "Your order is currently going through export clearance with Brazilian customs. This is a routine step, and we will let you know as soon as it has been released.",
      };
    case "RELEASED_BR":
      return {
        subject: `Your order has been cleared for export · ${p.orderCode}`,
        heading: "Cleared for export",
        body: `Brazilian customs have released your order, and it is now ready to fly ${to}.`,
      };
    case "LEFT_BRAZIL":
      return {
        subject: `Your order has left Brazil · ${p.orderCode}`,
        heading: "Your coffee has left Brazil",
        body: `Your order has left Brazil${where ? ` and is currently in ${where}` : ""}, on its way ${to}.`,
      };
    case "ARRIVED":
      return {
        subject: `Your order has arrived${inCountry} · ${p.orderCode}`,
        heading: `Arrived${inCountry}`,
        body: `Your order has arrived safely${inCountry}${place ? ` and is currently in ${place}` : ""}. It will shortly continue ${to}.`,
      };
    case "CUSTOMS":
      return {
        subject: `Your order is with customs · ${p.orderCode}`,
        heading: "With customs",
        body: `Your order is now with customs${inCountry} for import clearance. This is a routine step, and we will be in touch as soon as it has been released.`,
      };
    case "RELEASED":
      return {
        subject: `Your order has cleared customs · ${p.orderCode}`,
        heading: "Cleared by customs",
        body: `Good news: your order has cleared customs${inCountry} and is continuing its journey ${to}.`,
      };
    case "OUT_FOR_DELIVERY":
      return {
        subject: `Out for delivery today · ${p.orderCode}`,
        heading: "Out for delivery today",
        body: `Your order is out for delivery and should reach you${city ? ` in ${city}` : ""} later today.`,
      };
    case "DELIVERED":
      return {
        subject: `Your order has been delivered · ${p.orderCode}`,
        heading: "Your coffee has arrived",
        body: `Your order has now been delivered${city ? ` to your address in ${city}` : ""}. We do hope you enjoy it, and we would be delighted to hear your thoughts once you have had the chance to brew it.`,
      };
  }
}

const STEPS = ["Collected", "In transit", "Customs", "Out for delivery", "Delivered"];
const STEP_OF: Record<Milestone["key"], number> = {
  PICKED_UP: 0, GATEWAY: 1, CUSTOMS_BR: 1, RELEASED_BR: 1, LEFT_BRAZIL: 1, ARRIVED: 1,
  CUSTOMS: 2, RELEASED: 2, OUT_FOR_DELIVERY: 3, DELIVERED: 4,
};

/** "18 December 2026" */
function dateEn(value: string | null | undefined) {
  if (!value) return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "America/Sao_Paulo" }).format(date);
}

/** Five-step tracker in the business-application style: done in green, current in blue. */
function tracker(milestone: Milestone["key"]) {
  const current = STEP_OF[milestone] ?? 0;
  const delivered = milestone === "DELIVERED";
  return STEPS.map((label, i) => {
    const done = i < current || (delivered && i === current);
    const active = i === current && !delivered;
    const bar = done ? "#256f3a" : active ? "#0a6ed1" : "#d9e1e8";
    const color = done || active ? "#1d2d3e" : "#556b82";
    const weight = active || (delivered && i === current) ? "700" : "400";
    return `<td width="20%" valign="top" style="padding:0 3px"><div style="height:4px;background:${bar};border-radius:2px;font-size:0;line-height:0">&nbsp;</div><div style="padding-top:8px;font:${weight} 11px/15px Arial,Helvetica,sans-serif;color:${color}">${escapeHtml(label)}</div></td>`;
  }).join("");
}

export function renderExportMilestoneEmail(p: ExportMilestoneEmailPayload, assets: { logoUrl: string; sealUrl: string }) {
  const copy = exportMilestoneCopy(p);
  const first = p.customerName.trim().split(/\s+/)[0];
  const greeting = first ? `Dear ${titleCase(first)},` : "Hello,";
  const carrier = p.carrier ? CARRIER[p.carrier] ?? p.carrier : null;
  const destination = [p.destination ? titleCase(p.destination) : null, countryNameEn(p.destCountry)?.replace(/^the /, "")].filter(Boolean).join(", ");
  const latest = [p.place?.label, dateEn(p.at)].filter(Boolean).join(" · ");
  const rows: Array<[string, string]> = [
    ["Order", p.orderCode],
    ...(destination ? [["Destination", destination] as [string, string]] : []),
    ...(carrier || p.trackingCode ? [["Carrier", [carrier, p.trackingCode].filter(Boolean).join(" · ")] as [string, string]] : []),
    ...(latest ? [["Latest update", latest] as [string, string]] : []),
  ];
  const details = rows
    .map(([label, value], i) => `<tr><td width="38%" style="padding:11px 16px;${i ? "border-top:1px solid #e5eaef;" : ""}font:13px/19px Arial,Helvetica,sans-serif;color:#556b82">${escapeHtml(label)}</td><td style="padding:11px 16px;${i ? "border-top:1px solid #e5eaef;" : ""}font:13px/19px Arial,Helvetica,sans-serif;color:#1d2d3e">${escapeHtml(value)}</td></tr>`)
    .join("");
  const button = p.carrierUrl
    ? `<tr><td style="padding:0 32px 28px"><table role="presentation" cellspacing="0" cellpadding="0"><tr><td style="background:#0a6ed1;border-radius:6px"><a href="${escapeHtml(p.carrierUrl)}" style="display:inline-block;padding:12px 22px;font:700 14px/18px Arial,Helvetica,sans-serif;color:#ffffff;text-decoration:none">Track shipment${carrier ? ` on ${escapeHtml(carrier)}` : ""}</a></td></tr></table></td></tr>`
    : "";
  const delivered = p.milestone === "DELIVERED";
  return `<!doctype html><html lang="en-GB"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapeHtml(copy.subject)}</title></head>
<body style="margin:0;padding:0;background:#ffffff;color:#1d2d3e"><div style="display:none;max-height:0;overflow:hidden;opacity:0">${escapeHtml(copy.body)}&nbsp;&zwnj;&nbsp;&zwnj;</div>
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#ffffff"><tr><td align="center" style="padding:24px 12px">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:600px;background:#ffffff;border:1px solid #d9e1e8;border-radius:10px">
  <tr><td style="padding:22px 32px;border-bottom:1px solid #d9e1e8"><table role="presentation" width="100%" cellspacing="0" cellpadding="0"><tr>
    <td valign="middle"><img src="${escapeHtml(assets.logoUrl)}" width="140" alt="Bispo Coffees" style="display:block;border:0;width:140px;max-width:100%;height:auto"></td>
    <td align="right" valign="middle" style="font:12px/16px Arial,Helvetica,sans-serif;color:#556b82">Shipment update<br><span style="color:#1d2d3e;font-weight:700">${escapeHtml(p.orderCode)}</span></td>
  </tr></table></td></tr>
  <tr><td style="padding:28px 32px 8px">
    <div style="display:inline-block;padding:3px 10px;border-radius:12px;background:${delivered ? "#eaf4ec" : "#e8f1fb"};font:700 11px/16px Arial,Helvetica,sans-serif;color:${delivered ? "#256f3a" : "#0a6ed1"}">${escapeHtml(STEPS[STEP_OF[p.milestone] ?? 0]!)}</div>
    <h1 style="margin:12px 0 0;font:700 24px/30px Arial,Helvetica,sans-serif;color:#1d2d3e">${escapeHtml(copy.heading)}</h1>
  </td></tr>
  <tr><td style="padding:18px 32px 8px"><table role="presentation" width="100%" cellspacing="0" cellpadding="0"><tr>${tracker(p.milestone)}</tr></table></td></tr>
  <tr><td style="padding:20px 32px 4px;font:15px/24px Arial,Helvetica,sans-serif;color:#1d2d3e">
    <p style="margin:0 0 14px">${escapeHtml(greeting)}</p>
    <p style="margin:0 0 14px">${escapeHtml(copy.body)}</p>
  </td></tr>
  <tr><td style="padding:6px 32px 24px"><table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="border:1px solid #d9e1e8;border-radius:8px">${details}</table></td></tr>
  ${button}
  <tr><td style="padding:0 32px 28px;font:15px/24px Arial,Helvetica,sans-serif;color:#1d2d3e">
    <p style="margin:0 0 14px">If you have any questions, simply reply to this email and we will be glad to help.</p>
    <p style="margin:0">Kind regards,<br><strong>José Rezende and Suzi Ninov</strong><br><span style="color:#556b82">Bispo Coffees</span></p>
  </td></tr>
  <tr><td style="padding:16px 32px;border-top:1px solid #d9e1e8;font:11px/17px Arial,Helvetica,sans-serif;color:#556b82">Bispo Coffees · Londrina, Paraná, Brazil<br>You are receiving this email because you have an order with us.</td></tr>
</table></td></tr></table></body></html>`;
}
