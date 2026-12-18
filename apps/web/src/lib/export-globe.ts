/**
 * Pure helpers of the export globe: where the sun is now (for the real night
 * side), the local time zone of a destination, the carrier checkpoints in
 * Portuguese and how far the goods have travelled.
 */
import { geoDistance } from "d3-geo";
import { normalizeName } from "./export-map";

const EARTH_KM = 6371;

/** Point on Earth where the sun is overhead at `date` ([longitude, latitude]). */
export function subsolarPoint(date: Date): [number, number] {
  const start = Date.UTC(date.getUTCFullYear(), 0, 0);
  const day = Math.floor((date.getTime() - start) / 86_400_000);
  const declination = -23.44 * Math.cos(((2 * Math.PI) / 365) * (day + 10));
  const hours = date.getUTCHours() + date.getUTCMinutes() / 60;
  let longitude = -15 * (hours - 12);
  if (longitude < -180) longitude += 360;
  if (longitude > 180) longitude -= 360;
  return [longitude, declination];
}

/** Centre of the night side (opposite the sun). */
export function nightCenter(date: Date): [number, number] {
  const [lon, lat] = subsolarPoint(date);
  return [lon > 0 ? lon - 180 : lon + 180, -lat];
}

const CITY_ZONE: Record<string, string> = {
  orlando: "America/New_York", miami: "America/New_York", newyork: "America/New_York", novaiorque: "America/New_York", boston: "America/New_York",
  atlanta: "America/New_York", tampa: "America/New_York", washington: "America/New_York", jacksonville: "America/New_York",
  chicago: "America/Chicago", houston: "America/Chicago", dallas: "America/Chicago", memphis: "America/Chicago",
  losangeles: "America/Los_Angeles", sanfrancisco: "America/Los_Angeles", seattle: "America/Los_Angeles", portland: "America/Los_Angeles",
  toronto: "America/Toronto", montreal: "America/Toronto", vancouver: "America/Vancouver",
};
const COUNTRY_ZONE: Record<string, string> = {
  IT: "Europe/Rome", DE: "Europe/Berlin", FR: "Europe/Paris", GB: "Europe/London", NL: "Europe/Amsterdam", BE: "Europe/Brussels",
  ES: "Europe/Madrid", PT: "Europe/Lisbon", CH: "Europe/Zurich", AT: "Europe/Vienna", SE: "Europe/Stockholm", NO: "Europe/Oslo",
  DK: "Europe/Copenhagen", FI: "Europe/Helsinki", IE: "Europe/Dublin", PL: "Europe/Warsaw", CZ: "Europe/Prague", GR: "Europe/Athens",
  TR: "Europe/Istanbul", RU: "Europe/Moscow", CN: "Asia/Shanghai", HK: "Asia/Hong_Kong", TW: "Asia/Taipei", JP: "Asia/Tokyo",
  KR: "Asia/Seoul", SG: "Asia/Singapore", TH: "Asia/Bangkok", MY: "Asia/Kuala_Lumpur", ID: "Asia/Jakarta", PH: "Asia/Manila",
  AE: "Asia/Dubai", SA: "Asia/Riyadh", QA: "Asia/Qatar", KW: "Asia/Kuwait", IL: "Asia/Jerusalem", IN: "Asia/Kolkata",
  AU: "Australia/Sydney", NZ: "Pacific/Auckland", ZA: "Africa/Johannesburg", CL: "America/Santiago", AR: "America/Argentina/Buenos_Aires",
  CO: "America/Bogota", PE: "America/Lima", UY: "America/Montevideo", MX: "America/Mexico_City", US: "America/New_York", CA: "America/Toronto",
};

/** Time zone of a destination: the city when known, else the country; null when unknown. */
export function destinationZone(country: string, city?: string | null) {
  return CITY_ZONE[normalizeName(city)] ?? COUNTRY_ZONE[country.toUpperCase()] ?? null;
}

/** "00:42" and whether it is day there (06:00–17:59). */
export function localClock(zone: string, now: Date) {
  const time = new Intl.DateTimeFormat("pt-BR", { timeZone: zone, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(now);
  const hour = Number(time.slice(0, 2));
  return { time, day: hour >= 6 && hour < 18 };
}

const CHECKPOINTS: Array<[RegExp, string]> = [
  [/shipment information sent|label created|etiqueta/i, "Etiqueta criada"],
  [/picked up|coletad|postad/i, "Coletado"],
  [/left .*origin|departed .*origin/i, "Saiu da unidade de origem"],
  [/international shipment release.*export|export.*releas/i, "Liberado na alfândega do Brasil"],
  [/international shipment release|clearance completed|released/i, "Liberado na alfândega"],
  [/customs|clearance/i, "Na alfândega"],
  [/arrived at .*hub|at .*hub/i, "Chegou ao centro de distribuição"],
  [/arrived|chegou/i, "Chegou à unidade"],
  [/departed|left/i, "Partiu"],
  [/on fedex vehicle for delivery|out for delivery|saiu para entrega/i, "Saiu para entrega"],
  [/delivered|entregue/i, "Entregue"],
  [/in transit|em trânsito/i, "Em trânsito"],
];

/** Carrier checkpoint in plain Portuguese ("Picked up" → "Coletado"). */
export function checkpointLabel(description: string) {
  for (const [pattern, label] of CHECKPOINTS) if (pattern.test(description)) return label;
  return description;
}

/** Great-circle distance in km between two [lon, lat] points. */
export function distanceKm(a: [number, number], b: [number, number]) {
  return Math.round(geoDistance(a, b) * EARTH_KM);
}

/** Rotation that puts the middle of a route in front ([λ, φ] for d3 orthographic). */
export function focusRotation(a: [number, number], b?: [number, number] | null): [number, number] {
  if (!b) return [-a[0], -a[1] * 0.6];
  // Midpoint on the sphere, good enough for routes shorter than half the globe.
  const toRad = Math.PI / 180;
  const [l1, p1] = [a[0] * toRad, a[1] * toRad];
  const [l2, p2] = [b[0] * toRad, b[1] * toRad];
  const bx = Math.cos(p2) * Math.cos(l2 - l1);
  const by = Math.cos(p2) * Math.sin(l2 - l1);
  const lat = Math.atan2(Math.sin(p1) + Math.sin(p2), Math.sqrt((Math.cos(p1) + bx) ** 2 + by ** 2));
  const lon = l1 + Math.atan2(by, Math.cos(p1) + bx);
  return [-lon / toRad, -(lat / toRad) * 0.6];
}
