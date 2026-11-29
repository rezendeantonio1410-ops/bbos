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
  baselineSalesTarget: number | null;
  baselineVolumeTargetKg: number | null;
  executedRevenue: number | null;
  executedKg: number | null;
  previousRevenue: number | null;
  previousKg: number | null;
};
export type PlanData = {
  year: number;
  currentMonth: string;
  canEdit: boolean;
  baseline: { lockedAt: string; lockedBy: string | null } | null;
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

import { PlanChart } from "@/components/plan-chart-ibcs";

export { PlanChart as PlanLines };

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
          <p className="text-[12.5px] text-stone-500">Realizado em barra cheia · meta em contorno · previsão hachurada · ano anterior em cinza. Clique num mês para ver o detalhe.</p>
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
          <div className="mt-3"><PlanChart data={data} /></div>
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
