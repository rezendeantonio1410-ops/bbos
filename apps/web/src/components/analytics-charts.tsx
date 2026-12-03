"use client";

import { useState } from "react";

const money = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 0 });
const short = (v: number) => (Math.abs(v) >= 1000 ? `${(v / 1000).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} mil` : String(Math.round(v)));

/**
 * Receita acumulada agora (linha cheia, com área) contra o período anterior
 * (tracejada). Passar o mouse ou o dedo mostra o valor de cada dia.
 */
export function CumulativeChart({ points, unit = "dia" }: { points: Array<{ day: number; current: number; previous: number }>; unit?: string }) {
  const [hover, setHover] = useState<number | null>(null);
  const last = points[points.length - 1];
  if (!last) return <p className="py-10 text-center text-sm text-stone-500">Sem vendas no período.</p>;
  const width = 640;
  const height = 230;
  const pad = { left: 46, right: 14, top: 14, bottom: 26 };
  const max = niceMax(Math.max(1, ...points.map((p) => Math.max(p.current, p.previous))));
  const x = (i: number) => pad.left + (points.length <= 1 ? (width - pad.left - pad.right) / 2 : (i / (points.length - 1)) * (width - pad.left - pad.right));
  const y = (v: number) => height - pad.bottom - (v / max) * (height - pad.top - pad.bottom);
  const line = (key: "current" | "previous") => points.map((p, i) => `${x(i).toFixed(1)},${y(p[key]).toFixed(1)}`).join(" ");
  const area = `${x(0).toFixed(1)},${y(0)} ${line("current")} ${x(points.length - 1).toFixed(1)},${y(0)}`;
  const ticks = [0, max / 2, max];
  const mid = Math.floor((points.length - 1) / 2);
  const h = hover == null ? null : points[hover];
  const onMove = (e: React.PointerEvent<SVGSVGElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    const px = ((e.clientX - box.left) / box.width) * width;
    const i = Math.round(((px - pad.left) / (width - pad.left - pad.right)) * (points.length - 1));
    setHover(Math.max(0, Math.min(points.length - 1, i)));
  };
  const ahead = last.previous > 0 ? Math.round(((last.current - last.previous) / last.previous) * 100) : null;
  return (
    <figure>
      <div className="relative">
        <svg viewBox={`0 0 ${width} ${height}`} role="img" className="h-auto w-full touch-none select-none" onPointerMove={onMove} onPointerLeave={() => setHover(null)}
          aria-label={`Receita acumulada ${money.format(last.current)}; no mesmo ponto do período anterior ${money.format(last.previous)}`}>
          {ticks.map((t) => (
            <g key={t}>
              <line x1={pad.left} x2={width - pad.right} y1={y(t)} y2={y(t)} stroke={t === 0 ? "#d6d3d1" : "#f0efed"} />
              <text x={pad.left - 8} y={y(t) + 4} fontSize={11} fill="#78716c" textAnchor="end">{short(t)}</text>
            </g>
          ))}
          <polygon points={area} fill="#1f6b4f" opacity={0.09} />
          <polyline points={line("previous")} fill="none" stroke="#a8a29e" strokeWidth={2} strokeDasharray="6 5" />
          <polyline points={line("current")} fill="none" stroke="#1f6b4f" strokeWidth={2.5} strokeLinejoin="round" />
          <circle cx={x(points.length - 1)} cy={y(last.current)} r={5} fill="#1f6b4f" stroke="#fff" strokeWidth={2} />
          {h && hover != null && (
            <g pointerEvents="none">
              <line x1={x(hover)} x2={x(hover)} y1={pad.top} y2={height - pad.bottom} stroke="#1c1917" strokeWidth={1} opacity={0.35} />
              <circle cx={x(hover)} cy={y(h.previous)} r={4} fill="#fff" stroke="#a8a29e" strokeWidth={2} />
              <circle cx={x(hover)} cy={y(h.current)} r={5} fill="#1f6b4f" stroke="#fff" strokeWidth={2} />
            </g>
          )}
          {[0, mid, points.length - 1].filter((v, i, a) => a.indexOf(v) === i).map((i) => (
            <text key={i} x={x(i)} y={height - 7} fontSize={11} fill="#78716c" textAnchor={i === 0 ? "start" : i === points.length - 1 ? "end" : "middle"}>{unit} {points[i]!.day}</text>
          ))}
        </svg>
        {h && hover != null && (
          <div className="pointer-events-none absolute top-2 rounded-[10px] bg-stone-900 px-2.5 py-1.5 text-[12px] text-white shadow-lg" style={{ left: `${(x(hover) / width) * 100}%`, transform: `translateX(${hover > points.length / 2 ? "-105%" : "5%"})` }}>
            <b>{unit} {h.day}</b>
            <span className="block">agora: <b>{money.format(h.current)}</b></span>
            <span className="block text-white/75">antes: {money.format(h.previous)}</span>
          </div>
        )}
      </div>
      <figcaption className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-[12.5px] text-stone-500">
        <span><i aria-hidden className="mr-1.5 inline-block h-[3px] w-5 rounded bg-[#1f6b4f] align-middle" />Agora: <b className="text-stone-900">{money.format(last.current)}</b></span>
        <span><i aria-hidden className="mr-1.5 inline-block w-5 border-t-2 border-dashed border-stone-400 align-middle" />Período anterior até o mesmo {unit}: <b className="text-stone-900">{money.format(last.previous)}</b></span>
        {ahead != null && <b className={ahead >= 0 ? "text-[#1f6b4f]" : "text-amber-700"}>{ahead >= 0 ? "▲" : "▼"} {Math.abs(ahead).toLocaleString("pt-BR")}%</b>}
      </figcaption>
    </figure>
  );
}

/** Ranking com barra proporcional, % do total e pedidos. */
export function RankList({ rows, total, empty }: { rows: Array<{ id: string; name: string; revenue: number; orders: number }>; total: number; empty: string }) {
  if (!rows.length) return <p className="py-8 text-center text-sm text-stone-500">{empty}</p>;
  const top = rows[0]!.revenue || 1;
  return (
    <ol className="space-y-2.5">
      {rows.map((row, i) => (
        <li key={row.id} className="grid grid-cols-[22px_minmax(0,1fr)_auto] items-center gap-x-2.5 gap-y-1 text-[13.5px]">
          <span className="grid size-[22px] place-items-center rounded-full bg-stone-100 text-[11px] font-extrabold text-stone-600">{i + 1}</span>
          <span className="truncate font-semibold">{row.name}</span>
          <b className="text-right tabular-nums">{money.format(row.revenue)}</b>
          <span />
          <span className="block h-1.5 rounded-full bg-stone-100"><i className="block h-full rounded-full bg-[#1f6b4f]" style={{ width: `${(row.revenue / top) * 100}%` }} /></span>
          <span className="text-right text-[11.5px] text-stone-500">{total > 0 ? `${Math.round((row.revenue / total) * 100)}%` : ""} · {row.orders} {row.orders === 1 ? "pedido" : "pedidos"}</span>
        </li>
      ))}
    </ol>
  );
}

/** Estados (barra e %) e as maiores cidades. */
export function PlaceRank({ summary }: { summary: { revenue: number; byState: Array<{ state: string; name: string; revenue: number }>; byCity: Array<{ state: string; city: string; revenue: number }> } }) {
  if (!summary.byState.length) return <p className="py-8 text-center text-sm text-stone-500">Sem vendas no período.</p>;
  const states = [...summary.byState].sort((a, b) => b.revenue - a.revenue).slice(0, 6);
  const cities = [...summary.byCity].sort((a, b) => b.revenue - a.revenue).slice(0, 5);
  const top = states[0]!.revenue || 1;
  const pctOf = (v: number) => (summary.revenue > 0 ? `${Math.round((v / summary.revenue) * 100)}%` : "");
  return (
    <div className="space-y-4">
      <ul className="space-y-2">
        {states.map((s) => (
          <li key={s.state} className="grid grid-cols-[minmax(0,1fr)_auto_38px] items-center gap-x-2.5 text-[13.5px]">
            <span className="truncate"><b>{s.state}</b> <span className="text-stone-500">{s.name}</span></span>
            <b className="tabular-nums">{money.format(s.revenue)}</b>
            <span className="text-right text-[12px] text-stone-500">{pctOf(s.revenue)}</span>
            <span className="col-span-3 mt-1 block h-1.5 rounded-full bg-stone-100"><i className="block h-full rounded-full bg-[#1f5f8b]" style={{ width: `${(s.revenue / top) * 100}%` }} /></span>
          </li>
        ))}
      </ul>
      {cities.length > 0 && (
        <div>
          <p className="mb-1.5 text-[12px] font-extrabold uppercase tracking-[.07em] text-stone-500">Maiores cidades</p>
          <ol className="divide-y divide-stone-100 text-[13.5px]">
            {cities.map((c, i) => (
              <li key={`${c.state}-${c.city}`} className="flex justify-between gap-3 py-1.5"><span className="truncate">{i + 1}. {c.city} <span className="text-stone-500">{c.state}</span></span><b className="tabular-nums">{money.format(c.revenue)}</b></li>
            ))}
          </ol>
        </div>
      )}
    </div>
  );
}

function niceMax(v: number) {
  const p = 10 ** Math.floor(Math.log10(v));
  const n = v / p;
  return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 5 ? 5 : 10) * p;
}
