"use client";

import * as React from "react";
import { geoCentroid, geoCircle, geoDistance, geoGraticule10, geoInterpolate, geoOrthographic, geoPath } from "d3-geo";
import { ChevronLeft, ChevronRight, Play } from "lucide-react";
import {
  ORIGIN,
  destinationNote,
  isOnTheWay,
  routeProgress,
  shipmentPosition,
  type Destination,
  type MapShipment,
} from "@/lib/export-map";
import { checkpointLabel, destinationZone, distanceKm, focusRotation, localClock, nightCenter } from "@/lib/export-globe";
import { countryName } from "@/lib/exports";
import { AMBER, BLUE, BRAZIL, INK, ISO_NUMERIC, MUTE, NAVY, STEPS, amberShade, dateBr, type WorldShapes } from "./export-map-shared";

/**
 * The export area as a globe: the real night side right now, the routes
 * leaving Londrina, and each shipment drawn where the carrier last saw it,
 * with a plane, the trail behind and the way ahead moving. It turns to the
 * trip on the way when it opens and can be dragged; "Rever a viagem" flies
 * the plane again from Londrina to where it is now.
 */

const SIZE = 600;
const RADIUS = 262;
const CENTER: [number, number] = [SIZE / 2, SIZE / 2];

type Filter = "all" | "sample" | "deal";
type Trip = { s: MapShipment; d: Destination; to: [number, number]; here: [number, number] };

const prefersReducedMotion = () =>
  typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

function useNow(everyMs: number) {
  const [now, setNow] = React.useState(() => new Date());
  React.useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), everyMs);
    return () => window.clearInterval(timer);
  }, [everyMs]);
  return now;
}

export function ExportGlobe({
  shapes,
  destinations,
  filter,
  selected,
  onSelect,
}: {
  shapes: WorldShapes;
  destinations: Destination[];
  filter: Filter;
  selected: string | null;
  onSelect: (key: string | null) => void;
}) {
  const now = useNow(30_000);

  // Every destination with a point on the globe (the city, or its country's centre).
  const places = React.useMemo(() => {
    const byNumeric = new Map(shapes.countries.map((c) => [String(c.id), c]));
    return destinations.map((d) => {
      const country = byNumeric.get(ISO_NUMERIC[d.country] ?? "");
      const coords = d.coords ?? (country ? (geoCentroid(country) as [number, number]) : null);
      return { d, coords };
    });
  }, [shapes, destinations]);

  // Shipments on the way, each placed where the carrier last saw it.
  const trips = React.useMemo<Trip[]>(() => places.flatMap(({ d, coords }) => {
    if (!coords) return [];
    return d.shipments.filter(isOnTheWay).map((s) => {
      const pos = shipmentPosition(s, { country: d.country, coords });
      const here = pos.coords ?? (geoInterpolate(ORIGIN.coords, coords)(routeProgress(s)) as [number, number]);
      return { s, d, to: coords, here };
    });
  }), [places]);
  const trip = trips[0] ?? null;

  // Rotation: opens on Londrina and turns to the trip on the way. Dragging,
  // the arrow buttons or choosing a destination (here or in the list) turn it.
  const [rotation, setRotation] = React.useState<[number, number]>(() => focusRotation(ORIGIN.coords));
  const rotationRef = React.useRef(rotation);
  rotationRef.current = rotation;
  const flight = React.useRef(0);
  const flyTo = React.useCallback((target: [number, number]) => {
    cancelAnimationFrame(flight.current);
    if (prefersReducedMotion()) { setRotation(target); return; }
    const from = rotationRef.current;
    // Take the short way round.
    const dLon = ((((target[0] - from[0]) % 360) + 540) % 360) - 180;
    const started = performance.now();
    const step = (t: number) => {
      const k = Math.min(1, (t - started) / 1400);
      const ease = 1 - Math.pow(1 - k, 3);
      setRotation([from[0] + dLon * ease, from[1] + (target[1] - from[1]) * ease]);
      if (k < 1) flight.current = requestAnimationFrame(step);
    };
    flight.current = requestAnimationFrame(step);
  }, []);
  React.useEffect(() => () => cancelAnimationFrame(flight.current), []);

  const tripTo = trip?.to ?? null;
  React.useEffect(() => {
    flyTo(focusRotation(ORIGIN.coords, tripTo));
  }, [flyTo, tripTo?.[0], tripTo?.[1]]); // eslint-disable-line react-hooks/exhaustive-deps -- turn only when the trip changes

  const selectedCoords = places.find((p) => p.d.key === selected)?.coords ?? null;
  React.useEffect(() => {
    if (selectedCoords) flyTo([-selectedCoords[0], -selectedCoords[1] * 0.6]);
  }, [flyTo, selectedCoords?.[0], selectedCoords?.[1]]); // eslint-disable-line react-hooks/exhaustive-deps -- turn only when the choice changes

  const turn = (deg: number) => flyTo([rotationRef.current[0] + deg, rotationRef.current[1]]);

  const drag = React.useRef<{ x: number; y: number; r: [number, number]; moved: boolean } | null>(null);
  const justDragged = React.useRef(false);
  const onPointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    cancelAnimationFrame(flight.current);
    drag.current = { x: e.clientX, y: e.clientY, r: rotationRef.current, moved: false };
  };
  const onPointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!drag.current) return;
    const dx = e.clientX - drag.current.x;
    const dy = e.clientY - drag.current.y;
    if (!drag.current.moved && Math.abs(dx) + Math.abs(dy) > 4) {
      drag.current.moved = true;
      e.currentTarget.setPointerCapture?.(e.pointerId);
    }
    if (!drag.current.moved) return;
    // Same feel at any width: a drag across the globe turns it about 180°.
    const box = e.currentTarget.getBoundingClientRect();
    const k = 360 / Math.max(240, box.width);
    const phi = Math.max(-70, Math.min(70, drag.current.r[1] - dy * k));
    setRotation([drag.current.r[0] + dx * k, phi]);
  };
  const onPointerUp = (e: React.PointerEvent<SVGSVGElement>) => {
    justDragged.current = Boolean(drag.current?.moved);
    if (drag.current?.moved) e.currentTarget.releasePointerCapture?.(e.pointerId);
    drag.current = null;
  };

  // "Rever a viagem": the plane flies again from Londrina to where it is now.
  const [replay, setReplay] = React.useState<number | null>(null);
  const startReplay = () => {
    if (!trip) return;
    if (prefersReducedMotion()) return;
    const started = performance.now();
    const step = (t: number) => {
      const k = Math.min(1, (t - started) / 3200);
      setReplay(k);
      if (k < 1) requestAnimationFrame(step);
      else window.setTimeout(() => setReplay(null), 600);
    };
    requestAnimationFrame(step);
  };

  const projection = React.useMemo(
    () => geoOrthographic().scale(RADIUS).translate(CENTER).rotate([rotation[0], rotation[1], 0]).clipAngle(90),
    [rotation],
  );
  const path = React.useMemo(() => geoPath(projection), [projection]);
  const front: [number, number] = [-rotation[0], -rotation[1]];
  const visible = (p: [number, number]) => geoDistance(p, front) < Math.PI / 2 - 0.02;
  const line = (a: [number, number], b: [number, number]) => path({ type: "LineString", coordinates: [a, b] }) ?? undefined;

  const score = React.useMemo(() => {
    const map = new Map<string, number>();
    const tracked = new Set<string>();
    for (const d of destinations) {
      const id = ISO_NUMERIC[d.country];
      if (!id) continue;
      map.set(id, (map.get(id) ?? 0) + d.samplesOnTheWay + d.samplesDelivered + d.deals * 2 + d.shipments.length * 2);
      if (d.shipments.some(isOnTheWay)) tracked.add(id);
    }
    return { map, tracked, max: Math.max(1, ...map.values()) };
  }, [destinations]);

  const night = nightCenter(now);
  const tripHere = trip && replay !== null ? (geoInterpolate(ORIGIN.coords, trip.here)(replay) as [number, number]) : trip?.here ?? null;

  return (
    <div className="relative">
      <svg viewBox={`0 0 ${SIZE} ${SIZE}`} className="mx-auto block h-auto w-full max-w-[620px] cursor-grab touch-none select-none active:cursor-grabbing"
        role="img" aria-label="Globo com as rotas da Bispo saindo de Londrina e o lado da Terra onde é noite agora"
        onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerUp} onPointerCancel={onPointerUp}>
        <defs>
          <radialGradient id="globe-ocean" cx="38%" cy="32%" r="78%">
            <stop offset="0" stopColor="#ffffff" /><stop offset=".7" stopColor="#f1f6fb" /><stop offset="1" stopColor="#dde8f3" />
          </radialGradient>
          <radialGradient id="globe-glow" cx="50%" cy="50%" r="50%">
            <stop offset=".88" stopColor={BLUE} stopOpacity=".12" /><stop offset="1" stopColor={BLUE} stopOpacity="0" />
          </radialGradient>
          <linearGradient id="globe-trail" x1="0" x2="1"><stop offset="0" stopColor="#f7c873" /><stop offset="1" stopColor="#c46a00" /></linearGradient>
        </defs>
        <circle cx={CENTER[0]} cy={CENTER[1]} r={RADIUS + 34} fill="url(#globe-glow)" />
        <path d={path({ type: "Sphere" }) ?? undefined} fill="url(#globe-ocean)" stroke="#c9d6e3" />
        <path d={path(geoGraticule10()) ?? undefined} fill="none" stroke="#e3eaf1" strokeWidth={0.5} />
        {shapes.countries.map((country) => {
          const id = String(country.id);
          const v = score.map.get(id) ?? 0;
          const isSelected = !!selected && destinations.some((d) => d.key === selected && ISO_NUMERIC[d.country] === id);
          const fill = score.tracked.has(id) || isSelected ? NAVY : v ? STEPS[Math.min(3, Math.floor(Math.sqrt(v / score.max) * 4 - 1e-9))]! : id === BRAZIL ? "#e1e9f1" : "#e8edf3";
          return <path key={id + country.properties.name} d={path(country) ?? undefined} fill={fill} stroke="#fff" strokeWidth={0.4} />;
        })}

        {/* Night right now: the side away from the sun, and the line where the day begins and ends. */}
        <path d={path(geoCircle().center(night).radius(90)()) ?? undefined} fill="#1d3557" opacity={0.06} />
        <path d={path(geoCircle().center(night).radius(90)()) ?? undefined} fill="none" stroke="#f2c14e" strokeWidth={1.1} strokeDasharray="2 4" />

        {/* Samples and deals: thin dashed routes from Londrina. */}
        {places.map(({ d, coords }) => {
          if (!coords || d.shipments.some(isOnTheWay)) return null;
          const show = (filter !== "deal" && d.samplesOnTheWay + d.samplesDelivered > 0) || (filter !== "sample" && (d.deals > 0 || d.shipments.length > 0));
          if (!show) return null;
          return <path key={`r-${d.key}`} d={line(ORIGIN.coords, coords)} fill="none" stroke={AMBER} strokeWidth={1.4} strokeDasharray="3 5" opacity={0.7}
            className={d.samplesOnTheWay ? "export-route-moving" : undefined} />;
        })}

        {/* Shipments on the way: trail behind, the way ahead moving, the plane where the goods are. */}
        {filter !== "sample" && trips.map((t) => {
          const here = t === trip && tripHere ? tripHere : t.here;
          const xy = visible(here) ? projection(here) : null;
          const ahead = projection(geoInterpolate(here, t.to)(0.03) as [number, number]);
          const angle = xy && ahead ? (Math.atan2(ahead[1] - xy[1], ahead[0] - xy[0]) * 180) / Math.PI : 0;
          return (
            <g key={`t-${t.s.orderId}`}>
              <path d={line(here, t.to)} fill="none" stroke="#e08a00" strokeWidth={2.2} strokeDasharray="6 6" opacity={0.85} className="export-route-moving" />
              <path d={line(ORIGIN.coords, here)} fill="none" stroke="url(#globe-trail)" strokeWidth={5} strokeLinecap="round" />
              {xy && (
                <g transform={`translate(${xy[0]},${xy[1]})`}>
                  <circle r={14} fill={BLUE} opacity={0.18} className="export-pulse" />
                  <circle r={12} fill={BLUE} stroke="#fff" strokeWidth={2.4} />
                  <text transform={`rotate(${angle})`} textAnchor="middle" dominantBaseline="central" fontSize={14} fill="#fff" aria-hidden>&#9992;&#xFE0E;</text>
                  <title>{`${t.s.code} · ${checkpointLabel(t.s.events[t.s.events.length - 1]?.description ?? "a caminho")}`}</title>
                </g>
              )}
            </g>
          );
        })}

        {/* Destinations. */}
        {places.map(({ d, coords }) => {
          if (!coords || !visible(coords)) return null;
          const hidden = (filter === "sample" && !(d.samplesOnTheWay + d.samplesDelivered)) || (filter === "deal" && !d.deals && !d.shipments.length);
          if (hidden) return null;
          const xy = projection(coords);
          if (!xy) return null;
          const active = selected === d.key;
          return (
            <g key={`p-${d.key}`} transform={`translate(${xy[0]},${xy[1]})`} className="cursor-pointer" role="button" tabIndex={0}
              aria-label={`${d.city || countryName(d.country)}: ${destinationNote(d)}`}
              onClick={(e) => { e.stopPropagation(); if (justDragged.current) { justDragged.current = false; return; } onSelect(active ? null : d.key); }}
              onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onSelect(active ? null : d.key); } }}>
              <circle r={10} fill={AMBER} opacity={0.22} />
              <circle r={5.5} fill={active ? INK : "#e08a00"} stroke="#fff" strokeWidth={1.8} />
              <text x={11} y={4} fontSize={14} fontWeight={800} fill={INK} stroke="#fff" strokeWidth={3.4} paintOrder="stroke">{d.city || countryName(d.country)}</text>
              <text x={11} y={19} fontSize={11.5} fill={MUTE} stroke="#fff" strokeWidth={3.4} paintOrder="stroke">{destinationNote(d)}</text>
            </g>
          );
        })}
        {visible(ORIGIN.coords) && (() => {
          const xy = projection(ORIGIN.coords);
          if (!xy) return null;
          const busy = trips.some((t) => distanceKm(t.here, ORIGIN.coords) < 150);
          return (
            <g transform={`translate(${xy[0]},${xy[1]})`}>
              {!busy && <circle r={5.5} fill={INK} stroke="#fff" strokeWidth={2} />}
              <text x={busy ? 18 : 11} y={busy ? 18 : 17} fontSize={14} fontWeight={800} fill={INK} stroke="#fff" strokeWidth={3.4} paintOrder="stroke">{ORIGIN.name}</text>
              <text x={busy ? 18 : 11} y={busy ? 32 : 31} fontSize={11.5} fill={MUTE} stroke="#fff" strokeWidth={3.4} paintOrder="stroke">{busy ? "carga saindo daqui" : "origem"}</text>
            </g>
          );
        })()}
      </svg>
      <div className="mt-1 flex items-center justify-center gap-2 text-[12px] text-[#556b82]">
        <button type="button" onClick={() => turn(60)} aria-label="Girar o globo para oeste"
          className="grid size-8 place-items-center rounded-full border border-[#d9e1e8] bg-[#fff] text-[#0a6ed1] hover:border-[#0a6ed1]"><ChevronLeft size={16} /></button>
        <button type="button" onClick={() => flyTo(focusRotation(ORIGIN.coords, tripTo))}
          className="rounded-full border border-[#d9e1e8] bg-[#fff] px-3 py-1.5 font-semibold text-[#0a6ed1] hover:border-[#0a6ed1]">Voltar para a viagem</button>
        <button type="button" onClick={() => turn(-60)} aria-label="Girar o globo para leste"
          className="grid size-8 place-items-center rounded-full border border-[#d9e1e8] bg-[#fff] text-[#0a6ed1] hover:border-[#0a6ed1]"><ChevronRight size={16} /></button>
      </div>

      {trip && <TripCard trip={trip} />}
      <Clocks now={now} trip={trip} />
      {trip && <Journey trip={trip} onReplay={startReplay} replaying={replay !== null} />}
      <p className="mt-2 text-center text-[10.5px] text-[#8396a8]">
        Arraste o globo, use as setas ou clique num destino da lista · lado sombreado = noite agora · linha dourada = onde o sol nasce e se põe
      </p>
    </div>
  );
}

function TripCard({ trip }: { trip: Trip }) {
  const total = distanceKm(ORIGIN.coords, trip.to);
  const done = Math.min(total, distanceKm(ORIGIN.coords, trip.here));
  const latest = trip.s.events[trip.s.events.length - 1];
  const city = trip.d.city || countryName(trip.d.country);
  return (
    <div className="absolute z-10 left-3 top-3 w-[min(320px,calc(100%-24px))] rounded-xl border border-[#d9e1e8] bg-[#fff]/95 px-4 py-3 shadow-[0_6px_24px_rgba(29,45,62,.08)]">
      <p className="text-[10.5px] font-bold uppercase tracking-[.06em] text-[#556b82]">Em viagem agora</p>
      <p className="mt-0.5 truncate text-[14.5px] font-bold">{trip.s.code} · {ORIGIN.name} → {city}</p>
      <div className="mt-2 h-2 overflow-hidden rounded bg-[#e6ebf0]">
        <div className="h-full rounded" style={{ width: `${Math.max(3, (done / Math.max(1, total)) * 100)}%`, background: `linear-gradient(90deg, ${amberShade(0.2)}, ${amberShade(0.85)})` }} />
      </div>
      <p className="mt-1.5 flex justify-between text-[12px] text-[#556b82]">
        <span><b className="text-[#1d2d3e]">{done.toLocaleString("pt-BR")} km</b> de {total.toLocaleString("pt-BR")} km</span>
        <span>{trip.s.modeLabel ? trip.s.modeLabel.toLowerCase() : "a caminho"}</span>
      </p>
      {latest && (
        <p className="mt-1 flex justify-between gap-2 text-[12px] text-[#556b82]">
          <span className="truncate">Agora: {checkpointLabel(latest.description).toLowerCase()}</span>
          <span className="shrink-0">{dateBr(latest.at, true)}</span>
        </p>
      )}
    </div>
  );
}

function Clocks({ now, trip }: { now: Date; trip: Trip | null }) {
  const zone = trip ? destinationZone(trip.d.country, trip.d.city) : null;
  const items = [
    { label: ORIGIN.name, ...localClock("America/Sao_Paulo", now) },
    ...(trip && zone ? [{ label: trip.d.city || countryName(trip.d.country), ...localClock(zone, now) }] : []),
  ];
  return (
    <div className="absolute z-10 right-3 top-3 flex gap-4 rounded-xl border border-[#d9e1e8] bg-[#fff]/95 px-3.5 py-2 shadow-[0_6px_24px_rgba(29,45,62,.08)]">
      {items.map((c) => (
        <div key={c.label}>
          <p className="text-[11px] text-[#556b82]">{c.label}</p>
          <p className="text-[18px] font-bold tabular-nums">{c.time}</p>
          <p className="text-[10.5px] text-[#556b82]">{c.day ? "dia" : "noite"}</p>
        </div>
      ))}
    </div>
  );
}

function Journey({ trip, onReplay, replaying }: { trip: Trip; onReplay: () => void; replaying: boolean }) {
  // Real checkpoints (same label in a row counted once), the latest six, then the delivery still ahead.
  const seen: Array<{ label: string; at: string; place: string | null }> = [];
  for (const e of trip.s.events) {
    const label = checkpointLabel(e.description);
    if (seen[seen.length - 1]?.label === label) continue;
    seen.push({ label, at: e.at, place: e.location ? e.location.split(",")[0]!.toLowerCase().replace(/(^|\s)\p{L}/gu, (m) => m.toUpperCase()) : null });
  }
  const stops = [...seen.slice(-6).map((s) => ({ ...s, ahead: false })), { label: trip.d.city || countryName(trip.d.country), at: "", place: "entrega", ahead: true }];
  const current = stops.length - 2;
  return (
    <div className="mt-3 rounded-xl border border-[#d9e1e8] bg-[#fff] px-4 py-3">
      <div className="flex items-center justify-between text-[12.5px]">
        <b>A viagem, ponto a ponto</b>
        <button type="button" onClick={onReplay} disabled={replaying} className="inline-flex items-center gap-1 font-semibold text-[#0a6ed1] hover:underline disabled:opacity-50">
          <Play size={12} fill="currentColor" />{replaying ? "Voando…" : "Rever a viagem"}
        </button>
      </div>
      <ol className="relative mt-3 grid" style={{ gridTemplateColumns: `repeat(${stops.length}, minmax(0, 1fr))` }}>
        {stops.map((stop, i) => {
          const done = i < current;
          const now = i === current;
          return (
            <li key={`${stop.label}-${i}`} className="relative text-center">
              {i > 0 && <span className="absolute top-[9px] h-[3px]" style={{ left: "-50%", width: "100%", background: i <= current ? amberShade(0.6) : "#e6ebf0" }} />}
              <span className={`relative z-[1] mx-auto block rounded-full border-2 ${now ? "size-[22px] border-[#cfe3f8] bg-[#0a6ed1] export-pulse-soft" : done ? "size-5 border-transparent" : "size-5 border-[#c3ced8] bg-[#fff]"}`}
                style={done ? { background: amberShade(0.6) } : undefined} />
              <span className={`mt-1.5 block truncate px-1 text-[11.5px] ${stop.ahead ? "text-[#8396a8]" : "font-semibold"}`}>{stop.label}</span>
              <span className="block truncate px-1 text-[10.5px] text-[#556b82]">{stop.ahead ? stop.place : [stop.place, dateBr(stop.at, true)].filter(Boolean).join(" · ")}</span>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
