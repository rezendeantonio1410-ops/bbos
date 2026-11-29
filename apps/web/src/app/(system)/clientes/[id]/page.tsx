"use client";

import * as React from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { getApiBaseUrl } from "@/lib/api-url";
import { MiniBars, OverviewRows } from "@/components/overview-kit";

type Health = {
  id: string; name: string; legalName?: string | null; tradeName?: string | null; taxId?: string | null; city?: string | null; state?: string | null;
  creditStatus?: string; creditLimit?: number | null; paymentTerms?: string | null; active?: boolean;
  financialHealth: { health: string; guidance: string; openReceivables: number; overdueAmount: number; overdueCount: number; maxDaysOverdue: number; availableCredit: number };
};
type Sale = { id: string; orderNumber: string; status: string; orderedAt: string; totalAmount: number | string; paymentStatus: string | null; dueDate: string | null; openAmount: number | string | null; paymentDate: string | null; items: Array<{ productName: string; quantity: number; totalAmount: number | string }> };
type Visit = { id: string; recordedByName: string | null; visitAt: string; outcome: string | null; facts: string | null; nextAction: string | null; nextActionAt: string | null };

const brl = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 0 });
const brl2 = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
const date = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString("pt-BR", { timeZone: "UTC" }) : "—");
const MONTH = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
const STATUS: Record<string, string> = { DRAFT: "rascunho", CONFIRMED: "confirmado", RESERVED: "reservado", IN_PRODUCTION: "em produção", PICKING: "em separação", READY_TO_SHIP: "pronto para NF-e", INVOICED: "faturado", SHIPPED: "enviado", DELIVERED: "entregue", CANCELLED: "cancelado" };
const HEALTH: Record<string, string> = { OK: "bg-[#e5f2eb] text-[#1f6b4f]", INFO: "bg-stone-100 text-stone-700", ATTENTION: "bg-amber-50 text-amber-800", BLOCKED: "bg-red-50 text-red-700" };
const SECTIONS = [["visao", "Visão"], ["pedidos", "Pedidos"], ["produtos", "Produtos"], ["financeiro", "Financeiro"], ["visitas", "Visitas"]] as const;

/** Ficha do cliente (padrão Object Page): cabeçalho com números, e seções com âncoras. */
export default function CustomerObjectPage() {
  const params = useParams<{ id: string }>();
  const id = String(params?.id ?? "");
  const [health, setHealth] = React.useState<Health | null>(null);
  const [sales, setSales] = React.useState<Sale[]>([]);
  const [visits, setVisits] = React.useState<Visit[]>([]);
  const [error, setError] = React.useState("");
  React.useEffect(() => {
    if (!id) return;
    const api = getApiBaseUrl();
    const get = (p: string) => fetch(`${api}/customers/${encodeURIComponent(id)}${p}`, { credentials: "include", cache: "no-store" });
    void get("/health").then(async (r) => {
      if (r.status === 404) throw new Error("Cliente não encontrado.");
      if (r.status === 403) throw new Error("Este cliente não está na sua carteira.");
      if (!r.ok) throw new Error("Não foi possível carregar o cliente.");
      setHealth((await r.json()) as Health);
    }).catch((e: Error) => setError(e.message));
    void get("/sales-history").then(async (r) => (r.ok ? setSales((await r.json()) as Sale[]) : null)).catch(() => null);
    void get("/visits").then(async (r) => (r.ok ? setVisits((await r.json()) as Visit[]) : null)).catch(() => null);
  }, [id]);

  if (error) return <div className="p-6"><p className="rounded-2xl bg-red-50 p-4 text-red-800">{error}</p><Link href="/clientes" className="mt-3 inline-block font-bold text-[#1f6b4f]">← Voltar aos clientes</Link></div>;
  if (!health) return <div className="p-6 text-stone-500">Carregando o cliente…</div>;

  const valid = sales.filter((s) => s.status !== "CANCELLED" && s.status !== "DRAFT");
  const yearStart = `${new Date().getFullYear()}-01-01`;
  const year = valid.filter((s) => s.orderedAt >= yearStart);
  const yearTotal = year.reduce((t, s) => t + Number(s.totalAmount), 0);
  const allTotal = valid.reduce((t, s) => t + Number(s.totalAmount), 0);
  const last = [...valid].sort((a, b) => b.orderedAt.localeCompare(a.orderedAt))[0];
  const daysSince = last ? Math.floor((Date.now() - Date.parse(last.orderedAt)) / 86_400_000) : null;
  const dates = valid.map((s) => Date.parse(s.orderedAt)).sort((a, b) => a - b);
  const gaps = dates.slice(1).map((d, i) => (d - dates[i]!) / 86_400_000).filter((g) => g > 0.5);
  const rhythm = gaps.length ? Math.round(gaps.reduce((a, b) => a + b, 0) / gaps.length) : null;
  const months = Array.from({ length: 12 }, (_, k) => {
    const d = new Date(); d.setUTCDate(1); d.setUTCMonth(d.getUTCMonth() - 11 + k);
    const key = d.toISOString().slice(0, 7);
    return { key, v: valid.filter((s) => s.orderedAt.slice(0, 7) === key).reduce((t, s) => t + Number(s.totalAmount), 0) };
  });
  const products = [...valid.flatMap((s) => s.items ?? []).reduce((m, it) => {
    const cur = m.get(it.productName) ?? { q: 0, v: 0 };
    return m.set(it.productName, { q: cur.q + Number(it.quantity), v: cur.v + Number(it.totalAmount) });
  }, new Map<string, { q: number; v: number }>())].sort((a, b) => b[1].v - a[1].v);
  const titles = sales.filter((s) => s.paymentStatus);
  const fh = health.financialHealth;
  const late = rhythm !== null && daysSince !== null && daysSince > rhythm * 1.3;
  const kpis: Array<[string, string, string?]> = [
    ["Comprado no ano", brl.format(yearTotal), `${year.length} ${year.length === 1 ? "pedido" : "pedidos"}`],
    ["Ticket médio", valid.length ? brl.format(allTotal / valid.length) : "—", `${valid.length} pedidos no total`],
    ["Último pedido", daysSince === null ? "—" : `há ${daysSince} dias`, last ? date(last.orderedAt) : undefined],
    ["Ritmo de recompra", rhythm === null ? "—" : `${rhythm} dias`, late ? "passou do ritmo: vale um contato" : "média entre pedidos"],
    ["A receber", brl.format(fh.openReceivables), fh.overdueCount ? `${brl.format(fh.overdueAmount)} vencidos` : "nada vencido"],
  ];

  return (
    <div className="-mx-1 pb-10 text-stone-900">
      <div className="rounded-2xl border border-stone-200 bg-white px-4 pb-3 pt-3">
        <p className="text-[12.5px] text-stone-500"><Link href="/clientes" className="font-bold text-[#1f6b4f]">Clientes</Link> › {health.name}</p>
        <div className="mt-1 flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="text-[24px] font-bold tracking-tight">{health.name}</h1>
            <p className="text-[13px] text-stone-500">{[health.legalName && health.legalName !== health.name ? health.legalName : null, health.taxId, [health.city, health.state].filter(Boolean).join("/")].filter(Boolean).join(" · ")}</p>
            <span className={`mt-1.5 inline-block rounded-full px-2.5 py-0.5 text-[12px] font-bold ${HEALTH[fh.health] ?? HEALTH.INFO}`}>{fh.guidance}</span>
          </div>
          <div className="flex flex-wrap gap-2">
            <Link href={`/pedidos?novo=1&cliente=${encodeURIComponent(health.id)}`} className="inline-flex min-h-10 items-center rounded-xl bg-stone-900 px-4 text-[13.5px] font-bold text-white">Novo pedido</Link>
            <Link href={`/clientes?cliente=${encodeURIComponent(health.id)}`} className="inline-flex min-h-10 items-center rounded-xl border border-stone-200 px-4 text-[13.5px] font-bold text-stone-700">Abrir na lista de clientes</Link>
          </div>
        </div>
        <div className="mt-3 grid grid-cols-2 gap-2.5 sm:grid-cols-3 xl:grid-cols-5">
          {kpis.map(([l, v, n]) => (
            <div key={l} className="rounded-xl bg-stone-50 px-3 py-2.5"><p className="text-[11px] font-extrabold uppercase tracking-[.06em] text-stone-500">{l}</p><p className="text-[20px] font-extrabold tracking-tight">{v}</p>{n && <p className={`text-[12px] ${l === "Ritmo de recompra" && late ? "font-bold text-amber-700" : "text-stone-500"}`}>{n}</p>}</div>
          ))}
        </div>
        <nav className="sticky top-0 mt-3 flex gap-1 overflow-x-auto border-t border-stone-100 pt-2" aria-label="Seções do cliente">
          {SECTIONS.map(([k, l]) => <a key={k} href={`#${k}`} className="rounded-lg px-3 py-1.5 text-[13px] font-bold text-stone-600 hover:bg-stone-100">{l}</a>)}
        </nav>
      </div>

      <section id="visao" className="mt-3.5 scroll-mt-4 rounded-2xl border border-stone-200 bg-white p-4">
        <h2 className="text-[16px] font-bold">Compras nos últimos 12 meses</h2>
        <div className="mt-2 max-w-[720px]"><MiniBars values={months.map((m) => m.v)} labels={months.map((m) => MONTH[Number(m.key.slice(5, 7)) - 1]!)} highlight={11} /></div>
      </section>

      <section id="pedidos" className="mt-3.5 scroll-mt-4 overflow-hidden rounded-2xl border border-stone-200 bg-white">
        <h2 className="px-4 pt-4 text-[16px] font-bold">Pedidos <span className="text-[13px] font-medium text-stone-500">({sales.length})</span></h2>
        <div className="overflow-x-auto">
          <table className="mt-2 w-full min-w-[640px] text-[13.5px]">
            <thead className="bg-stone-50 text-left text-[11px] uppercase tracking-wide text-stone-500"><tr><th className="px-4 py-2">Pedido</th><th className="px-3">Data</th><th className="px-3">Situação</th><th className="px-3 text-right">Valor</th><th className="px-3">Pagamento</th></tr></thead>
            <tbody className="divide-y divide-stone-100">
              {[...sales].sort((a, b) => b.orderedAt.localeCompare(a.orderedAt)).map((s) => (
                <tr key={s.id} className="hover:bg-stone-50">
                  <td className="px-4 py-2.5"><Link href={`/pedidos?pedido=${encodeURIComponent(s.id)}`} className="font-bold text-[#1f6b4f] underline">{s.orderNumber}</Link></td>
                  <td className="px-3">{date(s.orderedAt)}</td>
                  <td className="px-3">{STATUS[s.status] ?? s.status}</td>
                  <td className="px-3 text-right font-semibold">{brl2.format(Number(s.totalAmount))}</td>
                  <td className="px-3 text-stone-600">{s.paymentDate ? `pago ${date(s.paymentDate)}` : s.dueDate ? `vence ${date(s.dueDate)}` : "—"}</td>
                </tr>
              ))}
              {!sales.length && <tr><td colSpan={5} className="px-4 py-4 text-stone-500">Nenhum pedido ainda.</td></tr>}
            </tbody>
          </table>
        </div>
      </section>

      <section id="produtos" className="mt-3.5 scroll-mt-4 overflow-hidden rounded-2xl border border-stone-200 bg-white">
        <h2 className="px-4 pb-2 pt-4 text-[16px] font-bold">O que este cliente compra</h2>
        {products.length ? <OverviewRows max={products[0]![1].v} rows={products.slice(0, 8).map(([name, p]) => ({ key: name, label: name, value: brl.format(p.v), bar: p.v, count: p.q, href: "/produtos" }))} /> : <p className="px-4 pb-4 text-[13px] text-stone-500">Sem itens registrados.</p>}
      </section>

      <section id="financeiro" className="mt-3.5 scroll-mt-4 rounded-2xl border border-stone-200 bg-white p-4">
        <h2 className="text-[16px] font-bold">Financeiro</h2>
        <div className="mt-2 grid gap-2.5 sm:grid-cols-4">
          {[["Em aberto", brl.format(fh.openReceivables)], ["Vencido", fh.overdueCount ? `${brl.format(fh.overdueAmount)} · até ${fh.maxDaysOverdue} dias` : "nada"], ["Crédito disponível", brl.format(fh.availableCredit)], ["Condição", health.paymentTerms ?? "—"]].map(([l, v]) => <div key={l} className="rounded-xl bg-stone-50 px-3 py-2.5"><p className="text-[11px] font-extrabold uppercase tracking-[.06em] text-stone-500">{l}</p><p className="text-[15px] font-bold">{v}</p></div>)}
        </div>
        <ul className="mt-3 divide-y divide-stone-100 text-[13.5px]">
          {titles.slice(0, 10).map((s) => <li key={s.id} className="flex justify-between gap-3 py-2"><span>{s.orderNumber} · {s.paymentDate ? `pago em ${date(s.paymentDate)}` : `vence ${date(s.dueDate)}`}</span><Link href="/financeiro/receber" className="font-semibold text-[#1f6b4f]">{brl2.format(Number(s.openAmount ?? s.totalAmount))}</Link></li>)}
        </ul>
      </section>

      <section id="visitas" className="mt-3.5 scroll-mt-4 rounded-2xl border border-stone-200 bg-white p-4">
        <h2 className="text-[16px] font-bold">Visitas <span className="text-[13px] font-medium text-stone-500">({visits.length})</span></h2>
        <ul className="mt-2 divide-y divide-stone-100 text-[13.5px]">
          {visits.slice(0, 10).map((v) => <li key={v.id} className="py-2.5"><p className="font-semibold">{date(v.visitAt)} · {v.recordedByName ?? "equipe"}{v.outcome ? ` · ${v.outcome === "PEDIDO" ? "fez pedido" : "acompanhar"}` : ""}</p>{v.facts && <p className="text-stone-600">{v.facts}</p>}{v.nextAction && <p className="text-[12.5px] text-amber-800">Próximo passo: {v.nextAction}{v.nextActionAt ? ` em ${date(v.nextActionAt)}` : ""}</p>}</li>)}
          {!visits.length && <li className="py-2 text-stone-500">Nenhuma visita registrada.</li>}
        </ul>
      </section>
    </div>
  );
}
