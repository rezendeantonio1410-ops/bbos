"use client";

import * as React from "react";
import Link from "next/link";
import { geoCentroid, geoGraticule10, geoInterpolate, geoNaturalEarth1, geoPath } from "d3-geo";
import { feature, mesh } from "topojson-client";
import { ExternalLink, RefreshCw, X } from "lucide-react";
import {
  CARRIER_NAME,
  ORIGIN,
  STAGES,
  STAGE_LABEL,
  destinationNote,
  isOnTheWay,
  routeProgress,
  shipmentNote,
  shipmentPosition,
  placeLabel,
  type Destination,
  type MapShipment,
} from "@/lib/export-map";
import { countryName, flag } from "@/lib/exports";

/**
 * World map of the export area, in the same language as the sales map of
 * Brazil: countries with activity in blue (darker = more activity), the
 * destination of a shipment on the way in navy with an amber outline, amber
 * dashed routes from Londrina and circles sized by activity.
 *
 * A shipment with tracking is drawn as it goes: the route fills from
 * Londrina, one segment and one circle per carrier checkpoint, each new
 * segment darker than the last; the rest of the way stays dashed and moving.
 * Delivered = the whole route solid.
 */

type CountryFeature = GeoJSON.Feature<GeoJSON.Geometry, { name: string }> & { id?: string };
type WorldShapes = { countries: CountryFeature[]; borders: GeoJSON.MultiLineString };

// ISO 3166 alpha-2 → numeric (world-atlas ids) for the countries the team trades with.
const ISO_NUMERIC: Record<string, string> = {
  US: "840", DE: "276", JP: "392", IT: "380", BE: "056", KR: "410", NL: "528", GB: "826", FR: "250", CA: "124",
  AU: "036", CN: "156", TW: "158", SA: "682", AE: "784", CH: "756", SE: "752", NO: "578", DK: "208", ES: "724",
  PT: "620", RU: "643", CL: "152", AR: "032", MX: "484", HK: "344", SG: "702", FI: "246", AT: "040", PL: "616",
  IE: "372", NZ: "554", ZA: "710", TR: "792", GR: "300", IL: "376", QA: "634", KW: "414", TH: "764", MY: "458",
  ID: "360", PH: "608", VN: "704", IN: "356", CO: "170", PE: "604", UY: "858", CZ: "203", HU: "348", RO: "642",
};
const BRAZIL = "076";

const INK = "#1d2d3e";
const MUTE = "#556b82";
const BLUE = "#0a6ed1";
const AMBER = "#f2a600";
/** Amber dark enough to read as text on white. */
const AMBER_TEXT = "#8a5a00";
const NAVY = "#073e7d";
const STEPS = ["#dbe9f9", "#a9cdf2", "#6aa8e6", "#2f7fd6"];
const RED = "#aa0808";
const GREEN = "#256f3a";

let shapesPromise: Promise<WorldShapes> | null = null;
function loadShapes() {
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
function amberShade(t: number) {
  const from = [247, 200, 115];
  const to = [154, 74, 0];
  const k = Math.max(0, Math.min(1, t));
  return `rgb(${from.map((f, i) => Math.round(f + (to[i]! - f) * k)).join(",")})`;
}

const dateBr = (iso: string | null | undefined, withTime = false) => {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", ...(withTime ? { hour: "2-digit", minute: "2-digit" } : { year: "numeric" }) });
};

type Filter = "all" | "sample" | "deal";
const WIDTH = 960;
const HEIGHT = 470;

export function ExportWorldMap({
  destinations,
  onSync,
  syncing = false,
  syncMessage,
}: {
  destinations: Destination[];
  onSync?: () => void;
  syncing?: boolean;
  syncMessage?: string | null;
}) {
  const [shapes, setShapes] = React.useState<WorldShapes | null>(null);
  const [failed, setFailed] = React.useState(false);
  const [filter, setFilter] = React.useState<Filter>("all");
  const [selected, setSelected] = React.useState<string | null>(null);
  const [hover, setHover] = React.useState<string | null>(null);
  React.useEffect(() => {
    let alive = true;
    loadShapes().then((value) => alive && setShapes(value)).catch(() => alive && setFailed(true));
    return () => { alive = false; };
  }, []);

  const shipments = destinations.flatMap((d) => d.shipments.map((s) => ({ s, d })));
  const moving = shipments.filter(({ s }) => isOnTheWay(s));
  // Goods the carrier still places in or around Londrina (picked up, not yet flown out).
  const atOrigin = moving.filter(({ s, d }) => {
    const at = shipmentPosition(s, { country: d.country, coords: d.coords }).coords;
    return !!at && Math.abs(at[0] - ORIGIN.coords[0]) < 1.5 && Math.abs(at[1] - ORIGIN.coords[1]) < 1.5;
  }).length;
  const samplesMoving = destinations.reduce((t, d) => t + d.samplesOnTheWay, 0);
  const deals = destinations.reduce((t, d) => t + d.deals, 0);
  const countries = new Set(destinations.map((d) => d.country));
  const current = destinations.find((d) => d.key === selected) ?? null;

  const view = React.useMemo(() => {
    if (!shapes) return null;
    const projection = geoNaturalEarth1().fitExtent([[10, 10], [WIDTH - 10, HEIGHT - 10]], { type: "FeatureCollection", features: shapes.countries });
    const path = geoPath(projection);
    const byNumeric = new Map(shapes.countries.map((country) => [String(country.id), country]));
    const score = new Map<string, number>();
    const tracked = new Set<string>();
    for (const d of destinations) {
      const id = ISO_NUMERIC[d.country];
      if (!id) continue;
      score.set(id, (score.get(id) ?? 0) + d.samplesOnTheWay + d.samplesDelivered + d.deals * 2 + d.shipments.length * 2);
      if (d.shipments.some(isOnTheWay)) tracked.add(id);
    }
    const max = Math.max(1, ...score.values());
    const points = destinations.map((d) => {
      const country = byNumeric.get(ISO_NUMERIC[d.country] ?? "");
      const coords = d.coords ?? (country ? (geoCentroid(country) as [number, number]) : null);
      const xy = coords ? projection(coords) : null;
      const weight = d.samplesOnTheWay + d.samplesDelivered + d.deals * 2 + d.shipments.length * 2;
      return { d, coords, xy, r: 6 + Math.sqrt(weight / max) * 8 };
    });
    const origin = projection(ORIGIN.coords);
    return { projection, path, score, max, tracked, points, origin };
  }, [shapes, destinations]);

  const line = (a: [number, number], b: [number, number]) => view?.path({ type: "LineString", coordinates: [a, b] }) ?? undefined;

  return (
    <section className="overflow-hidden rounded-xl border border-[#d9e1e8] bg-[#fff] text-[#1d2d3e]" data-bbos-theme>
      <header className="flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-3 sm:px-5">
        <div className="min-w-0">
          <h2 className="text-[16px] font-bold">Para onde a Bispo já mandou café</h2>
          <p className="text-[12px] text-[#556b82]">Amostras, negócios e envios saindo de Londrina · clique num destino para abrir</p>
        </div>
        <div className="ml-auto flex flex-wrap items-center gap-2">
          {onSync && shipments.length > 0 && (
            <button type="button" onClick={onSync} disabled={syncing}
              className="inline-flex min-h-8 items-center gap-1.5 rounded-lg border border-[#d9e1e8] bg-[#fff] px-3 text-[12.5px] font-semibold text-[#0a6ed1] hover:bg-[#f7f9fb] disabled:opacity-60">
              <RefreshCw size={13} className={syncing ? "animate-spin" : undefined} />{syncing ? "Consultando…" : "Atualizar rastreio"}
            </button>
          )}
          <div role="group" aria-label="Mostrar" className="inline-flex overflow-hidden rounded-lg border border-[#d9e1e8]">
            {([["all", "Tudo"], ["sample", "Amostras"], ["deal", "Negócios e envios"]] as Array<[Filter, string]>).map(([key, label]) => (
              <button key={key} type="button" aria-pressed={filter === key} onClick={() => setFilter(key)}
                className={`border-r border-[#d9e1e8] px-3 py-1.5 text-[12.5px] font-semibold last:border-r-0 ${filter === key ? "bg-[#e8f1fb] text-[#0a6ed1]" : "text-[#556b82] hover:bg-[#f7f9fb]"}`}>
                {label}
              </button>
            ))}
          </div>
        </div>
      </header>

      <dl className="grid grid-cols-2 border-t border-[#d9e1e8] sm:grid-cols-3 lg:grid-cols-5">
        {[
          { label: "Destinos", value: String(destinations.length), note: `${countries.size} ${countries.size === 1 ? "país" : "países"}` },
          { label: "Envios a caminho", value: String(moving.length), note: moving.length ? [...new Set(moving.map(({ s }) => (s.carrier ? CARRIER_NAME[s.carrier] ?? s.carrier : "transportadora")))].join(", ") : "nenhum agora", strong: moving.length > 0 },
          { label: "Amostras a caminho", value: String(samplesMoving), note: samplesMoving ? "rastreio automático" : "nenhuma agora" },
          { label: "Negócios", value: String(deals), note: "contratos e pedidos" },
          { label: "Entregues", value: String(shipments.length - moving.length + destinations.reduce((t, d) => t + d.samplesDelivered, 0)), note: "envios e amostras" },
        ].map((k) => (
          <div key={k.label} className="border-b border-r border-[#d9e1e8] px-4 py-2.5 sm:px-5 lg:border-b-0 lg:last:border-r-0">
            <dt className="text-[10.5px] font-bold uppercase tracking-[.06em] text-[#556b82]">{k.label}</dt>
            <dd className={`mt-0.5 text-[17px] font-bold ${k.strong ? "text-[#0a6ed1]" : ""}`}>{k.value}</dd>
            <dd className="truncate text-[11.5px] text-[#556b82]">{k.note}</dd>
          </div>
        ))}
      </dl>

      <div className="grid border-t border-[#d9e1e8] lg:grid-cols-[2fr_1fr]">
        <div className="relative border-b border-[#d9e1e8] bg-gradient-to-b from-[#f7f9fb] to-[#fff] p-3 lg:border-b-0 lg:border-r">
          {failed ? (
            <p className="p-10 text-center text-sm text-[#556b82]">Não foi possível carregar o mapa agora.</p>
          ) : !view ? (
            <div className="aspect-[960/470] w-full animate-pulse rounded-lg bg-[#eef1f4]" />
          ) : (
            <svg viewBox={`0 0 ${WIDTH} ${HEIGHT}`} className="block h-auto w-full" role="img" aria-label="Mapa-múndi com as rotas de amostras, negócios e envios saindo de Londrina">
              <path d={view.path(geoGraticule10()) ?? undefined} fill="none" stroke="#e6ebf0" strokeWidth={0.5} />
              {shapes!.countries.map((country) => {
                const id = String(country.id);
                const v = view.score.get(id) ?? 0;
                const isTracked = view.tracked.has(id);
                const isSelected = !!current && ISO_NUMERIC[current.country] === id;
                const fill = isTracked || isSelected ? NAVY : v ? STEPS[Math.min(3, Math.floor(Math.sqrt(v / view.max) * 4 - 1e-9))]! : id === BRAZIL ? "#e8eef4" : "#eef1f4";
                return <path key={id + country.properties.name} d={view.path(country) ?? undefined} fill={fill}
                  stroke={v ? AMBER : "#fff"} strokeWidth={isTracked || isSelected ? 1.6 : v ? 1 : 0.6} strokeLinejoin="round" />;
              })}
              <path d={view.path(shapes!.borders) ?? undefined} fill="none" stroke="#fff" strokeWidth={0.4} opacity={0.7} />

              {/* Samples and deals: dashed amber from Londrina (moving while a sample is on the way). */}
              {view.points.map(({ d, coords }) => {
                if (!coords) return null;
                const showSample = filter !== "deal" && d.samplesOnTheWay + d.samplesDelivered > 0;
                const showDeal = filter !== "sample" && d.deals > 0 && !d.shipments.length;
                if (!showSample && !showDeal) return null;
                return (
                  <path key={`route-${d.key}`} d={line(ORIGIN.coords, coords)} fill="none" stroke={AMBER} strokeWidth={1.5}
                    strokeDasharray="4 4" opacity={0.9} className={showSample && d.samplesOnTheWay ? "export-route-moving" : undefined} />
                );
              })}

              {/* Shipments with tracking: one segment and one circle per checkpoint. */}
              {filter !== "sample" && view.points.map(({ d, coords }) => coords && d.shipments.map((s, index) => {
                // The goods sit where the carrier last placed them; with no place yet, estimated from the stage.
                const pos = shipmentPosition(s, { country: d.country, coords });
                const here = pos.coords ?? (geoInterpolate(ORIGIN.coords, coords)(routeProgress(s)) as [number, number]);
                const along = geoInterpolate(ORIGIN.coords, here);
                const arrived = s.stage === "DELIVERED";
                const n = Math.max(1, s.events.length);
                const marks = Array.from({ length: n }, (_, k) => (k + 1) / n);
                const depth = Math.min(1, 0.35 + n * 0.08);
                const offset = index * 4;
                const latest = view.projection(here);
                const nearOrigin = latest && view.origin ? Math.hypot(latest[0] - view.origin[0], latest[1] - view.origin[1]) < 30 : false;
                return (
                  <g key={`ship-${s.orderId}`} transform={offset ? `translate(0,${offset})` : undefined}>
                    {!arrived && (
                      <path d={line(here, coords)} fill="none" stroke={AMBER} strokeWidth={2} strokeDasharray="5 5" opacity={0.75} className="export-route-moving" />
                    )}
                    {marks.map((t, k) => (
                      <path key={k} d={line(along(k ? marks[k - 1]! : 0) as [number, number], along(t) as [number, number])} fill="none"
                        stroke={amberShade(((k + 1) / n) * depth)} strokeWidth={4} strokeLinecap="round" />
                    ))}
                    {s.events.length > 0 && !nearOrigin && marks.map((t, k) => {
                      const xy = view.projection(along(t) as [number, number]);
                      if (!xy) return null;
                      const e = s.events[k];
                      return (
                        <circle key={`m${k}`} cx={xy[0]} cy={xy[1]} r={k === n - 1 ? 6 : 4.6} fill={amberShade(((k + 1) / n) * depth)} stroke="#fff" strokeWidth={1.4}>
                          {e && <title>{`${dateBr(e.at, true)} · ${e.description}${e.location ? ` · ${e.location}` : ""}`}</title>}
                        </circle>
                      );
                    })}
                    {!arrived && latest && (
                      <>
                        <circle cx={latest[0]} cy={latest[1]} r={6} fill={amberShade(depth)} stroke="#fff" strokeWidth={1.6}>
                          <title>{pos.place ? `Agora: ${pos.place}${pos.at ? ` · ${dateBr(pos.at, true)}` : ""}` : "Posição estimada pela etapa do envio"}</title>
                        </circle>
                        <circle cx={latest[0]} cy={latest[1]} r={10} fill="none" stroke={amberShade(depth)} strokeWidth={1.8} className="export-pulse" />
                        {!nearOrigin && pos.place && (
                          <text x={latest[0] + 12} y={latest[1] + 5} fontSize={14} fontWeight={700} fill={INK} stroke="#fff" strokeWidth={3.2} paintOrder="stroke">
                            {`Agora: ${pos.place}`}
                          </text>
                        )}
                      </>
                    )}
                  </g>
                );
              }))}

              {view.points.map(({ d, xy, r }) => {
                if (!xy) return null;
                const hidden = (filter === "sample" && !(d.samplesOnTheWay + d.samplesDelivered)) || (filter === "deal" && !d.deals && !d.shipments.length);
                if (hidden) return null;
                const active = selected === d.key;
                const tracked = d.shipments.some(isOnTheWay);
                return (
                  <g key={`pin-${d.key}`} transform={`translate(${xy[0]},${xy[1]})`} className="cursor-pointer"
                    onClick={() => setSelected(active ? null : d.key)} onMouseEnter={() => setHover(d.key)} onMouseLeave={() => setHover(null)}
                    role="button" tabIndex={0} aria-label={`${d.city || countryName(d.country)}: ${destinationNote(d)}`}
                    onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); setSelected(active ? null : d.key); } }}>
                    {tracked && <circle r={r + 9} fill="none" stroke={AMBER} strokeWidth={1.6} className="export-pulse" />}
                    <circle r={r + 4} fill={AMBER} opacity={0.22} />
                    <circle r={r} fill={active ? INK : AMBER} stroke="#fff" strokeWidth={1.8} />
                    <text x={r + 11} y={-5} fontSize={17} fontWeight={800} fill={INK} stroke="#fff" strokeWidth={3.2} paintOrder="stroke">{d.city || countryName(d.country)}</text>
                    <text x={r + 11} y={13} fontSize={14.5} fill={hover === d.key || active ? INK : MUTE} stroke="#fff" strokeWidth={3.2} paintOrder="stroke">{destinationNote(d)}</text>
                  </g>
                );
              })}
              {view.origin && (
                <g transform={`translate(${view.origin[0]},${view.origin[1]})`}>
                  <circle r={9} fill={AMBER} opacity={0.25} />
                  <circle r={5.5} fill={INK} stroke="#fff" strokeWidth={2} />
                  <text x={11} y={19} fontSize={16} fontWeight={800} fill={INK} stroke="#fff" strokeWidth={3.2} paintOrder="stroke">{ORIGIN.name}</text>
                  {atOrigin > 0 && (
                    <text x={11} y={36} fontSize={14} fontWeight={700} fill={AMBER_TEXT} stroke="#fff" strokeWidth={3.2} paintOrder="stroke">
                      {atOrigin === 1 ? "carga saindo daqui" : `${atOrigin} cargas saindo daqui`}
                    </text>
                  )}
                </g>
              )}
            </svg>
          )}
          <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 px-1 text-[11px] text-[#556b82]">
            <span className="inline-flex items-center gap-1.5">sem atividade <i className="inline-block h-2.5 w-4 rounded-sm bg-[#eef1f4]" />{STEPS.map((s) => <i key={s} className="inline-block h-2.5 w-4 rounded-sm" style={{ background: s }} />)} mais atividade</span>
            <span className="inline-flex items-center gap-1.5"><i className="inline-block h-2.5 w-4 rounded-sm" style={{ background: NAVY, outline: `1.5px solid ${AMBER}` }} />destino de envio a caminho</span>
            <span className="inline-flex items-center gap-1.5"><i className="inline-block w-5 border-t-2 border-dashed" style={{ borderColor: AMBER }} />rota de Londrina</span>
            <span className="inline-flex items-center gap-1.5">
              <i className="inline-block h-[3px] w-7 rounded" style={{ background: `linear-gradient(90deg, ${amberShade(0.15)}, ${amberShade(1)})` }} />
              <i className="inline-block size-2 rounded-full" style={{ background: amberShade(0.9) }} />cada ponto do rastreio escurece a rota
            </span>
          </div>
        </div>

        <aside className="min-w-0 p-4 sm:p-5">
          {current ? (
            <DestinationDetail d={current} onClose={() => setSelected(null)} />
          ) : (
            <>
              <h3 className="text-[13.5px] font-bold">A caminho agora</h3>
              {moving.length === 0 && samplesMoving === 0 ? (
                <p className="mt-2 text-[12.5px] text-[#556b82]">Nenhum envio a caminho. Quando um pedido de exportação ganhar código de rastreio, ele aparece aqui e no mapa.</p>
              ) : (
                <div className="mt-2 space-y-2">
                  {moving.map(({ s, d }) => <ShipmentCard key={s.orderId} s={s} d={d} compact onOpen={() => setSelected(d.key)} />)}
                  {destinations.filter((d) => d.samplesOnTheWay > 0).map((d) => (
                    <button key={`smp-${d.key}`} type="button" onClick={() => setSelected(d.key)}
                      className="flex w-full items-center gap-2.5 rounded-lg border border-[#d9e1e8] px-3 py-2 text-left hover:bg-[#f7f9fb]">
                      <span className="text-lg" aria-hidden>{flag(d.country)}</span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[13px] font-semibold">{d.buyers.join(", ")}</span>
                        <span className="block text-[11.5px] text-[#556b82]">{d.samplesOnTheWay} {d.samplesOnTheWay === 1 ? "amostra" : "amostras"} a caminho de {d.city || countryName(d.country)}</span>
                      </span>
                    </button>
                  ))}
                </div>
              )}
              {syncMessage && <p className="mt-2 text-[11.5px] text-[#556b82]">{syncMessage}</p>}
              <h3 className="mt-4 text-[13.5px] font-bold">Destinos</h3>
              {destinations.length ? (
                <div className="mt-1">
                  {destinations.map((d) => (
                    <button key={d.key} type="button" onClick={() => setSelected(d.key)}
                      className="flex w-full items-center gap-2.5 border-b border-[#eef1f4] py-2 text-left last:border-b-0 hover:bg-[#f7f9fb]">
                      <span className="text-lg" aria-hidden>{flag(d.country)}</span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[13px] font-semibold">{countryName(d.country)}{d.city ? ` · ${d.city}` : ""}</span>
                        <span className="block truncate text-[11.5px] text-[#556b82]">{destinationNote(d)}</span>
                      </span>
                    </button>
                  ))}
                </div>
              ) : (
                <p className="mt-1 text-[12.5px] text-[#556b82]">Cadastre uma amostra ou um contrato para o destino aparecer no mapa.</p>
              )}
            </>
          )}
        </aside>
      </div>
      <style>{`.export-route-moving{animation:export-route 1.4s linear infinite}@keyframes export-route{to{stroke-dashoffset:-20}}
.export-pulse{transform-box:fill-box;transform-origin:center;animation:export-pulse 2s ease-out infinite}@keyframes export-pulse{0%{opacity:.9;transform:scale(.7)}100%{opacity:0;transform:scale(1.6)}}
@media (prefers-reduced-motion:reduce){.export-route-moving,.export-pulse{animation:none}}`}</style>
    </section>
  );
}

function DestinationDetail({ d, onClose }: { d: Destination; onClose: () => void }) {
  return (
    <div>
      <div className="flex items-start gap-2">
        <span className="text-2xl leading-none" aria-hidden>{flag(d.country)}</span>
        <div className="min-w-0 flex-1">
          <h3 className="text-[15px] font-bold">{d.city ? `${d.city} · ` : ""}{countryName(d.country)}</h3>
          <p className="truncate text-[12px] text-[#556b82]">{d.buyers.join(", ")}</p>
        </div>
        <button type="button" onClick={onClose} aria-label="Fechar destino" className="rounded-md p-1 text-[#556b82] hover:bg-[#f7f9fb]"><X size={16} /></button>
      </div>
      <dl className="mt-3 grid grid-cols-3 overflow-hidden rounded-lg border border-[#d9e1e8] text-center">
        {[["Negócios", d.deals], ["Amostras a caminho", d.samplesOnTheWay], ["Amostras entregues", d.samplesDelivered]].map(([label, value]) => (
          <div key={label as string} className="border-r border-[#d9e1e8] px-2 py-2 last:border-r-0">
            <dt className="text-[10px] font-bold uppercase tracking-[.05em] text-[#556b82]">{label}</dt>
            <dd className="text-[16px] font-bold">{value}</dd>
          </div>
        ))}
      </dl>
      {d.shipments.length > 0 ? (
        <div className="mt-3 space-y-2">{d.shipments.map((s) => <ShipmentCard key={s.orderId} s={s} d={d} />)}</div>
      ) : (
        <p className="mt-3 text-[12.5px] text-[#556b82]">Nenhum pedido com rastreio para este destino. O código entra na ficha do pedido, em Transporte internacional.</p>
      )}
      <div className="mt-3 flex flex-wrap gap-3 text-[12.5px] font-semibold">
        <Link href="/exportacoes/amostras" className="text-[#0a6ed1] hover:underline">Ver amostras</Link>
        <Link href="/exportacoes/contratos" className="text-[#0a6ed1] hover:underline">Ver contratos</Link>
      </div>
    </div>
  );
}

function ShipmentCard({ s, d, compact = false, onOpen }: { s: MapShipment; d: Destination; compact?: boolean; onOpen?: () => void }) {
  const stageIndex = s.stage ? STAGES.indexOf(s.stage) : -1;
  const carrier = s.carrier ? CARRIER_NAME[s.carrier] ?? s.carrier : "Transportadora";
  const latest = s.events[s.events.length - 1];
  const delivered = s.stage === "DELIVERED";
  return (
    <div className="rounded-lg border border-[#d9e1e8] px-3 py-2.5">
      <div className="flex items-center gap-2">
        <span className="text-lg" aria-hidden>{flag(d.country)}</span>
        <div className="min-w-0 flex-1">
          {onOpen ? (
            <button type="button" onClick={onOpen} className="block max-w-full truncate text-left text-[13px] font-bold hover:text-[#0a6ed1]">{s.code} · {d.city || countryName(d.country)}</button>
          ) : (
            <Link href={`/pedidos?pedido=${encodeURIComponent(s.orderId)}`} className="block truncate text-[13px] font-bold text-[#0a6ed1] hover:underline">Pedido {s.code}</Link>
          )}
          <p className="truncate text-[11.5px] text-[#556b82]">{s.customerName ?? d.buyers[0]}{s.modeLabel ? ` · ${s.modeLabel.toLowerCase()}` : ""}</p>
        </div>
        <span className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-bold ${s.problem ? "bg-[#fdecea] text-[#aa0808]" : delivered ? "bg-[#eaf4ec] text-[#256f3a]" : "bg-[#e8f1fb] text-[#0a6ed1]"}`}>
          {s.problem ? "ocorrência" : shipmentNote(s).split(" (")[0]}
        </span>
      </div>
      <p className="mt-1.5 flex flex-wrap items-center gap-x-2 text-[12px]">
        <span className="text-[#556b82]">{carrier}</span>
        <span className="font-mono font-semibold tracking-[.02em]">{s.trackingCode}</span>
        {s.trackingUrl && (
          <a href={s.trackingUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 font-semibold text-[#0a6ed1] hover:underline">
            abrir na {carrier}<ExternalLink size={12} />
          </a>
        )}
      </p>
      <ol className="mt-2 grid grid-cols-4 gap-1" aria-label="Etapas do envio">
        {STAGES.map((stage, i) => (
          <li key={stage} className="min-w-0">
            <span className="block h-1.5 rounded-full" style={{ background: i <= stageIndex ? (delivered ? GREEN : i === stageIndex ? BLUE : amberShade(0.55)) : "#e6ebf0" }} />
            <span className={`mt-1 block truncate text-[10.5px] ${i === stageIndex ? "font-bold text-[#1d2d3e]" : "text-[#556b82]"}`}>{STAGE_LABEL[stage]}</span>
          </li>
        ))}
      </ol>
      <p className="mt-1.5 text-[11.5px] text-[#556b82]">
        Enviado {dateBr(s.shippedAt)}{delivered && s.deliveredAt ? ` · entregue ${dateBr(s.deliveredAt)}` : ""}
        {s.events.length > 0 ? ` · ${s.events.length} ${s.events.length === 1 ? "ponto" : "pontos"} no rastreio` : ""}
      </p>
      {s.problem && <p className="mt-1 text-[12px] font-semibold" style={{ color: RED }}>{s.problem}</p>}
      {!compact && s.events.length > 0 && (
        <ol className="mt-2 space-y-1.5 border-l-2 border-[#e6ebf0] pl-3">
          {[...s.events].reverse().slice(0, 6).map((e, i) => (
            <li key={`${e.at}-${i}`} className="relative text-[12px]">
              <i className="absolute -left-[17px] top-1 inline-block size-2 rounded-full border border-[#fff]" style={{ background: i === 0 ? amberShade(1) : amberShade(0.45) }} />
              <span className={i === 0 ? "font-semibold" : ""}>{e.description}</span>
              <span className="block text-[11px] text-[#556b82]">{dateBr(e.at, true)}{e.location ? ` · ${e.location}` : ""}</span>
            </li>
          ))}
        </ol>
      )}
      {!delivered && latest && (
        <p className="mt-1.5 truncate text-[12px]">
          <b>Onde está:</b> {latest.location ? placeLabel(latest.location) : latest.description} · {dateBr(latest.at, true)}
          {latest.location ? <span className="text-[#556b82]"> · {latest.description}</span> : null}
        </p>
      )}
      {!compact && !s.events.length && (
        <p className="mt-1.5 text-[11.5px] text-[#556b82]">{s.syncedAt ? "A transportadora ainda não mandou os pontos do caminho." : "O BBOS consulta a transportadora sozinho; os pontos aparecem aqui e no mapa."}</p>
      )}
      {s.syncedAt && <p className="mt-1 text-[10.5px] text-[#556b82]">Consultado {dateBr(s.syncedAt, true)}</p>}
    </div>
  );
}
