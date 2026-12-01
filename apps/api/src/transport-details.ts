import { readTrackInfo } from "./sample-tracking";
export type TransportEvent = {
  eventType: string;
  title: string;
  detail: string;
  location: string | null;
  source: string;
  occurredAt: string;
};

const text = (value: unknown) =>
  typeof value === "string" ? value.trim() : "";
const date = (value: unknown): string | null => {
  const raw =
    value instanceof Date
      ? Number.isNaN(value.getTime())
        ? ""
        : value.toISOString()
      : text(value);
  if (!raw) return null;
  // Melhor Envio returns its database timestamps in UTC without an offset.
  const normalized = /^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d$/.test(raw)
    ? `${raw.replace(" ", "T")}Z`
    : raw;
  const parsed = new Date(normalized);
  return Number.isNaN(parsed.getTime()) ? null : parsed.toISOString();
};

export function transportDetails(shipment: any, lifecycleEvents: any[] = []) {
  const metadata = shipment?.metadata ?? {};
  const snapshot = metadata.tracking_snapshot ?? {};
  const order = metadata.order_snapshot ?? {};
  const events: TransportEvent[] = [];
  const add = (event: any) => {
    const occurredAt = date(event.occurredAt);
    if (!occurredAt || !text(event.title)) return;
    events.push({
      eventType: text(event.eventType) || "CARRIER_UPDATE",
      title: text(event.title),
      detail: text(event.detail),
      location: text(event.location) || null,
      source: text(event.source) || "MELHOR_ENVIO",
      occurredAt,
    });
  };
  // Only events belonging to the current shipment. A reexpedition must not
  // inherit a delivered event from an earlier shipping attempt.
  for (const event of lifecycleEvents) {
    const externalId = event.metadata?.externalId;
    if (externalId && externalId !== shipment?.externalId) continue;
    if (
      !externalId &&
      shipment?.createdAt &&
      new Date(event.occurredAt) < new Date(shipment.createdAt)
    )
      continue;
    add({ ...event, location: event.metadata?.location });
  }
  const milestones = [
    ["created_at", "LABEL_CREATED", "Etiqueta criada"],
    ["generated_at", "LABEL_GENERATED", "Etiqueta gerada"],
    ["received_at", "RECEIVED", "Recebido pela transportadora"],
    ["posted_at", "SHIPPED", "Postado pela transportadora"],
    ["delivered_at", "DELIVERED", "Entrega confirmada pela transportadora"],
    ["canceled_at", "SHIPMENT_CANCELLED", "Etiqueta cancelada"],
  ] as const;
  for (const [field, eventType, title] of milestones) {
    const occurredAt = snapshot[field] ?? order[field] ?? metadata[field];
    if (occurredAt)
      add({
        eventType,
        title,
        occurredAt,
        detail: "Data informada pelo Melhor Envio.",
        source: "MELHOR_ENVIO",
      });
  }
  const carrier = metadata.carrierTracking;
  const reading =
    carrier?.externalId === shipment?.externalId && carrier?.entry
      ? readTrackInfo(carrier.entry)
      : null;
  for (const event of reading?.events ?? [])
    add({
      eventType: "CARRIER_MOVEMENT",
      title: event.description,
      detail: "Movimentação informada pela transportadora.",
      location: event.location,
      source: "17TRACK",
      occurredAt: event.at,
    });
  const unique = [
    ...new Map(
      events.map((event) => [
        `${event.eventType}:${event.occurredAt}:${event.title}`,
        event,
      ]),
    ).values(),
  ];
  unique.sort((a, b) => b.occurredAt.localeCompare(a.occurredAt));
  return {
    events: unique,
    lastCheckedAt: date(metadata.trackingDetailsCheckedAt),
    // The label API does not supply the full carrier movement history. Never
    // represent generic lifecycle milestones as the full external history.
    coverage: reading?.events.length ? "CARRIER_EVENTS" : "LABEL_LIFECYCLE",
    carrierMessage: text(metadata.carrierTrackingMessage) || null,
    carrierCheckedAt: reading ? date(carrier.checkedAt) : null,
    carrierStatusText: reading?.statusText ?? null,
    progressStatus: reading?.events.length
      ? ((
          {
            Delivered: "DELIVERED",
            OutForDelivery: "OUT_FOR_DELIVERY",
            InTransit: "IN_TRANSIT",
            AvailableForPickup: "IN_TRANSIT",
            DeliveryFailure: "EXCEPTION",
            Exception: "EXCEPTION",
          } as Record<string, string>
        )[carrier.entry?.track_info?.latest_status?.status] ?? null)
      : null,
    estimatedDeliveryAt: date(
      snapshot.delivery_max ?? order.delivery_max ?? metadata.delivery_max,
    ),
    carrierName: text(shipment?.carrierName),
    serviceName: text(shipment?.serviceName),
  };
}
