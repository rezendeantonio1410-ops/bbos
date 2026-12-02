"use client";

import { useMemo, useState } from "react";
import { FieldCard } from "@/components/field-ui";

type Stop = { start: string; lat?: number; lng?: number; minutes: number; place: { id: string; name: string; kind: string } | null; sold: number };
type District = { district: string; visits: number; sold: number; minutes: number };

const W = 400;
const H = 230;
const PAD = 22;
const brl = (v: number) => `R$ ${Math.round(v).toLocaleString("pt-BR")}`;
const time = (iso: string) => new Date(iso).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo" });

/**
 * Mapa do fim do dia: o trajeto do GPS, as paradas (verde = vendeu, azul =
 * cliente, cinza = fora de cliente) e os bairros por onde passou, com o que
 * rendeu cada um. Toque numa parada ou num bairro para ver os números.
 */
export function FieldDayMap({ track, stops, districts, districtOf = {} }: { track: Array<[number, number]>; stops: Stop[]; districts: District[]; districtOf?: Record<string, string | null> }) {
  const [selected, setSelected] = useState<number | null>(null);
  const [district, setDistrict] = useState<string | null>(null);

  // Paradas sem coordenada própria: usa o ponto do trajeto mais perto do horário.
  const geo = useMemo(() => {
    const pts: Array<[number, number]> = [...track, ...stops.filter((s) => Number.isFinite(s.lat) && Number.isFinite(s.lng)).map((s) => [s.lat!, s.lng!] as [number, number])];
    const lats = pts.map((p) => p[0]);
    const lngs = pts.map((p) => p[1]);
    if (!lats.length) return null;
    const minLat = Math.min(...lats), maxLat = Math.max(...lats), minLng = Math.min(...lngs), maxLng = Math.max(...lngs);
    const k = Math.cos(((minLat + maxLat) / 2) * (Math.PI / 180));
    const spanX = Math.max((maxLng - minLng) * k, 0.002);
    const spanY = Math.max(maxLat - minLat, 0.002);
    const scale = Math.min((W - 2 * PAD) / spanX, (H - 2 * PAD) / spanY);
    const offX = (W - spanX * scale) / 2;
    const offY = (H - spanY * scale) / 2;
    const xy = (lat: number, lng: number) => [offX + (lng - minLng) * k * scale, H - offY - (lat - minLat) * scale] as const;
    return { xy, line: track.map((p) => xy(p[0], p[1]).map((n) => n.toFixed(1)).join(",")).join(" ") };
  }, [track, stops]);

  // Posição de cada parada: ponto do trajeto na hora da parada (o trajeto tem a mesma ordem do tempo).
  const stopXY = useMemo(() => {
    if (!geo || !stops.length) return [] as Array<readonly [number, number]>;
    const first = new Date(stops[0]!.start).getTime();
    const last = new Date(stops.at(-1)!.start).getTime();
    return stops.map((s, i) => {
      if (Number.isFinite(s.lat) && Number.isFinite(s.lng)) return geo.xy(s.lat!, s.lng!);
      const f = stops.length === 1 || last === first ? i / Math.max(1, stops.length - 1) : (new Date(s.start).getTime() - first) / (last - first);
      const p = track[Math.min(track.length - 1, Math.round(f * (track.length - 1)))];
      return p ? geo.xy(p[0], p[1]) : ([W / 2, H / 2] as const);
    });
  }, [geo, track, stops]);

  const maxSold = Math.max(1, ...districts.map((d) => d.sold));
  const sel = selected !== null ? stops[selected] : null;

  return (
    <FieldCard title="Por onde você passou" aside="toque numa parada ou bairro">
      {geo ? (
        <svg viewBox={`0 0 ${W} ${H}`} className="block h-auto w-full bg-[#f7f9fb]" role="img" aria-label="Trajeto do dia com as paradas">
          <defs><pattern id="grid" width="20" height="20" patternUnits="userSpaceOnUse"><path d="M20 0H0V20" fill="none" stroke="#e8edf2" strokeWidth="1" /></pattern></defs>
          <rect width={W} height={H} fill="url(#grid)" />
          <polyline points={geo.line} fill="none" stroke="#0a6ed1" strokeOpacity=".35" strokeWidth="5" strokeLinejoin="round" strokeLinecap="round" />
          <polyline points={geo.line} fill="none" stroke="#1d2d3e" strokeWidth="1.6" strokeDasharray="4 3" strokeLinejoin="round" />
          {stopXY.map(([x, y], i) => {
            const s = stops[i]!;
            const d = s.place ? districtOf[s.place.id] || "Sem bairro" : null;
            const dim = district && d !== district;
            const fill = s.sold > 0 ? "#256f3a" : s.place ? "#0a6ed1" : "#8396a8";
            return (
              <g key={s.start} onClick={() => setSelected(i === selected ? null : i)} className="cursor-pointer" opacity={dim ? 0.25 : 1}>
                <circle cx={x} cy={y} r={16} fill="transparent" />
                <circle cx={x} cy={y} r={i === selected ? 11 : 9} fill={fill} stroke="#fff" strokeWidth="2" />
                <text x={x} y={y + 3.5} textAnchor="middle" fontSize="10" fontWeight="800" fill="#fff">{i + 1}</text>
              </g>
            );
          })}
        </svg>
      ) : (
        <p className="px-3.5 py-6 text-center text-[13px] text-[#556b82]">Sem trajeto registrado hoje.</p>
      )}
      {sel && (
        <p className="border-t border-[#eef1f4] px-3.5 py-2 text-[13px] text-[#1d2d3e]">
          <b>{selected! + 1}. {sel.place?.name ?? "Parada fora de cliente"}</b> · {time(sel.start)} · {sel.minutes} min{sel.sold > 0 ? <> · <b className="text-[#256f3a]">{brl(sel.sold)}</b></> : " · sem pedido"}
        </p>
      )}
      <div className="flex flex-wrap gap-3 border-t border-[#eef1f4] px-3.5 py-1.5 text-[11.5px] text-[#556b82]">
        <span><i className="mr-1 inline-block size-2.5 rounded-full bg-[#256f3a]" />vendeu</span>
        <span><i className="mr-1 inline-block size-2.5 rounded-full bg-[#0a6ed1]" />cliente</span>
        <span><i className="mr-1 inline-block size-2.5 rounded-full bg-[#8396a8]" />fora de cliente</span>
      </div>
      {districts.length > 0 && (
        <div className="border-t border-[#d9e1e8]">
          <p className="px-3.5 pt-2 text-[10.5px] font-bold uppercase tracking-[.05em] text-[#556b82]">Bairros do dia</p>
          {districts.map((d) => (
            <button key={d.district} type="button" onClick={() => setDistrict(district === d.district ? null : d.district)} aria-pressed={district === d.district}
              className={`grid w-full grid-cols-[1fr_auto] items-center gap-x-3 px-3.5 py-1.5 text-left ${district === d.district ? "bg-[#e8f1fb]" : ""}`}>
              <span className="min-w-0">
                <span className="flex justify-between text-[13px]"><b className="truncate text-[#1d2d3e]">{d.district}</b><span className="text-[#556b82]">{d.visits} {d.visits === 1 ? "visita" : "visitas"} · {d.minutes} min</span></span>
                <span className="mt-1 block h-2 overflow-hidden rounded bg-[#eef1f4]"><i className="block h-full rounded bg-[#257de0]" style={{ width: `${Math.max(3, (d.sold / maxSold) * 100)}%` }} /></span>
              </span>
              <b className="w-[84px] text-right text-[13px] text-[#1d2d3e]">{d.sold > 0 ? brl(d.sold) : "—"}</b>
            </button>
          ))}
        </div>
      )}
    </FieldCard>
  );
}
