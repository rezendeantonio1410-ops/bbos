"use client";

import * as React from "react";
import { getApiBaseUrl } from "@/lib/api-url";
import { buildCashFlowLines, type CashFlowLine } from "@/lib/finance-cashflow";
import { buildForecast, type RecurringExpense } from "@/lib/cash-forecast";
import { daysUntil } from "@/lib/receivable-agenda";
import { MiniBars, OverviewCard, OverviewGrid, OverviewHeader, OverviewRows } from "@/components/overview-kit";

const brl = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 0 });
const ddmm = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;
type Loaded = { cash: number | null; cashStartDate: string | null; minimum: number; lines: CashFlowLine[]; recurring: RecurringExpense[] };

/** Financeiro · visão geral: caixa, semanas à frente, a receber, a pagar, vencidos e despesas fixas. */
export default function FinanceOverviewPage() {
  const [data, setData] = React.useState<Loaded | null>(null);
  const [error, setError] = React.useState("");
  const [weeks, setWeeks] = React.useState(8);
  React.useEffect(() => {
    const api = getApiBaseUrl();
    void Promise.all([
      fetch(`${api}/finance/summary`, { credentials: "include", cache: "no-store" }),
      fetch(`${api}/finance/settings`, { credentials: "include", cache: "no-store" }),
      fetch(`${api}/finance/recurring-expenses`, { credentials: "include", cache: "no-store" }).catch(() => null),
    ]).then(async ([summaryR, settingsR, recurringR]) => {
      if (summaryR.status === 403) throw new Error("Seu perfil não tem acesso ao Financeiro.");
      if (!summaryR.ok) throw new Error("Não foi possível carregar o Financeiro agora.");
      const summary = await summaryR.json();
      const settings = settingsR.ok ? await settingsR.json() : {};
      const recurring: RecurringExpense[] = recurringR?.ok ? (await recurringR.json()).map((r: RecurringExpense) => ({ ...r, amount: Number(r.amount) })) : [];
      setData({
        cash: settings?.cashStartDate && typeof summary?.cash === "number" ? summary.cash : null,
        cashStartDate: settings?.cashStartDate ?? null,
        minimum: Number(settings?.minimumCashBalance) || 0,
        recurring,
        lines: buildCashFlowLines({ cash: Number(summary?.cash ?? 0), receivables: summary?.receivableProjection, payables: summary?.payableProjection, purchases: summary?.greenCoffeePurchaseProjection, taxes: summary?.taxProjection, marketplace: summary?.marketplaceProjection }),
      });
    }).catch((e: Error) => setError(e.message));
  }, []);

  if (error) return <div className="p-6"><p className="rounded-2xl bg-red-50 p-4 text-red-800">{error}</p></div>;
  if (!data) return <div className="p-6 text-stone-500">Carregando a visão geral do Financeiro…</div>;

  const forecast = data.cash === null ? null : buildForecast({ startBalance: data.cash, lines: data.lines, recurring: data.recurring, horizonDays: 56, minimum: data.minimum });
  const shown = forecast?.weeks.slice(0, weeks) ?? [];
  const low = shown.reduce((a, w, i) => (w.end < (shown[a]?.end ?? Infinity) ? i : a), 0);
  const receivables = data.lines.filter((l) => l.kind === "RECEIVABLE");
  const payables = data.lines.filter((l) => l.kind === "PAYABLE" || l.kind === "PURCHASE");
  const overdueIn = receivables.filter((l) => daysUntil(l.dueDate) < 0);
  const overdueOut = payables.filter((l) => daysUntil(l.dueDate) < 0);
  const sum = (list: CashFlowLine[]) => list.reduce((s, l) => s + l.amount, 0);
  const fixedMonth = data.recurring.filter((r) => r.active).reduce((s, r) => s + r.amount, 0);
  const breath = data.cash !== null && fixedMonth > 0 ? Math.round((data.cash / fixedMonth) * 30) : null;
  const byWeek = (list: CashFlowLine[]) => {
    const map = new Map<string, { amount: number; n: number }>();
    for (const l of list.filter((x) => daysUntil(x.dueDate) >= 0)) {
      const d = new Date(`${l.dueDate.slice(0, 10)}T12:00:00Z`);
      d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
      const key = d.toISOString().slice(0, 10);
      const cur = map.get(key) ?? { amount: 0, n: 0 };
      map.set(key, { amount: cur.amount + l.amount, n: cur.n + 1 });
    }
    return [...map.entries()].sort(([a], [b]) => a.localeCompare(b)).slice(0, 6);
  };
  const inWeeks = byWeek(receivables);
  const outWeeks = forecast ? forecast.weeks.slice(0, 6).map((w) => [w.from, { amount: w.outflow, n: w.events.filter((e) => e.amount < 0).length }] as const) : [];
  const byClient = [...receivables.reduce((m, l) => m.set(l.counterparty, (m.get(l.counterparty) ?? 0) + l.amount), new Map<string, number>())].sort((a, b) => b[1] - a[1]).slice(0, 6);

  return (
    <div className="-mx-1 pb-10 text-stone-900">
      <OverviewHeader trail={[{ label: "Central", href: "/home" }, { label: "Financeiro · visão geral" }]} title="Financeiro · visão geral">
        <label className="flex flex-col gap-0.5 text-[11.5px] font-bold text-stone-500">Horizonte
          <select value={weeks} onChange={(e) => setWeeks(Number(e.target.value))} className="rounded-lg border border-stone-300 bg-white px-2.5 py-1.5 text-[13.5px] text-stone-800">
            <option value={8}>Próximas 8 semanas</option><option value={4}>Próximas 4 semanas</option>
          </select>
        </label>
        <span className="pb-1.5 text-[12.5px] text-stone-500">{data.cashStartDate ? `Saldo do extrato de ${ddmm(data.cashStartDate)} + o que foi lançado depois` : "Importe o extrato do Itaú para o saldo do banco"}</span>
      </OverviewHeader>

      <OverviewGrid>
        <OverviewCard title="Caixa" sub="saldo previsto no fim de cada semana" kpi={data.cash === null ? "—" : brl.format(data.cash)} note={<>hoje</>} foot={{ label: "Abrir o fluxo de caixa completo", href: "/financeiro/fluxo-caixa" }}>
          {shown.length > 0 && <div className="px-4 pb-3 pt-1"><MiniBars values={shown.map((w) => Math.max(0, w.end))} labels={shown.map((w) => ddmm(w.from))} highlight={low} /></div>}
        </OverviewCard>
        <OverviewCard title="Pior momento previsto" sub="só com o que está lançado" action={shown[low] && shown[low]!.end < 0 ? { label: "Antecipar cobranças", href: "/financeiro/receber", why: "Antecipar o que vence antes dessa semana reduz o aperto.", tone: "attention" } : null} kpi={shown.length ? brl.format(shown[low]!.end) : "—"} note={shown.length ? <>semana de<br />{ddmm(shown[low]!.from)}</> : null} foot={{ label: "Ver a semana no fluxo de caixa", href: "/financeiro/fluxo-caixa" }}>
          <p className={`px-4 pb-3 text-[13px] ${shown[low] && shown[low]!.end < 0 ? "text-red-800" : "text-stone-600"}`}>{shown[low] && shown[low]!.end < 0 ? "Desafio: sem vendas novas o saldo fica negativo nesta semana. Antecipar cobranças e manter o ritmo de vendas resolve." : "O saldo previsto fica positivo no período."}</p>
        </OverviewCard>
        <OverviewCard title="A receber" sub="por semana de vencimento" kpi={brl.format(sum(receivables))} note={<>{receivables.length} títulos</>} foot={{ label: "Abrir contas a receber", href: "/financeiro/receber" }}>
          <OverviewRows max={Math.max(...inWeeks.map(([, v]) => v.amount), 1)} rows={inWeeks.map(([k, v]) => ({ key: k, label: `semana de ${ddmm(k)}`, value: brl.format(v.amount), bar: v.amount, count: v.n, href: "/financeiro/receber" }))} />
        </OverviewCard>
        <OverviewCard title="Vencidos" sub="a receber e a pagar" action={overdueIn.length ? { label: "Cobrar vencidos", href: "/financeiro/receber", why: `${brl.format(sum(overdueIn))} vencidos a receber.`, tone: "urgent" } : overdueOut.length ? { label: "Conferir contas a pagar", href: "/financeiro/pagar", why: "Há contas a pagar vencidas: confira se já foram pagas e dê baixa.", tone: "attention" } : { label: "Ver a receber", href: "/financeiro/receber", why: "Nada vencido. Bom trabalho!", tone: "ok" }}>
          <OverviewRows max={Math.max(sum(overdueIn), sum(overdueOut), 1)} rows={[
            { key: "in", label: "a receber vencido", value: brl.format(sum(overdueIn)), bar: sum(overdueIn), count: overdueIn.length, href: "/financeiro/receber" },
            { key: "out", label: "a pagar vencido", value: brl.format(sum(overdueOut)), bar: sum(overdueOut), count: overdueOut.length, href: "/financeiro/pagar" },
          ]} />
        </OverviewCard>
        <OverviewCard title="A pagar" sub="por semana, com as despesas fixas" kpi={brl.format(outWeeks.reduce((s, [, v]) => s + v.amount, 0))} note={<>próximas<br />6 semanas</>} foot={{ label: "Abrir contas a pagar", href: "/financeiro/pagar" }}>
          <OverviewRows max={Math.max(...outWeeks.map(([, v]) => v.amount), 1)} rows={outWeeks.map(([k, v]) => ({ key: k, label: `semana de ${ddmm(k)}`, value: brl.format(v.amount), bar: v.amount, count: v.n, href: "/financeiro/pagar" }))} />
        </OverviewCard>
        <OverviewCard title="Despesas fixas" sub="por mês · aprendidas do extrato" kpi={brl.format(fixedMonth)} note={<>por mês</>} foot={{ label: "Revisar no fluxo de caixa", href: "/financeiro/fluxo-caixa" }}>
          <OverviewRows max={Math.max(...data.recurring.map((r) => r.amount), 1)} rows={[...data.recurring].filter((r) => r.active).sort((a, b) => b.amount - a.amount).map((r) => ({ key: r.id, label: `${r.category} · dia ${r.dayOfMonth}`, value: brl.format(r.amount), bar: r.amount, href: "/financeiro/pagar" }))} />
        </OverviewCard>
        <OverviewCard title="Fôlego do caixa" sub="caixa ÷ despesas fixas do mês" kpi={breath === null ? "—" : `${breath} dias`} note={<>de contas fixas<br />com o saldo de hoje</>}>
          {breath !== null && <div className="px-4 pb-3"><div className="h-2 rounded-full bg-stone-100"><i className="block h-full rounded-full" style={{ width: `${Math.min(100, (breath / 60) * 100)}%`, background: breath < 30 ? "#d9a91a" : "#1f6b4f" }} /></div><p className="mt-1.5 text-[12.5px] text-stone-500">{breath < 30 ? "Abaixo de 30 dias: vale acelerar a cobrança." : "Acima de 30 dias de contas fixas."}</p></div>}
        </OverviewCard>
        <OverviewCard title="Quem mais deve" sub="a receber por cliente" foot={{ label: "Abrir contas a receber", href: "/financeiro/receber" }}>
          {byClient.length ? <OverviewRows max={byClient[0]![1]} rows={byClient.map(([name, v]) => ({ key: name, label: name, value: brl.format(v), bar: v, href: `/clientes?busca=${encodeURIComponent(name)}` }))} /> : <p className="px-4 py-6 text-center text-[13px] text-stone-500">Nada a receber.</p>}
        </OverviewCard>
      </OverviewGrid>
    </div>
  );
}
