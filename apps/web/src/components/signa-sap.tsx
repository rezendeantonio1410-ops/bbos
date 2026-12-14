"use client";

import type { ElementType, ReactNode } from "react";
import { ArrowRight, ChevronRight, Lightbulb } from "lucide-react";

/*
 * Peças do portal Signa no padrão SAP Fiori: linhas finas de 1 px, cantos de 4 px,
 * azul para ação e preto para estrutura. Um único vermelho por tela (o que venceu).
 */

export const SAP = {
  blue: "#0a6ed1",
  ink: "#1d1d1b",
  sub: "#6a6d70",
  line: "#d9d9d9",
  red: "#bb0000",
  orange: "#e9730c",
  green: "#107e3e",
  gray: "#89919a",
};
/** Cores de série validadas para daltonismo (SAP qualitativa); linhas fora do catálogo ficam cinza. */
const SERIES = ["#5899DA", "#E8743B", "#19A979", "#525DF4", "#BF399E"];
const LINE_ORDER = ["Clássicos", "Caramelo", "Frutado", "Reserva", "Reserva Geisha"];
/** A cor segue a linha de café (nunca a posição), igual em todas as páginas. */
export const lineColor = (name: string | undefined) => SERIES[LINE_ORDER.indexOf(name ?? "")] ?? "#a9b4be";

const brl0 = (value: number) => value.toLocaleString("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 0 });
export const kgLabel = (value: number) => `${value.toLocaleString("pt-BR", { maximumFractionDigits: 2 })} kg`;

export function SapRadial({ pct, color = SAP.blue, size = 56 }: { pct: number; color?: string; size?: number }) {
  const r = size / 2 - 4;
  const c = 2 * Math.PI * r;
  const value = Math.max(0, Math.min(100, pct));
  return (
    <svg width={size} height={size} role="img" aria-label={`${value}%`} className="shrink-0">
      <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="#e5e5e5" strokeWidth={4} />
      <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={color} strokeWidth={4} strokeDasharray={`${(c * value) / 100} ${c}`} transform={`rotate(-90 ${size / 2} ${size / 2})`} />
      <text x="50%" y="50%" dominantBaseline="central" textAnchor="middle" fontSize={13} fontWeight={700} fill={SAP.ink}>{value}%</text>
    </svg>
  );
}

export function SapBig({ value, unit }: { value: string; unit?: string }) {
  return (
    <p className="flex items-baseline gap-1 tabular-nums text-[#1d1d1b]">
      <span className="text-[30px] font-light leading-none">{value}</span>
      {unit && <span className="text-[13px] text-[#6a6d70]">{unit}</span>}
    </p>
  );
}

export function SapTile({ title, sub, foot, href, children }: { title: string; sub: string; foot: ReactNode; href: string; children: ReactNode }) {
  return (
    <a href={href} className="flex flex-col rounded-[4px] border border-[#d9d9d9] bg-white transition-colors hover:border-[#0a6ed1] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#0a6ed1]">
      <div className="border-b border-[#d9d9d9] px-3 py-2">
        <p className="text-[13px] font-bold text-[#1d1d1b]">{title}</p>
        <p className="text-[12px] text-[#6a6d70]">{sub}</p>
      </div>
      <div className="flex flex-1 items-center gap-3 px-3 py-3">{children}</div>
      <div className="flex items-center border-t border-[#d9d9d9] bg-[#fafafa] px-3 py-1.5 text-[12px] text-[#6a6d70]">
        {foot}<ChevronRight size={14} aria-hidden className="ml-auto text-[#0a6ed1]" />
      </div>
    </a>
  );
}

export function SapCard({ title, count, sub, actions, children, className = "" }: { title: string; count?: number; sub?: string; actions?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={`min-w-0 rounded-[4px] border border-[#d9d9d9] bg-white ${className}`}>
      <div className="flex flex-wrap items-center gap-2 border-b border-[#d9d9d9] px-3 py-2">
        <div className="min-w-0">
          <h2 className="text-[14px] font-bold text-[#1d1d1b]">{title}{count != null && <span className="font-normal text-[#6a6d70]"> ({count})</span>}</h2>
          {sub && <p className="text-[12px] text-[#6a6d70]">{sub}</p>}
        </div>
        {actions && <div className="ml-auto flex items-center gap-1">{actions}</div>}
      </div>
      {children}
    </section>
  );
}

/** Leitura calculada: borda preta à esquerda, sem enfeites. */
export function SapInsight({ children }: { children: ReactNode }) {
  return (
    <div className="flex items-start gap-2 rounded-[4px] border border-[#d9d9d9] border-l-4 border-l-[#1d1d1b] bg-white px-3 py-2 text-[13px] text-[#1d1d1b]">
      <Lightbulb size={15} aria-hidden className="mt-0.5 shrink-0" />
      <div>{children}</div>
    </div>
  );
}

/** Faixa de mensagem negativa (único vermelho da tela). */
export function SapAlert({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return (
    <div role="alert" className="flex flex-wrap items-center gap-2 rounded-[4px] border border-[#d9d9d9] border-l-4 border-l-[#bb0000] bg-white px-3 py-2 text-[13px] text-[#1d1d1b]">
      {children}
      {action && <span className="ml-auto">{action}</span>}
    </div>
  );
}

export function SapNext({ href, label, why }: { href: string; label: string; why: string }) {
  return (
    <a href={href} className="flex items-center gap-3 rounded-[4px] border border-[#d9d9d9] bg-white px-3 py-2.5 hover:border-[#0a6ed1]">
      <span className="text-[12px] text-[#6a6d70]">Próximo</span>
      <span className="border-l border-[#d9d9d9] pl-3">
        <b className="text-[14px] text-[#0a6ed1]">{label}</b>
        <span className="block text-[12px] text-[#6a6d70]">{why}</span>
      </span>
      <ArrowRight size={16} aria-hidden className="ml-auto text-[#0a6ed1]" />
    </a>
  );
}

export function SapPageHeader({ title, sub, actions, children }: { title: string; sub?: string; actions?: ReactNode; children?: ReactNode }) {
  return (
    <div className="border-b border-[#d9d9d9]">
      <p className="text-[12px] text-[#6a6d70]"><a href="#inicio" className="text-[#0a6ed1]">Portal</a> / {title}</p>
      <div className="mt-1.5 flex flex-wrap items-center justify-between gap-3 pb-3">
        <div>
          <h1 className="text-[20px] font-bold leading-tight text-[#1d1d1b]">{title}</h1>
          {sub && <p className="text-[13px] text-[#6a6d70]">{sub}</p>}
        </div>
        {actions && <div className="flex flex-wrap gap-1.5">{actions}</div>}
      </div>
      {children}
    </div>
  );
}

export function SapButton({ children, icon: Icon, onClick, href, tone = "blue", disabled }: { children: ReactNode; icon?: ElementType; onClick?: () => void; href?: string; tone?: "blue" | "black"; disabled?: boolean }) {
  const className = tone === "blue"
    ? "inline-flex h-8 items-center gap-1.5 rounded-[4px] bg-[#0a6ed1] px-3 text-[13px] font-bold text-white hover:bg-[#0854a0] disabled:opacity-45"
    : "inline-flex h-8 items-center gap-1.5 rounded-[4px] border border-[#1d1d1b] bg-white px-3 text-[13px] font-bold text-[#1d1d1b] hover:bg-[#f5f5f5] disabled:opacity-45";
  const body = <>{Icon && <Icon size={15} aria-hidden />}{children}</>;
  if (href) return <a href={href} className={className}>{body}</a>;
  return <button type="button" onClick={onClick} disabled={disabled} className={className}>{body}</button>;
}

export function SapLegend({ names }: { names: string[] }) {
  return (
    <div className="flex flex-wrap justify-center gap-x-4 gap-y-1 text-[12px] text-[#6a6d70]">
      {names.map((name) => (
        <span key={name} className="inline-flex items-center gap-1.5"><span aria-hidden className="size-[10px]" style={{ background: lineColor(name) }} />{name}</span>
      ))}
    </div>
  );
}

const niceMax = (value: number) => {
  if (value <= 0) return 1;
  const step = 10 ** Math.floor(Math.log10(value));
  for (const m of [1, 2, 2.5, 5, 10]) if (m * step >= value) return m * step;
  return 10 * step;
};

/** Colunas empilhadas (SAP Stacked Column) com grade tracejada e total em cima. */
export function SapStackedColumns({ columns, series, unit }: { columns: Array<{ label: string; values: number[] }>; series: string[]; unit: string }) {
  const width = Math.max(640, columns.length * 64 + 60), height = 230, left = 40, bottom = 26, top = 18;
  const max = niceMax(Math.max(0, ...columns.map((col) => col.values.reduce((a, b) => a + b, 0))));
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((t) => t * max);
  const slot = (width - left - 10) / Math.max(1, columns.length);
  const barWidth = Math.min(46, slot * 0.7);
  const y = (value: number) => top + (height - top - bottom) * (1 - value / max);
  const fmt = (value: number) => value.toLocaleString("pt-BR", { maximumFractionDigits: 1 });
  return (
    <svg viewBox={`0 0 ${width} ${height}`} className="w-full" role="img" aria-label={`${unit} por período, empilhado por ${series.join(", ")}`}>
      {ticks.map((tick) => (
        <g key={tick}>
          <line x1={left} x2={width - 6} y1={y(tick)} y2={y(tick)} stroke={tick ? "#ebebeb" : "#8c8c8c"} strokeDasharray={tick ? "3 3" : undefined} />
          <text x={left - 6} y={y(tick)} dominantBaseline="central" textAnchor="end" fontSize={11} fill={SAP.sub}>{fmt(tick)}</text>
        </g>
      ))}
      <text x={4} y={top - 6} fontSize={11} fill={SAP.sub}>{unit}</text>
      {columns.map((col, i) => {
        const x = left + i * slot + (slot - barWidth) / 2;
        const total = col.values.reduce((a, b) => a + b, 0);
        let acc = 0;
        return (
          <g key={col.label}>
            {col.values.map((value, j) => {
              if (!value) return null;
              const y0 = y(acc), y1 = y(acc + value);
              acc += value;
              return <rect key={j} x={x} y={y1 + 1} width={barWidth} height={Math.max(0, y0 - y1 - 2)} fill={lineColor(series[j])}><title>{`${col.label} · ${series[j]}: ${fmt(value)} ${unit}`}</title></rect>;
            })}
            {total > 0 && <text x={x + barWidth / 2} y={y(total) - 6} textAnchor="middle" fontSize={11} fontWeight={700} fill={SAP.ink}>{fmt(total)}</text>}
            <text x={x + barWidth / 2} y={height - 8} textAnchor="middle" fontSize={11} fill={SAP.sub}>{col.label}</text>
          </g>
        );
      })}
    </svg>
  );
}

/** Linha simples com pontos e rótulos (SAP Line). */
export function SapLine({ points, format }: { points: Array<{ label: string; value: number }>; format: (value: number) => string }) {
  const width = 300, height = 190, left = 36, bottom = 26, top = 22;
  const values = points.map((p) => p.value);
  const lo = Math.floor((Math.min(...values) * 0.8) / 10) * 10, hi = Math.ceil((Math.max(...values) * 1.1) / 10) * 10;
  const span = Math.max(1, hi - lo);
  const x = (i: number) => (points.length === 1 ? width / 2 : left + 24 + i * ((width - left - 48) / (points.length - 1)));
  const y = (v: number) => top + (height - top - bottom) * (1 - (v - lo) / span);
  const ticks = [lo, lo + span / 3, lo + (2 * span) / 3, hi];
  return (
    <svg viewBox={`0 0 ${width} ${height}`} className="w-full" role="img" aria-label={points.map((p) => `${p.label}: ${format(p.value)}`).join("; ")}>
      {ticks.map((t) => (
        <g key={t}><line x1={left} x2={width - 6} y1={y(t)} y2={y(t)} stroke="#ebebeb" strokeDasharray="3 3" />
          <text x={left - 6} y={y(t)} dominantBaseline="central" textAnchor="end" fontSize={11} fill={SAP.sub}>{Math.round(t)}</text></g>
      ))}
      <polyline points={points.map((p, i) => `${x(i)},${y(p.value)}`).join(" ")} fill="none" stroke={SAP.blue} strokeWidth={2} />
      {points.map((p, i) => (
        <g key={p.label}>
          <circle cx={x(i)} cy={y(p.value)} r={4.5} fill={SAP.blue} stroke="#fff" strokeWidth={2} />
          <text x={x(i)} y={y(p.value) - 10} textAnchor="middle" fontSize={11} fontWeight={700} fill={SAP.ink}>{format(p.value)}</text>
          <text x={x(i)} y={height - 8} textAnchor="middle" fontSize={11} fill={SAP.sub}>{p.label}</text>
        </g>
      ))}
    </svg>
  );
}

/** Barras 100% (participação de cada série em cada linha). */
export function SapShareBars({ rows, series }: { rows: Array<{ label: string; values: number[] }>; series: string[] }) {
  return (
    <div className="space-y-2">
      {rows.map((row) => {
        const total = row.values.reduce((a, b) => a + b, 0);
        return (
          <div key={row.label} className="grid grid-cols-[72px_1fr] items-center gap-2">
            <span className="text-[12px] capitalize text-[#6a6d70]">{row.label}</span>
            <div className="flex h-[22px] gap-[2px]">
              {total > 0 && row.values.map((value, j) => value > 0 && (
                <div key={j} title={`${series[j]}: ${Math.round((value / total) * 100)}%`} className="grid min-w-0 place-items-center overflow-hidden text-[11px] font-bold text-white" style={{ width: `${(value / total) * 100}%`, background: lineColor(series[j]) }}>
                  {value / total >= 0.08 ? `${Math.round((value / total) * 100)}%` : ""}
                </div>
              ))}
            </div>
          </div>
        );
      })}
    </div>
  );
}

/** Barras horizontais com valor e quilos à direita. */
export function SapLineTotals({ rows }: { rows: Array<{ line: string; kg: number; value: number }> }) {
  const max = Math.max(1, ...rows.map((row) => row.value));
  return (
    <div className="space-y-2.5">
      {rows.map((row) => (
        <div key={row.line} className="grid grid-cols-[84px_1fr_96px] items-center gap-2 text-[12px]">
          <span className="truncate text-[#1d1d1b]">{row.line}</span>
          <span className="h-[14px] bg-[#f2f2f2]"><span className="block h-full" style={{ width: `${(row.value / max) * 100}%`, background: lineColor(row.line) }} /></span>
          <span className="text-right tabular-nums"><b>{brl0(row.value)}</b><span className="block text-[#6a6d70]">{kgLabel(row.kg)}</span></span>
        </div>
      ))}
    </div>
  );
}

export const sapTh = "border-l border-[#d9d9d9] px-3 py-2 font-normal first:border-l-0";
export const sapTd = "border-l border-[#eeeeee] px-3 py-2 first:border-l-0";
