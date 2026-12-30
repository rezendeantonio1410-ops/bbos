"use client";

import * as React from "react";
import Link from "next/link";
import { getApiBaseUrl } from "@/lib/api-url";
import { downloadCsv } from "@/components/analytics-ui";

type Period = "week" | "month" | "quarter" | "year";
type Row = {
  key: string; name: string; kind: "seller" | "distributor" | "direct" | "marketplace" | "web"; portfolioSize: number | null;
  revenue: number; previousRevenue: number; orders: number; customers: number; kg: number; ticket: number;
  goal: number | null; goalPercent: number | null; forecast: number | null; change: number | null;
};
type CustomerLine = { customerId: string; name: string; city: string | null; orders: number; revenue: number; lastOrder: string };
type Attention = { customerId: string; name: string; ownerKey: string; reason: "stale" | "slowing" | "single"; detail: string; action: string };
type Report = {
  period: Period;
  range: { from: string; to: string; label: string; days: number; elapsed: number; months: string[] };
  previous: { from: string; to: string; label: string };
  totals: Omit<Row, "key" | "name" | "kind" | "portfolioSize"> & { expectedPercent: number; newCustomers: number; staleCustomers: number };
  rows: Row[];
  customers: Record<string, CustomerLine[]>;
  attention: Attention[];
  goalMonth: string | null;
};

const brl0 = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 0 });
const mil = (n: number) => (Math.abs(n) >= 10000 ? `R$ ${(n / 1000).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} mil` : brl0.format(n));
const ddmm = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;
const KIND: Record<Row["kind"], string> = { seller: "vendedor", distributor: "distribuidor", direct: "José e Suzi · sem vendedor", marketplace: "canal online", web: "bispocoffees.com.br" };
const PERIODS: Array<[Period, string]> = [["week", "Semana"], ["month", "Mês"], ["quarter", "Trimestre"], ["year", "Ano"]];
const todaySp = () => new Date(Date.now() - 3 * 3_600_000).toISOString().slice(0, 10);
const card = "rounded-[10px] border border-[#d9e1e8] bg-white";

function Change({ value }: { value: number | null }) {
  if (value === null) return <span className="text-[#556b82]">—</span>;
  const text = value >= 100 ? `${(value / 100 + 1).toLocaleString("pt-BR", { maximumFractionDigits: 1 })}×` : `${value > 0 ? "+" : ""}${value.toLocaleString("pt-BR", { maximumFractionDigits: 0 })}%`;
  return <span className={`font-semibold ${value >= 0 ? "text-[#256f3a]" : "text-[#aa0808]"}`}>{text}</span>;
}

function Progress({ percent, expected }: { percent: number; expected: number }) {
  const behind = percent < expected * 0.9;
  return (
    <span className="inline-flex items-center gap-2">
      <span className="relative inline-block h-2 w-32 rounded bg-[#eef2f5] align-middle print:w-20">
        <i className="absolute inset-y-0 left-0 rounded" style={{ width: `${Math.min(100, percent)}%`, background: percent >= 100 ? "#256f3a" : behind ? "#e76500" : "#0a6ed1" }} />
        <u className="absolute -top-[3px] -bottom-[3px] w-0.5 bg-[#1d2d3e]" style={{ left: `${Math.min(100, expected)}%` }} />
      </span>
      <span className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${percent >= 100 ? "bg-[#e9f4ec] text-[#256f3a]" : behind ? "bg-[#fdeaea] text-[#aa0808]" : "bg-[#e8f1fb] text-[#0a6ed1]"}`}>
        {percent.toLocaleString("pt-BR", { maximumFractionDigits: 0 })}%
      </span>
    </span>
  );
}

export default function RelatorioVendasPage() {
  const [period, setPeriod] = React.useState<Period>("month");
  const [ref, setRef] = React.useState(todaySp());
  const [seller, setSeller] = React.useState("all");
  const [report, setReport] = React.useState<Report | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [selected, setSelected] = React.useState<string | null>(null);
  const [editing, setEditing] = React.useState<string | null>(null);
  const [goalInput, setGoalInput] = React.useState("");
  const [goalMessage, setGoalMessage] = React.useState("");

  const load = React.useCallback(async () => {
    setError(null);
    const response = await fetch(`${getApiBaseUrl()}/sales-report?period=${period}&ref=${ref}`, { credentials: "include", cache: "no-store" }).catch(() => null);
    if (!response?.ok) {
      setError(response?.status === 403 ? "Só a liderança vê o relatório de vendas." : "Não foi possível carregar o relatório agora.");
      return;
    }
    const data = (await response.json()) as Report;
    setReport(data);
    setSelected((current) => current ?? data.rows.find((r) => r.kind === "seller" && r.revenue > 0)?.key ?? data.rows[0]?.key ?? null);
  }, [period, ref]);
  React.useEffect(() => { void load(); }, [load]);

  const rows = (report?.rows ?? []).filter((r) => seller === "all" || r.key === seller);
  const expected = report?.totals.expectedPercent ?? 100;
  const chosen = report?.rows.find((r) => r.key === selected) ?? null;
  const clients = selected ? report?.customers[selected] ?? [] : [];
  const attention = (report?.attention ?? []).filter((a) => seller === "all" || a.ownerKey === seller);
  const ownerName = (key: string) => report?.rows.find((r) => r.key === key)?.name ?? "Vendas diretas";
  const companyGoal = report?.totals.goal ?? null;
  const oddGoal = report?.rows.find((r) => r.goal && companyGoal && r.goal >= companyGoal && r.kind === "seller");

  const saveGoal = async (row: Row) => {
    if (!report?.goalMonth) return;
    setGoalMessage("");
    const value = Number(goalInput.replace(/\./g, "").replace(",", "."));
    const current = await fetch(`${getApiBaseUrl()}/seller-portfolio/goals?month=${report.goalMonth}`, { credentials: "include", cache: "no-store" })
      .then((r) => (r.ok ? r.json() : []))
      .catch(() => []);
    const kgTarget = (current as Array<{ partnerId: string; kgTarget: number | null }>).find((g) => g.partnerId === row.key)?.kgTarget ?? null;
    const response = await fetch(`${getApiBaseUrl()}/seller-portfolio/goal`, {
      method: "PUT", credentials: "include", headers: { "content-type": "application/json" },
      body: JSON.stringify({ partnerId: row.key, month: report.goalMonth, salesTarget: goalInput.trim() ? value : null, kgTarget }),
    }).catch(() => null);
    if (!response?.ok) {
      setGoalMessage(((await response?.json().catch(() => ({}))) as { message?: string })?.message ?? "Não foi possível salvar a meta.");
      return;
    }
    setEditing(null);
    setGoalMessage(`Meta de ${row.name} salva.`);
    void load();
  };

  const exportCsv = () => {
    if (!report) return;
    downloadCsv(`relatorio-vendas-${report.range.from}-a-${report.range.to}.csv`, [
      ["Vendedor / canal", "Tipo", "Vendido", "Meta", "% da meta", "Previsão", "Pedidos", "Clientes", "Kg", "Ticket médio", `Vendido ${report.previous.label}`, "Variação %"],
      ...rows.map((r) => [r.name, KIND[r.kind], r.revenue, r.goal ?? "", r.goalPercent ?? "", r.forecast ?? "", r.orders, r.customers, r.kg, r.ticket, r.previousRevenue, r.change ?? ""]),
      ["Total", "", report.totals.revenue, report.totals.goal ?? "", report.totals.goalPercent ?? "", report.totals.forecast ?? "", report.totals.orders, report.totals.customers, report.totals.kg, report.totals.ticket, report.totals.previousRevenue, report.totals.change ?? ""],
      [],
      ["Clientes de", "Cliente", "Cidade", "Pedidos", "Vendido", "Último pedido"],
      ...Object.entries(report.customers).flatMap(([key, list]) => list.map((c) => [ownerName(key), c.name, c.city ?? "", c.orders, c.revenue, c.lastOrder])),
    ]);
  };

  const refInput = period === "month"
    ? <input type="month" value={ref.slice(0, 7)} onChange={(e) => e.target.value && setRef(`${e.target.value}-15`)} className="bg-transparent font-semibold outline-none" />
    : period === "year"
      ? <select value={ref.slice(0, 4)} onChange={(e) => setRef(`${e.target.value}-06-15`)} className="bg-transparent font-semibold outline-none">{[0, 1, 2].map((n) => { const y = Number(todaySp().slice(0, 4)) - n; return <option key={y} value={y}>{y}</option>; })}</select>
      : <input type="date" value={ref} onChange={(e) => e.target.value && setRef(e.target.value)} className="bg-transparent font-semibold outline-none" />;

  return (
    <div id="relatorio-vendas" className="mx-auto max-w-[1260px] pb-24 text-[#1d2d3e] tabular-nums print:max-w-none print:pb-0 print:text-[11px]">
      {/* No PDF sai só o relatório (sem menu, barra do topo e botões), em A4 deitado. */}
      <style>{`@media print{@page{size:A4 landscape;margin:10mm}body *{visibility:hidden!important}#relatorio-vendas,#relatorio-vendas *{visibility:visible!important}#relatorio-vendas{position:absolute;left:0;top:0;width:100%}}`}</style>
      <nav className="text-[13px] text-[#556b82] print:hidden">
        <Link href="/vendas" className="hover:underline">Análises</Link> › <b className="text-[#1d2d3e]">Relatório de vendas</b>
      </nav>
      <div className="mt-1 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-[24px] font-semibold print:text-[18px]">Relatório de vendas{report ? <span className="hidden print:inline"> · {report.range.label}</span> : null}</h1>
          <p className="text-[13px] text-[#556b82]">Quem vendeu, quanto, contra a meta, e quais clientes pedem atenção.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2 print:hidden">
          <div className="inline-flex rounded-[8px] border border-[#d9e1e8] bg-white p-[3px]" role="tablist" aria-label="Período">
            {PERIODS.map(([key, label]) => (
              <button key={key} type="button" role="tab" aria-selected={period === key} onClick={() => setPeriod(key)} className={`rounded-[6px] px-3 py-1.5 text-[13px] ${period === key ? "bg-[#1d2d3e] font-semibold text-white" : "text-[#1d2d3e]"}`}>{label}</button>
            ))}
          </div>
          <button type="button" onClick={exportCsv} disabled={!report} className="min-h-10 rounded-[8px] border border-[#c5d0da] bg-white px-3.5 text-[13px] font-semibold disabled:opacity-50">⬇ Planilha</button>
          <button type="button" onClick={() => window.print()} disabled={!report} className="min-h-10 rounded-[8px] bg-[#0a6ed1] px-4 text-[13px] font-semibold text-white disabled:opacity-50">🖨 Gerar relatório em PDF</button>
        </div>
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-2.5 print:hidden">
        <label className="rounded-[8px] border border-[#c5d0da] bg-white px-3 py-2 text-[13px]"><small className="mr-1.5 text-[#556b82]">Período</small>{refInput}</label>
        <label className="rounded-[8px] border border-[#c5d0da] bg-white px-3 py-2 text-[13px]"><small className="mr-1.5 text-[#556b82]">Vendedor / canal</small>
          <select value={seller} onChange={(e) => { setSeller(e.target.value); if (e.target.value !== "all") setSelected(e.target.value); }} className="bg-transparent font-semibold outline-none">
            <option value="all">Todos</option>
            {(report?.rows ?? []).map((r) => <option key={r.key} value={r.key}>{r.name}</option>)}
          </select>
        </label>
        {report && <span className="text-[12.5px] text-[#556b82]">{report.range.label} · comparando com {report.previous.label}</span>}
      </div>

      {error && <p role="alert" className="mt-4 rounded-[8px] border border-[#f3c2c2] bg-[#fdeaea] px-3 py-2 text-[13px] text-[#aa0808]">{error}</p>}
      {!report && !error && <p className="mt-6 text-[13px] text-[#556b82]">Montando o relatório…</p>}

      {report && (
        <>
          <div className={`${card} mt-4 grid grid-cols-2 sm:grid-cols-5`}>
            {[
              ["Vendido", mil(report.totals.revenue), report.totals.goalPercent !== null ? `${report.totals.goalPercent.toLocaleString("pt-BR", { maximumFractionDigits: 0 })}% da meta de ${mil(report.totals.goal ?? 0)}` : "sem meta da empresa", report.totals.goalPercent !== null && report.totals.goalPercent >= expected ? "text-[#256f3a]" : ""],
              ["Pedidos", String(report.totals.orders), `ticket médio ${brl0.format(report.totals.ticket)}`, ""],
              ["Clientes que compraram", String(report.totals.customers), `${report.totals.newCustomers} novo(s) no período`, ""],
              [`Vs. ${report.previous.label}`, report.totals.change === null ? "—" : `${report.totals.change > 0 ? "+" : ""}${report.totals.change.toLocaleString("pt-BR", { maximumFractionDigits: 0 })}%`, `${mil(report.totals.previousRevenue)} antes`, report.totals.change !== null && report.totals.change < 0 ? "text-[#aa0808]" : "text-[#256f3a]"],
              ["Clientes parados", String(report.totals.staleCustomers), "sem comprar há 45 a 180 dias", report.totals.staleCustomers ? "text-[#e76500]" : ""],
            ].map(([label, value, note, tone]) => (
              <div key={label} className="border-[#eef2f5] px-4 py-3 [&:not(:last-child)]:border-r">
                <small className="text-[12px] text-[#556b82]">{label}</small>
                <b className={`block text-[24px] print:text-[16px] ${label === "Vendido" ? "" : tone}`}>{value}</b>
                <i className={`text-[12px] not-italic ${label === "Vendido" ? tone || "text-[#556b82]" : "text-[#556b82]"}`}>{note}</i>
              </div>
            ))}
          </div>

          <section className={`${card} mt-4 overflow-x-auto print:overflow-visible`}>
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#d9e1e8] px-4 py-3">
              <h2 className="text-[15px] font-semibold">Por vendedor e canal</h2>
              <span className="text-[12px] text-[#556b82] print:hidden">clique numa linha para ver os clientes</span>
            </div>
            <table className="w-full min-w-[900px] text-[13px] print:min-w-0">
              <thead>
                <tr className="border-b border-[#d9e1e8] text-right text-[11px] uppercase tracking-[.06em] text-[#556b82]">
                  <th className="px-4 py-2 text-left font-semibold">Vendedor / canal</th><th className="px-3 font-semibold">Vendido</th><th className="px-3 font-semibold">Meta</th>
                  <th className="px-3 text-left font-semibold">Progresso</th><th className="px-3 font-semibold">Previsão</th><th className="px-3 font-semibold">Pedidos</th>
                  <th className="px-3 font-semibold">Clientes</th><th className="px-3 font-semibold">Kg</th><th className="px-3 font-semibold">Ticket</th><th className="px-4 font-semibold">Vs. antes</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => {
                  const canGoal = (r.kind === "seller" || r.kind === "distributor") && Boolean(report.goalMonth);
                  return (
                    <tr key={r.key} onClick={() => setSelected(r.key)} className={`cursor-pointer border-b border-[#eef2f5] text-right ${selected === r.key ? "bg-[#f0f6fc]" : "hover:bg-[#f7f9fb]"}`}>
                      <td className="px-4 py-2.5 text-left"><b className="block">{r.name}</b><small className="text-[#556b82]">{KIND[r.kind]}{r.portfolioSize ? ` · carteira de ${r.portfolioSize}` : ""}</small></td>
                      <td className="px-3 font-bold">{brl0.format(r.revenue)}</td>
                      <td className="px-3" onClick={(e) => e.stopPropagation()}>
                        {editing === r.key ? (
                          <form onSubmit={(e) => { e.preventDefault(); void saveGoal(r); }} className="inline-flex items-center gap-1">
                            <input autoFocus inputMode="decimal" value={goalInput} onChange={(e) => setGoalInput(e.target.value)} placeholder="R$" className="w-24 rounded border border-[#c5d0da] px-1.5 py-1 text-right" />
                            <button className="rounded bg-[#0a6ed1] px-2 py-1 text-[12px] font-semibold text-white">Salvar</button>
                            <button type="button" onClick={() => setEditing(null)} className="px-1 text-[12px] text-[#556b82]">×</button>
                          </form>
                        ) : r.goal ? (
                          <span>{brl0.format(r.goal)}{canGoal && <button type="button" onClick={() => { setEditing(r.key); setGoalInput(String(r.goal ?? "")); }} className="ml-1.5 text-[12px] text-[#0a6ed1] print:hidden">alterar</button>}</span>
                        ) : canGoal ? (
                          <button type="button" onClick={() => { setEditing(r.key); setGoalInput(""); }} className="text-[12px] font-semibold text-[#0a6ed1] print:hidden">definir</button>
                        ) : <span className="text-[#556b82]">—</span>}
                      </td>
                      <td className="px-3 text-left">{r.goalPercent !== null ? <Progress percent={r.goalPercent} expected={expected} /> : <span className="rounded-full bg-[#eef2f5] px-2 py-0.5 text-[11px] font-bold text-[#556b82]">sem meta</span>}</td>
                      <td className="px-3">{r.forecast !== null && r.revenue > 0 ? mil(r.forecast) : "—"}</td>
                      <td className="px-3">{r.orders}</td><td className="px-3">{r.customers}</td>
                      <td className="px-3">{r.kg ? r.kg.toLocaleString("pt-BR", { maximumFractionDigits: 1 }) : "—"}</td>
                      <td className="px-3">{r.orders ? brl0.format(r.ticket) : "—"}</td>
                      <td className="px-4"><Change value={r.change} /></td>
                    </tr>
                  );
                })}
                {seller === "all" && (
                  <tr className="bg-[#f7f9fb] text-right font-bold">
                    <td className="px-4 py-2.5 text-left">Total</td><td className="px-3">{brl0.format(report.totals.revenue)}</td><td className="px-3">{report.totals.goal ? brl0.format(report.totals.goal) : "—"}</td>
                    <td className="px-3 text-left">{report.totals.goalPercent !== null ? <Progress percent={report.totals.goalPercent} expected={expected} /> : null}</td>
                    <td className="px-3">{report.totals.forecast !== null ? mil(report.totals.forecast) : "—"}</td><td className="px-3">{report.totals.orders}</td><td className="px-3">{report.totals.customers}</td>
                    <td className="px-3">{report.totals.kg.toLocaleString("pt-BR", { maximumFractionDigits: 1 })}</td><td className="px-3">{brl0.format(report.totals.ticket)}</td><td className="px-4"><Change value={report.totals.change} /></td>
                  </tr>
                )}
              </tbody>
            </table>
            <p className="px-4 py-2 text-[11.5px] text-[#556b82]">
              {report.range.elapsed < report.range.days ? `A barra vertical marca onde deveria estar hoje (dia ${report.range.elapsed} de ${report.range.days} = ${expected.toLocaleString("pt-BR", { maximumFractionDigits: 0 })}% do período). ` : ""}
              Venda do vendedor = pedido criado por ele ou de cliente da carteira dele. Loja online = pedidos WEB do site.
              {goalMessage && <b className="ml-2 text-[#256f3a]">{goalMessage}</b>}
            </p>
            {oddGoal && (
              <p className="mx-4 mb-3 rounded-[8px] border border-[#f6d3b0] bg-[#fff6ec] px-3 py-2 text-[12.5px]">
                ⚠ <b>A meta de {oddGoal.name} ({brl0.format(oddGoal.goal ?? 0)}) é igual ou maior que a meta da empresa inteira.</b> Se foi engano, toque em “alterar” na linha dele.
              </p>
            )}
          </section>

          <div className="mt-4 grid gap-4 lg:grid-cols-[1.25fr_1fr] print:grid-cols-1">
            <section className={card}>
              <div className="flex items-center justify-between border-b border-[#d9e1e8] px-4 py-3">
                <h2 className="text-[15px] font-semibold">{chosen ? `${chosen.name} · clientes no período` : "Clientes no período"}</h2>
                <span className="text-[12px] text-[#556b82]">{clients.length} cliente(s)</span>
              </div>
              {clients.length ? (
                <table className="w-full text-[13px]">
                  <thead><tr className="border-b border-[#d9e1e8] text-right text-[11px] uppercase tracking-[.06em] text-[#556b82]"><th className="px-4 py-2 text-left font-semibold">Cliente</th><th className="px-3 font-semibold">Cidade</th><th className="px-3 font-semibold">Pedidos</th><th className="px-3 font-semibold">Vendido</th><th className="px-4 font-semibold">Último</th></tr></thead>
                  <tbody>
                    {clients.slice(0, 15).map((c) => (
                      <tr key={c.customerId} className="border-b border-[#eef2f5] text-right last:border-0">
                        <td className="px-4 py-2 text-left"><Link href={`/clientes?cliente=${c.customerId}`} className="hover:underline">{c.name}</Link></td>
                        <td className="px-3">{c.city ?? "—"}</td><td className="px-3">{c.orders}</td><td className="px-3">{brl0.format(c.revenue)}</td><td className="px-4">{ddmm(c.lastOrder)}</td>
                      </tr>
                    ))}
                    {clients.length > 15 && (
                      <tr className="text-right text-[#556b82]"><td className="px-4 py-2 text-left">+ {clients.length - 15} clientes</td><td /><td className="px-3">{clients.slice(15).reduce((s, c) => s + c.orders, 0)}</td><td className="px-3">{brl0.format(clients.slice(15).reduce((s, c) => s + c.revenue, 0))}</td><td /></tr>
                    )}
                  </tbody>
                </table>
              ) : <p className="px-4 py-6 text-[13px] text-[#556b82]">{chosen?.kind === "marketplace" ? "No Mercado Livre os compradores não ficam no cadastro de clientes." : "Nenhuma venda no período."}</p>}
            </section>

            <section className={card}>
              <div className="flex items-center justify-between border-b border-[#d9e1e8] px-4 py-3">
                <h2 className="text-[15px] font-semibold">Pedem atenção</h2>
                <span className="text-[12px] text-[#556b82]">com a solução sugerida</span>
              </div>
              {attention.length ? (
                <ul>
                  {attention.map((a) => (
                    <li key={a.customerId} className="flex items-center justify-between gap-3 border-b border-[#eef2f5] px-4 py-2.5 text-[13px] last:border-0">
                      <span className="min-w-0"><b className="block truncate">{a.name}</b><small className="text-[#556b82]">{ownerName(a.ownerKey)} · {a.detail}</small></span>
                      <Link href={`/clientes?cliente=${a.customerId}`} className="shrink-0 font-semibold text-[#0a6ed1] hover:underline">{a.action}</Link>
                    </li>
                  ))}
                </ul>
              ) : <p className="px-4 py-6 text-[13px] text-[#556b82]">Nenhum cliente parado ou com ritmo caindo. 👍</p>}
            </section>
          </div>
          <p className="mt-3 hidden text-[10px] text-[#556b82] print:block">Bispo Coffees · relatório gerado no BBOS em {new Date().toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" })}</p>
        </>
      )}
    </div>
  );
}
