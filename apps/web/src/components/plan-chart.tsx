"use client";

import * as React from "react";
import Link from "next/link";
import { getApiBaseUrl } from "@/lib/api-url";

export type PlanMonthRow = {
  month: string;
  salesTarget: number | null;
  volumeTargetKg: number | null;
  strategy: string | null;
  updatedByName: string | null;
  executedRevenue: number | null;
  executedKg: number | null;
  previousRevenue: number | null;
  previousKg: number | null;
};
export type PlanData = {
  year: number;
  currentMonth: string;
  canEdit: boolean;
  months: PlanMonthRow[];
  progress: { yearPlan: number; planYtd: number; execYtd: number; executionPercent: number | null; forecast: Array<number | null>; forecastYear: number; recoverPerMonth: number };
  stress: {
    window: string;
    marginPercent: number | null;
    marginParts: Array<{ key: string; label: string; amount: number | null; note?: string }>;
    pricePerKg: number | null;
    ticket: number | null;
    monthlyRevenue: number;
    fixed: { rent: number; marketing: number; payroll: number; other: number };
  };
  lines: Array<{ line: string; revenue: number; kg: number; pricePerKg: number | null; marginPercent: number | null; marginPerKg: number | null; growthPercent: number | null }>;
};

export const MONTH_LABEL = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
export const brl0 = (n: number) => n.toLocaleString("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 0 });
export const brlK = (n: number) => (Math.abs(n) >= 1_000_000 ? `R$ ${(n / 1_000_000).toLocaleString("pt-BR", { maximumFractionDigits: 2 })} mi` : Math.abs(n) >= 1000 ? `R$ ${(n / 1000).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} mil` : brl0(n));

export async function fetchPlan(year?: number): Promise<PlanData> {
  const response = await fetch(`${getApiBaseUrl()}/bi/plan${year ? `?year=${year}` : ""}`, { credentials: "include", cache: "no-store" });
  if (!response.ok) throw new Error("plan");
  return (await response.json()) as PlanData;
}

/**
 * Planejado × realizado × projeção nos 12 meses do ano (linhas, um eixo só).
 * Planejado: meta do mês. Realizado: vendas até o mês atual. Projeção: meses
 * que faltam no ritmo de execução do ano.
 */
export function PlanLines({ data, height = 240 }: { data: PlanData; height?: number }) {
  const [hover, setHover] = React.useState<number | null>(null);
  const W = 1000, H = height, L = 84, R = 16, T = 16, B = 30;
  const plan = data.months.map((m) => m.salesTarget);
  const exec = data.months.map((m) => m.executedRevenue);
  const forecast = data.months.map((m, i) => (m.month > data.currentMonth ? data.progress.forecast[i] ?? null : null));
  const all = [...plan, ...exec, ...forecast].filter((v): v is number => v !== null && v > 0);
  // Escala "redonda" (1, 2, 2,5, 5 × 10^n) com 4 marcas a partir do zero.
  const top = Math.max(1, ...all);
  const raw = top / 4;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = ([1, 2, 2.5, 5, 10].find((k) => k * mag >= raw) ?? 10) * mag;
  const max = step * 4;
  const x = (i: number) => L + (i * (W - L - R)) / 11;
  const y = (v: number) => T + (1 - v / max) * (H - T - B);
  const path = (vals: Array<number | null>) => {
    let d = "";
    let pen = false;
    vals.forEach((v, i) => {
      if (v === null) { pen = false; return; }
      d += `${pen ? "L" : "M"}${x(i).toFixed(1)},${y(v).toFixed(1)} `;
      pen = true;
    });
    return d.trim();
  };
  const lastExec = exec.reduce<number>((last, v, i) => (v !== null ? i : last), -1);
  // A projeção começa do último mês realizado, para a curva ficar contínua.
  const forecastLine = forecast.map((v, i) => (i === lastExec ? exec[i] ?? null : v));
  const ticks = [1, 2, 3, 4].map((k) => k * step);
  const h = hover;
  return (
    <div className="relative">
      <div className="mb-1 flex flex-wrap gap-4 text-[12.5px] text-stone-600">
        <span className="inline-flex items-center gap-1.5"><i className="inline-block h-[3px] w-5 rounded bg-[#9fbfb1]" />Meta planejada</span>
        <span className="inline-flex items-center gap-1.5"><i className="inline-block h-1 w-5 rounded bg-[#1f6b4f]" />Realizado</span>
        <span className="inline-flex items-center gap-1.5"><i className="inline-block w-5 border-t-2 border-dashed border-[#1f6b4f]" />Projeção</span>
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label={`Meta planejada, realizado e projeção por mês em ${data.year}`} onMouseLeave={() => setHover(null)}>
        {ticks.map((t) => (
          <g key={t}>
            <line x1={L} x2={W - R} y1={y(t)} y2={y(t)} stroke="#ecebea" />
            <text x={L - 8} y={y(t) + 4} textAnchor="end" fontSize="11" fill="#78716c">{brlK(t)}</text>
          </g>
        ))}
        {MONTH_LABEL.map((m, i) => (
          <text key={m} x={x(i)} y={H - 8} textAnchor="middle" fontSize="11" fill={data.months[i]?.month === data.currentMonth ? "#111413" : "#78716c"} fontWeight={data.months[i]?.month === data.currentMonth ? 700 : 400}>{m}</text>
        ))}
        <path d={path(plan)} fill="none" stroke="#9fbfb1" strokeWidth="2.5" />
        <path d={path(forecastLine)} fill="none" stroke="#1f6b4f" strokeWidth="2" strokeDasharray="6 6" opacity=".6" />
        <path d={path(exec)} fill="none" stroke="#1f6b4f" strokeWidth="3" />
        {exec.map((v, i) => v !== null && <circle key={i} cx={x(i)} cy={y(v)} r={i === lastExec ? 5 : 3.5} fill="#1f6b4f" stroke="#fff" strokeWidth="2" />)}
        {h !== null && <line x1={x(h)} x2={x(h)} y1={T} y2={H - B} stroke="#a8a29e" strokeDasharray="3 3" />}
        {MONTH_LABEL.map((_, i) => (
          <rect key={i} x={x(i) - (W - L - R) / 22} y={T} width={(W - L - R) / 11} height={H - T - B} fill="transparent" onMouseEnter={() => setHover(i)} onFocus={() => setHover(i)} tabIndex={-1} />
        ))}
      </svg>
      {h !== null && data.months[h] && (
        <div className="pointer-events-none absolute top-8 rounded-xl border border-stone-200 bg-white px-3 py-2 text-[12.5px] shadow-md" style={{ left: `clamp(0px, calc(${(x(h) / W) * 100}% - 90px), calc(100% - 200px))` }}>
          <p className="font-bold">{MONTH_LABEL[h]} {data.year}</p>
          <p>Meta: <b>{data.months[h]!.salesTarget === null ? "sem meta" : brl0(data.months[h]!.salesTarget!)}</b></p>
          {data.months[h]!.executedRevenue !== null && <p>Realizado: <b>{brl0(data.months[h]!.executedRevenue!)}</b>{data.months[h]!.salesTarget ? ` · ${Math.round((data.months[h]!.executedRevenue! / data.months[h]!.salesTarget!) * 100)}%` : ""}</p>}
          {forecast[h] !== null && <p>Projeção: <b>{brl0(forecast[h]!)}</b></p>}
          {data.months[h]!.strategy && <p className="mt-1 max-w-[220px] text-stone-500">{data.months[h]!.strategy}</p>}
        </div>
      )}
    </div>
  );
}

/** Cartão largo da Central (faixa Estratégico): metas do ano em linhas. */
export function PlanCard() {
  const [data, setData] = React.useState<PlanData | null>(null);
  const [failed, setFailed] = React.useState(false);
  React.useEffect(() => {
    const thisYear = new Date().getFullYear();
    void fetchPlan(thisYear)
      .then(async (d) => {
        // Sem nenhuma meta no ano e já no fim do ano: mostra o plano do próximo ciclo.
        if (!d.months.some((m) => m.salesTarget) && new Date().getMonth() >= 9) return fetchPlan(thisYear + 1);
        return d;
      })
      .then(setData)
      .catch(() => setFailed(true));
  }, []);
  if (failed) return null;
  if (!data) return <div className="h-[300px] animate-pulse rounded-2xl border border-stone-200 bg-white" aria-label="Carregando metas do ano" />;
  const p = data.progress;
  const hasPlan = p.yearPlan > 0;
  return (
    <section className="rounded-2xl border border-stone-200 bg-white p-4 sm:p-5" aria-label={`Metas ${data.year}`}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="text-[15px] font-bold">Metas {data.year} · planejado × realizado</h3>
          <p className="text-[12.5px] text-stone-500">Faturamento por mês. A linha tracejada é a projeção até dezembro no ritmo atual.</p>
        </div>
        <Link href="/bi?aba=plano" className="rounded-xl border border-stone-200 px-3 py-1.5 text-[12.5px] font-bold text-[#1f6b4f] hover:border-[#1f6b4f]">Abrir plano e corrigir metas →</Link>
      </div>
      {hasPlan ? (
        <>
          <div className="mt-3 grid grid-cols-2 gap-2 lg:grid-cols-4">
            <Mini label="Meta do ano" value={brlK(p.yearPlan)} />
            <Mini label="Realizado no ano" value={brlK(p.execYtd)} note={p.executionPercent === null ? "ainda sem mês fechado" : `${p.executionPercent.toLocaleString("pt-BR")}% do planejado até agora`} tone={p.executionPercent === null ? undefined : p.executionPercent >= 100 ? "ok" : "warn"} />
            <Mini label="Projeção até dezembro" value={brlK(p.forecastYear)} note={p.yearPlan ? `${Math.round((p.forecastYear / p.yearPlan) * 100)}% da meta do ano` : undefined} />
            <Mini label="Para recuperar" value={p.recoverPerMonth > 0 ? `${brlK(p.recoverPerMonth)}/mês` : "no ritmo"} note={p.recoverPerMonth > 0 ? "a mais nos meses que faltam" : "plano sendo cumprido"} />
          </div>
          <div className="mt-3"><PlanLines data={data} /></div>
        </>
      ) : (
        <div className="mt-3 rounded-xl bg-stone-50 p-4 text-[13px] text-stone-600">
          Ainda não há metas para {data.year}. <Link href="/bi?aba=plano" className="font-bold text-[#1f6b4f]">Montar o plano do ano</Link> leva menos de um minuto: meta do ano + crescimento ao mês.
        </div>
      )}
    </section>
  );
}

function Mini({ label, value, note, tone }: { label: string; value: string; note?: string; tone?: "ok" | "warn" }) {
  return (
    <div className="rounded-xl border border-stone-200 px-3 py-2.5">
      <p className="text-[10.5px] font-bold uppercase tracking-[.06em] text-stone-500">{label}</p>
      <p className="mt-0.5 text-lg font-extrabold">{value}</p>
      {note && <p className={`text-[11.5px] ${tone === "ok" ? "text-[#1f6b4f]" : tone === "warn" ? "text-amber-700" : "text-stone-500"}`}>{note}</p>}
    </div>
  );
}
