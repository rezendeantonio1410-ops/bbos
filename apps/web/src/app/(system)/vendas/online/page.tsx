"use client";

import * as React from "react";
import Link from "next/link";
import { getApiBaseUrl } from "@/lib/api-url";
import { MiniBars, OverviewCard, OverviewGrid, OverviewHeader, OverviewRows } from "@/components/overview-kit";

type QueueItem = { id: string; channel: "Mercado Livre" | "Loja online"; number: string; at: string; hours: number; item: string; amount: number; city: string | null; level: "today" | "late" | "check"; href: string };
type Online = {
  generatedAt: string;
  days: Array<{ day: string; value: number }>;
  ordersByDay: Array<{ day: string; value: number }>;
  month: { key: string; mercadoLivre: { orders: number; gross: number; fees: number }; site: { orders: number; gross: number }; cancelled: number };
  cities: Array<{ city: string; orders: number }>;
  products: Array<{ name: string; units: number }>;
  queue: QueueItem[];
};

const brl = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 0 });
const ddmm = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;
const age = (h: number) => (h < 1 ? "agora" : h < 24 ? `há ${h} h` : `há ${Math.floor(h / 24)} d`);
const LEVEL: Record<QueueItem["level"], { label: string; dot: string; text: string }> = {
  late: { label: "atrasado", dot: "#c62828", text: "text-red-800" },
  today: { label: "despachar", dot: "#d9a91a", text: "text-amber-800" },
  check: { label: "conferir envio", dot: "#9aa09d", text: "text-stone-500" },
};

/**
 * Vendas online · Mercado Livre e loja do site: a fila de envio no alto (com
 * aviso e atualização a cada minuto), vendas por dia com tendência, canais,
 * produtos, cidades e o que o Mercado Livre cobra.
 */
export default function OnlineSalesPage() {
  const [data, setData] = React.useState<Online | null>(null);
  const [error, setError] = React.useState("");
  const [filter, setFilter] = React.useState<"all" | QueueItem["channel"]>("all");
  React.useEffect(() => {
    const controller = new AbortController();
    const load = () => fetch(`${getApiBaseUrl()}/command-center/online-overview`, { credentials: "include", cache: "no-store", signal: controller.signal })
      .then(async (r) => {
        if (r.status === 403) throw new Error("Seu perfil não tem acesso às vendas online.");
        if (!r.ok) throw new Error("Não foi possível carregar as vendas online agora.");
        setData((await r.json()) as Online); setError("");
      })
      .catch((e: Error) => { if (!controller.signal.aborted) setError(e.message); });
    void load();
    const timer = window.setInterval(() => { if (document.visibilityState === "visible") void load(); }, 60_000);
    return () => { controller.abort(); window.clearInterval(timer); };
  }, []);
  const toShip = data?.queue.filter((q) => q.level !== "check").length ?? 0;
  React.useEffect(() => {
    const base = "Vendas online · BBOS";
    document.title = toShip ? `(${toShip}) ${base}` : base;
    return () => { document.title = "BBOS"; };
  }, [toShip]);
  if (error) return <div className="p-6"><p className="rounded-2xl bg-red-50 p-4 text-red-800">{error}</p></div>;
  if (!data) return <div className="p-6 text-stone-500">Carregando as vendas online…</div>;

  const queue = data.queue.filter((q) => filter === "all" || q.channel === filter);
  const ship = queue.filter((q) => q.level !== "check");
  const check = queue.filter((q) => q.level === "check");
  const late = ship.filter((q) => q.level === "late").length;
  const last14 = data.days.slice(-14);
  const ml = data.month.mercadoLivre, site = data.month.site;
  const gross = ml.gross + site.gross, orders = ml.orders + site.orders;
  const updated = new Date(data.generatedAt).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });

  return (
    <div className="-mx-1 pb-10 text-stone-900">
      <OverviewHeader trail={[{ label: "Central", href: "/home" }, { label: "Vendas", href: "/vendas/visao-geral" }, { label: "Vendas online" }]} title="Vendas online · Mercado Livre e loja">
        <span className="pb-1.5 text-[12.5px] text-stone-500">Atualiza sozinha a cada minuto · última às {updated}</span>
      </OverviewHeader>

      <section className="mb-3 rounded-[16px] border border-stone-200 bg-white">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-stone-100 px-4 py-3">
          <p className="flex items-center gap-2 text-[15px] font-extrabold">
            {toShip > 0 && <span className="relative flex h-2.5 w-2.5"><span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-amber-400 opacity-70" /><span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-amber-500" /></span>}
            Para despachar <span className="rounded-full bg-stone-900 px-2 py-0.5 text-[12px] text-white">{ship.length}</span>
            {late > 0 && <span className="rounded-full bg-red-100 px-2 py-0.5 text-[12px] font-bold text-red-800">{late} atrasado(s)</span>}
          </p>
          <div className="inline-flex rounded-[10px] bg-stone-100 p-[3px]" role="tablist">
            {(["all", "Mercado Livre", "Loja online"] as const).map((f) => <button key={f} type="button" role="tab" aria-selected={filter === f} onClick={() => setFilter(f)} className={`rounded-lg px-2.5 py-1 text-[12.5px] font-bold ${filter === f ? "bg-white shadow-sm" : "text-stone-500"}`}>{f === "all" ? "Todos" : f}</button>)}
          </div>
        </div>
        {ship.length === 0 ? <p className="px-4 py-6 text-center text-[13.5px] text-stone-500">Nada esperando envio.</p> : (
          <ul className="divide-y divide-stone-100">
            {ship.map((q) => <QueueRow key={q.id} q={q} />)}
          </ul>
        )}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-stone-100 bg-stone-50/70 px-4 py-2.5 text-[12.5px] text-stone-600">
          <span>Próxima ação: <b>{late ? "despachar primeiro os atrasados" : ship.length ? "separar e etiquetar os pedidos acima" : "nada pendente"}</b>. Mercado Livre: etiqueta no próprio Mercado Livre; loja: nota e etiqueta no pedido.</span>
          <Link href="/pedidos" className="font-bold text-[#1f6b4f]">Abrir pedidos →</Link>
        </div>
        {check.length > 0 && (
          <details className="border-t border-stone-100">
            <summary className="cursor-pointer px-4 py-2.5 text-[12.5px] font-bold text-stone-600">Conferir envio · {check.length} pedido(s) do Mercado Livre com mais de 2 dias e ainda sem entrega (podem estar em trânsito)</summary>
            <ul className="divide-y divide-stone-100">{check.map((q) => <QueueRow key={q.id} q={q} />)}</ul>
          </details>
        )}
      </section>

      <OverviewGrid>
        <OverviewCard title="Vendas online" sub="por dia · últimas 2 semanas" kpi={brl.format(gross)} note={<>no mês<br />{orders} pedido(s)</>} foot={{ label: "Ver pedidos do Mercado Livre", href: "/vendas/marketplace?periodo=month" }}>
          <div className="px-4 pb-3 pt-1"><MiniBars values={last14.map((d) => d.value)} labels={last14.map((d, i) => ((13 - i) % 4 === 0 ? ddmm(d.day) : ""))} titles={last14.map((d) => ddmm(d.day))} highlight={13} fmt={(v) => brl.format(v)} trend /></div>
        </OverviewCard>
        <OverviewCard title="Por canal" sub="faturamento do mês" kpi={gross ? `${Math.round((ml.gross / gross) * 100)}%` : "—"} note={<>vem do<br />Mercado Livre</>}>
          <OverviewRows max={Math.max(ml.gross, site.gross, 1)} rows={[
            { key: "ml", label: "Mercado Livre", value: brl.format(ml.gross), bar: ml.gross, count: ml.orders, href: "/vendas/marketplace?periodo=month" },
            { key: "site", label: "Loja online (site)", value: brl.format(site.gross), bar: site.gross, count: site.orders, href: "/pedidos" },
          ]} />
        </OverviewCard>
        <OverviewCard title="Pedidos por dia" sub="30 dias · os dois canais" kpi={String(data.ordersByDay.reduce((s, d) => s + d.value, 0))} note={<>pedidos<br />em 30 dias</>}>
          <div className="px-4 pb-3 pt-1"><MiniBars values={data.ordersByDay.map((d) => d.value)} labels={data.ordersByDay.map((d, i) => ((data.ordersByDay.length - 1 - i) % 7 === 0 && i > 1 ? ddmm(d.day) : ""))} titles={data.ordersByDay.map((d) => ddmm(d.day))} highlight={data.ordersByDay.length - 1} fmt={(v) => `${v} pedido(s)`} trend /></div>
        </OverviewCard>
        <OverviewCard title="Ticket médio" sub="faturamento ÷ pedidos do mês" kpi={orders ? brl.format(gross / orders) : "—"} note={<>{data.month.cancelled} cancelado(s)<br />no mês</>}>
          <OverviewRows max={Math.max(ml.orders ? ml.gross / ml.orders : 0, site.orders ? site.gross / site.orders : 0, 1)} rows={[
            { key: "ml", label: "Mercado Livre", value: ml.orders ? brl.format(ml.gross / ml.orders) : "—", bar: ml.orders ? ml.gross / ml.orders : 0, count: ml.orders, href: "/vendas/marketplace?periodo=month" },
            { key: "site", label: "Loja online", value: site.orders ? brl.format(site.gross / site.orders) : "—", bar: site.orders ? site.gross / site.orders : 0, count: site.orders, href: "/pedidos" },
          ]} />
        </OverviewCard>
        <OverviewCard title="Mais vendidos" sub="unidades · 30 dias" kpi={`${Math.round(data.products.reduce((t, p) => t + p.units, 0))} un.`} note={<>dos {data.products.length}<br />mais vendidos</>} foot={{ label: "Produtos e anúncios", href: "/commerce/marketplaces" }}>
          <OverviewRows max={data.products[0]?.units || 1} rows={data.products.map((p) => ({ key: p.name, label: p.name, value: `${Math.round(p.units)} un.`, bar: p.units }))} />
        </OverviewCard>
        <OverviewCard title="Tarifas do Mercado Livre" sub="cobradas no mês" kpi={brl.format(ml.fees)} note={ml.gross ? <>{Math.round((ml.fees / ml.gross) * 100)}% do<br />vendido lá</> : null}
          action={ml.gross && ml.fees / ml.gross > 0.2 ? { label: "Rever preços dos anúncios", href: "/commerce/marketplaces", why: "Tarifa acima de 20% do valor vendido aperta a margem. Kits e anúncios premium podem compensar.", tone: "attention" } : null}>
          <p className="px-4 pb-3 text-[12.5px] text-stone-600">Comissão por venda informada pelo Mercado Livre. O frete pago pelo vendedor entra no repasse.</p>
        </OverviewCard>
        <OverviewCard title="Para onde vai" sub="cidades com mais pedidos · 30 dias">
          {data.cities.length ? <OverviewRows max={data.cities[0]!.orders} rows={data.cities.map((c) => ({ key: c.city, label: c.city, value: `${c.orders}`, bar: c.orders }))} /> : <p className="px-4 py-6 text-center text-[13px] text-stone-500">Cidades ainda sendo lidas do Mercado Livre.</p>}
        </OverviewCard>
      </OverviewGrid>
    </div>
  );
}

function QueueRow({ q }: { q: QueueItem }) {
  const l = LEVEL[q.level];
  const external = q.href.startsWith("http");
  const body = (
    <>
      <i className="h-2 w-2 shrink-0 rounded-full" style={{ background: l.dot }} />
      <span className="min-w-0 flex-1">
        <b className="block truncate text-[13.5px]">{q.item}</b>
        <span className="text-[12px] text-stone-500">{q.channel} · {q.number}{q.city ? ` · ${q.city}` : ""}</span>
      </span>
      <span className="text-right">
        <b className={`block text-[12.5px] ${l.text}`}>{l.label}</b>
        <span className="text-[12px] text-stone-500">{age(q.hours)} · {brl.format(q.amount)}</span>
      </span>
    </>
  );
  const cls = "flex items-center gap-3 px-4 py-2.5 hover:bg-stone-50";
  return <li>{external ? <a href={q.href} target="_blank" rel="noreferrer" className={cls}>{body}</a> : <Link href={q.href} className={cls}>{body}</Link>}</li>;
}
