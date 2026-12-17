"use client";

import * as React from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { ArrowLeft, Check, Download, Plus, RefreshCw, X } from "lucide-react";
import { CASH, CashBalanceChart, CashLegend, milBrl } from "@/components/cash-balance-chart";
import { getApiBaseUrl } from "@/lib/api-url";
import {
  buildCashFlowLines,
  type CashFlowProjectionSource,
  type CashFlowTransaction,
  type GreenCoffeeProjectionSource,
  type TaxProjectionSource,
} from "@/lib/finance-cashflow";
import { applyAdjustments, bridgeSteps, buildForecast, cashBufferDays, cashScenarios, categoryMatrix, paidLast30Days, type ForecastDay, type RecurringExpense } from "@/lib/cash-forecast";

/**
 * Fluxo de caixa (rascunho aprovado em 16/12): o melhor de SAP (saldo previsto
 * e caixa mínimo), Power BI (tabela por categoria com cor), Salesforce/Oracle
 * (leitura e cenários) e um simulador "E se…?". Saldo do extrato + títulos do
 * BBOS + despesas fixas previstas.
 */

type Summary = {
  cash: number;
  transactions?: CashFlowTransaction[];
  paidLast30Days?: number | null;
  marketplaceProjection?: CashFlowProjectionSource[];
  receivableProjection?: CashFlowProjectionSource[];
  payableProjection?: CashFlowProjectionSource[];
  greenCoffeePurchaseProjection?: GreenCoffeeProjectionSource[];
  taxProjection?: TaxProjectionSource[];
  settings?: { minimumCashBalance?: number; cashStartDate?: string | null; cashStartBalance?: number | null };
};

const API = `${getApiBaseUrl()}/finance`;
const SUGGESTED_MINIMUM = 5000;
const brl = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 0 });
const brl2 = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
const num = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 0 });
const dm = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, { credentials: "include", cache: "no-store", ...init });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(body.message ?? "Não foi possível carregar.");
  return body as T;
}

export default function CashFlowPage() {
  const [summary, setSummary] = React.useState<Summary | null>(null);
  const [recurring, setRecurring] = React.useState<RecurringExpense[]>([]);
  const [status, setStatus] = React.useState<"loading" | "ready" | "error">("loading");
  const [horizon, setHorizon] = React.useState<Horizon>(14);
  const [editing, setEditing] = React.useState(false);
  const [showTable, setShowTable] = React.useState(false);
  const [showAll, setShowAll] = React.useState(false);
  const [flowFilter, setFlowFilter] = React.useState<"all" | "in" | "out">("all");
  const [sim, setSim] = React.useState({ collect: true, postpone: false, payOverdue: false });

  const load = React.useCallback(async () => {
    setStatus((s) => (s === "ready" ? s : "loading"));
    try {
      const [s, r] = await Promise.all([
        request<Summary>(`${API}/summary`),
        request<RecurringExpense[]>(`${API}/recurring-expenses`).catch(() => []),
      ]);
      setSummary(s);
      setRecurring(r.map((x) => ({ ...x, amount: Number(x.amount) })));
      setStatus("ready");
    } catch {
      setStatus("error");
    }
  }, []);
  React.useEffect(() => { void load(); }, [load]);

  const cashKnown = Boolean(summary?.settings?.cashStartDate);
  const minimum = summary?.settings?.minimumCashBalance || SUGGESTED_MINIMUM;
  const minimumSuggested = !summary?.settings?.minimumCashBalance;
  const start = cashKnown ? summary?.cash ?? 0 : 0;
  const forecast = React.useMemo(() => {
    if (!summary) return null;
    const lines = buildCashFlowLines({
      cash: summary.cash,
      receivables: summary.receivableProjection,
      payables: summary.payableProjection,
      purchases: summary.greenCoffeePurchaseProjection,
      taxes: summary.taxProjection,
      marketplace: summary.marketplaceProjection,
    });
    return buildForecast({ startBalance: start, lines, recurring, horizonDays: horizon, minimum });
  }, [summary, recurring, horizon, minimum, start]);
  const bufferDays = React.useMemo(() => (summary && cashKnown ? cashBufferDays(summary.cash, paidLast30Days(summary)) : null), [summary, cashKnown]);

  if (status === "loading") return <Skeleton />;
  if (status === "error" || !forecast || !summary) return <p className="mx-auto mt-10 max-w-[1400px] rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">Não foi possível carregar o fluxo de caixa. Nenhum valor substituto foi exibido. <button type="button" onClick={() => void load()} className="ml-2 font-bold underline">Tentar de novo</button></p>;

  const days = forecast.days;
  const scen = cashScenarios(days, start, forecast.overdueReceivable);
  const worst = forecast.worst;
  const endIso = forecast.end;
  const outTotal = forecast.outflow;
  const ratio = forecast.inflow > 0 ? outTotal / forecast.inflow : null;
  const biggestOut = [...forecast.events].filter((e) => e.amount < 0).sort((a, b) => a.amount - b.amount)[0];
  const bridge = bridgeSteps(days, start);
  const matrix = categoryMatrix(days, { inflow: forecast.overdueIn, outflow: forecast.overdueOut }, horizon > 31 ? "month" : "week");

  // Simulação: não muda nada no sistema, só recalcula a linha.
  const adjustments: Array<{ date: string; amount: number }> = [];
  if (sim.collect && forecast.overdueReceivable > 0) adjustments.push({ date: days[Math.min(3, days.length - 1)]!.date, amount: forecast.overdueReceivable });
  if (sim.payOverdue && forecast.overduePayable > 0) adjustments.push({ date: days[Math.min(1, days.length - 1)]!.date, amount: -forecast.overduePayable });
  let postponedTo: string | null = null;
  if (sim.postpone && biggestOut) {
    postponedTo = addDaysIso(biggestOut.date, 14);
    adjustments.push({ date: biggestOut.date, amount: -biggestOut.amount });
    if (postponedTo <= endIso) adjustments.push({ date: postponedTo, amount: biggestOut.amount });
  }
  const simLine = applyAdjustments(days, start, adjustments);
  const simLow = Math.min(...simLine);
  const simEnd = simLine.at(-1)!;
  const simBuffer = bufferDays !== null && summary.cash > 0 ? Math.round((bufferDays * (summary.cash + (sim.collect ? forecast.overdueReceivable : 0))) / summary.cash) : null;

  const below = worst.balance < minimum;
  const worstCause = [...worst.events].sort((a, b) => a.amount - b.amount)[0];
  const movementDays = days.filter((d) => d.events.some((e) => flowFilter === "all" || (flowFilter === "in" ? e.amount > 0 : e.amount < 0)));
  const statementBalance = summary.settings?.cashStartBalance ?? null;

  return (
    <div data-bbos-theme className="mx-auto max-w-[1400px] bg-[#fff] pb-24 text-[#1d2d3e] tabular-nums sm:pb-16" style={PLEX}>
      <Link href="/financeiro" className="inline-flex min-h-10 items-center gap-1.5 text-[12.5px] font-semibold text-[#0a6ed1]"><ArrowLeft size={14} /> Financeiro</Link>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-[26px] font-semibold tracking-tight">Fluxo de caixa</h1>
          <p className="mt-0.5 text-[13px] text-[#556b82]">Quanto dinheiro a Bispo tem hoje e quanto vai ter em cada dia · {longDate(forecast.today)}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => exportCsv(days)} className={BTN}><Download size={14} /> Exportar</button>
          <button type="button" onClick={() => setEditing(true)} className={BTN}><Plus size={14} /> Despesas fixas</button>
          {forecast.overdueReceivable > 0 && <Link href="/financeiro/receber" className={BTN_PRIMARY}>Cobrar vencidos</Link>}
        </div>
      </div>

      {/* Filtros numa linha (Fiori): período, mínimo e de quando é o saldo. */}
      <div className="mt-4 flex flex-wrap items-center gap-2.5">
        <div className="inline-flex h-9 overflow-hidden rounded-lg border border-[#8396a8]" role="group" aria-label="Período">
          {HORIZONS.map((h) => (
            <button key={h} type="button" aria-pressed={horizon === h} onClick={() => setHorizon(h)} className={`border-l border-[#8396a8] px-3.5 text-[13px] font-semibold first:border-0 ${horizon === h ? "bg-[#1d2d3e] text-white" : "hover:bg-[#f5f9fe]"}`}>{h} dias</button>
          ))}
        </div>
        <Link href="/financeiro/parametros" className="inline-flex h-9 items-center gap-2 rounded-lg border border-[#8396a8] px-3 text-[13px] font-medium hover:bg-[#f5f9fe]"><span className="text-[12px] text-[#556b82]">Caixa mínimo</span>{brl.format(minimum)}{minimumSuggested && <span className="text-[11px] text-[#e76500]">sugerido</span>}</Link>
        <span className="inline-flex h-9 items-center gap-2 rounded-lg border border-[#d9e1e8] px-3 text-[13px]"><span className="text-[12px] text-[#556b82]">Conta</span>Itaú</span>
        <span className="ml-auto inline-flex items-center gap-2 text-[12px] text-[#556b82]">
          <i className={`inline-block size-[7px] rounded-full ${cashKnown ? "bg-[#256f3a]" : "bg-[#e76500]"}`} />
          {cashKnown ? `extrato de ${dm(summary.settings!.cashStartDate!)}` : "sem extrato"}
          <button type="button" onClick={() => void load()} aria-label="Atualizar" className="grid size-8 place-items-center rounded-lg border border-[#d9e1e8] hover:bg-[#f5f9fe]"><RefreshCw size={13} /></button>
        </span>
      </div>

      {!cashKnown && (
        <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#f3c9a6] bg-[#fdf3ec] p-3.5 text-[13px]">
          <span><b>Falta o saldo do banco.</b> Importe o extrato do Itaú: o saldo dele vira o ponto de partida. Até lá, a linha começa em zero.</span>
          <Link href="/financeiro/conciliacao/importar" className={BTN_PRIMARY}>Importar extrato</Link>
        </div>
      )}

      {/* 5 números */}
      <div className="mt-3.5 grid grid-cols-2 overflow-hidden rounded-xl border border-[#d9e1e8] sm:grid-cols-3 lg:grid-cols-5">
        <Kpi first label="Caixa agora" value={cashKnown ? milBrl(summary.cash) : "—"} dot={CASH.green}
          note={cashKnown && statementBalance !== null ? <><span className="text-[#556b82]">extrato {milBrl(statementBalance)} + lançado depois</span></> : <span className="text-[#556b82]">importe o extrato</span>} />
        <Kpi label={`Menor saldo em ${horizon} dias`} value={milBrl(worst.balance)} dot={below ? CASH.red : CASH.green}
          note={<><span className="text-[#556b82]">{wdLong(worst.date)} {dm(worst.date)} · </span>{below ? <b className="text-[#aa0808]">{milBrl(minimum - worst.balance)} abaixo do mínimo</b> : <b className="text-[#256f3a]">{milBrl(worst.balance - minimum)} acima do mínimo</b>}</>} />
        <Kpi label={`Saldo em ${dm(endIso)}`} value={milBrl(forecast.final)} dot={forecast.final < start ? CASH.orange : CASH.green}
          note={<>{forecast.final < start ? <b className="text-[#aa0808]">▼ {milBrl(start - forecast.final)}</b> : <b className="text-[#256f3a]">▲ {milBrl(forecast.final - start)}</b>} <span className="text-[#556b82]">vs hoje</span></>} />
        <Kpi label={`Entra × sai em ${horizon} dias`} value={<>+{milShort(forecast.inflow)} <small className="text-[12.5px] font-medium text-[#556b82]">×</small> −{milShort(outTotal)}</>} dot={ratio !== null && ratio > 1 ? CASH.orange : CASH.green}
          note={<span className="text-[#556b82]">{ratio === null ? "nada previsto para entrar" : ratio > 1 ? `sai ${ratio.toLocaleString("pt-BR", { maximumFractionDigits: 1 })}× o que entra` : "entra mais do que sai"}</span>} />
        <Kpi label="Fôlego" value={bufferDays === null ? "—" : <>{bufferDays} <small className="text-[12.5px] font-medium text-[#556b82]">dias</small></>} dot={bufferDays !== null && bufferDays < 15 ? CASH.red : CASH.green}
          note={<span className="text-[#556b82]">pagando no ritmo dos últimos 30 dias, sem receber</span>} />
      </div>

      {/* Leitura (Salesforce / Copilot): o que os números querem dizer. */}
      <div className="mt-3.5 flex flex-col gap-2 rounded-xl border border-[#c9dcf3] bg-[#f5f9fe] px-4 py-3 text-[13.5px] leading-[1.55] sm:flex-row sm:items-start sm:gap-3">
        <span className="w-fit shrink-0 rounded-full border border-[#c9dcf3] bg-white px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-[.06em] text-[#0a6ed1]">Leitura</span>
        <p>
          {below ? <>O caixa <b className="text-[#aa0808]">fica abaixo do mínimo</b> {worst.date === forecast.today ? "já hoje" : <>em <b>{wdLong(worst.date)} {dm(worst.date)}</b></>}: chega a <b>{brl.format(worst.balance)}</b>{worstCause && worstCause.amount < 0 && worst.date !== forecast.today ? <> com {worstCause.title ?? worstCause.label} ({brl.format(-worstCause.amount)})</> : null}. </>
            : <>O caixa <b>fica sempre acima do mínimo</b> nos próximos {horizon} dias. O ponto mais baixo é <b>{wdLong(worst.date)} {dm(worst.date)} ({milBrl(worst.balance)})</b>{worstCause && worstCause.amount < 0 ? <>, dia de {worstCause.title ?? worstCause.label} ({milBrl(-worstCause.amount)})</> : null}. </>}
          {ratio !== null && ratio > 1 && <>Sai <b>{ratio.toLocaleString("pt-BR", { maximumFractionDigits: 1 })}× mais do que entra</b>. </>}
          {forecast.overdueReceivable > 0 && <>Cobrando os <b>{milBrl(forecast.overdueReceivable)} vencidos</b>, o saldo de {dm(endIso)} sobe para <b>{milBrl(scen.collect.at(-1)!)}</b>. <Link href="/financeiro/receber" className="font-semibold text-[#0a6ed1]">Ver vencidos →</Link></>}
        </p>
      </div>

      <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-12">
        {/* Saldo dia a dia com cenários */}
        <section className={`${CARD} lg:col-span-12`}>
          <CardHead title="Saldo previsto dia a dia" sub="Extrato do Itaú + títulos a receber e a pagar + despesas fixas · passe o mouse num dia para ver o que entra e sai"
            right={<CashLegend scenarios={forecast.overdueReceivable > 0} />} />
          <div className="px-3 pb-1 sm:px-4">
            <CashBalanceChart days={days} minimum={minimum} scenarios={forecast.overdueReceivable > 0 ? { collect: scen.collect, none: scen.none } : { collect: scen.expected, none: scen.none }} onPick={focusDay} />
          </div>
          {showTable && (
            <div className="overflow-x-auto px-4 pb-3">
              <table className="w-full min-w-[560px] text-[12.5px]">
                <thead><tr className="border-b border-[#d9e1e8] bg-[#f7f9fb] text-left text-[11px] font-semibold text-[#556b82]"><th className="px-2 py-1.5">Dia</th><th className="px-2 py-1.5 text-right">Entra</th><th className="px-2 py-1.5 text-right">Sai</th><th className="px-2 py-1.5 text-right">Saldo esperado</th><th className="px-2 py-1.5 text-right">Se cobrar</th><th className="px-2 py-1.5 text-right">Se ninguém pagar</th></tr></thead>
                <tbody>{days.map((d, i) => (
                  <tr key={d.date} className="border-b border-[#eef1f4]"><td className="px-2 py-1.5">{wdLong(d.date)} {dm(d.date)}</td><td className="px-2 py-1.5 text-right text-[#256f3a]">{d.inflow ? `+${num.format(d.inflow)}` : "—"}</td><td className="px-2 py-1.5 text-right text-[#aa0808]">{d.outflow ? `−${num.format(d.outflow)}` : "—"}</td><td className={`px-2 py-1.5 text-right font-semibold ${d.balance < minimum ? "text-[#aa0808]" : ""}`}>{num.format(d.balance)}</td><td className="px-2 py-1.5 text-right">{num.format(scen.collect[i]!)}</td><td className="px-2 py-1.5 text-right">{num.format(scen.none[i]!)}</td></tr>
                ))}</tbody>
              </table>
            </div>
          )}
          <CardFoot left={<button type="button" onClick={() => setShowTable(!showTable)} className="font-semibold text-[#0a6ed1]">{showTable ? "Esconder tabela" : "Ver como tabela"}</button>}
            right={forecast.overdueReceivable > 0 ? "faixa azul clara = entre o melhor e o pior caso · cinza = fim de semana" : "cinza = fim de semana"} />
        </section>

        {/* Degraus: de onde vem e para onde vai */}
        <section className={`${CARD} lg:col-span-6`}>
          <CardHead title="De onde vem e para onde vai" sub={`Hoje até ${dm(endIso)} · caixa de hoje → saldo previsto`} right={<Badge>{horizon} dias</Badge>} />
          <div className="px-4 pb-2"><Waterfall bridge={bridge} overdue={forecast.overdueReceivable} /></div>
          <CardFoot left={<a href="#por-categoria" className="font-semibold text-[#0a6ed1]">Ver por categoria</a>}
            right={bridge.outflows[0] ? `${bridge.outflows[0].group} é ${Math.round(bridge.outflows[0].share * 100)}% das saídas` : "nenhuma saída prevista"} />
        </section>

        {/* E se…? */}
        <section className={`${CARD} lg:col-span-6`}>
          <CardHead title="E se…?" sub="Simule antes de decidir · não muda nada no sistema" right={<Badge tone="info">simulação</Badge>} />
          <div className="px-4 pb-3">
            <SimRow on={sim.collect} disabled={forecast.overdueReceivable <= 0} onToggle={() => setSim({ ...sim, collect: !sim.collect })}
              title={`Cobrar os vencidos até ${wdLong(days[Math.min(3, days.length - 1)]!.date)}`}
              detail={forecast.overdueReceivable > 0 ? `${forecast.overdueIn.length} ${forecast.overdueIn.length === 1 ? "título" : "títulos"} · ${topNames(forecast.overdueIn)}` : "nenhum título vencido"}
              effect={forecast.overdueReceivable > 0 ? `+${milBrl(forecast.overdueReceivable)}` : "—"} good />
            <SimRow on={sim.postpone} disabled={!biggestOut} onToggle={() => setSim({ ...sim, postpone: !sim.postpone })}
              title={biggestOut ? `Adiar ${biggestOut.title ?? biggestOut.label} de ${dm(biggestOut.date)} para ${dm(addDaysIso(biggestOut.date, 14))}` : "Adiar a maior saída"}
              detail={biggestOut ? `${brl.format(-biggestOut.amount)} · a maior saída do período · precisa combinar com quem recebe` : "nenhuma saída prevista"}
              effect={biggestOut ? `+${milBrl(-biggestOut.amount)}` : "—"} />
            <SimRow on={sim.payOverdue} disabled={forecast.overduePayable <= 0} onToggle={() => setSim({ ...sim, payOverdue: !sim.payOverdue })}
              title="Pagar amanhã as contas vencidas"
              detail={forecast.overduePayable > 0 ? `${forecast.overdueOut.length} ${forecast.overdueOut.length === 1 ? "conta" : "contas"} em atraso · ficam fora da linha esperada` : "nenhuma conta em atraso"}
              effect={forecast.overduePayable > 0 ? `−${milBrl(forecast.overduePayable)}` : "—"} bad />
            <div className="mt-3 grid grid-cols-3 gap-2 rounded-[10px] border border-[#c9dcf3] bg-[#f5f9fe] px-3 py-2.5">
              <SimResult label="Menor saldo" value={milBrl(simLow)} delta={simLow - worst.balance} />
              <SimResult label={`Saldo em ${dm(endIso)}`} value={milBrl(simEnd)} delta={simEnd - forecast.final} />
              <SimResult label="Fôlego" value={simBuffer === null ? "—" : `${simBuffer} dias`} delta={0} />
            </div>
            {postponedTo && postponedTo > endIso && <p className="mt-1.5 text-[11.5px] text-[#556b82]">O pagamento adiado cai em {dm(postponedTo)}, depois do período mostrado.</p>}
          </div>
          <CardFoot left={<button type="button" onClick={() => setSim({ collect: false, postpone: false, payOverdue: false })} className="font-semibold text-[#0a6ed1]">Limpar simulação</button>} right="a linha verde do gráfico = só cobrar os vencidos" />
        </section>

        {/* Por categoria e semana (Power BI) */}
        <section id="por-categoria" className={`${CARD} scroll-mt-24 lg:col-span-12`}>
          <CardHead title={`Por categoria e ${horizon > 31 ? "mês" : "semana"}`} sub="Quanto entra e sai em cada período · cor mais forte = valor maior"
            right={<button type="button" onClick={() => exportMatrixCsv(matrix)} className={BTN}><Download size={13} /> Excel</button>} />
          <div className="overflow-x-auto px-4 pb-2"><Matrix m={matrix} /></div>
          <p className="px-4 pb-3 text-[11.5px] text-[#556b82]">Vencidos (a receber e a pagar) ficam fora da linha esperada: aparecem na coluna “Vencido” e na simulação.</p>
        </section>

        {/* Próximos lançamentos */}
        <section className={`${CARD} lg:col-span-8`}>
          <CardHead title="Próximos lançamentos" sub="Dia a dia, o que entra e o que sai"
            right={<div className="inline-flex overflow-hidden rounded-md border border-[#d9e1e8] text-[12px] font-semibold">{([["all", "Tudo"], ["in", "Entra"], ["out", "Sai"]] as const).map(([k, t]) => <button key={k} type="button" aria-pressed={flowFilter === k} onClick={() => setFlowFilter(k)} className={`border-l border-[#d9e1e8] px-2.5 py-1 first:border-0 ${flowFilter === k ? "bg-[#eaf3fc] text-[#0a6ed1]" : "text-[#556b82]"}`}>{t}</button>)}</div>} />
          <div className="px-4">
            {forecast.overdueOut.length > 0 && flowFilter !== "in" && (
              <DayBlock id="vencidos" top="atraso" big="!" bottom="" events={forecast.overdueOut.map((l) => ({ id: l.id, label: l.counterparty, detail: `venceu em ${dm(l.dueDate.slice(0, 10))}`, amount: l.signedAmount, chip: ["vencido", "red"] as const }))} />
            )}
            {movementDays.slice(0, showAll ? undefined : 6).map((d) => (
              <DayBlock key={d.date} id={`dia-${d.date}`} top={wdLong(d.date)} big={d.date.slice(8, 10)} bottom={MONTHS[Number(d.date.slice(5, 7)) - 1]!} balance={d.balance} low={d.balance < minimum}
                events={d.events.filter((e) => flowFilter === "all" || (flowFilter === "in" ? e.amount > 0 : e.amount < 0)).map((e) => ({ id: e.id, label: e.title ?? e.label, detail: e.title ? e.label : e.detail, amount: e.amount, chip: (e.kind === "previsto" ? ["previsto", "amber"] : d.date === forecast.today ? ["hoje", "amber"] : ["lançado", "gray"]) as readonly [string, ChipTone] }))} />
            ))}
            {!movementDays.length && <p className="py-6 text-center text-[13px] text-[#556b82]">Nada previsto neste período.</p>}
          </div>
          <CardFoot left={movementDays.length > 6 ? <button type="button" onClick={() => setShowAll(!showAll)} className="font-semibold text-[#0a6ed1]">{showAll ? "Mostrar menos" : `Ver todos (${movementDays.length} dias)`}</button> : <Link href="/financeiro/pagar" className="font-semibold text-[#0a6ed1]">Contas a pagar</Link>}
            right={<span className="inline-flex gap-1"><Chip tone="gray">lançado</Chip> título no BBOS · <Chip tone="amber">previsto</Chip> estimado ou fixo</span>} />
        </section>

        {/* Contas e conferência */}
        <section className={`${CARD} lg:col-span-4`}>
          <CardHead title="Contas e conferência" sub="De onde sai o “caixa agora”" />
          <div className="px-4 pb-3 text-[12.5px]">
            {cashKnown ? (
              <>
                {statementBalance !== null && <Row label={`Itaú · saldo do extrato ${dm(summary.settings!.cashStartDate!)}`} value={brl2.format(statementBalance)} />}
                {statementBalance !== null && <Row label="Lançado depois do extrato" value={`${summary.cash - statementBalance >= 0 ? "+" : "−"}${brl2.format(Math.abs(summary.cash - statementBalance))}`} tone={summary.cash - statementBalance >= 0 ? "good" : "bad"} />}
                <div className="flex justify-between border-t-[1.5px] border-[#1d2d3e] py-2 font-bold"><span>Caixa agora</span><span>{brl2.format(summary.cash)}</span></div>
              </>
            ) : <p className="py-2 text-[#556b82]">Sem extrato importado.</p>}
            <p className="mt-2 text-[12px] font-semibold">Fora da linha esperada</p>
            <Row label={`Vencido a receber (${forecast.overdueIn.length})`} value={brl.format(forecast.overdueReceivable)} tone={forecast.overdueReceivable > 0 ? "warn" : undefined} />
            <Row label={`Vencido a pagar (${forecast.overdueOut.length})`} value={brl.format(forecast.overduePayable)} tone={forecast.overduePayable > 0 ? "bad" : undefined} />
            <p className="mt-2 text-[12px] font-semibold">Previsões</p>
            <Row label="Despesas fixas ativas" value={<button type="button" onClick={() => setEditing(true)} className="font-semibold text-[#0a6ed1]">{recurring.filter((r) => r.active).length} · revisar</button>} />
            <Row label="Caixa mínimo" value={<Link href="/financeiro/parametros" className="font-semibold text-[#0a6ed1]">{brl.format(minimum)}{minimumSuggested ? " (sugerido)" : ""}</Link>} />
          </div>
          <CardFoot left={<Link href="/financeiro/conciliacao/importar" className="font-semibold text-[#0a6ed1]">Importar ou conciliar extrato</Link>} right="Itaú" />
        </section>
      </div>

      {editing && <RecurringEditor items={recurring} onClose={() => setEditing(false)} onSaved={(next) => setRecurring(next)} />}
    </div>
  );

  function focusDay(date: string) {
    setShowAll(true);
    setFlowFilter("all");
    window.setTimeout(() => {
      const target = document.getElementById(`dia-${date}`) ?? [...document.querySelectorAll<HTMLElement>("[id^='dia-']")].find((el) => el.id.slice(4) >= date);
      target?.scrollIntoView({ behavior: "smooth", block: "center" });
      target?.animate?.([{ backgroundColor: "#eaf3fc" }, { backgroundColor: "transparent" }], { duration: 1400 });
    }, 60);
  }
}

type Horizon = 7 | 14 | 30 | 90;
const HORIZONS: Horizon[] = [7, 14, 30, 90];
type ChipTone = "amber" | "gray" | "red";
const MONTHS = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
const WD_LONG = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"];
const wdLong = (iso: string) => WD_LONG[new Date(`${iso}T12:00:00Z`).getUTCDay()]!;
const longDate = (iso: string) => new Date(`${iso}T12:00:00Z`).toLocaleDateString("pt-BR", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" }).replace("-feira", "");
const addDaysIso = (iso: string, n: number) => new Date(Date.parse(`${iso}T12:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
const milShort = (v: number) => (Math.abs(v) >= 1000 ? `${(v / 1000).toLocaleString("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 1 })} mil` : num.format(v));
const PLEX = { fontFamily: '"IBM Plex Sans", Inter, ui-sans-serif, system-ui, sans-serif' };
const CARD = "flex flex-col rounded-xl border border-[#d9e1e8] bg-[#fff]";
const BTN_PRIMARY = "inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#0a6ed1] bg-[#0a6ed1] px-3 text-[12.5px] font-semibold text-white transition hover:bg-[#0859ab]";
const BTN = "inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#d9e1e8] bg-[#fff] px-3 text-[12.5px] font-semibold text-[#0a6ed1] transition hover:bg-[#f5f9fe]";

function topNames(lines: Array<{ counterparty: string; amount: number }>) {
  const by = new Map<string, number>();
  for (const l of lines) by.set(l.counterparty, (by.get(l.counterparty) ?? 0) + l.amount);
  const top = [...by.entries()].sort((a, b) => b[1] - a[1])[0];
  return top ? `maior: ${top[0]} ${milBrl(top[1])}` : "";
}

function Skeleton() {
  return <div className="mx-auto max-w-[1400px] animate-pulse space-y-4 pt-6"><div className="h-10 w-64 rounded bg-[#eef1f4]" /><div className="h-24 rounded-xl bg-[#eef1f4]" /><div className="h-80 rounded-xl bg-[#eef1f4]" /></div>;
}

function Kpi({ label, value, note, dot, first }: { label: string; value: React.ReactNode; note: React.ReactNode; dot: string; first?: boolean }) {
  return (
    <div className={`border-[#eef1f4] px-4 py-3 ${first ? "shadow-[inset_0_-3px_0_#0a6ed1]" : "border-l"} [&:nth-child(odd)]:max-sm:border-l-0`}>
      <p className="flex items-center justify-between text-[12px] font-medium text-[#556b82]">{label}<i className="inline-block size-2 rounded-full" style={{ background: dot }} /></p>
      <p className="mt-1 text-[20px] font-semibold sm:whitespace-nowrap sm:text-[24px]">{value}</p>
      <p className="mt-0.5 text-[12px] leading-snug">{note}</p>
    </div>
  );
}

function CardHead({ title, sub, right }: { title: string; sub?: string; right?: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-start justify-between gap-2.5 px-4 pb-2 pt-3.5">
      <div><h2 className="text-[14.5px] font-semibold">{title}</h2>{sub && <p className="text-[12.5px] text-[#556b82]">{sub}</p>}</div>
      {right}
    </div>
  );
}

function CardFoot({ left, right }: { left: React.ReactNode; right?: React.ReactNode }) {
  return <div className="mt-auto flex flex-wrap items-center justify-between gap-2 border-t border-[#eef1f4] px-4 py-2.5 text-[12.5px] text-[#556b82]">{left}<span>{right}</span></div>;
}

function Badge({ children, tone }: { children: React.ReactNode; tone?: "info" }) {
  return <span className={`rounded-full px-2 py-0.5 text-[11.5px] font-semibold ${tone === "info" ? "bg-[#eaf3fc] text-[#0a6ed1]" : "bg-[#eef1f4] text-[#556b82]"}`}>{children}</span>;
}

function Row({ label, value, tone }: { label: string; value: React.ReactNode; tone?: "good" | "warn" | "bad" }) {
  const color = tone === "good" ? "text-[#256f3a]" : tone === "warn" ? "text-[#e76500]" : tone === "bad" ? "text-[#aa0808]" : "";
  return <div className="flex justify-between gap-3 border-b border-[#eef1f4] py-[7px] last:border-0"><span className="text-[#556b82]">{label}</span><b className={`font-semibold ${color}`}>{value}</b></div>;
}

function SimRow({ on, disabled, onToggle, title, detail, effect, good, bad }: { on: boolean; disabled?: boolean; onToggle: () => void; title: string; detail: string; effect: string; good?: boolean; bad?: boolean }) {
  return (
    <div className={`grid grid-cols-[auto_1fr_auto] items-center gap-3 border-b border-[#eef1f4] py-2.5 text-[12.5px] ${disabled ? "opacity-50" : ""}`}>
      <button type="button" role="switch" aria-checked={on && !disabled} disabled={disabled} onClick={onToggle} aria-label={title}
        className={`relative h-5 w-[34px] shrink-0 rounded-full transition-colors ${on && !disabled ? "bg-[#0a6ed1]" : "bg-[#c5cfd8]"}`}>
        <i className={`absolute top-0.5 size-4 rounded-full bg-white transition-all ${on && !disabled ? "left-[16px]" : "left-0.5"}`} />
      </button>
      <div className="min-w-0"><b className="font-semibold">{title}</b><p className="text-[11.5px] text-[#556b82]">{detail}</p></div>
      <b className={on && !disabled ? (bad ? "text-[#aa0808]" : good || !bad ? "text-[#256f3a]" : "") : "text-[#556b82]"}>{effect}</b>
    </div>
  );
}

function SimResult({ label, value, delta }: { label: string; value: string; delta: number }) {
  return (
    <div>
      <p className="text-[11.5px] text-[#556b82]">{label}</p>
      <p className="text-[14.5px] font-semibold sm:text-[17px]"><span className="whitespace-nowrap">{value}</span>{Math.abs(delta) >= 1 && <small className={`ml-1 text-[11px] ${delta > 0 ? "text-[#256f3a]" : "text-[#aa0808]"}`}>{delta > 0 ? "+" : "−"}{milShort(Math.abs(delta))}</small>}</p>
    </div>
  );
}

function Waterfall({ bridge, overdue }: { bridge: ReturnType<typeof bridgeSteps>; overdue: number }) {
  type Step = { label: string; from: number; to: number; color: string; text: string; hatch?: boolean };
  const steps: Step[] = [{ label: "Caixa hoje", from: 0, to: bridge.start, color: CASH.ink, text: milBrl(bridge.start) }];
  let level = bridge.start;
  if (bridge.inflow > 0) { steps.push({ label: "Entradas", from: level, to: level + bridge.inflow, color: CASH.green, text: `+${milBrl(bridge.inflow)}` }); level += bridge.inflow; }
  for (const o of bridge.outflows) { steps.push({ label: o.group, from: level, to: level - o.value, color: CASH.red, text: `−${milBrl(o.value)}` }); level -= o.value; }
  steps.push({ label: "Saldo final", from: 0, to: bridge.end, color: CASH.blue, text: milBrl(bridge.end) });
  if (overdue > 0) steps.push({ label: "Vencidos", from: bridge.end, to: bridge.end + overdue, color: CASH.green, text: `+${milBrl(overdue)}`, hatch: true });
  const W = 600, H = 250, top = 30, base = 200;
  const max = Math.max(1, ...steps.flatMap((s) => [s.from, s.to])) * 1.05;
  const min = Math.min(0, ...steps.flatMap((s) => [s.from, s.to]));
  const y = (v: number) => top + ((max - v) / (max - min || 1)) * (base - top);
  const slot = (W - 20) / steps.length;
  const bw = Math.min(64, slot * 0.62);
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="block h-auto w-full" role="img" aria-label="Do caixa de hoje ao saldo previsto">
      <defs><pattern id="cf-hatch" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="6" height="6" fill="#eef7f1" /><line x1="0" y1="0" x2="0" y2="6" stroke={CASH.green} strokeWidth="2" /></pattern></defs>
      <line x1="10" x2={W - 10} y1={y(0)} y2={y(0)} stroke={CASH.rule} />
      {steps.map((s, i) => {
        const cx = 10 + slot * i + slot / 2;
        const y1 = y(Math.max(s.from, s.to));
        const y2 = y(Math.min(s.from, s.to));
        const next = steps[i + 1];
        return (
          <g key={`${s.label}${i}`}>
            <rect x={cx - bw / 2} y={y1} width={bw} height={Math.max(2, y2 - y1)} rx="3" fill={s.hatch ? "url(#cf-hatch)" : s.color} stroke={s.hatch ? CASH.green : undefined} strokeDasharray={s.hatch ? "3 2" : undefined} />
            <text x={cx} y={y1 - 6} textAnchor="middle" fontSize="12" fontWeight="600" fill={CASH.ink}>{s.text}</text>
            <text x={cx} y={H - 26} textAnchor="middle" fontSize="11.5" fill={CASH.mute}>{s.label.length > 13 ? `${s.label.slice(0, 12)}…` : s.label}</text>
            {s.hatch && <text x={cx} y={H - 10} textAnchor="middle" fontSize="10.5" fill={CASH.green}>se cobrar</text>}
            {next && !s.hatch && next.label !== "Saldo final" && <line x1={cx + bw / 2} x2={cx + slot - bw / 2} y1={y(s.to)} y2={y(s.to)} stroke="#8396a8" strokeDasharray="2 2" />}
          </g>
        );
      })}
    </svg>
  );
}

function Matrix({ m }: { m: ReturnType<typeof categoryMatrix> }) {
  const maxIn = Math.max(1, ...m.inflow.flatMap((r) => r.values));
  const maxOut = Math.max(1, ...m.outflow.flatMap((r) => [...r.values, r.overdue]));
  const totalOut = Math.max(1, ...m.outflow.map((r) => r.total));
  const totalIn = Math.max(1, ...m.inflow.map((r) => r.total));
  const heat = (v: number, max: number, sign: 1 | -1) => {
    if (!v) return undefined;
    const k = v / max;
    if (sign > 0) return k > 0.66 ? "#c4e3cd" : k > 0.33 ? "#d6ecdd" : "#eef7f1";
    return k > 0.66 ? "#f1bab3" : k > 0.33 ? "#f8d9d5" : "#fdf0ee";
  };
  const sumCol = (rows: typeof m.inflow, i: number) => rows.reduce((s, r) => s + r.values[i]!, 0);
  const cell = "px-2 py-2 text-right whitespace-nowrap";
  const body = (rows: typeof m.inflow, sign: 1 | -1, title: string) => (
    <>
      <tr className="bg-[#f7f9fb] text-[12px] font-semibold"><td className="px-2 py-2">{title}</td><td className={`${cell} ${sign > 0 ? "text-[#e76500]" : ""}`}>{fmt(rows.reduce((s, r) => s + r.overdue, 0))}</td>{m.columns.map((c, i) => <td key={c.key} className={cell}>{fmt(sumCol(rows, i))}</td>)}<td className={cell}>{fmt(rows.reduce((s, r) => s + r.total, 0))}</td><td /></tr>
      {rows.map((r) => (
        <tr key={`${title}${r.group}`} className="border-b border-[#eef1f4]">
          <td className="py-2 pl-4 pr-2">{r.group}</td>
          <td className={cell} style={{ background: sign < 0 ? heat(r.overdue, maxOut, -1) : undefined, color: sign > 0 && r.overdue ? "#e76500" : undefined }}>{fmt(r.overdue)}</td>
          {r.values.map((v, i) => <td key={m.columns[i]!.key} className={cell} style={{ background: heat(v, sign > 0 ? maxIn : maxOut, sign) }}>{fmt(v)}</td>)}
          <td className={`${cell} font-semibold`}>{fmt(r.total)}</td>
          <td className="px-2 py-2"><span className="block h-2 w-[110px] rounded-sm bg-[#eef1f4]"><i className="block h-full rounded-sm" style={{ width: `${(r.total / (sign > 0 ? totalIn : totalOut)) * 100}%`, background: sign > 0 ? CASH.green : CASH.red }} /></span></td>
        </tr>
      ))}
    </>
  );
  return (
    <table className="w-full min-w-[720px] text-[12.5px]">
      <thead><tr className="border-b border-[#d9e1e8] bg-[#f7f9fb] text-[11px] font-semibold text-[#556b82]"><th className="px-2 py-1.5 text-left">Categoria</th><th className={cell}>Vencido</th>{m.columns.map((c) => <th key={c.key} className={cell}>{c.label}</th>)}<th className={cell}>Total</th><th className="px-2 py-1.5 text-left">Peso</th></tr></thead>
      <tbody>
        {body(m.inflow, 1, "Entradas")}
        {body(m.outflow, -1, "Saídas")}
        <tr className="border-t-[1.5px] border-[#1d2d3e] font-bold"><td className="px-2 py-2">Saldo no fim do período</td><td />{m.ends.map((v, i) => <td key={m.columns[i]!.key} className={cell}>{brl.format(v)}</td>)}<td className={cell}>{brl.format(m.ends.at(-1) ?? 0)}</td><td /></tr>
      </tbody>
    </table>
  );
}
const fmt = (v: number) => (v ? brl.format(v) : "—");

function DayBlock({ id, top, big, bottom, balance, low, events }: { id: string; top: string; big: string; bottom: string; balance?: number; low?: boolean; events: Array<{ id: string; label: string; detail: string; amount: number; chip: readonly [string, ChipTone] }> }) {
  if (!events.length) return null;
  return (
    <div id={id} className="grid scroll-mt-24 grid-cols-[52px_1fr] gap-3 border-b border-[#eef1f4] py-2.5 last:border-0 sm:grid-cols-[64px_1fr]">
      <div className="text-[12px] leading-tight text-[#556b82]">{top}<b className="block text-[20px] font-semibold text-[#1d2d3e]">{big}</b>{bottom}</div>
      <div>
        {events.map((e) => (
          <div key={e.id} className="grid grid-cols-[1fr_auto] items-center gap-x-3 py-[3px] text-[12.5px] sm:grid-cols-[1fr_auto_auto]">
            <div className="min-w-0"><p className="truncate">{e.label}</p><p className="truncate text-[11.5px] text-[#556b82]">{e.detail}</p></div>
            <span className="hidden sm:inline"><Chip tone={e.chip[1]}>{e.chip[0]}</Chip></span>
            <b className={`text-right ${e.amount > 0 ? "text-[#256f3a]" : "text-[#aa0808]"}`}>{e.amount > 0 ? "+" : "−"}{brl2.format(Math.abs(e.amount))}</b>
          </div>
        ))}
        {balance !== undefined && <p className="mt-0.5 text-right text-[11.5px] text-[#556b82]">saldo no fim do dia <b className={low ? "text-[#aa0808]" : "text-[#1d2d3e]"}>{brl.format(balance)}</b></p>}
      </div>
    </div>
  );
}

function Chip({ tone, children }: { tone: ChipTone; children: React.ReactNode }) {
  const cls = tone === "amber" ? "bg-[#fff3e6] text-[#b04f00]" : tone === "red" ? "bg-[#fbe9e9] text-[#aa0808]" : "bg-[#eef1f4] text-[#556b82]";
  return <span className={`inline-block rounded-full px-2 py-px text-[11px] font-semibold ${cls}`}>{children}</span>;
}

function download(name: string, rows: string[][]) {
  const csv = "\ufeff" + rows.map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(";")).join("\n");
  const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  URL.revokeObjectURL(url);
}
const dec = (v: number) => v.toFixed(2).replace(".", ",");
function exportCsv(days: ForecastDay[]) {
  download("fluxo-de-caixa.csv", [["Dia", "Lançamento", "Valor", "Saldo no fim do dia"], ...days.flatMap((d) => (d.events.length ? d.events.map((e) => [d.date, e.title ?? e.label, dec(e.amount), dec(d.balance)]) : [[d.date, "", "", dec(d.balance)]]))]);
}
function exportMatrixCsv(m: ReturnType<typeof categoryMatrix>) {
  const head = ["Categoria", "Vencido", ...m.columns.map((c) => c.label), "Total"];
  const line = (sign: string, r: (typeof m.inflow)[number]) => [`${sign} ${r.group}`, dec(r.overdue), ...r.values.map(dec), dec(r.total)];
  download("fluxo-por-categoria.csv", [head, ...m.inflow.map((r) => line("Entra", r)), ...m.outflow.map((r) => line("Sai", r)), ["Saldo no fim", "", ...m.ends.map(dec), dec(m.ends.at(-1) ?? 0)]]);
}

/** Despesas fixas: corrigir valor e dia (ex.: aluguel vence dia 10), desligar ou cadastrar. */
function RecurringEditor({ items, onClose, onSaved }: { items: RecurringExpense[]; onClose: () => void; onSaved: (items: RecurringExpense[]) => void }) {
  const [rows, setRows] = React.useState(items.map((i) => ({ ...i, amountText: i.amount.toFixed(2).replace(".", ","), dayText: String(i.dayOfMonth) })));
  const [adding, setAdding] = React.useState({ label: "", category: "Aluguel", amountText: "", dayText: "10" });
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState("");
  const parse = (text: string) => Number(text.replace(/\./g, "").replace(",", "."));
  const save = async () => {
    setBusy(true);
    setError("");
    try {
      const saved: RecurringExpense[] = [];
      for (const row of rows) {
        const original = items.find((i) => i.id === row.id)!;
        const amount = parse(row.amountText);
        const day = Number(row.dayText);
        if (amount !== original.amount || day !== original.dayOfMonth || row.active !== original.active) {
          const updated = await request<RecurringExpense>(`${API}/recurring-expenses/${row.id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ amount, dayOfMonth: day, active: row.active }) });
          saved.push({ ...updated, amount: Number(updated.amount) });
        } else saved.push(original);
      }
      if (adding.label.trim()) {
        const created = await request<RecurringExpense>(`${API}/recurring-expenses`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ label: adding.label, category: adding.category, amount: parse(adding.amountText), dayOfMonth: Number(adding.dayText) }) });
        saved.push({ ...created, amount: Number(created.amount) });
      }
      onSaved(saved);
      onClose();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Não foi possível salvar.");
    } finally {
      setBusy(false);
    }
  };
  const input = "min-h-10 rounded-lg border border-stone-200 px-2 text-sm tabular-nums";
  if (typeof document === "undefined") return null;
  // Portal: a página fica numa camada abaixo da barra do celular.
  return createPortal(
    <div data-bbos-theme className="fixed inset-0 z-[90] grid place-items-end bg-stone-950/40 sm:place-items-center sm:p-4" role="dialog" aria-modal="true" aria-label="Despesas fixas previstas" onClick={onClose}>
      <div className="max-h-[92dvh] w-full max-w-2xl overflow-y-auto rounded-t-2xl bg-white p-5 shadow-xl sm:rounded-2xl" onClick={(e) => e.stopPropagation()} style={{ animation: "cf-rise .22s ease-out" }}>
        <style>{"@keyframes cf-rise{from{transform:translateY(12px);opacity:0}to{transform:none;opacity:1}}"}</style>
        <div className="flex items-start justify-between gap-3">
          <div><h2 className="text-lg font-bold">Despesas fixas previstas</h2><p className="text-sm text-[var(--bbos-text-secondary)]">Aprendidas pelo extrato. Corrija o valor e o dia do vencimento; o BBOS não troca o que você corrigiu.</p></div>
          <button type="button" onClick={onClose} aria-label="Fechar" className="grid size-10 place-items-center rounded-xl border"><X size={16} /></button>
        </div>
        {rows.length === 0 && <p className="mt-4 rounded-xl bg-stone-50 p-3 text-sm">Nenhuma ainda. Importe o extrato do Itaú ou cadastre abaixo.</p>}
        <ul className="mt-3 divide-y divide-stone-100">
          {rows.map((row, index) => (
            <li key={row.id} className={`grid grid-cols-[1fr_auto] items-center gap-2 py-2.5 transition-opacity sm:grid-cols-[1fr_120px_90px_auto] ${row.active ? "" : "opacity-50"}`}>
              <div className="min-w-0"><p className="truncate text-sm font-semibold">{row.label}</p><p className="text-xs text-[var(--bbos-text-secondary)]">{row.category}</p></div>
              <label className="col-span-2 flex items-center gap-1 text-xs sm:col-span-1">R$<input className={`${input} w-full`} inputMode="decimal" value={row.amountText} onChange={(e) => setRows(rows.map((r, i) => (i === index ? { ...r, amountText: e.target.value } : r)))} /></label>
              <label className="flex items-center gap-1 text-xs">dia<input className={`${input} w-14`} inputMode="numeric" value={row.dayText} onChange={(e) => setRows(rows.map((r, i) => (i === index ? { ...r, dayText: e.target.value } : r)))} /></label>
              <button type="button" onClick={() => setRows(rows.map((r, i) => (i === index ? { ...r, active: !r.active } : r)))} className={`min-h-10 rounded-lg border px-3 text-xs font-bold ${row.active ? "border-emerald-200 bg-emerald-50 text-emerald-800" : ""}`}>{row.active ? <><Check size={12} className="inline" /> prevista</> : "desligada"}</button>
            </li>
          ))}
        </ul>
        <div className="mt-3 rounded-xl bg-stone-50 p-3">
          <p className="flex items-center gap-1 text-xs font-bold text-[var(--bbos-text-secondary)]"><Plus size={12} /> Nova despesa fixa</p>
          <div className="mt-2 grid gap-2 sm:grid-cols-[1fr_150px_110px_70px]">
            <input className={input} placeholder="Ex.: Contador" value={adding.label} onChange={(e) => setAdding({ ...adding, label: e.target.value })} />
            <select className={input} value={adding.category} onChange={(e) => setAdding({ ...adding, category: e.target.value })}>{["Aluguel", "Água", "Energia elétrica", "Internet / telefonia", "Seguros", "Site / sistemas", "Contabilidade", "Funcionários / salários", "Encargos trabalhistas", "Outras despesas"].map((c) => <option key={c}>{c}</option>)}</select>
            <input className={input} placeholder="R$" inputMode="decimal" value={adding.amountText} onChange={(e) => setAdding({ ...adding, amountText: e.target.value })} />
            <input className={input} placeholder="dia" inputMode="numeric" value={adding.dayText} onChange={(e) => setAdding({ ...adding, dayText: e.target.value })} />
          </div>
        </div>
        {error && <p className="mt-3 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800">{error}</p>}
        <div className="mt-4 flex justify-end gap-2">
          <button type="button" onClick={onClose} className="min-h-11 rounded-xl border px-4 text-sm font-bold">Cancelar</button>
          <button type="button" data-bbos-write-action disabled={busy} onClick={save} className="min-h-11 rounded-xl bg-[var(--bbos-text-primary,#0E191D)] px-5 text-sm font-bold text-white disabled:opacity-50">{busy ? "Salvando…" : "Salvar"}</button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
