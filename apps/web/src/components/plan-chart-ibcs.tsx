"use client";

import * as React from "react";
import { getApiBaseUrl } from "@/lib/api-url";
import { MONTH_LABEL, brl0, brlK, type PlanData } from "@/components/plan-chart";

/**
 * Metas do ano no padrão SAP/IBCS: realizado em barra cheia, meta em contorno,
 * previsão hachurada, ano anterior em cinza; embaixo, a diferença de cada mês
 * fechado (verde acima, vermelho abaixo). "Acumulado no ano" mostra a escada
 * até a meta anual. Clicar num mês abre o detalhe (linha, produto, cidade,
 * vendedor e canal) com o pedido de análise à BISU.
 */
type View = "month" | "ytd";
type Unit = "brl" | "kg";
type Version = "revised" | "original";

const GREEN = "#1f6b4f";
const RED = "#c2410c";
const GRAY = "#d6d3d1";

export function PlanChart({ data, height = 300 }: { data: PlanData; height?: number }) {
  const [view, setView] = React.useState<View>("month");
  const [unit, setUnit] = React.useState<Unit>("brl");
  const [version, setVersion] = React.useState<Version>("revised");
  const [hover, setHover] = React.useState<number | null>(null);
  const [open, setOpen] = React.useState<string | null>(null);
  const hasBaseline = Boolean(data.baseline);
  const pid = React.useId().replace(/:/g, "");

  const kg = unit === "kg";
  const target = data.months.map((m) =>
    kg ? (version === "original" && hasBaseline ? m.baselineVolumeTargetKg : m.volumeTargetKg) : version === "original" && hasBaseline ? m.baselineSalesTarget : m.salesTarget,
  );
  const actual = data.months.map((m) => (kg ? m.executedKg : m.executedRevenue));
  const previous = data.months.map((m) => (kg ? m.previousKg : m.previousRevenue));
  const isPast = (i: number) => data.months[i]!.month < data.currentMonth;
  const isCurrent = (i: number) => data.months[i]!.month === data.currentMonth;
  // Ritmo de execução dos meses fechados: projeta os meses que faltam.
  const closed = data.months.map((_, i) => i).filter((i) => isPast(i) && target[i] && actual[i] !== null);
  const ratio = closed.length ? closed.reduce((s, i) => s + (actual[i] ?? 0), 0) / closed.reduce((s, i) => s + (target[i] ?? 0), 0) : 1;
  const forecast = target.map((t, i) => (data.months[i]!.month > data.currentMonth && t ? t * ratio : null));

  const cum = (vals: Array<number | null>, upto?: (i: number) => boolean) => {
    let acc = 0;
    return vals.map((v, i) => {
      if (upto && !upto(i)) return null;
      acc += v ?? 0;
      return acc;
    });
  };
  const series = view === "ytd"
    ? {
        target: cum(target),
        actual: cum(actual, (i) => !(data.months[i]!.month > data.currentMonth)),
        forecast: cum(target.map((t, i) => (data.months[i]!.month > data.currentMonth ? (forecast[i] ?? 0) : actual[i] ?? 0))).map((v, i) => (data.months[i]!.month > data.currentMonth ? v : null)),
        previous: cum(previous),
      }
    : { target, actual: actual.map((v, i) => (data.months[i]!.month > data.currentMonth ? null : v)), forecast, previous };

  const W = 1000, H = height, L = 84, R = 12, T = 12, B = 96;
  const plotH = H - T - B;
  const top = Math.max(1, ...[...series.target, ...series.actual, ...series.forecast, ...series.previous].filter((v): v is number => v !== null));
  const raw = top / 4;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = ([1, 2, 2.5, 5, 10].find((k) => k * mag >= raw) ?? 10) * mag;
  const max = step * 4;
  const slot = (W - L - R) / 12;
  const cx = (i: number) => L + slot * i + slot / 2;
  const y = (v: number) => T + (1 - v / max) * plotH;
  const fmt = (v: number) => (kg ? `${Math.round(v).toLocaleString("pt-BR")} kg` : brlK(v));
  // Diferença de cada mês fechado (mês a mês) ou acumulada (no acumulado).
  const variance = series.actual.map((a, i) => (a !== null && series.target[i] && (view === "ytd" || isPast(i)) ? a - series.target[i]! : null));
  const vMax = Math.max(1, ...variance.filter((v): v is number => v !== null).map(Math.abs));
  const vBase = H - 46;
  const vScale = 26 / vMax;

  const h = hover;
  return (
    <div>
      <div className="mb-2 flex flex-wrap items-center gap-2">
        <Seg value={view} onChange={setView} options={[["month", "Mês a mês"], ["ytd", "Acumulado no ano"]]} label="Visão" />
        <Seg value={unit} onChange={setUnit} options={[["brl", "R$"], ["kg", "kg"]]} label="Unidade" />
        {hasBaseline && <Seg value={version} onChange={setVersion} options={[["revised", "Meta revisada"], ["original", "Meta original"]]} label="Versão da meta" />}
      </div>
      <div className="mb-1 flex flex-wrap gap-x-4 gap-y-1 text-[12px] text-stone-600">
        <Key swatch={<i className="inline-block h-3 w-3.5 rounded-sm" style={{ background: GREEN }} />} text="Realizado" />
        <Key swatch={<i className="inline-block h-3 w-3.5 rounded-sm border-2 bg-white" style={{ borderColor: GREEN }} />} text={version === "original" && hasBaseline ? "Meta original" : "Meta"} />
        <Key swatch={<i className="inline-block h-3 w-3.5 rounded-sm border" style={{ borderColor: GREEN, background: `repeating-linear-gradient(45deg, ${GREEN} 0 2px, #fff 2px 5px)` }} />} text="Previsão" />
        <Key swatch={<i className="inline-block h-3 w-3.5 rounded-sm" style={{ background: GRAY }} />} text={String(data.year - 1)} />
        <Key swatch={<i className="inline-block h-2 w-3.5 rounded-sm" style={{ background: GREEN }} />} text="acima da meta" />
        <Key swatch={<i className="inline-block h-2 w-3.5 rounded-sm" style={{ background: RED }} />} text="abaixo da meta" />
      </div>
      <div className="relative">
        <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label={`Metas ${data.year}: realizado, meta, previsão e diferença por mês`} onMouseLeave={() => setHover(null)}>
          <defs>
            <pattern id={`h${pid}`} width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
              <rect width="6" height="6" fill="#fff" />
              <line x1="0" y1="0" x2="0" y2="6" stroke={GREEN} strokeWidth="2.2" />
            </pattern>
          </defs>
          {[1, 2, 3, 4].map((k) => (
            <g key={k}>
              <line x1={L} x2={W - R} y1={y(k * step)} y2={y(k * step)} stroke="#ecebea" />
              <text x={L - 8} y={y(k * step) + 4} textAnchor="end" fontSize="11" fill="#78716c">{fmt(k * step)}</text>
            </g>
          ))}
          <line x1={L} x2={W - R} y1={y(0)} y2={y(0)} stroke="#a8a29e" />
          {data.months.map((m, i) => {
            const x = cx(i);
            const t = series.target[i];
            const a = series.actual[i];
            const f = series.forecast[i];
            const p = series.previous[i];
            const barW = Math.min(30, slot * 0.42);
            return (
              <g key={m.month}>
                {p ? <rect x={x - barW / 2 - 13} y={y(p)} width={10} height={y(0) - y(p)} rx="2" fill={GRAY} /> : null}
                {a != null && a > 0 ? <rect x={x - barW / 2} y={y(a)} width={barW} height={y(0) - y(a)} rx="2" fill={GREEN} opacity={isCurrent(i) && view === "month" ? 0.75 : 1} /> : null}
                {f != null && f > 0 ? <rect x={x - barW / 2} y={y(f)} width={barW} height={y(0) - y(f)} rx="2" fill={`url(#h${pid})`} stroke={GREEN} strokeWidth="1.2" /> : null}
                {t ? <rect x={x - barW / 2 - 4} y={y(t)} width={barW + 8} height={y(0) - y(t)} rx="2" fill="none" stroke={GREEN} strokeWidth="1.6" /> : null}
                {isCurrent(i) && view === "month" && a != null && <text x={x} y={y(Math.max(a, t ?? 0)) - 6} textAnchor="middle" fontSize="10" fill="#78716c">parcial</text>}
                <text x={x} y={H - 6} textAnchor="middle" fontSize="11" fill={isCurrent(i) ? "#111413" : "#78716c"} fontWeight={isCurrent(i) ? 700 : 400}>{MONTH_LABEL[i]}</text>
                {variance[i] !== null && (() => {
                  const v = variance[i]!;
                  const hh = Math.max(2, Math.abs(v) * vScale);
                  return (
                    <g>
                      <rect x={x - barW / 2} y={v < 0 ? vBase : vBase - hh} width={barW} height={hh} rx="2" fill={v < 0 ? RED : GREEN} />
                      <text x={x} y={v < 0 ? vBase + hh + 11 : vBase - hh - 4} textAnchor="middle" fontSize="10" fontWeight="700" fill={v < 0 ? RED : GREEN}>{v < 0 ? "−" : "+"}{fmt(Math.abs(v)).replace("R$ ", "")}</text>
                    </g>
                  );
                })()}
                <rect x={x - slot / 2} y={T} width={slot} height={H - T - 20} fill="transparent" style={{ cursor: "pointer" }}
                  onMouseEnter={() => setHover(i)} onClick={() => setOpen(m.month)}
                  role="button" tabIndex={0} aria-label={`Ver ${MONTH_LABEL[i]} de ${data.year} em detalhe`}
                  onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && setOpen(m.month)} onFocus={() => setHover(i)} />
              </g>
            );
          })}
          <line x1={L} x2={W - R} y1={vBase} y2={vBase} stroke={GRAY} />
          <text x={L} y={vBase - 32} fontSize="11" fill="#78716c">{view === "ytd" ? "Diferença acumulada × meta" : "Diferença × meta (meses fechados)"}</text>
        </svg>
        {h !== null && data.months[h] && (
          <div className="pointer-events-none absolute top-2 z-10 rounded-xl border border-stone-200 bg-white px-3 py-2 text-[12.5px] shadow-md" style={{ left: `clamp(0px, calc(${(cx(h) / W) * 100}% - 100px), calc(100% - 220px))` }}>
            <p className="font-bold">{MONTH_LABEL[h]} {data.year}{view === "ytd" ? " · acumulado" : ""}</p>
            <p>Meta: <b>{series.target[h] ? fmt(series.target[h]!) : "sem meta"}</b></p>
            {series.actual[h] !== null && <p>Realizado: <b>{fmt(series.actual[h]!)}</b>{series.target[h] ? ` · ${Math.round((series.actual[h]! / series.target[h]!) * 100)}%` : ""}{isCurrent(h) && view === "month" ? " (parcial)" : ""}</p>}
            {series.forecast[h] !== null && <p>Previsão: <b>{fmt(series.forecast[h]!)}</b></p>}
            {series.previous[h] ? <p className="text-stone-500">{data.year - 1}: {fmt(series.previous[h]!)}</p> : null}
            {data.months[h]!.strategy && <p className="mt-1 max-w-[220px] text-stone-500">{data.months[h]!.strategy}</p>}
            <p className="mt-1 text-[11px] font-bold text-[#1f6b4f]">Clique para ver o detalhe</p>
          </div>
        )}
      </div>
      {open && <MonthDetail month={open} year={data.year} onClose={() => setOpen(null)} />}
    </div>
  );
}

function Seg<T extends string>({ value, onChange, options, label }: { value: T; onChange: (v: T) => void; options: Array<[T, string]>; label: string }) {
  return (
    <div className="inline-flex rounded-lg bg-stone-100 p-[3px]" role="group" aria-label={label}>
      {options.map(([v, text]) => (
        <button key={v} type="button" aria-pressed={value === v} onClick={() => onChange(v)} className={`rounded-md px-2.5 py-1 text-[12px] font-bold ${value === v ? "bg-white text-stone-900 shadow-sm" : "text-stone-500"}`}>{text}</button>
      ))}
    </div>
  );
}

function Key({ swatch, text }: { swatch: React.ReactNode; text: string }) {
  return <span className="inline-flex items-center gap-1.5">{swatch}{text}</span>;
}

type Slice = { name: string; revenue: number; kg: number; orders: number };
type MonthData = {
  month: string; revenue: number; kg: number; orders: number;
  salesTarget: number | null; baselineSalesTarget: number | null; volumeTargetKg: number | null; strategy: string | null;
  breakdown: Record<"line" | "product" | "city" | "seller" | "channel", Slice[]>;
};

/** Paleta categórica validada (daltonismo e visão normal); "Outros" em cinza. */
const PALETTE = ["#257de0", "#f47230", "#00b894", "#f2a600", "#ee7fac", "#6a4ce2"];
const OTHERS = "#a8a29e";
const DIMS: Array<[keyof MonthData["breakdown"], string]> = [["line", "Linha"], ["product", "Produto"], ["city", "Cidade / região"], ["seller", "Vendedor"], ["channel", "Canal"]];

function MonthDetail({ month, year, onClose }: { month: string; year: number; onClose: () => void }) {
  const [data, setData] = React.useState<MonthData | null>(null);
  const [error, setError] = React.useState("");
  const [dim, setDim] = React.useState<keyof MonthData["breakdown"]>("line");
  React.useEffect(() => {
    void fetch(`${getApiBaseUrl()}/bi/plan/month?month=${month}`, { credentials: "include", cache: "no-store" })
      .then(async (r) => { if (!r.ok) throw new Error(); setData((await r.json()) as MonthData); })
      .catch(() => setError("Não foi possível carregar o mês."));
  }, [month]);
  React.useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [onClose]);
  const label = `${MONTH_LABEL[Number(month.slice(5)) - 1]} ${year}`;
  const ask = () => {
    if (!data) return;
    const top = (k: keyof MonthData["breakdown"]) => data.breakdown[k].slice(0, 3).map((s) => `${s.name} ${brl0(s.revenue)}`).join(", ");
    const q = `Analise o desempenho de ${label}: meta ${data.salesTarget ? brl0(data.salesTarget) : "não definida"}, realizado ${brl0(data.revenue)} (${data.kg.toLocaleString("pt-BR")} kg, ${data.orders} pedidos). Linhas: ${top("line")}. Canais: ${top("channel")}. Cidades: ${top("city")}. O que explica o resultado e o que fazer para bater a meta?`;
    window.dispatchEvent(new CustomEvent("bisu:ask", { detail: q }));
  };
  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/30" onClick={onClose}>
      <section role="dialog" aria-modal="true" aria-label={`Detalhe de ${label}`} onClick={(e) => e.stopPropagation()} className="h-full w-full max-w-xl overflow-y-auto bg-white p-5 shadow-xl">
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-[.12em] text-[#1f6b4f]">Metas · detalhe do mês</p>
            <h3 className="text-xl font-bold capitalize">{label}</h3>
            {data?.strategy && <p className="text-[12.5px] text-stone-500">Estratégia: {data.strategy}</p>}
          </div>
          <button type="button" onClick={onClose} aria-label="Fechar" className="rounded-xl border px-3 py-1.5 text-sm font-bold">Fechar</button>
        </div>
        {error && <p className="mt-4 rounded-xl bg-red-50 p-3 text-sm text-red-700">{error}</p>}
        {!data && !error && <div className="mt-4 h-64 animate-pulse rounded-2xl bg-stone-100" />}
        {data && (
          <>
            <div className="mt-4 grid grid-cols-3 gap-2 text-[12px]">
              <div className="rounded-xl border px-3 py-2">Realizado<b className="block text-[17px]">{brl0(data.revenue)}</b></div>
              <div className="rounded-xl border px-3 py-2">Meta<b className="block text-[17px]">{data.salesTarget ? brl0(data.salesTarget) : "—"}</b>{data.salesTarget ? <span className={data.revenue >= data.salesTarget ? "font-bold text-[#1f6b4f]" : "font-bold text-amber-700"}>{Math.round((data.revenue / data.salesTarget) * 100)}%</span> : null}</div>
              <div className="rounded-xl border px-3 py-2">Volume<b className="block text-[17px]">{data.kg.toLocaleString("pt-BR")} kg</b>{data.orders} pedidos</div>
            </div>
            <button type="button" onClick={ask} className="mt-3 w-full rounded-xl bg-[#111413] px-4 py-2.5 text-[13.5px] font-bold text-white">Pedir análise à BISU sobre {label}</button>
            <div className="mt-4 flex flex-wrap gap-1.5" role="tablist" aria-label="Ver desempenho por">
              {DIMS.map(([k, text]) => (
                <button key={k} type="button" role="tab" aria-selected={dim === k} onClick={() => setDim(k)} className={`rounded-full border px-3 py-1 text-[12.5px] font-bold ${dim === k ? "border-[#111413] bg-[#111413] text-white" : "border-stone-200 text-stone-700"}`}>{text}</button>
              ))}
            </div>
            <Donut slices={data.breakdown[dim]} total={data.revenue} />
          </>
        )}
      </section>
    </div>
  );
}

/** Rosca com até 6 fatias + "Outros"; cada fatia tem nome, valor e % ao lado. */
function Donut({ slices, total }: { slices: Slice[]; total: number }) {
  if (!slices.length || total <= 0) return <p className="mt-4 text-sm text-stone-500">Sem vendas neste mês.</p>;
  const head = slices.slice(0, 6);
  const rest = slices.slice(6);
  const parts = [...head.map((s, i) => ({ ...s, color: PALETTE[i]! })), ...(rest.length ? [{ name: `Outros (${rest.length})`, revenue: rest.reduce((a, s) => a + s.revenue, 0), kg: rest.reduce((a, s) => a + s.kg, 0), orders: rest.reduce((a, s) => a + s.orders, 0), color: OTHERS }] : [])];
  const R = 70, r = 44, C = 90;
  let angle = -Math.PI / 2;
  const arcs = parts.map((p) => {
    const frac = p.revenue / total;
    const a0 = angle;
    const a1 = angle + Math.max(frac, 0.0001) * Math.PI * 2;
    angle = a1;
    const large = a1 - a0 > Math.PI ? 1 : 0;
    const pt = (rad: number, a: number) => `${C + rad * Math.cos(a)},${C + rad * Math.sin(a)}`;
    const d = frac >= 0.9999
      ? `M ${C} ${C - R} A ${R} ${R} 0 1 1 ${C - 0.01} ${C - R} L ${C - 0.01} ${C - r} A ${r} ${r} 0 1 0 ${C} ${C - r} Z`
      : `M ${pt(R, a0)} A ${R} ${R} 0 ${large} 1 ${pt(R, a1)} L ${pt(r, a1)} A ${r} ${r} 0 ${large} 0 ${pt(r, a0)} Z`;
    return { ...p, d };
  });
  return (
    <div className="mt-4 grid items-center gap-4 sm:grid-cols-[180px_1fr]">
      <svg viewBox="0 0 180 180" className="mx-auto w-44" role="img" aria-label="Participação no faturamento do mês">
        {arcs.map((a) => <path key={a.name} d={a.d} fill={a.color} stroke="#fff" strokeWidth="2"><title>{`${a.name}: ${brl0(a.revenue)}`}</title></path>)}
        <text x="90" y="86" textAnchor="middle" fontSize="11" fill="#78716c">total</text>
        <text x="90" y="104" textAnchor="middle" fontSize="15" fontWeight="800" fill="#111413">{brlK(total)}</text>
      </svg>
      <ul className="space-y-1.5 text-[13px]">
        {arcs.map((a) => (
          <li key={a.name} className="grid grid-cols-[12px_1fr_auto] items-center gap-2">
            <i className="inline-block h-3 w-3 rounded-sm" style={{ background: a.color }} />
            <span className="truncate">{a.name}</span>
            <span className="whitespace-nowrap text-right"><b>{brlK(a.revenue)}</b> <span className="text-stone-500">· {Math.round((a.revenue / total) * 100)}% · {a.kg.toLocaleString("pt-BR")} kg</span></span>
          </li>
        ))}
      </ul>
    </div>
  );
}
