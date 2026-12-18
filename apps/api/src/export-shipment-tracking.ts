/**
 * Tracking of export orders (the shipment of a sale abroad, not a sample).
 * The code typed on the order (channelPayload.exportShipment.trackingCode)
 * goes to 17TRACK like the samples do; what the carrier answers is kept in
 * channelPayload.exportShipment.tracking so the export map can draw each
 * new checkpoint on the route.
 */
import { TRACK17_CARRIER, type TrackingReading } from "./sample-tracking";

export type ShipmentStage = "SHIPPED" | "IN_TRANSIT" | "CUSTOMS" | "DELIVERED";

export type ShipmentTracking = {
  carrier: string | null;
  registeredAt: string | null;
  syncedAt: string | null;
  statusText: string | null;
  step: ShipmentStage | null;
  problem: string | null;
  events: Array<{ at: string; description: string; location: string | null }>;
};

/** The code as the carrier knows it: no spaces or dashes ("8602 8299 4939" → "860282994939"). */
export function trackNumber(code: string) {
  return code.replace(/[\s-]+/g, "").toUpperCase();
}

/** Carrier guessed from the code's shape; null lets 17TRACK detect it. */
export function guessCarrier(code: string): string | null {
  const number = trackNumber(code);
  if (/^1Z[0-9A-Z]{16}$/.test(number)) return "UPS";
  if (/^[A-Z]{2}\d{9}[A-Z]{2}$/.test(number)) return "CORREIOS";
  if (/^(\d{12}|\d{15}|\d{20}|\d{22})$/.test(number)) return "FEDEX";
  if (/^\d{10}$/.test(number)) return "DHL";
  return null;
}

export function carrierCode(carrier: string | null) {
  return carrier ? TRACK17_CARRIER[carrier] : undefined;
}

const STEP_TO_STAGE: Record<string, ShipmentStage> = {
  SENT: "SHIPPED",
  IN_TRANSIT: "IN_TRANSIT",
  CUSTOMS: "CUSTOMS",
  DELIVERED: "DELIVERED",
};

/** What is stored on the order after a carrier answer (latest 40 checkpoints). */
export function trackingFromReading(reading: TrackingReading, previous: Partial<ShipmentTracking> | null, carrier: string | null, now = new Date()): ShipmentTracking {
  return {
    carrier: previous?.carrier ?? carrier,
    registeredAt: previous?.registeredAt ?? now.toISOString(),
    syncedAt: now.toISOString(),
    statusText: reading.statusText,
    step: (reading.step ? STEP_TO_STAGE[reading.step] : previous?.step) ?? null,
    problem: reading.problem,
    events: reading.events.slice(-40).map((event) => ({
      at: event.at.toISOString(),
      description: event.description.slice(0, 300),
      location: event.location ? event.location.slice(0, 120) : null,
    })),
  };
}

const RANK: Record<ShipmentStage, number> = { SHIPPED: 1, IN_TRANSIT: 2, CUSTOMS: 3, DELIVERED: 4 };
const NOTICE_STAGE: Record<string, ShipmentStage> = {
  EXPORT_SHIPPED: "SHIPPED",
  EXPORT_IN_TRANSIT: "IN_TRANSIT",
  EXPORT_CUSTOMS: "CUSTOMS",
  EXPORT_DELIVERED: "DELIVERED",
};

/**
 * Stage of the shipment. Once the carrier has answered, only the carrier can
 * say "delivered": an order marked delivered in BBOS (the goods left the
 * company) must not show the shipment as arrived while the carrier still reads
 * it on the way. Below delivered, the furthest of what the team marked and
 * what the carrier says wins; customs ↔ transit follows the carrier when it is
 * the latest word. Without carrier data, what the team marked is all we have.
 */
export function shipmentStage(input: { orderStatus: string; notices: string[]; carrierStep: ShipmentStage | null }): ShipmentStage | null {
  const marked = input.notices.map((n) => NOTICE_STAGE[n]).filter((s): s is ShipmentStage => Boolean(s));
  if (input.orderStatus === "DELIVERED") marked.push("DELIVERED");
  else if (input.orderStatus === "SHIPPED") marked.push("SHIPPED");
  const furthest = (list: ShipmentStage[]) => list.reduce<ShipmentStage | null>((acc, s) => (!acc || RANK[s] > RANK[acc] ? s : acc), null);
  const carrier = input.carrierStep;
  if (!carrier) return furthest(marked);
  if (carrier === "DELIVERED") return "DELIVERED";
  const best = furthest(marked.filter((s) => s !== "DELIVERED"));
  if (!best) return carrier;
  return RANK[carrier] >= RANK[best] || (best === "CUSTOMS" && carrier === "IN_TRANSIT") ? carrier : best;
}
