"use client";

import "leaflet/dist/leaflet.css";
import { useEffect, useRef, useState } from "react";
import type { FieldPlace, FieldStop } from "@/lib/field-analytics";

/**
 * Mapa de ruas do campo (Leaflet + OpenStreetMap/CARTO): trajeto do GPS,
 * paradas (com cliente, com pedido, parado fora) e os clientes e prospects
 * com localização. Cada camada liga e desliga.
 */
export type Layer = "trajeto" | "paradas" | "clientes" | "prospects";
const LAYERS: Array<[Layer, string, string]> = [
  ["trajeto", "Trajeto", "#1f5f8b"],
  ["paradas", "Paradas", "#1f6b4f"],
  ["clientes", "Clientes", "#0e191d"],
  ["prospects", "Prospects", "#d9a91a"],
];

export function FieldMap({ tracks, stops, places, height = 460 }: { tracks: Array<{ date: string; path: Array<[number, number]> }>; stops: FieldStop[]; places: FieldPlace[]; height?: number }) {
  const box = useRef<HTMLDivElement | null>(null);
  const map = useRef<import("leaflet").Map | null>(null);
  const groups = useRef<Partial<Record<Layer, import("leaflet").LayerGroup>>>({});
  const [on, setOn] = useState<Record<Layer, boolean>>({ trajeto: true, paradas: true, clientes: true, prospects: false });
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void import("leaflet").then((L) => {
      if (cancelled || !box.current || map.current) return;
      const m = L.map(box.current, { zoomControl: true, attributionControl: true, scrollWheelZoom: false });
      L.tileLayer("https://{s}.basemaps.cartocdn.com/light_all/{z}/{x}/{y}{r}.png", {
        maxZoom: 19,
        attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> &copy; <a href="https://carto.com/attributions">CARTO</a>',
      }).addTo(m);
      const g = {
        trajeto: L.layerGroup(), paradas: L.layerGroup(), clientes: L.layerGroup(), prospects: L.layerGroup(),
      };
      for (const t of tracks) if (t.path.length > 1) L.polyline(t.path, { color: "#1f5f8b", weight: 3, opacity: 0.55 }).bindTooltip(`Trajeto de ${t.date.slice(8, 10)}/${t.date.slice(5, 7)}`).addTo(g.trajeto);
      for (const s of stops) {
        const color = s.hadOrder ? "#1f6b4f" : s.place ? "#5fa57f" : "#c2410c";
        const label = s.place ? `${s.place.name} · ${Math.round(s.minutes)} min${s.hadOrder ? " · com pedido" : ""}` : `Parado ${Math.round(s.minutes)} min fora de cliente`;
        L.circleMarker([s.lat, s.lng], { radius: Math.min(14, 5 + Math.sqrt(s.minutes)), color: "#fff", weight: 2, fillColor: color, fillOpacity: 0.9 }).bindTooltip(label).addTo(g.paradas);
      }
      for (const p of places) {
        const layer = p.kind === "CUSTOMER" ? g.clientes : g.prospects;
        const fill = p.kind === "CUSTOMER" ? (p.daysSinceOrder != null && p.daysSinceOrder > 45 ? "#b45309" : "#0e191d") : "#d9a91a";
        L.circleMarker([p.lat, p.lng], { radius: 4.5, color: p.visited ? "#1f6b4f" : "#fff", weight: p.visited ? 2.5 : 1.5, fillColor: fill, fillOpacity: 0.85 })
          .bindTooltip(`${p.name}${p.city ? ` · ${p.city}` : ""}${p.kind === "CUSTOMER" && p.daysSinceOrder != null ? ` · último pedido há ${p.daysSinceOrder} dias` : ""}${p.visited ? " · visitado" : ""}`)
          .addTo(layer);
      }
      groups.current = g;
      const all: Array<[number, number]> = [...tracks.flatMap((t) => t.path), ...stops.map((s) => [s.lat, s.lng] as [number, number])];
      const fit = all.length ? all : places.map((p) => [p.lat, p.lng] as [number, number]);
      if (fit.length) m.fitBounds(L.latLngBounds(fit).pad(0.15));
      else m.setView([-23.31, -51.16], 11);
      map.current = m;
      setReady(true);
    });
    return () => {
      cancelled = true;
      map.current?.remove();
      map.current = null;
    };
  }, [tracks, stops, places]);

  useEffect(() => {
    const m = map.current;
    if (!m) return;
    for (const [key] of LAYERS) {
      const g = groups.current[key];
      if (!g) continue;
      if (on[key]) g.addTo(m);
      else g.remove();
    }
  }, [on, ready]);

  return (
    <div>
      <div className="mb-2 flex flex-wrap items-center gap-1.5" role="group" aria-label="Camadas do mapa">
        {LAYERS.map(([key, label, color]) => (
          <button key={key} type="button" aria-pressed={on[key]} onClick={() => setOn((v) => ({ ...v, [key]: !v[key] }))}
            className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[12.5px] font-bold ${on[key] ? "border-stone-900 bg-white text-stone-900 shadow-sm" : "border-stone-200 bg-stone-50 text-stone-400 line-through"}`}>
            <i aria-hidden className="size-2.5 rounded-full" style={{ background: color }} />{label}
          </button>
        ))}
      </div>
      <div ref={box} className="relative z-0 w-full overflow-hidden rounded-[14px] border border-stone-200 bg-stone-100" style={{ height }} />
      <p className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[12px] text-stone-500">
        <span><i className="mr-1 inline-block size-2.5 rounded-full bg-[#1f6b4f] align-middle" />parada com pedido</span>
        <span><i className="mr-1 inline-block size-2.5 rounded-full bg-[#5fa57f] align-middle" />em cliente/prospect, sem pedido</span>
        <span><i className="mr-1 inline-block size-2.5 rounded-full bg-[#c2410c] align-middle" />parado fora de cliente</span>
        <span><i className="mr-1 inline-block size-2.5 rounded-full bg-[#b45309] align-middle" />cliente sem pedido há +45 dias</span>
        <span>bolinha maior = parada mais longa · contorno verde = visitado</span>
      </p>
    </div>
  );
}
