"use client";

import * as React from "react";
import { getApiBaseUrl } from "@/lib/api-url";
import { MONTH_LABEL, PlanLines, brl0, brlK, fetchPlan, type PlanData } from "@/components/plan-chart";

const LINE_LABEL: Record<string, string> = { SUPERIOR: "Superior", GOURMET: "Gourmet", CLASSICOS: "Clássicos", EPICOS: "Épicos", RAROS: "Raros" };
const pct = (n: number | null) => (n === null ? "—" : `${n.toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%`);
const parseMoney = (v: string) => {
  const n = Number(v.replace(/[^\d,.-]/g, "").replace(/\./g, "").replace(",", "."));
  return Number.isFinite(n) ? n : 0;
};

async function savePlan(body: unknown) {
  const response = await fetch(`${getApiBaseUrl()}/bi/plan`, {
    method: "PUT", credentials: "include", headers: { "content-type": "application/json" }, body: JSON.stringify(body),
  });
  const payload = (await response.json().catch(() => ({}))) as { message?: string };
  if (!response.ok) throw new Error(payload.message ?? "Não foi possível salvar o plano.");
}

/**
 * Plano e metas: planejado × realizado no ano, metas mês a mês corrigíveis na
 * hora (José e Suzi), teste de estresse do pró-labore e onde crescer por linha.
 */
export function BiPlan() {
  const thisYear = new Date().getFullYear();
  const [year, setYear] = React.useState(new Date().getMonth() >= 9 ? thisYear + 1 : thisYear);
  const [data, setData] = React.useState<PlanData | null>(null);
  const [error, setError] = React.useState("");
  const [msg, setMsg] = React.useState("");
  const load = React.useCallback(() => fetchPlan(year).then(setData).catch(() => setError("Não foi possível carregar o plano.")), [year]);
  React.useEffect(() => { setData(null); void load(); }, [load]);

  const run = async (body: unknown, done: string) => {
    setMsg("");
    try { await savePlan(body); await load(); setMsg(done); } catch (e) { setMsg(e instanceof Error ? e.message : "Erro ao salvar."); }
  };

  if (error) return <p className="rounded-2xl bg-red-50 p-4 text-sm text-red-700">{error}</p>;
  if (!data) return <div className="h-96 animate-pulse rounded-2xl border border-stone-200 bg-white" aria-label="Carregando plano" />;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <div className="inline-flex rounded-lg bg-stone-100 p-[3px]" role="group" aria-label="Ano do plano">
          {[thisYear, thisYear + 1].map((y) => (
            <button key={y} type="button" aria-pressed={year === y} onClick={() => setYear(y)} className={`rounded-md px-3 py-1 text-[12.5px] font-bold ${year === y ? "bg-white text-stone-900 shadow-sm" : "text-stone-500"}`}>{y}</button>
          ))}
        </div>
        {msg && <span role="status" className="text-[12.5px] font-semibold text-[#1f6b4f]">{msg}</span>}
      </div>

      <section className="rounded-2xl border border-stone-200 bg-white p-4 sm:p-5">
        <h3 className="text-[15px] font-bold">Planejado × realizado · {data.year}</h3>
        <p className="mb-2 text-[12.5px] text-stone-500">Faturamento por mês. A linha tracejada é a projeção até dezembro no ritmo atual.</p>
        <PlanLines data={data} height={260} />
      </section>

      <PlanTable data={data} onSave={run} />
      <StressTest data={data} onUseAsGoal={(month, value) => run({ months: [{ month, salesTarget: value }] }, `Meta de ${MONTH_LABEL[Number(month.slice(5)) - 1]} atualizada.`)} />
      <WhereToGrow data={data} />
    </div>
  );
}

function PlanTable({ data, onSave }: { data: PlanData; onSave: (body: unknown, done: string) => Promise<void> }) {
  const [total, setTotal] = React.useState("");
  const [growth, setGrowth] = React.useState("5");
  const [copyPct, setCopyPct] = React.useState("20");
  const prevYearTotal = data.months.reduce((s, m) => s + (m.previousRevenue ?? 0), 0);
  const save = (month: string, field: "salesTarget" | "volumeTargetKg" | "strategy", raw: string) => {
    const value = field === "strategy" ? raw : raw.trim() === "" ? null : parseMoney(raw);
    void onSave({ months: [{ month, [field]: value }] }, "Salvo.");
  };
  const copyPrevious = () => {
    const f = 1 + Number(copyPct.replace(",", ".")) / 100;
    const months = data.months.filter((m) => m.previousRevenue).map((m) => ({ month: m.month, salesTarget: Math.round(m.previousRevenue! * f), volumeTargetKg: m.previousKg ? Math.round(m.previousKg * f) : undefined }));
    if (!months.length) return;
    void onSave({ months }, `Plano = ${data.year - 1} + ${copyPct}%.`);
  };
  const sum = (k: "salesTarget" | "volumeTargetKg" | "executedRevenue") => data.months.reduce((s, m) => s + (m[k] ?? 0), 0);
  return (
    <section className="rounded-2xl border border-stone-200 bg-white p-4 sm:p-5">
      <h3 className="text-[15px] font-bold">Metas mês a mês</h3>
      <p className="text-[12.5px] text-stone-500">As células claras podem ser corrigidas a qualquer momento (José e Suzi). Salva ao sair do campo. O realizado vem sozinho das vendas.</p>
      <div className="mt-3 flex flex-wrap items-end gap-2 text-[12.5px]">
        <label className="flex flex-col font-bold text-stone-500">Meta do ano (R$)
          <input value={total} onChange={(e) => setTotal(e.target.value)} placeholder="ex.: 1.200.000" inputMode="numeric" className="mt-0.5 w-36 rounded-lg border px-2 py-1.5 text-[13px] font-semibold text-stone-900" />
        </label>
        <label className="flex flex-col font-bold text-stone-500">Crescimento ao mês
          <span className="mt-0.5 flex items-center gap-1"><input value={growth} onChange={(e) => setGrowth(e.target.value)} inputMode="decimal" className="w-16 rounded-lg border px-2 py-1.5 text-[13px] font-semibold text-stone-900" />%</span>
        </label>
        <button type="button" disabled={!parseMoney(total)} onClick={() => void onSave({ distribute: { year: data.year, total: parseMoney(total), growthPercent: Number(growth.replace(",", ".")) || 0 } }, "Meta do ano distribuída pelos 12 meses.")}
          className="rounded-lg bg-[#1f6b4f] px-3 py-2 font-bold text-white disabled:opacity-40">Distribuir pelo ano</button>
        <span className="mx-1 text-stone-300">|</span>
        <label className="flex flex-col font-bold text-stone-500">{data.year - 1} + %
          <span className="mt-0.5 flex items-center gap-1"><input value={copyPct} onChange={(e) => setCopyPct(e.target.value)} inputMode="decimal" className="w-16 rounded-lg border px-2 py-1.5 text-[13px] font-semibold text-stone-900" />%</span>
        </label>
        <button type="button" disabled={!prevYearTotal} onClick={copyPrevious} className="rounded-lg border border-[#1f6b4f] px-3 py-2 font-bold text-[#1f6b4f] disabled:opacity-40" title={prevYearTotal ? `${data.year - 1}: ${brl0(prevYearTotal)}` : `Sem vendas em ${data.year - 1}`}>Copiar {data.year - 1} + %</button>
        <span className="mx-1 text-stone-300">|</span>
        {data.baseline ? (
          <span className="rounded-lg bg-[#f1f6f3] px-3 py-2 font-semibold text-[#1f6b4f]">
            🔒 Plano original travado em {new Date(data.baseline.lockedAt).toLocaleDateString("pt-BR")}{data.baseline.lockedBy ? ` por ${data.baseline.lockedBy}` : ""}
            <button type="button" onClick={() => { if (window.confirm(`Travar de novo? A meta original de ${data.year} passa a ser a meta atual de cada mês.`)) void onSave({ lock: { year: data.year } }, "Plano original atualizado."); }} className="ml-2 underline">travar de novo</button>
          </span>
        ) : (
          <button type="button" disabled={!sum("salesTarget")} onClick={() => { if (window.confirm(`Travar o plano original de ${data.year}? As metas de hoje ficam guardadas como a meta aprovada; as correções do ano viram a meta revisada.`)) void onSave({ lock: { year: data.year } }, "Plano original travado."); }}
            className="rounded-lg bg-[#111413] px-3 py-2 font-bold text-white disabled:opacity-40" title="Guarda as metas de hoje como a meta aprovada (padrão SAP/Oracle)">🔒 Travar plano original</button>
        )}
      </div>
      <div className="mt-3 overflow-x-auto">
        <table className="w-full min-w-[820px] text-[13px]">
          <thead>
            <tr className="border-b text-[11.5px] text-stone-500">
              <th className="py-2 text-left font-semibold">Mês</th>
              <th className="px-1 text-right font-semibold">Meta R$</th>
              <th className="px-1 text-right font-semibold">Meta kg</th>
              <th className="px-1 text-right font-semibold">{data.year - 1}</th>
              <th className="px-1 text-right font-semibold">Realizado R$</th>
              <th className="px-1 text-right font-semibold">Execução</th>
              <th className="pl-3 text-left font-semibold">Estratégia do mês</th>
            </tr>
          </thead>
          <tbody>
            {data.months.map((m, i) => {
              const exec = m.executedRevenue !== null && m.salesTarget ? Math.round((m.executedRevenue / m.salesTarget) * 100) : null;
              const current = m.month === data.currentMonth;
              return (
                <tr key={m.month} className={`border-b border-stone-100 ${current ? "bg-[#f1f6f3]" : ""}`}>
                  <td className="py-1.5 font-semibold capitalize">{MONTH_LABEL[i]}{current && <span className="ml-1 text-[10.5px] font-bold text-[#1f6b4f]">atual</span>}</td>
                  <td className="px-1 text-right"><Cell value={m.salesTarget} onCommit={(v) => save(m.month, "salesTarget", v)} label={`Meta em reais de ${MONTH_LABEL[i]}`} /></td>
                  <td className="px-1 text-right"><Cell value={m.volumeTargetKg} onCommit={(v) => save(m.month, "volumeTargetKg", v)} label={`Meta em kg de ${MONTH_LABEL[i]}`} narrow /></td>
                  <td className="px-1 text-right text-stone-500">{m.previousRevenue === null ? "—" : brl0(m.previousRevenue)}</td>
                  <td className="px-1 text-right">{m.executedRevenue === null ? "—" : brl0(m.executedRevenue)}</td>
                  <td className={`px-1 text-right font-bold ${exec === null ? "text-stone-400" : exec >= 100 ? "text-[#1f6b4f]" : "text-amber-700"}`}>{exec === null ? "—" : `${exec}%`}</td>
                  <td className="pl-3"><StrategyCell value={m.strategy} onCommit={(v) => save(m.month, "strategy", v)} label={`Estratégia de ${MONTH_LABEL[i]}`} /></td>
                </tr>
              );
            })}
            <tr className="font-bold">
              <td className="py-2">Ano</td>
              <td className="px-1 text-right">{brl0(sum("salesTarget"))}</td>
              <td className="px-1 text-right">{Math.round(sum("volumeTargetKg")).toLocaleString("pt-BR")} kg</td>
              <td className="px-1 text-right text-stone-500">{prevYearTotal ? brl0(prevYearTotal) : "—"}</td>
              <td className="px-1 text-right">{brl0(sum("executedRevenue"))}</td>
              <td colSpan={2} />
            </tr>
          </tbody>
        </table>
      </div>
    </section>
  );
}

function Cell({ value, onCommit, label, narrow }: { value: number | null; onCommit: (v: string) => void; label: string; narrow?: boolean }) {
  const shown = value === null ? "" : Math.round(value).toLocaleString("pt-BR");
  const [v, setV] = React.useState(shown);
  React.useEffect(() => setV(shown), [shown]);
  return (
    <input aria-label={label} value={v} onChange={(e) => setV(e.target.value)} onBlur={() => v !== shown && onCommit(v)} onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
      inputMode="numeric" placeholder="—" className={`${narrow ? "w-20" : "w-28"} rounded-md border border-[#dbe7e0] bg-[#f7faf8] px-2 py-1 text-right font-semibold`} />
  );
}

function StrategyCell({ value, onCommit, label }: { value: string | null; onCommit: (v: string) => void; label: string }) {
  const [v, setV] = React.useState(value ?? "");
  React.useEffect(() => setV(value ?? ""), [value]);
  return (
    <input aria-label={label} value={v} onChange={(e) => setV(e.target.value)} onBlur={() => v !== (value ?? "") && onCommit(v)} onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
      maxLength={300} placeholder="ex.: Dia das Mães · presentes Épicos e Raros" className="w-full min-w-[240px] rounded-md border border-[#dbe7e0] bg-[#f7faf8] px-2 py-1" />
  );
}

/** Teste de estresse: margem, preço e ticket vêm do histórico; o resto se digita. */
function StressTest({ data, onUseAsGoal }: { data: PlanData; onUseAsGoal: (month: string, value: number) => void }) {
  const s = data.stress;
  const money = (n: number) => (n ? Math.round(n).toLocaleString("pt-BR") : "0");
  const [f, setF] = React.useState({ proLabore: "70.000", rent: money(s.fixed.rent), marketing: money(s.fixed.marketing), payroll: money(s.fixed.payroll), other: money(s.fixed.other) });
  const [month, setMonth] = React.useState(data.months.find((m) => m.month > data.currentMonth)?.month ?? data.months[0]!.month);
  const fixed = parseMoney(f.rent) + parseMoney(f.marketing) + parseMoney(f.payroll) + parseMoney(f.other);
  const pro = parseMoney(f.proLabore);
  const margin = (s.marginPercent ?? 0) / 100;
  const required = (p: number, m: number) => (m > 0 ? (p + fixed) / m : null);
  const revenue = required(pro, margin);
  const kg = revenue !== null && s.pricePerKg ? revenue / s.pricePerKg : null;
  const orders = revenue !== null && s.ticket ? revenue / s.ticket : null;
  const field = (key: keyof typeof f, label: string, hint: string, strong?: boolean) => (
    <label className={`block rounded-xl border px-3 py-2 ${strong ? "border-2 border-[#1f6b4f]" : "border-stone-200"}`}>
      <span className="block text-[11px] font-bold text-stone-500">{label}</span>
      <span className="flex items-center gap-1 text-[16px] font-bold">R$ <input value={f[key]} onChange={(e) => setF((x) => ({ ...x, [key]: e.target.value }))} inputMode="numeric" className="w-full bg-transparent outline-none" /></span>
      <span className="block text-[10.5px] text-stone-500">{hint}</span>
    </label>
  );
  const fromSystem = (label: string, value: string, hint: string) => (
    <div className="rounded-xl border border-dashed border-stone-300 bg-stone-50 px-3 py-2">
      <span className="block text-[11px] font-bold text-stone-500">{label}</span>
      <span className="block text-[16px] font-bold">{value}</span>
      <span className="block text-[10.5px] text-stone-500">{hint}</span>
    </div>
  );
  return (
    <section className="rounded-2xl border border-stone-200 bg-white p-4 sm:p-5">
      <h3 className="text-[15px] font-bold">Teste de estresse · quanto preciso faturar?</h3>
      <p className="text-[12.5px] text-stone-500">Margem, preço e ticket vêm do histórico ({s.window}). Pró-labore e despesas são campos abertos para simular.</p>
      <div className="mt-3 grid gap-4 lg:grid-cols-[1.1fr_1fr]">
        <div className="grid grid-cols-2 gap-2">
          {field("proLabore", "Pró-labore / mês", "sua retirada desejada", true)}
          {fromSystem("Margem de contribuição", pct(s.marginPercent), "café, embalagem, torra, frete, tarifas, comissão e imposto")}
          {field("rent", "Aluguel", "média das contas a pagar")}
          {field("marketing", "Marketing", "média das contas a pagar")}
          {field("payroll", "Salários e encargos", s.fixed.payroll ? "média das contas a pagar" : "não lançado · preencha")}
          {field("other", "Outras despesas fixas", "seguro, água, luz, internet, sistemas…")}
          {fromSystem("Preço médio por kg", s.pricePerKg === null ? "—" : s.pricePerKg.toLocaleString("pt-BR", { style: "currency", currency: "BRL" }), "histórico de vendas")}
          {fromSystem("Ticket médio por pedido", s.ticket === null ? "—" : brl0(s.ticket), "histórico de vendas")}
        </div>
        <div className="rounded-2xl bg-[#f1f6f3] p-4">
          <p className="text-[11.5px] font-bold uppercase tracking-[.06em] text-stone-500">Faturamento necessário por mês</p>
          <p className="text-[32px] font-extrabold text-[#1f6b4f]">{revenue === null ? "—" : brl0(revenue)}</p>
          <p className="text-[12px] text-stone-500">= ({brl0(pro)} + {brl0(fixed)} de despesas fixas) ÷ {pct(s.marginPercent)}</p>
          <div className="mt-3 grid grid-cols-3 gap-2 text-[12px]">
            <div className="rounded-xl bg-white px-3 py-2">Volume<b className="block text-[16px]">{kg === null ? "—" : `${Math.round(kg).toLocaleString("pt-BR")} kg`}</b></div>
            <div className="rounded-xl bg-white px-3 py-2">Pedidos<b className="block text-[16px]">{orders === null ? "—" : `~${Math.round(orders)}`}</b></div>
            <div className="rounded-xl bg-white px-3 py-2">Por dia útil<b className="block text-[16px]">{kg === null ? "—" : `${Math.round(kg / 22)} kg`}</b></div>
          </div>
          <div className="mt-2 grid grid-cols-3 gap-2 text-[12px]">
            <div className="rounded-xl bg-white px-3 py-2">Margem 5 pts menor<b className="block text-[15px]">{(() => { const r = required(pro, margin - 0.05); return r === null ? "—" : brl0(r); })()}</b></div>
            <div className="rounded-xl bg-white px-3 py-2">Preço 10% maior<b className="block text-[15px]">{revenue !== null && s.pricePerKg ? `${Math.round(revenue / (s.pricePerKg * 1.1)).toLocaleString("pt-BR")} kg` : "—"}</b></div>
            <div className="rounded-xl bg-white px-3 py-2">Hoje por mês<b className="block text-[15px]">{brl0(s.monthlyRevenue)}</b>{revenue ? <span className="text-stone-500">{(revenue / Math.max(1, s.monthlyRevenue)).toLocaleString("pt-BR", { maximumFractionDigits: 1 })}× o atual</span> : null}</div>
          </div>
          {revenue !== null && (
            <div className="mt-3 flex flex-wrap items-center gap-2 text-[12.5px]">
              <span className="font-semibold">Usar como meta de</span>
              <select value={month} onChange={(e) => setMonth(e.target.value)} className="rounded-lg border bg-white px-2 py-1">
                {data.months.map((m, i) => <option key={m.month} value={m.month}>{MONTH_LABEL[i]} {data.year}</option>)}
              </select>
              <button type="button" onClick={() => onUseAsGoal(month, Math.round(revenue))} className="rounded-lg bg-[#1f6b4f] px-3 py-1.5 font-bold text-white">Usar como meta</button>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}

/** Onde crescer: linhas pela margem por kg (90 dias), com receita e crescimento. */
function WhereToGrow({ data }: { data: PlanData }) {
  if (!data.lines.length) return null;
  const max = Math.max(...data.lines.map((l) => l.marginPerKg ?? 0), 1);
  const best = data.lines[0]!;
  return (
    <section className="rounded-2xl border border-stone-200 bg-white p-4 sm:p-5">
      <h3 className="text-[15px] font-bold">Onde crescer com mais resultado · por linha</h3>
      <p className="text-[12.5px] text-stone-500">Últimos 90 dias. Margem depois do café e da embalagem. Cada kg a mais de {LINE_LABEL[best.line] ?? best.line} deixa {best.marginPerKg === null ? "—" : brl0(best.marginPerKg)}.</p>
      <div className="mt-3 space-y-2">
        {data.lines.map((l) => (
          <div key={l.line} className="grid grid-cols-[100px_1fr_auto] items-center gap-3 text-[13px]">
            <span className="font-semibold">{LINE_LABEL[l.line] ?? l.line}</span>
            <span className="h-2.5 rounded-r bg-[#1f6b4f]" style={{ width: `${Math.max(4, ((l.marginPerKg ?? 0) / max) * 100)}%` }} />
            <span className="whitespace-nowrap text-right text-stone-600">
              <b className="text-stone-900">{l.marginPerKg === null ? "—" : `${brl0(l.marginPerKg)}/kg`}</b> · margem {pct(l.marginPercent)} · {brlK(l.revenue)} · {l.kg.toLocaleString("pt-BR")} kg
              {l.growthPercent !== null && <span className={l.growthPercent >= 0 ? "text-[#1f6b4f]" : "text-amber-700"}> · {l.growthPercent >= 0 ? "▲" : "▼"} {Math.abs(l.growthPercent)}%</span>}
            </span>
          </div>
        ))}
      </div>
    </section>
  );
}
