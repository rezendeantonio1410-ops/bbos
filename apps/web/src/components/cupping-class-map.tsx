"use client";

import brazilMap from "@svg-maps/brazil";

/**
 * Tela da sala de espera: "De onde a turma está provando". Cada cidade que os
 * convidados digitaram vira uma bolinha no mapa do Brasil (maior = mais gente),
 * os estados com convidados ficam em azul e o mapa aproxima sozinho da região
 * onde a turma está. Desenhada em unidades do contêiner (cqw) para caber no
 * mesmo quadro 16:9 dos outros slides.
 */

export type ClassMapData = {
  people: number;
  cities: Array<{ city: string; uf: string; count: number; lat: number; lng: number }>;
  states: Array<{ uf: string; name: string; count: number }>;
  others: Array<{ label: string; count: number }>;
};

const INK = "#1d2d3e";
const MUTE = "#556b82";
const RULE = "#d9e1e8";
const BLUE = "#0a6ed1";
const AMBER = "#e76500";
const STEPS = ["#dbe9f9", "#a9cdf2", "#6aa8e6", "#2f7fd6"];
// Mesma projeção aproximada do mapa de vendas para o desenho do @svg-maps/brazil (viewBox 0 0 613 639).
const X = (lng: number) => ((lng + 73.99) / (73.99 - 34.79)) * 613;
const Y = (lat: number) => ((5.27 - lat) / (5.27 + 33.75)) * 639;
const plural = (n: number, one: string, many: string) => `${n.toLocaleString("pt-BR")} ${n === 1 ? one : many}`;

/** Enquadra as cidades com folga; com pouca gente fica num recorte mínimo, para não virar um zoom estranho. */
function frame(points: Array<{ x: number; y: number }>) {
  if (!points.length) return { x: 0, y: 0, w: 613, h: 639 };
  const maxX = Math.max(...points.map((p) => p.x));
  const maxY = Math.max(...points.map((p) => p.y));
  let minX = Math.min(...points.map((p) => p.x));
  let minY = Math.min(...points.map((p) => p.y));
  const MIN = 190;
  const pad = 45;
  let w = Math.max(MIN, maxX - minX + pad * 2);
  let h = Math.max(MIN, maxY - minY + pad * 2);
  // Mantém a proporção do quadro do mapa (um pouco mais largo que alto).
  const RATIO = 1.12;
  if (w / h < RATIO) w = h * RATIO; else h = w / RATIO;
  w = Math.min(w, 700); h = Math.min(h, 640);
  const cx = (minX + maxX) / 2, cy = (minY + maxY) / 2;
  minX = Math.max(-40, Math.min(613 + 40 - w, cx - w / 2));
  minY = Math.max(-20, Math.min(639 + 20 - h, cy - h / 2));
  return { x: minX, y: minY, w, h };
}

export function ClassMapSlide({ map, participants }: { map: ClassMapData | null | undefined; participants: number }) {
  const cities = map?.cities ?? [];
  const states = map?.states ?? [];
  const others = map?.others ?? [];
  const byState = new Map(states.map((s) => [s.uf, s.count]));
  const stateMax = Math.max(1, ...states.map((s) => s.count));
  const cityMax = Math.max(1, ...cities.map((c) => c.count));
  const pts = cities.map((c) => ({ ...c, x: X(c.lng), y: Y(c.lat) }));
  const view = frame(pts);
  const u = view.w / 100; // 1% da largura do recorte, para bolinha e texto terem o mesmo tamanho em qualquer zoom
  const top = cities.slice(0, 7);
  const fill = (uf: string) => {
    const n = byState.get(uf) ?? 0;
    if (!n) return "#eef1f4";
    return STEPS[Math.min(STEPS.length - 1, Math.floor((n / stateMax) * (STEPS.length - 0.01)))]!;
  };
  // Rótulo só nas maiores cidades e sem encostar umas nas outras.
  const labeled: typeof pts = [];
  for (const p of pts.slice(0, 10)) if (labeled.every((q) => Math.hypot(q.x - p.x, q.y - p.y) > u * 7)) labeled.push(p);

  return (
    <div className="absolute inset-0 grid grid-cols-[1.35fr_1fr]" style={{ background: "#ffffff", paddingBottom: "5cqw" }}>
      <div className="relative" style={{ background: "linear-gradient(180deg,#f7f9fb,#ffffff)", borderRight: `1px solid ${RULE}` }}>
        <svg viewBox={`${view.x} ${view.y} ${view.w} ${view.h}`} preserveAspectRatio="xMidYMid meet" className="absolute inset-0 h-full w-full" role="img" aria-label="Mapa do Brasil com as cidades da turma">
          {(brazilMap.locations as Array<{ id: string; name: string; path: string }>).map((l) => {
            const uf = l.id.toUpperCase();
            const has = byState.has(uf);
            return <path key={l.id} d={l.path} fill={fill(uf)} stroke={has ? "#f2a600" : "#ffffff"} strokeWidth={has ? 1.6 : 1} vectorEffect="non-scaling-stroke" />;
          })}
          {/* As maiores por cima, para o número de quem tem mais gente sempre aparecer. */}
          {[...pts].reverse().map((p) => {
            const r = u * (0.75 + Math.sqrt(p.count / cityMax) * 1.65);
            return (
              <g key={`${p.uf}-${p.city}`}>
                <circle cx={p.x} cy={p.y} r={r * 1.45} fill={AMBER} opacity={0.14} />
                <circle cx={p.x} cy={p.y} r={r} fill={AMBER} stroke="#ffffff" strokeWidth={2} vectorEffect="non-scaling-stroke" />
                {p.count > 1 && <text x={p.x} y={p.y} dy=".35em" textAnchor="middle" fontSize={r * 1.15} fontWeight={800} fill="#ffffff">{p.count}</text>}
              </g>
            );
          })}
          {labeled.map((p) => {
            const r = u * (0.75 + Math.sqrt(p.count / cityMax) * 1.65);
            return (
              <text key={`t-${p.uf}-${p.city}`} x={p.x + r + u * 0.9} y={p.y} dy=".35em" fontSize={u * 2.2} fontWeight={700} fill={INK} stroke="#ffffff" strokeWidth={u * 0.7} paintOrder="stroke" strokeLinejoin="round">{p.city}</text>
            );
          })}
        </svg>
        <p className="absolute font-semibold" style={{ left: "1.4cqw", bottom: "1cqw", fontSize: ".95cqw", color: MUTE }}>
          <i className="mr-[.4cqw] inline-block rounded-full align-[-.1cqw]" style={{ width: ".9cqw", height: ".9cqw", background: AMBER }} />cidade (maior = mais gente)
          <i className="ml-[1.2cqw] mr-[.4cqw] inline-block rounded-sm align-[-.1cqw]" style={{ width: "1.4cqw", height: ".9cqw", background: STEPS[2] }} />estado com convidados
        </p>
      </div>

      <div className="flex min-h-0 flex-col" style={{ padding: "2.6cqw 2.6cqw 1.4cqw", color: INK }}>
        <p className="font-bold uppercase" style={{ fontSize: "1cqw", letterSpacing: ".16em", color: AMBER }}>Antes de começar · nossa turma</p>
        <h2 className="font-bold" style={{ fontSize: "3cqw", lineHeight: 1.08, marginTop: ".5cqw" }}>De onde a turma está provando</h2>
        <div className="grid grid-cols-3" style={{ marginTop: "1.6cqw", border: `1px solid ${RULE}`, borderRadius: "1cqw" }}>
          {[
            [participants, participants === 1 ? "pessoa" : "pessoas"],
            [cities.length, cities.length === 1 ? "cidade" : "cidades"],
            [states.length, states.length === 1 ? "estado" : "estados"],
          ].map(([n, label], i) => (
            <div key={String(label)} style={{ padding: "1cqw 1.2cqw", borderLeft: i ? `1px solid ${RULE}` : undefined }}>
              <b className="block tabular-nums" style={{ fontSize: "2.8cqw", lineHeight: 1 }}>{Number(n).toLocaleString("pt-BR")}</b>
              <span style={{ fontSize: "1.05cqw", color: MUTE }}>{label}</span>
            </div>
          ))}
        </div>

        {top.length ? (
          <ul className="min-h-0 flex-1 overflow-hidden" style={{ marginTop: "1.6cqw" }}>
            {top.map((c) => (
              <li key={`${c.uf}-${c.city}`} className="grid items-center" style={{ gridTemplateColumns: "1fr 9cqw 2.6cqw", gap: "1cqw", padding: ".55cqw 0", borderTop: `1px solid #eef1f4` }}>
                <span className="truncate" style={{ fontSize: "1.45cqw" }}><b>{c.city}</b> <span style={{ color: MUTE }}>· {c.uf}</span></span>
                <span className="block overflow-hidden rounded-full" style={{ height: ".7cqw", background: "#eef1f4" }}><i className="block h-full rounded-full" style={{ width: `${(c.count / cityMax) * 100}%`, background: BLUE }} /></span>
                <b className="text-right tabular-nums" style={{ fontSize: "1.45cqw" }}>{c.count}</b>
              </li>
            ))}
            {cities.length > top.length && <li style={{ fontSize: "1.1cqw", color: MUTE, paddingTop: ".5cqw" }}>+ {plural(cities.length - top.length, "outra cidade", "outras cidades")}</li>}
          </ul>
        ) : (
          <p className="flex-1" style={{ marginTop: "2cqw", fontSize: "1.6cqw", color: MUTE }}>Assim que as pessoas entrarem pelo QR Code, as cidades aparecem aqui no mapa.</p>
        )}

        {others.length > 0 && (
          <p style={{ fontSize: "1.05cqw", color: MUTE, marginTop: ".8cqw" }}>
            Também de: {others.slice(0, 4).map((o) => o.label).join(", ")}{others.length > 4 ? "…" : ""}
          </p>
        )}
      </div>
    </div>
  );
}
