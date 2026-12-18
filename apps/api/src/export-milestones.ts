/**
 * The moments of an export shipment the customer hears about, read from the
 * carrier's checkpoints: picked up at origin, arrived at the Brazilian
 * gateway (Campinas), export clearance, left Brazil, arrived in the
 * destination country, import customs and release, out for delivery,
 * delivered.
 * Each one is told once (its key goes into the idempotency key).
 */
import type { ShipmentStage } from "./export-shipment-tracking";
import type { ExportStage } from "./export-notices";

export type CarrierEvent = { at: string; description: string; location: string | null };

export type Milestone = {
  key: "PICKED_UP" | "GATEWAY" | "CUSTOMS_BR" | "RELEASED_BR" | "LEFT_BRAZIL" | "ARRIVED" | "CUSTOMS" | "RELEASED" | "OUT_FOR_DELIVERY" | "DELIVERED";
  /** Public event type: keeps the tracking page and the e-mail steps in line. */
  eventType: ExportStage;
  title: string;
  detail: string;
  at: string;
  /** Where it happened, when the carrier said ("Campinas, SP" in "BR"). */
  place?: { city: string; label: string; country: string | null } | null;
};

const SMALL = new Set(["de", "da", "do", "das", "dos", "e"]);
const titleCase = (value: string) =>
  value
    .toLowerCase()
    .split(/\s+/)
    .map((word, i) => (i > 0 && SMALL.has(word) ? word : word.charAt(0).toUpperCase() + word.slice(1)))
    .join(" ");

/** "LONDRINA, PR, BR" → { city: "Londrina", label: "Londrina, PR", country: "BR" } */
export function readPlace(location: string | null | undefined) {
  if (!location) return null;
  const parts = location.split(",").map((p) => p.trim()).filter(Boolean);
  if (!parts.length) return null;
  const country = parts.length > 1 && /^[A-Z]{2}$/i.test(parts[parts.length - 1]!) ? parts.pop()!.toUpperCase() : null;
  const city = titleCase(parts[0]!);
  const label = [city, ...parts.slice(1).map((p) => (p.length <= 3 ? p.toUpperCase() : titleCase(p)))].join(", ");
  return { city, label, country };
}

export function countryNamePt(code: string) {
  try {
    return new Intl.DisplayNames(["pt-BR"], { type: "region" }).of(code.toUpperCase()) ?? code;
  } catch {
    return code;
  }
}

const PLURAL = /^Estados Unidos|^Países Baixos|^Emirados/;
const FEMININE = /^(Itália|Alemanha|China|Coreia|França|Inglaterra|Espanha|Suíça|Suécia|Noruega|Holanda|Bélgica|Áustria|Austrália|Arábia|Rússia|Grécia|Turquia|Polônia|Irlanda|Dinamarca|Finlândia|Colômbia|Argentina|Nova Zelândia|África do Sul|Tailândia|Malásia|Indonésia|Singapura|Hungria|República Tcheca)/;

/** "aos Estados Unidos", "à Itália", "ao Japão" — close enough for the countries we ship to. */
function toCountry(code: string) {
  const name = countryNamePt(code);
  return PLURAL.test(name) ? `aos ${name}` : FEMININE.test(name) ? `à ${name}` : `ao ${name}`;
}

/** "dos Estados Unidos", "da Itália", "do Japão". */
function ofCountry(code: string) {
  const name = countryNamePt(code);
  return PLURAL.test(name) ? `dos ${name}` : FEMININE.test(name) ? `da ${name}` : `do ${name}`;
}


const PICKUP = /picked up|pick-up|coletad|collected|postad|objeto postado/i;
const CUSTOMS = /customs|clearance|alf[aâ]ndega|fiscaliza|desembara/i;
const RELEASED = /released|clearance completed|international shipment release|liberad|desembara[cç]ado/i;
const OUT_FOR_DELIVERY = /out for delivery|on fedex vehicle for delivery|with delivery courier|saiu para entrega/i;

/**
 * Milestones reached so far, oldest first. `origin` is the pickup city
 * ("Londrina"), `destination` the buyer's city ("Orlando") and
 * `destCountry` its ISO code ("US").
 */
export function shipmentMilestones(input: {
  events: CarrierEvent[];
  step: ShipmentStage | null;
  origin?: string | null;
  destination?: string | null;
  destCountry?: string | null;
}): Milestone[] {
  const out: Milestone[] = [];
  const events = [...input.events].sort((a, b) => a.at.localeCompare(b.at));
  const destination = input.destination ? titleCase(input.destination) : "o destino";
  const origin = input.origin ? titleCase(input.origin) : null;
  const destCountry = input.destCountry?.toUpperCase() || null;
  const add = (m: Milestone) => {
    if (!out.some((o) => o.key === m.key)) out.push(m);
  };

  const pickup = events.find((e) => PICKUP.test(e.description)) ?? events.find((e) => readPlace(e.location)?.country === "BR");
  if (pickup) {
    const where = readPlace(pickup.location)?.city ?? origin;
    add({ key: "PICKED_UP", eventType: "EXPORT_SHIPPED", at: pickup.at, place: readPlace(pickup.location), title: where ? `Coletado em ${where}` : "Pedido coletado",
      detail: `A transportadora coletou seu café${where ? ` em ${where}` : ""}. Agora ele segue para ${destination}.` });
  }

  // Where each checkpoint happened: its own place or the last place reported before it.
  let last: ReturnType<typeof readPlace> = null;
  const placed = events.map((e) => {
    const place = readPlace(e.location);
    if (place) last = place;
    return { e, place: place ?? last };
  });
  const originKey = (origin ?? readPlace(pickup?.location)?.city ?? "").toLowerCase();
  const gateway = placed.find(({ place }) => place?.country === "BR" && place.city.toLowerCase() !== originKey);
  if (gateway && originKey) {
    add({ key: "GATEWAY", eventType: "EXPORT_IN_TRANSIT", at: gateway.e.at, place: gateway.place, title: `Chegou em ${gateway.place!.city}`,
      detail: `Seu café chegou em ${gateway.place!.label}, de onde segue para fora do Brasil.` });
  }
  const customsIn = (country: "BR" | "DEST") => placed.filter(({ place }) => (country === "BR" ? place?.country === "BR" : place?.country !== "BR"));
  const brCustoms = customsIn("BR").find(({ e }) => CUSTOMS.test(e.description) && !RELEASED.test(e.description));
  if (brCustoms) add({ key: "CUSTOMS_BR", eventType: "EXPORT_CUSTOMS", at: brCustoms.e.at, title: "Na alfândega do Brasil",
    detail: "Seu café está na liberação de exportação da alfândega brasileira." });
  const brReleased = customsIn("BR").find(({ e }) => RELEASED.test(e.description));
  if (brReleased) add({ key: "RELEASED_BR", eventType: "EXPORT_CUSTOMS", at: brReleased.e.at, title: "Liberado na alfândega do Brasil",
    detail: "A alfândega brasileira liberou seu café para embarque." });

  const abroad = events.filter((e) => {
    const country = readPlace(e.location)?.country;
    return country && country !== "BR";
  });
  const firstAbroad = abroad[0];
  const arrived = destCountry ? abroad.find((e) => readPlace(e.location)?.country === destCountry) : undefined;
  if (firstAbroad && (!arrived || firstAbroad !== arrived)) {
    const place = readPlace(firstAbroad.location)!;
    add({ key: "LEFT_BRAZIL", eventType: "EXPORT_IN_TRANSIT", at: firstAbroad.at, place, title: "Saiu do Brasil",
      detail: `Seu café já saiu do Brasil e passou por ${place.label}, ${countryNamePt(place.country!)}, a caminho de ${destination}.` });
  }
  if (arrived && destCountry) {
    const place = readPlace(arrived.location)!;
    add({ key: "ARRIVED", eventType: "EXPORT_IN_TRANSIT", at: arrived.at, place, title: `Chegou ${toCountry(destCountry)}`,
      detail: `Seu café chegou ${toCountry(destCountry)}: está em ${place.label}, a caminho de ${destination}.` });
  }

  const destCustoms = customsIn("DEST");
  const customs = destCustoms.find(({ e }) => CUSTOMS.test(e.description) && !RELEASED.test(e.description));
  const where = destCountry ? ` ${ofCountry(destCountry)}` : "";
  if (customs || (input.step === "CUSTOMS" && !brCustoms)) {
    add({ key: "CUSTOMS", eventType: "EXPORT_CUSTOMS", at: customs?.e.at ?? events[events.length - 1]?.at ?? new Date().toISOString(), title: `Na alfândega${where}`,
      detail: "Seu café está na liberação da alfândega. Avisaremos assim que for liberado." });
  }
  const released = destCustoms.find(({ e }) => RELEASED.test(e.description));
  if (released) {
    add({ key: "RELEASED", eventType: "EXPORT_CUSTOMS", at: released.e.at, title: `Liberado na alfândega${where}`,
      detail: `A alfândega liberou seu café. Ele segue para ${destination}.` });
  }
  const outForDelivery = events.find((e) => OUT_FOR_DELIVERY.test(e.description));
  if (outForDelivery) {
    add({ key: "OUT_FOR_DELIVERY", eventType: "EXPORT_IN_TRANSIT", at: outForDelivery.at, title: "Saiu para entrega",
      detail: `Seu café saiu para entrega em ${destination}. Chega hoje.` });
  }
  if (input.step === "DELIVERED") {
    add({ key: "DELIVERED", eventType: "EXPORT_DELIVERED", at: events[events.length - 1]?.at ?? new Date().toISOString(), title: "Pedido entregue",
      detail: `Seu café foi entregue em ${destination}. Bom café!` });
  }
  return out.sort((a, b) => a.at.localeCompare(b.at));
}
