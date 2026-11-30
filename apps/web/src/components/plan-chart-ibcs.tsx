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
  const vBase = H - 60;
  const vScale = 18 / vMax;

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
          <text x={L - 8} y={vBase + 4} textAnchor="end" fontSize="10.5" fill="#78716c">{view === "ytd" ? "Δ acum." : "Δ meta"}</text>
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

type Slice = { name: string; revenue: number; kg: number; orders: number; previous: number; trend: number[] };
type DimKey = "line" | "product" | "city" | "seller" | "channel";
type MonthData = {
  month: string; previousMonth: string; months: string[]; revenue: number; kg: number; orders: number; previousRevenue: number;
  salesTarget: number | null; baselineSalesTarget: number | null; volumeTargetKg: number | null; strategy: string | null;
  daily: number[];
  breakdown: Record<DimKey, Slice[]>;
};

/** Paleta categórica validada (daltonismo e visão normal); "Outros" em cinza. Só na rosca. */
const PALETTE = ["#257de0", "#f47230", "#00b894", "#f2a600", "#ee7fac", "#6a4ce2"];
const OTHERS = "#a8a29e";
const DIMS: Array<[DimKey, string]> = [["line", "Linha"], ["product", "Produto"], ["city", "Cidade / região"], ["seller", "Vendedor"], ["channel", "Canal"]];
const monthName = (key: string) => `${MONTH_LABEL[Number(key.slice(5)) - 1]}`;

/**
 * Detalhe de um mês: números do mês, ritmo dia a dia (linhas), quem fez a
 * receita contra o mês anterior (barras horizontais IBCS, com troca para
 * rosca de participação), tendência de 6 meses e análise pela BISU.
 */
function MonthDetail({ month, year, onClose }: { month: string; year: number; onClose: () => void }) {
  const [data, setData] = React.useState<MonthData | null>(null);
  const [error, setError] = React.useState("");
  const [dim, setDim] = React.useState<DimKey>("line");
  const [form, setForm] = React.useState<"bars" | "donut">("bars");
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
  const label = `${monthName(month)} ${year}`;
  const ask = () => {
    if (!data) return;
    const top = (k: DimKey) => data.breakdown[k].slice(0, 3).map((s) => `${s.name} ${brl0(s.revenue)} (${monthName(data.previousMonth)} ${brl0(s.previous)})`).join(", ");
    const q = `Analise o desempenho de ${label}: meta ${data.salesTarget ? brl0(data.salesTarget) : "não definida"}, realizado ${brl0(data.revenue)} (${data.kg.toLocaleString("pt-BR")} kg, ${data.orders} pedidos), mês anterior ${brl0(data.previousRevenue)}. Linhas: ${top("line")}. Canais: ${top("channel")}. Cidades: ${top("city")}. Vendedores: ${top("seller")}. O que explica o resultado e o que fazer para bater a meta?`;
    window.dispatchEvent(new CustomEvent("bisu:ask", { detail: q }));
  };
  const delta = data && data.previousRevenue > 0 ? ((data.revenue - data.previousRevenue) / data.previousRevenue) * 100 : null;
  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/30" onClick={onClose}>
      <section role="dialog" aria-modal="true" aria-label={`Detalhe de ${label}`} onClick={(e) => e.stopPropagation()} className="h-full w-full max-w-3xl overflow-y-auto bg-white p-5 shadow-xl">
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
            <div className="mt-4 grid grid-cols-2 gap-2 text-[12px] sm:grid-cols-4">
              <div className="rounded-xl border px-3 py-2">Realizado<b className="block text-[17px]">{brl0(data.revenue)}</b>
                {data.salesTarget ? <span className={`font-bold ${data.revenue >= data.salesTarget ? "text-[#1f6b4f]" : "text-[#c2410c]"}`}>{Math.round((data.revenue / data.salesTarget) * 100)}% da meta ({brlK(data.salesTarget)})</span> : <span className="text-stone-500">sem meta</span>}</div>
              <div className="rounded-xl border px-3 py-2">vs {monthName(data.previousMonth)}<b className={`block text-[17px] ${delta === null ? "" : delta >= 0 ? "text-[#1f6b4f]" : "text-[#c2410c]"}`}>{delta === null ? "—" : `${delta >= 0 ? "+" : "−"}${Math.abs(Math.round(delta))}%`}</b><span className="text-stone-500">{brl0(data.previousRevenue)} em {monthName(data.previousMonth)}</span></div>
              <div className="rounded-xl border px-3 py-2">Volume<b className="block text-[17px]">{data.kg.toLocaleString("pt-BR")} kg</b><span className="text-stone-500">{data.volumeTargetKg ? `meta ${Math.round(data.volumeTargetKg).toLocaleString("pt-BR")} kg · ${Math.round((data.kg / data.volumeTargetKg) * 100)}%` : "sem meta em kg"}</span></div>
              <div className="rounded-xl border px-3 py-2">Pedidos<b className="block text-[17px]">{data.orders}</b><span className="text-stone-500">{data.orders ? `ticket ${brl0(data.revenue / data.orders)}` : "—"}</span></div>
            </div>
            <button type="button" onClick={ask} className="mt-3 w-full rounded-xl bg-[#111413] px-4 py-2.5 text-[13.5px] font-bold text-white">Pedir análise à BISU sobre {label}</button>

            <h4 className="mt-5 text-[14px] font-bold">Ritmo do mês</h4>
            <p className="text-[12px] text-stone-500">Realizado acumulado dia a dia × ritmo para bater a meta. Tracejado = previsão até o fim do mês.</p>
            <Pace data={data} />

            <div className="mt-5 flex flex-wrap items-end justify-between gap-2">
              <div>
                <h4 className="text-[14px] font-bold">De onde veio a receita</h4>
                <p className="text-[12px] text-stone-500">{form === "bars" ? `${monthName(data.month)} em verde, ${monthName(data.previousMonth)} em cinza; à direita a diferença em R$ e em %.` : "Participação de cada um no faturamento do mês."}</p>
              </div>
              <Seg value={form} onChange={setForm} options={[["bars", "Barras"], ["donut", "Rosca"]]} label="Forma do gráfico" />
            </div>
            <div className="mt-2 flex flex-wrap gap-1.5" role="tablist" aria-label="Ver por">
              {DIMS.map(([k, text]) => (
                <button key={k} type="button" role="tab" aria-selected={dim === k} onClick={() => setDim(k)} className={`rounded-full border px-3 py-1 text-[12.5px] font-bold ${dim === k ? "border-[#111413] bg-[#111413] text-white" : "border-stone-200 text-stone-700"}`}>{text}</button>
              ))}
            </div>
            {form === "bars" ? <VarianceBars slices={data.breakdown[dim]} current={monthName(data.month)} previous={monthName(data.previousMonth)} /> : <Donut slices={data.breakdown[dim]} total={data.revenue} />}

            <h4 className="mt-6 text-[14px] font-bold">Tendência · últimos 6 meses</h4>
            <p className="text-[12px] text-stone-500">Os maiores de {DIMS.find(([k]) => k === dim)![1].toLowerCase()} na mesma escala. Mostra quem está subindo ou caindo.</p>
            <Trends slices={data.breakdown[dim]} months={data.months} />
          </>
        )}
      </section>
    </div>
  );
}

/** Ritmo do mês: acumulado diário × linha reta até a meta; previsão no ritmo médio. */
function Pace({ data }: { data: MonthData }) {
  const days = data.daily.length;
  const now = new Date(Date.now() - 3 * 3_600_000);
  const nowKey = `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, "0")}`;
  const lastDay = data.month === nowKey ? now.getUTCDate() : data.month < nowKey ? days : 0;
  const cum: number[] = [];
  data.daily.forEach((v, i) => cum.push((cum[i - 1] ?? 0) + v));
  const done = lastDay > 0 ? cum[lastDay - 1]! : 0;
  const perDay = lastDay > 0 ? done / lastDay : 0;
  const end = lastDay < days && lastDay > 0 ? done + perDay * (days - lastDay) : null;
  const target = data.salesTarget ?? 0;
  const top = Math.max(1, target, done, end ?? 0);
  const raw = top / 4;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = ([1, 2, 2.5, 5, 10].find((k) => k * mag >= raw) ?? 10) * mag;
  const max = step * 4;
  const W = 700, H = 220, L = 70, R = 14, T = 14, B = 24;
  const x = (d: number) => L + ((d - 1) / Math.max(1, days - 1)) * (W - L - R);
  const y = (v: number) => T + (1 - v / max) * (H - T - B);
  if (lastDay === 0) return <p className="mt-2 rounded-xl bg-stone-50 p-3 text-[12.5px] text-stone-500">Mês ainda não começou.</p>;
  const pts = cum.slice(0, lastDay).map((v, i) => `${x(i + 1).toFixed(1)},${y(v).toFixed(1)}`).join(" ");
  return (
    <div className="mt-1">
      <div className="flex flex-wrap gap-4 text-[11.5px] text-stone-600">
        <span className="inline-flex items-center gap-1.5"><i className="inline-block h-1 w-5 rounded" style={{ background: GREEN }} />Realizado acumulado</span>
        {target > 0 && <span className="inline-flex items-center gap-1.5"><i className="inline-block h-[3px] w-5 rounded bg-[#9fbfb1]" />Ritmo da meta ({brlK(target)})</span>}
        {end !== null && <span className="inline-flex items-center gap-1.5"><i className="inline-block w-5 border-t-2 border-dashed" style={{ borderColor: GREEN }} />Previsão: <b>{brlK(end)}</b>{target ? ` · ${Math.round((end / target) * 100)}% da meta` : ""}</span>}
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label="Ritmo do mês">
        {[1, 2, 3, 4].map((k) => (
          <g key={k}><line x1={L} x2={W - R} y1={y(k * step)} y2={y(k * step)} stroke="#ecebea" /><text x={L - 8} y={y(k * step) + 4} textAnchor="end" fontSize="11" fill="#78716c">{brlK(k * step)}</text></g>
        ))}
        <line x1={L} x2={W - R} y1={y(0)} y2={y(0)} stroke="#a8a29e" />
        {target > 0 && <line x1={x(1)} y1={y(0)} x2={x(days)} y2={y(target)} stroke="#9fbfb1" strokeWidth="2.5" />}
        <polyline points={pts} fill="none" stroke={GREEN} strokeWidth="3" />
        {end !== null && <line x1={x(lastDay)} y1={y(done)} x2={x(days)} y2={y(end)} stroke={GREEN} strokeWidth="2" strokeDasharray="6 5" opacity=".7" />}
        <circle cx={x(lastDay)} cy={y(done)} r="5" fill={GREEN} stroke="#fff" strokeWidth="2" />
        <text x={x(lastDay) - 8} y={y(done) - 9} textAnchor="end" fontSize="11" fontWeight="700" fill="#111413">{lastDay < days ? `dia ${lastDay}: ${brlK(done)}` : brlK(done)}</text>
        {[1, 10, 20, days].map((d) => <text key={d} x={x(d)} y={H - 6} textAnchor="middle" fontSize="10.5" fill="#78716c">{d}</text>)}
      </svg>
    </div>
  );
}

/** Barras horizontais IBCS: atual × anterior, ordenadas, diferença em R$ (barra) e % (alfinete). */
function VarianceBars({ slices, current, previous }: { slices: Slice[]; current: string; previous: string }) {
  const [all, setAll] = React.useState(false);
  if (!slices.length) return <p className="mt-4 text-sm text-stone-500">Sem vendas neste mês.</p>;
  const rows = all ? slices : slices.slice(0, 10);
  const max = Math.max(1, ...slices.map((s) => Math.max(s.revenue, s.previous)));
  const dMax = Math.max(1, ...rows.map((s) => Math.abs(s.revenue - s.previous)));
  const pct = (s: Slice) => (s.previous > 0 ? ((s.revenue - s.previous) / s.previous) * 100 : null);
  const pMax = Math.max(50, ...rows.map((s) => Math.min(300, Math.abs(pct(s) ?? 0))));
  return (
    <div className="mt-3">
      <div className="grid grid-cols-[minmax(90px,150px)_1fr_120px_110px] gap-x-3 border-b border-stone-200 pb-1 text-[11px] font-bold text-stone-500">
        <span />
        <span className="flex gap-3"><span className="inline-flex items-center gap-1"><i className="inline-block h-2.5 w-3 rounded-sm" style={{ background: GREEN }} />{current}</span><span className="inline-flex items-center gap-1"><i className="inline-block h-2 w-3 rounded-sm" style={{ background: GRAY }} />{previous}</span></span>
        <span className="text-center">Δ R$</span><span className="text-center">Δ %</span>
      </div>
      {rows.map((s) => {
        const d = s.revenue - s.previous;
        const p = pct(s);
        const half = 50;
        return (
          <div key={s.name} className="grid grid-cols-[minmax(90px,150px)_1fr_120px_110px] items-center gap-x-3 border-b border-stone-100 py-1.5 text-[12.5px]">
            <span className="truncate font-semibold" title={s.name}>{s.name}</span>
            <div className="flex items-center gap-2">
              <div className="relative h-5 flex-1">
                <span className="absolute left-0 top-0 h-3.5 rounded-r" style={{ width: `${(s.revenue / max) * 100}%`, background: GREEN }} />
                <span className="absolute bottom-0 left-0 h-1.5 rounded-r" style={{ width: `${(s.previous / max) * 100}%`, background: GRAY }} />
              </div>
              <span className="w-16 shrink-0 text-right font-bold">{brlK(s.revenue)}</span>
            </div>
            <div className="relative h-5">
              <span className="absolute inset-y-0 left-1/2 w-px bg-stone-300" />
              <span className="absolute top-1 h-3 rounded-sm" style={{ left: d < 0 ? `${half - (Math.abs(d) / dMax) * half}%` : "50%", width: `${Math.max(1.5, (Math.abs(d) / dMax) * half)}%`, background: d < 0 ? RED : GREEN }} title={`${d < 0 ? "−" : "+"}${brl0(Math.abs(d))}`} />
            </div>
            <div className="relative h-5">
              <span className="absolute inset-y-0 left-1/2 w-px bg-stone-300" />
              {p === null ? <span className="absolute left-[54%] top-0.5 text-[10.5px] text-stone-400">novo</span> : (() => {
                const w = (Math.min(300, Math.abs(p)) / pMax) * half;
                return (
                  <>
                    <span className="absolute top-[9px] h-[2px]" style={{ left: p < 0 ? `${half - w}%` : "50%", width: `${w}%`, background: p < 0 ? RED : GREEN }} />
                    <span className="absolute top-[6px] h-2 w-2 rounded-full" style={{ left: `calc(${p < 0 ? half - w : half + w}% - 4px)`, background: p < 0 ? RED : GREEN }} />
                  </>
                );
              })()}
            </div>
            <span />
            <span className="col-span-1 mt-0.5 text-[10.5px] text-stone-500">{previous} {brlK(s.previous)} · {s.kg.toLocaleString("pt-BR")} kg</span>
            <span className="mt-0.5 text-center text-[10.5px] font-bold" style={{ color: d < 0 ? RED : GREEN }}>{d < 0 ? "−" : "+"}{brlK(Math.abs(d))}</span>
            <span className="mt-0.5 text-center text-[10.5px] font-bold" style={{ color: p === null ? "#a8a29e" : p < 0 ? RED : GREEN }}>{p === null ? "—" : `${p < 0 ? "−" : "+"}${Math.abs(Math.round(p))}%`}</span>
          </div>
        );
      })}
      {slices.length > 10 && <button type="button" onClick={() => setAll((v) => !v)} className="mt-2 text-[12.5px] font-bold text-[#1f6b4f]">{all ? "Mostrar só os 10 maiores" : `Ver todos (${slices.length})`}</button>}
    </div>
  );
}

/** Mini-linhas de 6 meses dos maiores, na mesma escala. */
function Trends({ slices, months }: { slices: Slice[]; months: string[] }) {
  const rows = [...slices].sort((a, b) => b.trend.reduce((s, v) => s + v, 0) - a.trend.reduce((s, v) => s + v, 0)).slice(0, 6);
  if (!rows.length) return null;
  const max = Math.max(1, ...rows.flatMap((r) => r.trend));
  const W = 240, H = 34;
  return (
    <div className="mt-2 space-y-1">
      {rows.map((r) => {
        const pts = r.trend.map((v, i) => `${(i * W) / 5},${H - 3 - (v / max) * (H - 6)}`).join(" ");
        const last = r.trend[5] ?? 0;
        const first = r.trend.find((v) => v > 0) ?? 0;
        return (
          <div key={r.name} className="grid grid-cols-[minmax(90px,150px)_1fr_auto] items-center gap-3 text-[12.5px]">
            <span className="truncate font-semibold" title={r.name}>{r.name}</span>
            <svg viewBox={`-4 0 ${W + 8} ${H}`} className="h-9 w-full" preserveAspectRatio="none" aria-label={`Tendência de ${r.name}`}>
              <line x1="0" x2={W} y1={H - 3} y2={H - 3} stroke="#ecebea" />
              <polyline points={pts} fill="none" stroke={GREEN} strokeWidth="2" vectorEffect="non-scaling-stroke" />
            </svg>
            <span className="whitespace-nowrap text-right"><b>{brlK(last)}</b>{first > 0 && last !== first ? <span className={last >= first ? "text-[#1f6b4f]" : "text-[#c2410c]"}> {last >= first ? "▲" : "▼"}</span> : null}</span>
          </div>
        );
      })}
      <div className="grid grid-cols-[minmax(90px,150px)_1fr_auto] gap-3 text-[10.5px] text-stone-500"><span /><span className="flex justify-between">{months.map((m) => <span key={m}>{monthName(m)}</span>)}</span><span className="invisible">R$ 0</span></div>
    </div>
  );
}

/** Rosca com até 6 fatias + "Outros"; cada fatia tem nome, valor e % ao lado. */
function Donut({ slices, total }: { slices: Slice[]; total: number }) {
  if (!slices.length || total <= 0) return <p className="mt-4 text-sm text-stone-500">Sem vendas neste mês.</p>;
  const withRevenue = slices.filter((s) => s.revenue > 0);
  const head = withRevenue.slice(0, 6);
  const rest = withRevenue.slice(6);
  const parts = [...head.map((s, i) => ({ name: s.name, revenue: s.revenue, kg: s.kg, color: PALETTE[i]! })), ...(rest.length ? [{ name: `Outros (${rest.length})`, revenue: rest.reduce((a, s) => a + s.revenue, 0), kg: rest.reduce((a, s) => a + s.kg, 0), color: OTHERS }] : [])];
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
