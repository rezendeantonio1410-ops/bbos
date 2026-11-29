"use client";

import * as React from "react";
import Link from "next/link";
import { getApiBaseUrl } from "@/lib/api-url";
import { GROUP_SHORT, compact, type DayGroups } from "@/lib/central-clean";
import { MiniBars, MiniDonut, OverviewCard, OverviewGrid, OverviewHeader, OverviewRows } from "@/components/overview-kit";

type Overview = {
  since: string;
  days: DayGroups[];
  month: { key: string; total: number; orders: number; previousTotal: number; groups: Array<{ name: string; revenue: number; orders: number }> };
  months: Array<{ key: string; total: number; groups: Array<{ name: string; revenue: number; orders: number }> }>;
  margin: { marginPercent: number | null; coveragePercent: number } | null;
  goal: { salesTarget: number | null } | null;
  customers: Array<{ id: string; name: string; group: string; orders: number; revenue: number }>;
  openOrders: Array<{ id: string; number: string; customer: string; status: string; expected: string | null; total: number }>;
  receivables: Array<{ week: string; amount: number; count: number; overdue: boolean }>;
};

const brl = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 0 });
const MONTH = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
const STATUS: Record<string, { label: string; color: string; href: string }> = {
  READY_TO_SHIP: { label: "pronto para NF-e", color: "#d9a91a", href: "/pedidos?filtro=emitir-nf" },
  IN_PRODUCTION: { label: "em produção", color: "#3b6fb6", href: "/pedidos" },
  PICKING: { label: "em separação", color: "#7a5bd0", href: "/pedidos" },
  RESERVED: { label: "reservado", color: "#9aa09d", href: "/pedidos" },
  CONFIRMED: { label: "confirmado", color: "#c9cecb", href: "/pedidos" },
};
const ddmm = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;
const short = (name: string) => (GROUP_SHORT[name] ?? name).replace(" (parceira B2B)", "");

/** Vendas · visão geral: o mês da Bispo em cartões com mini gráficos; cada linha leva ao detalhe. */
export default function SalesOverviewPage() {
  const [data, setData] = React.useState<Overview | null>(null);
  const [error, setError] = React.useState("");
  const [group, setGroup] = React.useState("Todos");
  React.useEffect(() => {
    const initial = new URLSearchParams(window.location.search).get("grupo");
    if (initial) setGroup(initial);
    void fetch(`${getApiBaseUrl()}/command-center/sales-overview`, { credentials: "include", cache: "no-store" })
      .then(async (r) => {
        if (r.status === 403) throw new Error("A visão geral de vendas é só para a diretoria.");
        if (!r.ok) throw new Error("Não foi possível carregar a visão geral agora.");
        setData((await r.json()) as Overview);
      })
      .catch((e: Error) => setError(e.message));
  }, []);

  if (error) return <div className="p-6"><p className="rounded-2xl bg-red-50 p-4 text-red-800">{error}</p></div>;
  if (!data) return <div className="p-6 text-stone-500">Carregando a visão geral de vendas…</div>;

  const monthName = new Date(`${data.month.key}-15T12:00:00Z`).toLocaleDateString("pt-BR", { month: "long", year: "numeric" });
  const groups = [...data.month.groups].sort((a, b) => b.revenue - a.revenue);
  const customers = data.customers.filter((c) => group === "Todos" || c.group === group);
  const selected = group === "Todos" ? null : groups.find((g) => g.name === group);
  const ticket = data.month.orders ? data.month.total / data.month.orders : 0;
  const byStatus = Object.entries(data.openOrders.reduce<Record<string, { n: number; total: number }>>((acc, o) => {
    (acc[o.status] ??= { n: 0, total: 0 }).n++;
    acc[o.status]!.total += o.total;
    return acc;
  }, {}));
  const today = new Date(Date.now() - 3 * 3_600_000).toISOString().slice(0, 10);
  const ml = Array.from({ length: 14 }, (_, k) => {
    const d = new Date(Date.parse(`${today}T12:00:00Z`) - (13 - k) * 86_400_000).toISOString().slice(0, 10);
    return { d, v: data.days.find((x) => x.day === d)?.groups["Mercado Livre"] ?? 0 };
  });
  const mlMonth = data.month.groups.find((g) => g.name === "Mercado Livre");
  const receivableTotal = data.receivables.reduce((s, r) => s + r.amount, 0);
  const overdue = data.receivables.filter((r) => r.overdue).reduce((s, r) => s + r.amount, 0);

  return (
    <div className="-mx-1 pb-10 text-stone-900">
      <OverviewHeader trail={[{ label: "Central", href: "/home" }, { label: "Vendas · visão geral" }]} title="Vendas · visão geral">
          <label className="flex flex-col gap-0.5 text-[11.5px] font-bold text-stone-500">Período<span className="rounded-lg border border-stone-300 bg-stone-50 px-2.5 py-1.5 text-[13.5px] font-semibold text-stone-800">{monthName.charAt(0).toUpperCase() + monthName.slice(1)}</span></label>
          <label className="flex flex-col gap-0.5 text-[11.5px] font-bold text-stone-500">Grupo de venda
            <select value={group} onChange={(e) => setGroup(e.target.value)} className="rounded-lg border border-stone-300 bg-white px-2.5 py-1.5 text-[13.5px] text-stone-800">
              <option>Todos</option>{groups.map((g) => <option key={g.name} value={g.name}>{short(g.name)}</option>)}
            </select>
          </label>
          {group !== "Todos" && <button type="button" onClick={() => setGroup("Todos")} className="rounded-lg px-2 py-1.5 text-[13px] font-bold text-stone-500">limpar filtro</button>}
          <Link href="/vendas/online" className="mb-0.5 rounded-lg border border-stone-300 bg-white px-3 py-1.5 text-[13px] font-bold text-[#1f6b4f] hover:bg-stone-50">Todos os canais · Mercado Livre, loja, equipe →</Link>
      </OverviewHeader>

      <OverviewGrid>
        <OverviewCard title="Pedidos recebidos" sub="por mês · R$" kpi={compact(selected ? selected.revenue : data.month.total)} note={data.goal?.salesTarget && !selected ? <>meta {brl.format(data.goal.salesTarget)}<br />{Math.round((data.month.total / data.goal.salesTarget) * 100)}%</> : <>meta<br />{selected ? short(selected.name) : "a definir"}</>} foot={{ label: `Ver os pedidos de ${monthName.split(" ")[0]}`, href: "/pedidos" }}>
          <div className="px-4 pb-3 pt-1"><MiniBars values={data.months.map((m) => (selected ? m.groups.find((g) => g.name === selected.name)?.revenue ?? 0 : m.total))} labels={data.months.map((m) => MONTH[Number(m.key.slice(5, 7)) - 1]!)} highlight={data.months.length - 1} goal={selected ? null : data.goal?.salesTarget} /></div>
        </OverviewCard>
        <OverviewCard title="Por grupo de venda" sub="valor e nº de pedidos · toque para filtrar">
          <OverviewRows max={groups[0]?.revenue ?? 1} rows={groups.map((g) => ({ key: g.name, label: <span className={group === g.name ? "font-extrabold text-[#1f6b4f]" : ""}>{short(g.name)}</span>, value: brl.format(g.revenue), bar: g.revenue, count: g.orders, onClick: () => setGroup(group === g.name ? "Todos" : g.name) }))} />
        </OverviewCard>
        <OverviewCard title="Pedidos em aberto" sub="por situação" action={(() => { const r = byStatus.find(([st]) => st === "READY_TO_SHIP"); return r ? { label: `Emitir ${r[1].n} NF-e`, href: "/pedidos?filtro=emitir-nf", why: "Emitir libera a expedição e o e-mail com PDF e XML.", tone: "attention" as const } : null; })()} foot={{ label: "Abrir pedidos", href: "/pedidos" }}>
          {byStatus.length ? <>
            <MiniDonut parts={byStatus.map(([s, v]) => [STATUS[s]?.label ?? s, v.n, STATUS[s]?.color ?? "#9aa09d"])} />
            <OverviewRows max={Math.max(...byStatus.map(([, v]) => v.total))} rows={byStatus.map(([s, v]) => ({ key: s, label: STATUS[s]?.label ?? s, value: brl.format(v.total), bar: v.total, count: v.n, href: STATUS[s]?.href ?? "/pedidos" }))} />
          </> : <p className="px-4 py-6 text-center text-[13px] text-stone-500">Nenhum pedido em aberto.</p>}
        </OverviewCard>
        <OverviewCard title="Maiores clientes" sub={`${group === "Todos" ? "todos os grupos" : short(group)} · ${monthName.split(" ")[0]}`} foot={{ label: "Abrir clientes", href: "/clientes" }}>
          {customers.length ? <OverviewRows max={customers[0]!.revenue} rows={customers.slice(0, 8).map((c) => ({ key: c.id, label: c.name, value: brl.format(c.revenue), bar: c.revenue, count: c.orders, href: `/clientes/${encodeURIComponent(c.id)}` }))} /> : <p className="px-4 py-6 text-center text-[13px] text-stone-500">{group === "Mercado Livre" ? "Pedidos do Mercado Livre não têm cadastro de cliente." : "Nenhum cliente neste grupo no mês."}</p>}
        </OverviewCard>
        <OverviewCard title="Ticket médio" sub="por grupo · mês" kpi={brl.format(ticket)} note={<>geral<br />{data.month.orders} pedidos</>}>
          <OverviewRows max={Math.max(...groups.map((g) => (g.orders ? g.revenue / g.orders : 0)))} rows={groups.filter((g) => g.orders).map((g) => ({ key: g.name, label: short(g.name), value: brl.format(g.revenue / g.orders), bar: g.revenue / g.orders, onClick: () => setGroup(g.name) }))} />
        </OverviewCard>
        <OverviewCard title="A receber das vendas" sub="por semana de vencimento" kpi={brl.format(receivableTotal)} note={overdue > 0 ? <span className="font-bold text-red-700">{brl.format(overdue)} vencidos</span> : <>nada vencido</>} action={overdue > 0 ? { label: "Cobrar com Pix ou boleto", href: "/financeiro/receber", why: `Desafio: ${brl.format(overdue)} vencidos. Cobrar hoje protege o caixa.`, tone: "urgent" } : null} foot={{ label: "Abrir contas a receber", href: "/financeiro/receber" }}>
          <OverviewRows max={Math.max(...data.receivables.map((r) => r.amount), 1)} rows={data.receivables.map((r) => ({ key: r.week, label: `semana de ${ddmm(r.week)}${r.overdue ? " · vencido" : ""}`, value: brl.format(r.amount), bar: r.amount, count: r.count, href: "/financeiro/receber" }))} />
        </OverviewCard>
        <OverviewCard title="Mercado Livre" sub="por dia · últimos 14 dias" kpi={String(mlMonth?.orders ?? 0)} note={<>pedidos<br />no mês</>} foot={{ label: "Ver pedidos do Mercado Livre", href: "/vendas/marketplace" }}>
          <div className="px-4 pb-3 pt-1"><MiniBars values={ml.map((x) => x.v)} labels={ml.map((x, i) => (i % 3 === 0 ? x.d.slice(8, 10) : ""))} highlight={13} /></div>
        </OverviewCard>
        <OverviewCard title="Margem de contribuição" sub="estimada · mês" kpi={data.margin?.marginPercent == null ? "—" : `${Math.round(data.margin.marginPercent)}%`} note={data.margin?.marginPercent == null ? <>falta custo<br />nos lotes</> : <>{data.margin.coveragePercent}% das vendas<br />com custo</>} foot={{ label: "Abrir análises", href: "/bi" }} />
      </OverviewGrid>
    </div>
  );
}
