"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import { Download } from "lucide-react";

/**
 * Peças dos painéis de Análises no mesmo padrão da Central de comando:
 * topo com foto, faixas com uma pergunta ("Como está o negócio?") e cartões
 * grandes que levam ao detalhe com um clique.
 */
export type KpiItem = {
  label: string;
  value: string;
  note?: ReactNode;
  tone?: "neutral" | "ok" | "attention" | "critical";
  href?: string;
  spark?: number[];
  tag?: string;
  /** Barra de progresso (0–100) com uma marca opcional de "onde deveria estar". */
  bar?: { percent: number; marker?: number; tone?: "ok" | "attention" };
};

export const card = "rounded-[20px] border border-stone-200 bg-white";
export const cardLabel = "text-[12px] font-extrabold uppercase tracking-[.07em] text-stone-500";
const toneText = { neutral: "text-stone-500", ok: "text-[#1f6b4f]", attention: "text-amber-700", critical: "text-red-700" } as const;

/** Topo do painel: foto da marca, título, a pergunta que o painel responde e os controles. */
export function AnalyticsHero({ title, question, photo, position = "center", children }: { title: string; question: string; photo: string; position?: string; children?: ReactNode }) {
  return (
    <header className="relative z-10 rounded-[22px] text-white">
      <div aria-hidden className="absolute inset-0 overflow-hidden rounded-[22px] bg-[#2a3a2f] bg-cover" style={{ backgroundImage: `url(${photo})`, backgroundPosition: position }}>
        <div className="absolute inset-0 bg-gradient-to-r from-black/75 via-black/45 to-black/30" />
      </div>
      <div className="relative flex min-h-[112px] flex-wrap items-end justify-between gap-3 px-5 pb-4 pt-6 sm:px-7">
        <div>
          <p className="text-[12px] font-extrabold uppercase tracking-[.1em] text-white/75">Análises</p>
          <h1 className="text-[25px] font-bold leading-tight tracking-tight">{title}</h1>
          <p className="text-[13.5px] text-white/85">{question}</p>
        </div>
        {children && <div className="flex flex-wrap items-center gap-2">{children}</div>}
      </div>
    </header>
  );
}

/** Abas de período em vidro, dentro do topo. */
export function HeroTabs<T extends string | number>({ options, value, onChange, label }: { options: Array<{ value: T; label: string }>; value: T; onChange: (value: T) => void; label: string }) {
  return (
    <div className="flex rounded-[14px] bg-white/15 p-1 backdrop-blur" role="group" aria-label={label}>
      {options.map((option) => (
        <button key={String(option.value)} type="button" aria-pressed={value === option.value} onClick={() => onChange(option.value)}
          className={`rounded-[10px] px-3 py-1.5 text-[13.5px] font-bold ${value === option.value ? "bg-white text-stone-900" : "text-white/85 hover:text-white"}`}>
          {option.label}
        </button>
      ))}
    </div>
  );
}

export function ExportButton({ onClick, onPhoto = true }: { onClick: () => void; onPhoto?: boolean }) {
  return (
    <button type="button" onClick={onClick}
      className={onPhoto
        ? "inline-flex items-center gap-1.5 rounded-[12px] bg-white/15 px-3 py-2 text-[13px] font-bold text-white backdrop-blur hover:bg-white/25"
        : "inline-flex min-h-9 items-center gap-1.5 rounded-full border border-stone-200 bg-white px-3.5 text-xs font-semibold hover:bg-stone-50"}>
      <Download size={14} aria-hidden /> Exportar
    </button>
  );
}

/** Faixa do painel: um quadrado de cor, o nome, a pergunta e quando vale. */
export function Band({ color, name, question, when, children }: { color: string; name: string; question: string; when?: string; children: ReactNode }) {
  return (
    <section className="mt-5">
      <div className="mb-2.5 flex flex-wrap items-baseline gap-x-3 gap-y-1 px-1">
        <h2 className="flex items-center gap-2 text-[18px] font-extrabold tracking-tight"><i aria-hidden className="size-2.5 rounded-[3px]" style={{ background: color }} />{name}</h2>
        <p className="text-[14px] text-stone-500">{question}</p>
        {when && <span className="rounded-full border border-stone-200 bg-white px-2 py-0.5 text-[11px] font-extrabold uppercase tracking-[.06em] text-stone-500">{when}</span>}
      </div>
      <div className="min-w-0">{children}</div>
    </section>
  );
}

/** Cartões de indicador (2 por linha no celular, 4 no computador). */
export function KpiCards({ items, label = "Indicadores" }: { items: KpiItem[]; label?: string }) {
  return (
    <div role="list" aria-label={label} className="grid grid-cols-2 gap-3 xl:grid-cols-4">
      {items.map((item) => {
        const body = (
          <>
            <p className={cardLabel}>{item.label}{item.tag && <span className="ml-1.5 rounded-full bg-stone-100 px-1.5 py-px text-[10.5px] normal-case tracking-normal text-stone-500">{item.tag}</span>}</p>
            <p className={`mt-1 truncate text-[22px] sm:text-[27px] font-extrabold leading-tight tracking-tight tabular-nums`} title={item.value}>{item.value}</p>
            {item.note && <p className={`mt-0.5 text-[12.5px] ${toneText[item.tone ?? "neutral"]}`}>{item.note}</p>}
            {item.spark && item.spark.length > 1 && <Sparkline values={item.spark} />}
            {item.bar && (
              <span className="relative mt-2.5 block h-2 rounded-full bg-stone-100" aria-hidden>
                <i className="block h-full rounded-full" style={{ width: `${Math.max(0, Math.min(100, item.bar.percent))}%`, background: item.bar.tone === "attention" ? "#d9a91a" : "#1f6b4f" }} />
                {item.bar.marker != null && <u className="absolute -bottom-[3px] -top-[3px] w-0.5 bg-stone-900" style={{ left: `${Math.min(100, item.bar.marker)}%` }} />}
              </span>
            )}
          </>
        );
        return item.href ? (
          <Link role="listitem" key={item.label} href={item.href} className={`${card} block min-w-0 p-4 transition hover:border-stone-300 hover:shadow-sm`}>{body}</Link>
        ) : (
          <div role="listitem" key={item.label} className={`${card} min-w-0 p-4`}>{body}</div>
        );
      })}
    </div>
  );
}

export function Sparkline({ values, width = 120, height = 24 }: { values: number[]; width?: number; height?: number }) {
  const max = Math.max(...values, 1);
  const min = Math.min(...values, 0);
  const points = values
    .map((value, index) => `${((index / (values.length - 1)) * width).toFixed(1)},${(height - ((value - min) / (max - min || 1)) * (height - 2) - 1).toFixed(1)}`)
    .join(" ");
  return (
    <svg aria-hidden width={width} height={height} className="mt-1.5">
      <polyline points={`0,${height} ${points} ${width},${height}`} fill="#1f6b4f" opacity={0.08} />
      <polyline points={points} fill="none" stroke="#1f6b4f" strokeWidth={2} strokeLinejoin="round" />
    </svg>
  );
}

export function Segmented<T extends string>({ options, value, onChange, label }: { options: Array<{ value: T; label: string }>; value: T; onChange: (value: T) => void; label: string }) {
  return (
    <div role="group" aria-label={label} className="inline-flex overflow-hidden rounded-[12px] border border-stone-200 bg-white p-0.5">
      {options.map((option) => (
        <button key={option.value} type="button" aria-pressed={value === option.value} onClick={() => onChange(option.value)}
          className={`rounded-[10px] px-3 py-1.5 text-[12.5px] font-bold transition ${value === option.value ? "bg-stone-900 text-white" : "text-stone-600 hover:bg-stone-50"}`}>
          {option.label}
        </button>
      ))}
    </div>
  );
}

/** Cartão com título; `action` fica à direita (link "ver tudo →" ou abas). */
export function Panel({ title, subtitle, action, children, className = "" }: { title: string; subtitle?: string; action?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={`${card} min-w-0 p-4 sm:p-5 ${className}`}>
      <div className="mb-3 flex flex-wrap items-start justify-between gap-x-3 gap-y-1">
        <div>
          <h3 className="text-[16px] font-extrabold tracking-tight">{title}</h3>
          {subtitle && <p className="text-[12.5px] text-stone-500">{subtitle}</p>}
        </div>
        {action}
      </div>
      {children}
    </section>
  );
}

export function PanelLink({ href, children }: { href: string; children: ReactNode }) {
  return <Link href={href} className="text-[13px] font-extrabold text-[#1f6b4f] hover:underline">{children} →</Link>;
}

export function PendingDataNote({ children, href, cta }: { children: ReactNode; href?: string; cta?: string }) {
  return (
    <p className="mt-3 rounded-[14px] border border-dashed border-stone-300 bg-stone-50/70 px-3.5 py-2.5 text-[12.5px] text-stone-600">
      {children}{" "}
      {href && cta && <Link href={href} className="font-extrabold text-[#1f6b4f]">{cta} →</Link>}
    </p>
  );
}

/** Spreadsheet export (CSV with ; and BOM, opens correctly in Excel pt-BR). */
export function downloadCsv(filename: string, rows: Array<Array<string | number>>) {
  const csv =
    "﻿" +
    rows
      .map((row) =>
        row
          .map((value) => (typeof value === "number" ? value.toLocaleString("pt-BR", { maximumFractionDigits: 2, useGrouping: false }) : `"${String(value).replace(/"/g, '""')}"`))
          .join(";"),
      )
      .join("\r\n");
  const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export const PERIOD_OPTIONS = [
  { value: "day" as const, label: "Dia" },
  { value: "week" as const, label: "Semana" },
  { value: "month" as const, label: "Mês" },
  { value: "year" as const, label: "Ano" },
];
export type PanelPeriod = (typeof PERIOD_OPTIONS)[number]["value"];
export const periodNoun: Record<PanelPeriod, string> = { day: "hoje", week: "nos últimos 7 dias", month: "no mês", year: "no ano" };
export const periodTag: Record<PanelPeriod, string> = { day: "hoje", week: "7 dias", month: "este mês", year: "este ano" };

/** Pedaço vazio enquanto carrega. */
export function Skeleton({ h }: { h: number }) {
  return <div className="animate-pulse rounded-[14px] bg-stone-100" style={{ height: h }} aria-hidden />;
}

/** Nome antigo, usado pelas telas que ainda serão refeitas neste padrão. */
export const KpiStrip = KpiCards;
