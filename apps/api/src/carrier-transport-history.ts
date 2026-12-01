import { readTrackInfo, track17 } from "./sample-tracking";

// Official 17TRACK carrier catalogue:
// https://res.17track.net/asset/carrier/info/apicarrier.all.json
const JADLOG = 101052;
const TWO_MINUTES = 120_000;
export async function carrierTransportHistory(
  shipment: any,
  remoteOrder: any,
  request: typeof track17 = track17,
  enabled = Boolean(process.env.TRACK17_API_KEY?.trim()),
) {
  if (!enabled || !/jadlog/i.test(String(shipment.carrierName ?? "")))
    return {};
  const number = String(
    remoteOrder?.tracking ||
      remoteOrder?.authorization_code ||
      shipment.metadata?.authorization_code ||
      "",
  ).trim();
  if (!/^[A-Za-z0-9-]{6,40}$/.test(number) || /^ME\d/i.test(number))
    return {
      carrierTrackingMessage: "Aguardando o código de rastreio da Jadlog.",
    };
  const previous = shipment.metadata?.carrierTracking;
  const sameShipment =
    previous?.number === number && previous?.externalId === shipment.externalId;
  if (sameShipment && Date.now() - Date.parse(previous.checkedAt) < TWO_MINUTES)
    return {};
  let registered = sameShipment && previous.registered;
  try {
    const item = { number, carrier: JADLOG };
    if (!registered) {
      const registration = await request("register", [item]);
      registered = Boolean(
        registration.accepted?.some((r: any) => String(r.number) === number) ||
        registration.rejected?.some(
          (r: any) =>
            String(r.number) === number && r.error?.code === -18019901,
        ),
      );
      if (!registered)
        return {
          carrierTrackingMessage:
            "O rastreio detalhado ainda não reconheceu este código Jadlog. Os dados do Melhor Envio foram preservados.",
        };
    }
    const info = await request("gettrackinfo", [item]);
    const entry = info.accepted?.find(
      (r: any) =>
        String(r.number) === number &&
        (!r.carrier || Number(r.carrier) === JADLOG),
    );
    const checkedAt = new Date().toISOString();
    if (!entry)
      return {
        carrierTracking: {
          ...(sameShipment ? previous : {}),
          number,
          externalId: shipment.externalId,
          registered,
          checkedAt,
        },
        carrierTrackingMessage:
          "Código registrado. Aguardando as movimentações da Jadlog no rastreio detalhado.",
      };
    return {
      carrierTracking: {
        number,
        externalId: shipment.externalId,
        registered,
        checkedAt,
        entry,
      },
      carrierTrackingMessage: readTrackInfo(entry).events.length
        ? null
        : "A Jadlog ainda não disponibilizou movimentações para este código no rastreio detalhado.",
    };
  } catch {
    return {
      carrierTrackingMessage:
        "Não foi possível consultar o histórico detalhado agora. As movimentações já recebidas foram preservadas.",
    };
  }
}
