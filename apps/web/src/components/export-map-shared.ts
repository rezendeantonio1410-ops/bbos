/**
 * Pieces shared by the flat export map and the globe: country shapes (loaded
 * once), the ISO table, the palette and the date format.
 */
import { feature, mesh } from "topojson-client";

export type CountryFeature = GeoJSON.Feature<GeoJSON.Geometry, { name: string }> & { id?: string };
export type WorldShapes = { countries: CountryFeature[]; borders: GeoJSON.MultiLineString };

// ISO 3166 alpha-2 → numeric (world-atlas ids) for the countries the team trades with.
export const ISO_NUMERIC: Record<string, string> = {
  US: "840", DE: "276", JP: "392", IT: "380", BE: "056", KR: "410", NL: "528", GB: "826", FR: "250", CA: "124",
  AU: "036", CN: "156", TW: "158", SA: "682", AE: "784", CH: "756", SE: "752", NO: "578", DK: "208", ES: "724",
  PT: "620", RU: "643", CL: "152", AR: "032", MX: "484", HK: "344", SG: "702", FI: "246", AT: "040", PL: "616",
  IE: "372", NZ: "554", ZA: "710", TR: "792", GR: "300", IL: "376", QA: "634", KW: "414", TH: "764", MY: "458",
  ID: "360", PH: "608", VN: "704", IN: "356", CO: "170", PE: "604", UY: "858", CZ: "203", HU: "348", RO: "642",
};
export const BRAZIL = "076";

export const INK = "#1d2d3e";
export const MUTE = "#556b82";
export const BLUE = "#0a6ed1";
export const AMBER = "#f2a600";
/** Amber dark enough to read as text on white. */
export const AMBER_TEXT = "#8a5a00";
export const NAVY = "#073e7d";
export const STEPS = ["#dbe9f9", "#a9cdf2", "#6aa8e6", "#2f7fd6"];
export const RED = "#aa0808";
export const GREEN = "#256f3a";

let shapesPromise: Promise<WorldShapes> | null = null;
export function loadShapes() {
  shapesPromise ??= fetch("/maps/countries-50m.json", { cache: "force-cache" })
    .then((response) => response.json())
    // eslint-disable-next-line @typescript-eslint/no-explicit-any -- world-atlas TopoJSON
    .then((topology: any) => {
      const collection = feature(topology, topology.objects.countries) as unknown as GeoJSON.FeatureCollection<GeoJSON.Geometry, { name: string }>;
      return {
        countries: (collection.features as CountryFeature[]).filter((country) => country.id !== "010"),
        borders: mesh(topology, topology.objects.countries, (a, b) => a !== b) as GeoJSON.MultiLineString,
      };
    });
  return shapesPromise;
}

/** Amber that darkens towards burnt orange: 0 = light, 1 = dark. */
export function amberShade(t: number) {
  const from = [247, 200, 115];
  const to = [154, 74, 0];
  const k = Math.max(0, Math.min(1, t));
  return `rgb(${from.map((f, i) => Math.round(f + (to[i]! - f) * k)).join(",")})`;
}

export const dateBr = (iso: string | null | undefined, withTime = false) => {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", ...(withTime ? { hour: "2-digit", minute: "2-digit" } : { year: "numeric" }) });
};

