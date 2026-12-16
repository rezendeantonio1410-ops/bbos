"use client";

import Link from "next/link";
import type { ReactNode } from "react";

/**
 * Peças do modelo do Laboratório (Qualidade › Laboratório), para usar em
 * outras telas: cabeçalho com números clicáveis, quadros com faixa colorida,
 * rosca, barras e abas com contagem.
 */
export const LAB = {
  ink: "#1d2d3e",
  mute: "#556b82",
  rule: "#d9e1e8",
  rule2: "#eef1f4",
  blue: "#0a6ed1",
  green: "#256f3a",
  red: "#aa0808",
  orange: "#e76500",
  violet: "#6a4ce2",
  deep: "#1d5fb0",
  bars: ["#c5cfd8", "#9fb3c8", "#257de0", "#1d5fb0", "#6a4ce2"],
} as const;

export type LabTone = "good" | "warn" | "bad" | undefined;
const toneClass = (tone: LabTone) => (tone === "warn" ? "text-[#e76500]" : tone === "bad" ? "text-[#aa0808]" : tone === "good" ? "text-[#256f3a]" : "");

export type LabKpi = {
  label: string;
  value: string;
  note: string;
  tone?: LabTone;
  /** Texto do link (ex.: "ver lotes"). */
  action?: string;
  href?: string;
  onClick?: () => void;
  active?: boolean;
};

export function LabHeader({ crumb, icon, title, actions, kpis }: { crumb: string; icon?: ReactNode; title: string; actions?: ReactNode; kpis: LabKpi[] }) {
  const cols = kpis.length >= 6 ? "lg:grid-cols-6" : kpis.length === 5 ? "lg:grid-cols-5" : "lg:grid-cols-4";
  return (
    <section className="overflow-hidden rounded-xl border border-[#d9e1e8] bg-white">
      <div className="flex flex-wrap items-start justify-between gap-3 px-4 pb-2.5 pt-3.5 sm:px-5">
        <div>
          <p className="flex items-center gap-1.5 text-[11.5px] text-[#556b82]">{icon}{crumb}</p>
          <h1 className="mt-0.5 text-[21px] font-bold">{title}</h1>
        </div>
        {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
      </div>
      <dl className={`grid grid-cols-2 border-t border-[#d9e1e8] sm:grid-cols-3 ${cols}`}>
        {kpis.map((k) => {
          const body = (
            <>
              <dt className="text-[10.5px] font-bold uppercase tracking-[.06em] text-[#556b82]">{k.label}</dt>
              <dd className={`mt-0.5 text-[18px] font-bold ${toneClass(k.tone)}`}>{k.value}</dd>
              <dd className="text-[11.5px] text-[#556b82]">{k.note}</dd>
              {k.action && <dd className="mt-0.5 text-[11px] font-bold text-[#0a6ed1]">{k.action} →</dd>}
            </>
          );
          const cls = `block h-full w-full border-b border-r border-[#d9e1e8] px-4 py-2.5 text-left transition sm:px-5 ${k.href || k.onClick ? "hover:bg-[#f7f9fb]" : ""} ${k.active ? "bg-[#f0f6fd] shadow-[inset_0_-3px_0_#0a6ed1]" : ""}`;
          return (
            <div key={k.label} className="contents">
              {k.href ? <Link href={k.href} className={cls}>{body}</Link> : k.onClick ? <button type="button" onClick={k.onClick} aria-pressed={k.active} className={cls}>{body}</button> : <div className={cls}>{body}</div>}
            </div>
          );
        })}
      </dl>
    </section>
  );
}

export function LabButton({ href, onClick, children, primary }: { href?: string; onClick?: () => void; children: ReactNode; primary?: boolean }) {
  const cls = primary
    ? "inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-[#0e191d] px-3.5 text-[12px] font-bold text-white"
    : "inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-[#d9e1e8] bg-white px-3 text-[12px] font-bold text-[#0a6ed1]";
  return href ? <Link href={href} className={cls}>{children}</Link> : <button type="button" onClick={onClick} className={cls}>{children}</button>;
}

export function LabCard({ color, title, sub, children, aside }: { color: string; title: string; sub: string; children: ReactNode; aside?: ReactNode }) {
  return (
    <section className="rounded-xl border border-[#d9e1e8] bg-white px-3.5 py-3" style={{ borderTop: `3px solid ${color}` }}>
      <div className="flex items-start justify-between gap-2"><h2 className="text-[13.5px] font-bold">{title}</h2>{aside}</div>
      <p className="mb-2 text-[11.5px] text-[#556b82]">{sub}</p>
      {children}
    </section>
  );
}

export function LabDonut({ parts, total, label }: { parts: Array<[number, string]>; total: number | string; label: string }) {
  const sum = parts.reduce((t, [n]) => t + n, 0) || 1;
  let offset = 25;
  return (
    <svg viewBox="0 0 42 42" className="w-[96px] shrink-0" role="img" aria-label={label}>
      <circle cx="21" cy="21" r="15.9" fill="none" stroke="#eef1f4" strokeWidth="6" />
      {parts.filter(([n]) => n > 0).map(([n, c]) => {
        const len = (n / sum) * 100;
        const el = <circle key={c} cx="21" cy="21" r="15.9" fill="none" stroke={c} strokeWidth="6" strokeDasharray={`${Math.max(0, len - 1)} ${100 - Math.max(0, len - 1)}`} strokeDashoffset={offset} />;
        offset -= len;
        return el;
      })}
      <text x="21" y="23.5" textAnchor="middle" fontSize="7" fontWeight="800" fill="#1d2d3e">{total}</text>
    </svg>
  );
}

export function LabLegend({ rows }: { rows: Array<{ label: string; value: string | number; color: string; onClick?: () => void }> }) {
  return (
    <div className="flex-1 text-[12px]">
      {rows.map((row) => {
        const inner = <><span><i className="mr-1.5 inline-block size-2 rounded-sm" style={{ background: row.color }} />{row.label}</span><b>{row.value}</b></>;
        return row.onClick
          ? <button key={row.label} type="button" onClick={row.onClick} className="flex w-full items-center justify-between border-b border-[#eef1f4] py-1 text-left last:border-b-0 hover:text-[#0a6ed1]">{inner}</button>
          : <div key={row.label} className="flex items-center justify-between border-b border-[#eef1f4] py-1 last:border-b-0">{inner}</div>;
      })}
    </div>
  );
}

/** Barras verticais (uma por categoria), com valor em cima. */
export function LabColumns({ items, highlightLast, format = (v) => String(v) }: { items: Array<{ label: string; value: number; color?: string; title?: string; onClick?: () => void }>; highlightLast?: boolean; format?: (value: number) => string }) {
  const max = Math.max(1, ...items.map((x) => x.value));
  return (
    <>
      <div className="flex h-28 items-end gap-2 border-b border-[#d9e1e8] px-1">
        {items.map((x, i) => {
          const color = x.color ?? (highlightLast && i === items.length - 1 ? LAB.deep : "#9fb3c8");
          const bar = <i title={x.title ?? `${x.label}: ${format(x.value)}`} className="block w-full max-w-10 rounded-t" style={{ height: `${(x.value / max) * 82}%`, minHeight: x.value ? 4 : 0, background: color }} />;
          return (
            <div key={x.label} className="flex h-full flex-1 flex-col items-center justify-end gap-1">
              <span className="text-[11px] font-bold">{x.value ? format(x.value) : ""}</span>
              {x.onClick ? <button type="button" onClick={x.onClick} className="flex h-full w-full items-end justify-center" aria-label={`${x.label}: ${format(x.value)}`}>{bar}</button> : bar}
            </div>
          );
        })}
      </div>
      <div className="flex gap-2 px-1 pt-1 text-center text-[10.5px] text-[#556b82]">{items.map((x, i) => <span key={x.label} className={`flex-1 ${highlightLast && i === items.length - 1 ? "font-bold text-[#1d2d3e]" : ""}`}>{x.label}</span>)}</div>
    </>
  );
}

/** Barras horizontais com até dois segmentos (cheio e listrado). */
export function LabRows({ rows, max }: { rows: Array<{ label: string; solid: number; striped?: number; value: string; onClick?: () => void; active?: boolean }>; max?: number }) {
  const top = max ?? Math.max(1, ...rows.map((r) => r.solid + (r.striped ?? 0)));
  return (
    <div className="space-y-1">
      {rows.map((r) => {
        const inner = (
          <>
            <span className="truncate">{r.label}</span>
            <span className="flex h-3.5 gap-px overflow-hidden rounded-[3px] bg-[#eef1f4]">
              {r.solid > 0 && <i className="block h-full bg-[#1d5fb0]" style={{ width: `${(r.solid / top) * 100}%` }} />}
              {(r.striped ?? 0) > 0 && <i className="block h-full" style={{ width: `${((r.striped ?? 0) / top) * 100}%`, background: "repeating-linear-gradient(135deg,#8fb6e3 0 3px,#dbe8f6 3px 6px)" }} />}
            </span>
            <b className="text-right">{r.value}</b>
          </>
        );
        const cls = `grid w-full grid-cols-[72px_1fr_64px] items-center gap-2 rounded px-1 py-1 text-left text-[12px] ${r.active ? "bg-[#f0f6fd]" : ""}`;
        return r.onClick ? <button key={r.label} type="button" onClick={r.onClick} aria-pressed={r.active} className={`${cls} hover:bg-[#f7f9fb]`}>{inner}</button> : <div key={r.label} className={cls}>{inner}</div>;
      })}
    </div>
  );
}

export function LabTabs<T extends string>({ tabs, value, onChange }: { tabs: Array<{ value: T; label: string; count: number }>; value: T; onChange: (value: T) => void }) {
  return (
    <div role="tablist" className="flex gap-1 overflow-x-auto border-b border-[#d9e1e8] px-2 sm:px-3">
      {tabs.map((tab) => (
        <button key={tab.value} type="button" role="tab" aria-selected={value === tab.value} onClick={() => onChange(tab.value)}
          className={`shrink-0 border-b-[3px] px-2.5 py-2 text-[13px] font-semibold ${value === tab.value ? "border-[#0a6ed1] text-[#0a6ed1]" : "border-transparent text-[#556b82] hover:text-[#1d2d3e]"}`}>
          {tab.label}<span className="ml-1.5 rounded-full bg-[#eef1f4] px-1.5 text-[10.5px] text-[#1d2d3e]">{tab.count}</span>
        </button>
      ))}
    </div>
  );
}

export function LabPill({ tone, children }: { tone: "ok" | "warn" | "bad" | "info" | "neutral"; children: ReactNode }) {
  const cls = tone === "ok" ? "bg-[#e7f4ea] text-[#256f3a]" : tone === "warn" ? "bg-[#fff4e5] text-[#e76500]" : tone === "bad" ? "bg-[#fde8e8] text-[#aa0808]" : tone === "info" ? "bg-[#e8f1fb] text-[#0a6ed1]" : "bg-stone-100 text-stone-700";
  return <span className={`inline-block whitespace-nowrap rounded-full px-2 py-px text-[11px] font-bold ${cls}`}>{children}</span>;
}

export function LabTile({ tone, title, text, href, onClick, icon }: { tone: "amber" | "sky" | "violet"; title: string; text: string; href?: string; onClick?: () => void; icon?: ReactNode }) {
  const cls = `block rounded-2xl border p-4 text-left transition hover:-translate-y-0.5 hover:shadow-md ${tone === "amber" ? "border-amber-200 bg-amber-50" : tone === "sky" ? "border-sky-200 bg-sky-50" : "border-violet-200 bg-violet-50"}`;
  const body = <><div className="flex items-center gap-2 font-bold">{icon}{title}</div><p className="mt-2 text-sm text-stone-600">{text}</p></>;
  return href ? <Link href={href} className={cls}>{body}</Link> : <button type="button" onClick={onClick} className={cls}>{body}</button>;
}

export function LabTable({ title, aside, children }: { title: ReactNode; aside?: ReactNode; children: ReactNode }) {
  return (
    <section className="overflow-hidden rounded-xl border border-[#d9e1e8] bg-white">
      <div className="flex flex-wrap items-center justify-between gap-2 px-4 pb-1 pt-3 sm:px-5"><h2 className="text-[14px] font-bold">{title}</h2>{aside}</div>
      {children}
    </section>
  );
}

export const labTh = "bg-[#f5f6f7] text-left text-[10.5px] uppercase tracking-[.05em] text-[#556b82]";
export const labRow = "border-t border-[#eef1f4] hover:bg-[#f7f9fb]";
