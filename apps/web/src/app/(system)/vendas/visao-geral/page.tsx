"use client";

import * as React from "react";
import Link from "next/link";
import { getApiBaseUrl } from "@/lib/api-url";
import { GROUP_SHORT, compact, type DayGroups } from "@/lib/central-clean";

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

function Card({ title, sub, kpi, note, children, foot }: { title: string; sub: string; kpi?: string; note?: React.ReactNode; children?: React.ReactNode; foot?: { label: string; href: string } }) {
  return (
    <div className="mb-3.5 break-inside-avoid overflow-hidden rounded-2xl border border-stone-200 bg-white">
      <div className="border-b border-stone-100 px-4 pb-2 pt-3"><b className="text-[14.5px]">{title}</b><p className="text-[12px] text-stone-500">{sub}</p></div>
      {kpi && <div className="flex items-baseline justify-between px-4 pt-2.5"><span className="text-[28px] font-extrabold tracking-tight">{kpi}</span><span className="text-right text-[11.5px] text-stone-500">{note}</span></div>}
      {children}
      {foot && <Link href={foot.href} className="block border-t border-stone-100 px-4 py-2.5 text-[12.5px] font-extrabold text-[#1f6b4f] hover:bg-stone-50">{foot.label} ›</Link>}
    </div>
  );
}

function Rows({ rows, max }: { rows: Array<{ key: string; label: React.ReactNode; value: string; bar: number; count?: number | string; href?: string; onClick?: () => void }>; max: number }) {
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

function Bars({ values, labels, highlight, goal }: { values: number[]; labels: string[]; highlight: number; goal?: number | null }) {
  const W = 260, H = 112, max = Math.max(...values, goal ?? 0, 1) * 1.15, bw = W / values.length;
  const y = (v: number) => H - 16 - (v / max) * (H - 30);
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="block h-auto w-full" role="img" aria-label="Mini gráfico">
      <line x1="0" x2={W} y1={H - 16} y2={H - 16} stroke="#d7dcda" />
      {values.map((v, i) => (
        <g key={i}>
          <rect x={i * bw + bw * 0.22} y={y(v)} width={bw * 0.56} height={Math.max(1, H - 16 - y(v))} rx="3" fill={i === highlight ? "#1f6b4f" : "#b9cbc2"} />
          {labels[i] && <text x={i * bw + bw / 2} y={H - 3} textAnchor="middle" fontSize="10" fill="#8a908d">{labels[i]}</text>}
          {v > 0 && (values.length <= 6 || v === Math.max(...values)) && <text x={i * bw + bw / 2} y={y(v) - 4} textAnchor="middle" fontSize="10" fontWeight="700" fill="#3d4441">{v >= 1000 ? `${(v / 1000).toLocaleString("pt-BR", { maximumFractionDigits: 1 })}k` : Math.round(v)}</text>}
        </g>
      ))}
      {goal ? <line x1="0" x2={W} y1={y(goal)} y2={y(goal)} stroke="#d9a91a" strokeDasharray="3 2" strokeWidth="1.6" /> : null}
    </svg>
  );
}

function Donut({ parts }: { parts: Array<[string, number, string]> }) {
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
      <div className="sticky top-0 z-10 rounded-2xl border border-stone-200 bg-white/95 px-4 pb-3 pt-3 backdrop-blur">
        <p className="text-[12.5px] text-stone-500"><Link href="/home" className="font-bold text-[#1f6b4f]">Central</Link> › Vendas · visão geral</p>
        <h1 className="mt-0.5 text-[24px] font-bold tracking-tight">Vendas · visão geral</h1>
        <div className="mt-2.5 flex flex-wrap items-end gap-2.5">
          <label className="flex flex-col gap-0.5 text-[11.5px] font-bold text-stone-500">Período<span className="rounded-lg border border-stone-300 bg-stone-50 px-2.5 py-1.5 text-[13.5px] font-semibold text-stone-800">{monthName.charAt(0).toUpperCase() + monthName.slice(1)}</span></label>
          <label className="flex flex-col gap-0.5 text-[11.5px] font-bold text-stone-500">Grupo de venda
            <select value={group} onChange={(e) => setGroup(e.target.value)} className="rounded-lg border border-stone-300 bg-white px-2.5 py-1.5 text-[13.5px] text-stone-800">
              <option>Todos</option>{groups.map((g) => <option key={g.name} value={g.name}>{short(g.name)}</option>)}
            </select>
          </label>
          {group !== "Todos" && <button type="button" onClick={() => setGroup("Todos")} className="rounded-lg px-2 py-1.5 text-[13px] font-bold text-stone-500">limpar filtro</button>}
        </div>
      </div>

      <div className="mt-3.5 [column-gap:14px] [columns:1] sm:[columns:2] xl:[columns:4]">
        <Card title="Pedidos recebidos" sub="por mês · R$" kpi={compact(selected ? selected.revenue : data.month.total)} note={data.goal?.salesTarget && !selected ? <>meta {brl.format(data.goal.salesTarget)}<br />{Math.round((data.month.total / data.goal.salesTarget) * 100)}%</> : <>meta<br />{selected ? short(selected.name) : "a definir"}</>} foot={{ label: `Ver os pedidos de ${monthName.split(" ")[0]}`, href: "/pedidos" }}>
          <div className="px-4 pb-3 pt-1"><Bars values={data.months.map((m) => (selected ? m.groups.find((g) => g.name === selected.name)?.revenue ?? 0 : m.total))} labels={data.months.map((m) => MONTH[Number(m.key.slice(5, 7)) - 1]!)} highlight={data.months.length - 1} goal={selected ? null : data.goal?.salesTarget} /></div>
        </Card>
        <Card title="Por grupo de venda" sub="valor e nº de pedidos · toque para filtrar">
          <Rows max={groups[0]?.revenue ?? 1} rows={groups.map((g) => ({ key: g.name, label: <span className={group === g.name ? "font-extrabold text-[#1f6b4f]" : ""}>{short(g.name)}</span>, value: brl.format(g.revenue), bar: g.revenue, count: g.orders, onClick: () => setGroup(group === g.name ? "Todos" : g.name) }))} />
        </Card>
        <Card title="Pedidos em aberto" sub="por situação" foot={{ label: "Abrir pedidos", href: "/pedidos" }}>
          {byStatus.length ? <>
            <Donut parts={byStatus.map(([s, v]) => [STATUS[s]?.label ?? s, v.n, STATUS[s]?.color ?? "#9aa09d"])} />
            <Rows max={Math.max(...byStatus.map(([, v]) => v.total))} rows={byStatus.map(([s, v]) => ({ key: s, label: STATUS[s]?.label ?? s, value: brl.format(v.total), bar: v.total, count: v.n, href: STATUS[s]?.href ?? "/pedidos" }))} />
          </> : <p className="px-4 py-6 text-center text-[13px] text-stone-500">Nenhum pedido em aberto.</p>}
        </Card>
        <Card title="Maiores clientes" sub={`${group === "Todos" ? "todos os grupos" : short(group)} · ${monthName.split(" ")[0]}`} foot={{ label: "Abrir clientes", href: "/clientes" }}>
          {customers.length ? <Rows max={customers[0]!.revenue} rows={customers.slice(0, 8).map((c) => ({ key: c.id, label: c.name, value: brl.format(c.revenue), bar: c.revenue, count: c.orders, href: `/clientes?busca=${encodeURIComponent(c.name)}` }))} /> : <p className="px-4 py-6 text-center text-[13px] text-stone-500">{group === "Mercado Livre" ? "Pedidos do Mercado Livre não têm cadastro de cliente." : "Nenhum cliente neste grupo no mês."}</p>}
        </Card>
        <Card title="Ticket médio" sub="por grupo · mês" kpi={brl.format(ticket)} note={<>geral<br />{data.month.orders} pedidos</>}>
          <Rows max={Math.max(...groups.map((g) => (g.orders ? g.revenue / g.orders : 0)))} rows={groups.filter((g) => g.orders).map((g) => ({ key: g.name, label: short(g.name), value: brl.format(g.revenue / g.orders), bar: g.revenue / g.orders, onClick: () => setGroup(g.name) }))} />
        </Card>
        <Card title="A receber das vendas" sub="por semana de vencimento" kpi={brl.format(receivableTotal)} note={overdue > 0 ? <span className="font-bold text-red-700">{brl.format(overdue)} vencidos</span> : <>nada vencido</>} foot={{ label: "Abrir contas a receber", href: "/financeiro/receber" }}>
          <Rows max={Math.max(...data.receivables.map((r) => r.amount), 1)} rows={data.receivables.map((r) => ({ key: r.week, label: `semana de ${ddmm(r.week)}${r.overdue ? " · vencido" : ""}`, value: brl.format(r.amount), bar: r.amount, count: r.count, href: "/financeiro/receber" }))} />
        </Card>
        <Card title="Mercado Livre" sub="por dia · últimos 14 dias" kpi={String(mlMonth?.orders ?? 0)} note={<>pedidos<br />no mês</>} foot={{ label: "Ver pedidos do Mercado Livre", href: "/vendas/marketplace" }}>
          <div className="px-4 pb-3 pt-1"><Bars values={ml.map((x) => x.v)} labels={ml.map((x, i) => (i % 3 === 0 ? x.d.slice(8, 10) : ""))} highlight={13} /></div>
        </Card>
        <Card title="Margem de contribuição" sub="estimada · mês" kpi={data.margin?.marginPercent == null ? "—" : `${Math.round(data.margin.marginPercent)}%`} note={data.margin?.marginPercent == null ? <>falta custo<br />nos lotes</> : <>{data.margin.coveragePercent}% das vendas<br />com custo</>} foot={{ label: "Abrir análises", href: "/bi" }} />
      </div>
    </div>
  );
}
