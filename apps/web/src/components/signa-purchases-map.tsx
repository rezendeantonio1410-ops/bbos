"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import brazilMap from "@svg-maps/brazil";
import { MapPinned } from "lucide-react";
import type { SignaStatePurchase } from "@/lib/signa-region-map";

type Metric = "revenue" | "volumeKg";
type StateShape = { id: string; name: string; path: string };
type MapData = { viewBox: string; locations: StateShape[] };

const map = brazilMap as unknown as MapData;
const brl = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
const kg = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 1 });

// Coffee-green scale: light leaf → deep roasted green.
const LOW = [94, 99, 60];
const HIGH = [160, 135, 46];
function shade(intensity: number) {
  const t = Math.max(0, Math.min(1, intensity));
  const mix = LOW.map((low, index) => Math.round(low + ((HIGH[index] ?? low) - low) * t));
  return `rgb(${mix.join(",")})`;
}
const formatMetric = (metric: Metric, value: number) =>
  metric === "revenue" ? brl.format(value) : `${kg.format(value)} kg`;

/**
 * Real-geography purchases map for the partner portal: choropleth by value
 * or volume, proportional markers where there are purchases, hover/tap details
 * with top cities and a ranking. Respects prefers-reduced-motion.
 * State outlines: svg-maps by Victor Cazanave (CC BY 4.0).
 */
export function SignaPurchasesMap({ states, deliveryOnly = false }: { states: SignaStatePurchase[]; deliveryOnly?: boolean }) {
  const [metric, setMetric] = useState<Metric>("revenue");
  const [active, setActive] = useState<string | null>(null);
  const [centers, setCenters] = useState<Record<string, { x: number; y: number }>>({});
  const pathRefs = useRef<Record<string, SVGPathElement | null>>({});

  const byUf = useMemo(() => new Map(states.map((state) => [state.uf, state])), [states]);
  const max = useMemo(() => Math.max(1e-9, ...states.map((state) => state[metric])), [states, metric]);
  const ranked = useMemo(() => [...states].sort((a,b)=>b[metric]-a[metric]), [states,metric]);
  const total = useMemo(() => states.reduce((sum, state) => sum + state[metric], 0), [states, metric]);
  const selected = (active && byUf.get(active)) || ranked[0] || null;
  const selectedName = map.locations.find((location) => location.id.toUpperCase() === selected?.uf)?.name;

  useEffect(() => {
    const next: Record<string, { x: number; y: number }> = {};
    for (const [uf, element] of Object.entries(pathRefs.current)) {
      if (!element) continue;
      const box = element.getBBox();
      next[uf] = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
    }
    // Small manual nudges where the bounding-box center falls off the land.
    if (next.RJ) next.RJ = { x: next.RJ.x + 4, y: next.RJ.y - 2 };
    if (next.PE) next.PE = { x: next.PE.x + 18, y: next.PE.y };
    setCenters(next);
  }, [states]);

  return (
    <section aria-label="Mapa de compras por estado" className="overflow-hidden rounded-[4px] border border-[#24354f] bg-[#18253d] text-white">
      <style>{`.signa-state { transition: fill .15s; outline: none; } .signa-state:hover, .signa-state:focus-visible, .signa-state[data-active="true"] { stroke: #f3cf55; stroke-width: 3; }`}</style>
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#394861] px-4 py-4 sm:px-5">
        <div>
          <p className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-[.16em] text-[#f3cf55]"><MapPinned size={14} aria-hidden /> Mapa de compras</p>
          <h4 className="mt-1 text-lg font-semibold text-white">Distribuição dos pedidos no Brasil</h4>
          <p className="text-xs text-[#c1cedf]">Por endereço informado no pedido · selecione uma UF no mapa ou no ranking</p>
          {deliveryOnly && <p className="mt-1 text-xs font-semibold text-[#f3cf55]">Pedidos sem cliente final aparecem na cidade de entrega (a própria Signa). Informe o cliente final no pedido para distinguir a carteira comercial das entregas à Signa.</p>}
        </div>
        <div role="group" aria-label="Medida do mapa" className="flex rounded-full bg-[#2a3a54] p-1 text-xs font-semibold">
          {([["revenue", "Valor"], ["volumeKg", "Volume (kg)"]] as const).map(([value, label]) => (
            <button key={value} type="button" aria-pressed={metric === value} onClick={() => setMetric(value)}
              className={`rounded-[4px] px-3 py-2 transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#f3cf55] ${metric === value ? "bg-[#111e32] text-white shadow" : "text-white"}`}>{label}</button>
          ))}
        </div>
      </div>

      {states.length === 0 ? (
        <p className="p-6 text-sm text-[#c1cedf]">Ainda não há pedidos com cidade/UF de entrega neste período.</p>
      ) : (
        <div className="grid gap-4 p-4 sm:p-5 lg:grid-cols-[minmax(0,1.6fr)_minmax(260px,1fr)]">
          <div className="relative">
            <svg viewBox={map.viewBox} role="group" aria-label="Mapa do Brasil com compras por estado" className="h-auto w-full max-h-[560px]" data-testid="signa-purchases-map">
              <g>
                {map.locations.map((location) => {
                  const uf = location.id.toUpperCase();
                  const data = byUf.get(uf);
                  const value = data?.[metric] ?? 0;
                  const label = data
                    ? `${location.name}: ${formatMetric(metric, value)}, ${data.orders} pedido(s), ${data.customers} cliente(s)`
                    : `${location.name}: sem compras`;
                  return (
                    <path
                      key={uf}
                      ref={(element) => { pathRefs.current[uf] = element; }}
                      d={location.path}
                      className="signa-state cursor-pointer"
                      data-active={selected?.uf === uf ? "true" : "false"}
                      fill={data ? shade(0.25 + 0.75 * Math.sqrt(value / max)) : "#263853"}
                      stroke={data ? "#ddc454" : "#52627b"}
                      strokeWidth={1.2}
                      tabIndex={data ? 0 : -1}
                      role={data ? "button" : undefined}
                      aria-pressed={data ? selected?.uf === uf : undefined}
                      aria-label={label}
                      onKeyDown={event=>{if(data&&(event.key==="Enter"||event.key===" ")){event.preventDefault();setActive(uf);}}}
                      onFocus={() => data && setActive(uf)}
                      onClick={() => data && setActive(uf)}
                    >
                      <title>{label}</title>
                    </path>
                  );
                })}
              </g>
              {states.map((state) => {
                const center = centers[state.uf];
                if (!center) return null;
                const radius = 7 + 12 * Math.sqrt(Math.max(0,state[metric]) / max);
                return (
                  <g key={state.uf} pointerEvents="none">
                    <circle cx={center.x} cy={center.y} r={radius} fill="#f3cf55" fillOpacity=".85" stroke="#0E191D" strokeOpacity=".35" />
                    <text x={center.x} y={center.y + 3.5} textAnchor="middle" fontSize="10" fontWeight="700" fill="#111e32">{state.uf}</text>
                  </g>
                );
              })}
            </svg>
            <div className="mt-2 flex flex-wrap items-center gap-3 text-[11px] text-[#c1cedf]">
              <span className="flex items-center gap-1.5"><i className="h-2.5 w-10 rounded-full" style={{ background: `linear-gradient(90deg, ${shade(0.25)}, ${shade(1)})` }} />menor → maior {metric === "revenue" ? "valor" : "volume"}</span>
              <span className="flex items-center gap-1.5"><i className="size-2.5 rounded-full bg-[#f3cf55]" />círculo proporcional à medida selecionada</span>
              <span className="flex items-center gap-1.5"><i className="size-2.5 rounded-full bg-[#263853]" />sem pedidos informados</span>
            </div>
          </div>

          <div className="space-y-4">
            {selected && (
              <div className="rounded-xl bg-[#111e32] p-4 text-white shadow-lg" aria-live="polite">
                <p className="text-[11px] font-bold uppercase tracking-[.14em] text-[#9fd3b4]">{selected.uf}</p>
                <p className="text-xl font-semibold">{selectedName ?? selected.uf}</p>
                <dl className="mt-3 grid grid-cols-2 gap-3 text-sm">
                  <div><dt className="text-[11px] text-white/60">Valor</dt><dd className="font-semibold tabular-nums">{brl.format(selected.revenue)}</dd></div>
                  <div><dt className="text-[11px] text-white/60">Volume</dt><dd className="font-semibold tabular-nums">{kg.format(selected.volumeKg)} kg</dd></div>
                  <div><dt className="text-[11px] text-white/60">Pedidos</dt><dd className="font-semibold">{selected.orders}</dd></div>
                  <div><dt className="text-[11px] text-white/60">Clientes informados</dt><dd className="font-semibold">{selected.customers}</dd></div>
                </dl>
                {selected.cities.length > 0 && <ul className="mt-3 space-y-1.5 border-t border-white/10 pt-3 text-xs">
                  {[...selected.cities].sort((a,b)=>b[metric]-a[metric]).map((city) => (
                    <li key={city.city} className="grid grid-cols-[1fr_auto] items-center gap-2">
                      <span className="truncate">{city.city}</span>
                      <span className="tabular-nums text-white/80">{formatMetric(metric, city[metric])}</span>
                      <span className="col-span-2 h-1.5 overflow-hidden rounded-full bg-white/10"><span className="block h-full rounded-full bg-[#f3cf55]" style={{ width: `${Math.max(0, (city[metric] / Math.max(1e-9, selected[metric])) * 100)}%` }} /></span>
                    </li>
                  ))}
                </ul>}
              </div>
            )}
            <div>
              <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-[#c1cedf]">Ranking por {metric === "revenue" ? "valor" : "volume"}</p>
              <ol className="space-y-2">
                {ranked.map((state, index) => (
                  <li key={state.uf}>
                    <button type="button" onClick={() => setActive(state.uf)} aria-pressed={selected?.uf === state.uf} className={`grid w-full grid-cols-[22px_34px_1fr_auto] items-center gap-2 rounded-lg px-2 py-1.5 text-left text-sm transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#f3cf55] hover:bg-[#2a3a54] ${selected?.uf === state.uf ? "bg-[#2a3a54]" : ""}`}>
                      <span className="text-xs font-bold text-[#b7c4d7]">{index + 1}</span>
                      <span className="font-semibold text-white">{state.uf}</span>
                      <span className="h-2 overflow-hidden rounded-full bg-[#263853]"><span className="block h-full rounded-full bg-[#f3cf55]" style={{ width: `${Math.max(0, (state[metric] / max) * 100)}%` }} /></span>
                      <span className="text-xs tabular-nums text-[#c1cedf]">{total ? Math.round((state[metric] / total) * 100) : 0}%</span>
                    </button>
                  </li>
                ))}
              </ol>
            </div>
          </div>
        </div>
      )}
      <p className="border-t border-[#394861] px-4 py-2 text-[10px] text-[#b7c4d7] sm:px-5">Valores de pedidos, não de notas fiscais ou pagamentos. Contornos dos estados: svg-maps (Victor Cazanave), licença CC BY 4.0.</p>
    </section>
  );
}
