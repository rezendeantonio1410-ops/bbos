"use client";

import Link from "next/link";
import { useState } from "react";
import { GROUP_SHORT } from "@/lib/central-clean";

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
export function RankList({ rows, total, empty, columns = false }: { rows: Array<{ id: string; name: string; revenue: number; orders: number }>; total: number; empty: string; columns?: boolean }) {
  if (!rows.length) return <p className="py-8 text-center text-sm text-stone-500">{empty}</p>;
  const top = rows[0]!.revenue || 1;
  return (
    <ol className={columns ? "grid gap-x-8 gap-y-2.5 md:grid-cols-2" : "space-y-2.5"}>
      {rows.map((row, i) => (
        <li key={row.id} className="grid grid-cols-[22px_minmax(0,1fr)_auto] items-center gap-x-2.5 gap-y-1 text-[13.5px]">
          <span className="grid size-[22px] place-items-center rounded-full bg-stone-100 text-[11px] font-extrabold text-stone-600">{i + 1}</span>
          <span className="truncate font-semibold">{row.name}</span>
          <b className="text-right tabular-nums">{money.format(row.revenue)}</b>
          <span />
          <span className="block h-1.5 rounded-full bg-stone-100"><i className="block h-full rounded-full bg-[#1f6b4f]" style={{ width: `${(row.revenue / top) * 100}%` }} /></span>
          <span className="text-right text-[11.5px] text-stone-500">{total > 0 ? (row.revenue / total < 0.005 ? "<1%" : `${Math.round((row.revenue / total) * 100)}%`) : ""} · {row.orders} {row.orders === 1 ? "pedido" : "pedidos"}</span>
        </li>
      ))}
    </ol>
  );
}

/** De onde vem o faturamento: cada grupo de venda com valor, % do total e comparação com o período anterior. */
export function ChannelList({ groups, total, empty }: { groups: Array<{ name: string; revenue: number; orders: number; previousRevenue: number }>; total: number; empty: string }) {
  if (!groups.length) return <p className="py-8 text-center text-sm text-stone-500">{empty}</p>;
  const top = groups[0]!.revenue || 1;
  const delta = (now: number, before: number) => {
    if (!(before > 0)) return <span className="rounded-full bg-[#e5f2eb] px-1.5 text-[11px] font-extrabold text-[#1f6b4f]">novo</span>;
    const r = now / before;
    return r >= 2
      ? <b className="text-[#1f6b4f]">{r.toLocaleString("pt-BR", { maximumFractionDigits: r >= 10 ? 0 : 1 })}×</b>
      : <b className={r >= 1 ? "text-[#1f6b4f]" : "text-amber-700"}>{r >= 1 ? "▲" : "▼"} {Math.round(Math.abs(r - 1) * 100)}%</b>;
  };
  return (
    <div>
      <div className="grid grid-cols-[minmax(0,1fr)_92px_66px] gap-2.5 border-b border-stone-200 pb-1 text-[11px] font-extrabold uppercase tracking-[.06em] text-stone-500"><span>grupo</span><span className="text-right">valor</span><span className="text-right">vs antes</span></div>
      {groups.map((g, i) => {
        const pct = total > 0 ? (g.revenue / total) * 100 : 0;
        return (
          <Link key={g.name} href={`/vendas/visao-geral?grupo=${encodeURIComponent(g.name)}`} className="grid grid-cols-[minmax(0,1fr)_92px_66px] items-center gap-2.5 border-b border-stone-100 py-2 hover:bg-stone-50">
            <div className="min-w-0"><p className="truncate text-[13.5px] font-semibold">{GROUP_SHORT[g.name] ?? g.name}<span className="ml-1.5 text-[11.5px] font-normal text-stone-500">{g.orders} {g.orders === 1 ? "venda" : "vendas"}</span></p><div className="mt-1 h-[5px] rounded-full bg-stone-100"><i className="block h-full rounded-full" style={{ width: `${(g.revenue / top) * 100}%`, background: i === 0 ? "#1f6b4f" : "#6b716e" }} /></div></div>
            <div className="text-right text-[13.5px] font-extrabold tabular-nums">{money.format(g.revenue)}<small className="block text-[11.5px] font-medium text-stone-500">{pct < 1 ? pct.toLocaleString("pt-BR", { maximumFractionDigits: 1 }) : Math.round(pct)}%</small></div>
            <div className="text-right text-[12.5px]">{delta(g.revenue, g.previousRevenue)}</div>
          </Link>
        );
      })}
    </div>
  );
}

function niceMax(v: number) {
  const p = 10 ** Math.floor(Math.log10(v));
  const n = v / p;
  return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 5 ? 5 : 10) * p;
}
