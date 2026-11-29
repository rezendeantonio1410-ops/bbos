"use client";

import * as React from "react";
import Link from "next/link";

/**
 * Kit das visões gerais do BBOS (padrão "overview page" da SAP): cabeçalho com
 * caminho e filtros, cartões com número, mini gráfico e linhas que levam ao
 * detalhe. Usado em Vendas e nas próximas áreas (Financeiro, Torra, Operação,
 * Exportações, Clientes, Compras, Estoque e portal da Signa).
 */
export function OverviewHeader({ trail, title, children }: { trail: Array<{ label: string; href?: string }>; title: string; children?: React.ReactNode }) {
  return (
    <div className="sticky top-0 z-10 rounded-2xl border border-stone-200 bg-white/95 px-4 pb-3 pt-3 backdrop-blur">
      <p className="text-[12.5px] text-stone-500">{trail.map((t, i) => <React.Fragment key={t.label}>{i ? " › " : ""}{t.href ? <Link href={t.href} className="font-bold text-[#1f6b4f]">{t.label}</Link> : t.label}</React.Fragment>)}</p>
      <h1 className="mt-0.5 text-[24px] font-bold tracking-tight">{title}</h1>
      {children && <div className="mt-2.5 flex flex-wrap items-end gap-2.5">{children}</div>}
    </div>
  );
}

/** Grade de cartões em colunas (1 no celular, 2 no tablet, 4 no computador). */
export function OverviewGrid({ children }: { children: React.ReactNode }) {
  return <div className="mt-3.5 [column-gap:14px] [columns:1] sm:[columns:2] xl:[columns:4]">{children}</div>;
}

export type NextAction = { label: string; href: string; why?: string; tone?: "urgent" | "attention" | "ok" };

/** Faixa "Próxima ação" no pé do cartão: o desafio e o botão que resolve. */
export function NextActionBar({ action }: { action: NextAction }) {
  const tone = action.tone === "urgent" ? "bg-red-50 text-red-900" : action.tone === "ok" ? "bg-[#e5f2eb] text-[#1f6b4f]" : "bg-amber-50 text-amber-900";
  return (
    <div className={`flex items-center justify-between gap-3 border-t border-stone-100 px-4 py-2.5 ${tone}`}>
      <div className="min-w-0"><p className="text-[10.5px] font-extrabold uppercase tracking-[.08em] opacity-70">Próxima ação</p>{action.why && <p className="text-[12.5px] leading-snug">{action.why}</p>}</div>
      <Link href={action.href} className="shrink-0 rounded-lg bg-stone-900 px-3 py-1.5 text-[12.5px] font-bold text-white">{action.label}</Link>
    </div>
  );
}

export function OverviewCard({ title, sub, kpi, note, children, foot, action }: { title: string; sub: string; kpi?: string; note?: React.ReactNode; children?: React.ReactNode; foot?: { label: string; href: string }; action?: NextAction | null }) {
  return (
    <div className="mb-3.5 break-inside-avoid overflow-hidden rounded-2xl border border-stone-200 bg-white">
      <div className="border-b border-stone-100 px-4 pb-2 pt-3"><b className="text-[14.5px]">{title}</b><p className="text-[12px] text-stone-500">{sub}</p></div>
      {kpi && <div className="flex items-baseline justify-between px-4 pt-2.5"><span className="text-[28px] font-extrabold tracking-tight">{kpi}</span><span className="text-right text-[11.5px] text-stone-500">{note}</span></div>}
      {children}
      {action && <NextActionBar action={action} />}
      {foot && <Link href={foot.href} className="block border-t border-stone-100 px-4 py-2.5 text-[12.5px] font-extrabold text-[#1f6b4f] hover:bg-stone-50">{foot.label} ›</Link>}
    </div>
  );
}

export function OverviewRows({ rows, max }: { rows: Array<{ key: string; label: React.ReactNode; value: string; bar: number; count?: number | string; href?: string; onClick?: () => void }>; max: number }) {
  return (
    <>
      {rows.map((r) => {
        const inner = (
          <>
            <span className="truncate">{r.label}</span>
            <span className="text-right text-[12.5px] font-bold">{r.value}</span>
            <span className="text-right font-extrabold">{r.count ?? ""}</span>
            <span className="col-span-1 h-1.5 rounded-full bg-stone-100"><i className="block h-full rounded-full bg-[#3d6f5c]" style={{ width: `${Math.max(2, (r.bar / (max || 1)) * 100)}%` }} /></span>
          </>
        );
        const cls = "grid w-full grid-cols-[1fr_auto_30px] items-center gap-x-2.5 gap-y-1 border-t border-stone-100 px-4 py-2 text-left text-[13.5px] hover:bg-stone-50";
        return r.href ? <Link key={r.key} href={r.href} className={cls}>{inner}</Link> : <button key={r.key} type="button" onClick={r.onClick} className={cls}>{inner}</button>;
      })}
    </>
  );
}

/**
 * Mini gráfico de barras interativo: ao passar o mouse (ou tocar) mostra o
 * valor da barra; `trend` desenha a reta de tendência; `onSelect` torna a
 * barra clicável (leva ao detalhe daquele período).
 */
export function MiniBars({ values, labels, highlight, goal, fmt, titles, trend, onSelect, wide }: {
  values: number[]; labels: string[]; highlight: number; goal?: number | null;
  fmt?: (v: number) => string; titles?: string[]; trend?: boolean; onSelect?: (i: number) => void; wide?: boolean;
}) {
  const [hover, setHover] = React.useState<number | null>(null);
  const W = wide ? 640 : 260, H = wide ? 150 : 112, max = Math.max(...values, goal ?? 0, 1) * 1.15, bw = W / Math.max(1, values.length);
  const y = (v: number) => H - 16 - (v / max) * (H - 30);
  const show = (v: number) => (fmt ? fmt(v) : v >= 1000 ? `${(v / 1000).toLocaleString("pt-BR", { maximumFractionDigits: 1 })}k` : String(Math.round(v)));
  const n = values.length, xm = (n - 1) / 2, ym = values.reduce((a, v) => a + v, 0) / Math.max(1, n);
  let num = 0, den = 0;
  values.forEach((v, i) => { num += (i - xm) * (v - ym); den += (i - xm) ** 2; });
  const slope = den ? num / den : 0;
  const at = (i: number) => Math.max(0, ym + slope * (i - xm));
  const tip = hover !== null ? hover : null;
  return (
    <div className="relative">
      <svg viewBox={`0 0 ${W} ${H}`} className="block h-auto w-full" role="img" aria-label="Mini gráfico" onMouseLeave={() => setHover(null)}>
        <line x1="0" x2={W} y1={H - 16} y2={H - 16} stroke="#d7dcda" />
        {values.map((v, i) => (
          <g key={i} onMouseEnter={() => setHover(i)} onClick={() => (onSelect ? onSelect(i) : setHover(i))} style={{ cursor: onSelect ? "pointer" : "default" }}>
            <rect x={i * bw} y="0" width={bw} height={H} fill="transparent" />
            <rect x={i * bw + bw * 0.22} y={y(v)} width={bw * 0.56} height={Math.max(1, H - 16 - y(v))} rx={bw > 10 ? 3 : 1.5} fill={i === tip ? "#14523b" : i === highlight ? "#1f6b4f" : "#b9cbc2"} />
            {labels[i] && <text x={i === n - 1 ? W : i === 0 ? 0 : i * bw + bw / 2} y={H - 3} textAnchor={i === n - 1 ? "end" : i === 0 ? "start" : "middle"} fontSize="10" fill="#8a908d">{labels[i]}</text>}
            {tip === null && v > 0 && (values.length <= 6 || v === Math.max(...values)) && <text x={i * bw + bw / 2} y={y(v) - 4} textAnchor="middle" fontSize="10" fontWeight="700" fill="#3d4441">{show(v)}</text>}
          </g>
        ))}
        {trend && n > 2 && <line x1={bw / 2} x2={W - bw / 2} y1={y(at(0))} y2={y(at(n - 1))} stroke="#111413" strokeWidth="1.6" strokeDasharray="4 3" pointerEvents="none" />}
        {goal ? <line x1="0" x2={W} y1={y(goal)} y2={y(goal)} stroke="#d9a91a" strokeDasharray="3 2" strokeWidth="1.6" pointerEvents="none" /> : null}
      </svg>
      {tip !== null && (
        <div className="pointer-events-none absolute top-0 z-10 -translate-x-1/2 whitespace-nowrap rounded-lg bg-stone-900 px-2 py-1 text-[11.5px] font-bold text-white shadow" style={{ left: `${Math.min(88, Math.max(12, ((tip + 0.5) / n) * 100))}%` }}>
          {titles?.[tip] ?? labels[tip] ?? ""} · {show(values[tip]!)}
        </div>
      )}
      {trend && n > 2 && <p className="mt-1 text-[11.5px] text-stone-500"><i className="mr-1 inline-block w-4 border-t-2 border-dashed border-stone-900 align-middle" />tendência {slope > 0.005 * Math.max(1, ym) ? "subindo" : slope < -0.005 * Math.max(1, ym) ? "caindo" : "estável"}</p>}
    </div>
  );
}

export function MiniDonut({ parts }: { parts: Array<[string, number, string]> }) {
  const total = parts.reduce((s, p) => s + p[1], 0) || 1;
  let a = -Math.PI / 2;
  return (
    <div className="flex items-center gap-4 px-4 py-3">
      <svg viewBox="0 0 120 120" width="104" aria-hidden>
        {parts.map(([k, v, c]) => {
          const b = a + (v / total) * Math.PI * 2;
          const large = b - a > Math.PI ? 1 : 0;
          const d = `M${60 + 42 * Math.cos(a)} ${60 + 42 * Math.sin(a)} A42 42 0 ${large} 1 ${60 + 42 * Math.cos(b - 0.02)} ${60 + 42 * Math.sin(b - 0.02)}`;
          a = b;
          return <path key={k} d={d} stroke={c} strokeWidth="16" fill="none" />;
        })}
        <text x="60" y="66" textAnchor="middle" fontSize="20" fontWeight="800">{parts.reduce((s, p) => s + p[1], 0)}</text>
      </svg>
      <div className="text-[12.5px]">{parts.map(([k, v, c]) => <p key={k} className="my-0.5"><i className="mr-1.5 inline-block size-2.5 rounded-[2px] align-[-1px]" style={{ background: c }} />{k} · <b>{v}</b></p>)}</div>
    </div>
  );
}

