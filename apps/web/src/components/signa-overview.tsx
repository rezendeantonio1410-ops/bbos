"use client";

import * as React from "react";
import { MiniBars, MiniDonut, OverviewCard, OverviewRows } from "@/components/overview-kit";

/**
 * Visão geral do portal do parceiro (padrão "overview page" da SAP): compras
 * e volume por mês com tendência, pedidos por etapa (clicar filtra a lista),
 * pagamentos com a próxima ação, quem mais compra e notas fiscais. Usa só os
 * pedidos que o portal já carrega; nada é recalculado no servidor.
 */
export type SignaOverviewOrder = {
  id: string; code: string; status: string; totalAmount: number | string; orderedAt: string;
  customerName: string; billingRecipientName?: string | null; endCustomerName?: string | null; volumeKg?: number | string | null;
  receivableStatus?: string | null; openAmount?: number | string | null; dueDate?: string | null; invoiceStatus?: string | null;
};
type Stage = { label: string; match: (status: string) => boolean };

const brl = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 0 });
const MONTH = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
const kgFmt = (v: number) => `${v.toLocaleString("pt-BR", { maximumFractionDigits: 1 })} kg`;

/** Últimos 6 meses (incluindo o atual) com valor, kg e pedidos; cancelados ficam de fora. */
export function signaMonths(orders: SignaOverviewOrder[], now = new Date()) {
  const keys = Array.from({ length: 6 }, (_, i) => {
    const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 5 + i, 15));
    return d.toISOString().slice(0, 7);
  });
  const rows = keys.map((key) => ({ key, value: 0, kg: 0, orders: 0 }));
  for (const o of orders) {
    if (o.status === "CANCELLED") continue;
    const row = rows.find((r) => r.key === String(o.orderedAt).slice(0, 7));
    if (!row) continue;
    row.value += Number(o.totalAmount || 0);
    row.kg += Number(o.volumeKg || 0);
    row.orders += 1;
  }
  return rows;
}

export function SignaOverview({ orders, stages, onFilter }: { orders: SignaOverviewOrder[]; stages: readonly Stage[]; onFilter: (label: string) => void }) {
  const live = orders.filter((o) => o.status !== "CANCELLED");
  const months = signaMonths(live);
  const cur = months[months.length - 1]!, prev = months[months.length - 2]!;
  const delta = (a: number, b: number) => (b > 0 ? Math.round(((a - b) / b) * 100) : null);
  const dv = delta(cur.value, prev.value), dk = delta(cur.kg, prev.kg);
  const labels = months.map((m) => MONTH[Number(m.key.slice(5, 7)) - 1] ?? m.key);
  const go = (label: string) => { onFilter(label); document.getElementById("pedidos-signa")?.scrollIntoView({ behavior: "smooth", block: "start" }); };

  const open = live.filter((o) => ["OPEN", "PARTIALLY_PAID", "OVERDUE"].includes(o.receivableStatus ?? ""));
  const overdue = open.filter((o) => o.receivableStatus === "OVERDUE");
  const paid = live.filter((o) => o.receivableStatus === "PAID");
  const openSum = open.reduce((s, o) => s + Number(o.openAmount || 0), 0);
  const nextDue = open.filter((o) => o.dueDate).sort((a, b) => String(a.dueDate).localeCompare(String(b.dueDate)))[0];

  const byClient = [...live.reduce((m, o) => {
    const k = o.endCustomerName || o.billingRecipientName || o.customerName;
    const c = m.get(k) ?? { value: 0, n: 0 };
    return m.set(k, { value: c.value + Number(o.totalAmount || 0), n: c.n + 1 });
  }, new Map<string, { value: number; n: number }>())].sort((a, b) => b[1].value - a[1].value).slice(0, 5);

  const withNf = live.filter((o) => o.invoiceStatus === "AUTHORIZED");
  const total = live.reduce((s, o) => s + Number(o.totalAmount || 0), 0);
  const nfValue = withNf.reduce((s, o) => s + Number(o.totalAmount || 0), 0);
  const stageRows = stages.map((st) => {
    const list = live.filter((o) => st.match(o.status));
    return { st, n: list.length, value: list.reduce((s, o) => s + Number(o.totalAmount || 0), 0) };
  });
  const inAnalysis = stageRows.find((r) => ["Em análise", "Aguardando aceite"].includes(r.st.label))?.n ?? 0;
  const Trend = ({ d }: { d: number | null }) => d === null ? <>primeiro mês</> : <b className={d >= 0 ? "text-[#1f6b4f]" : "text-amber-700"}>{d >= 0 ? "▲" : "▼"} {Math.abs(d)}% vs mês anterior</b>;

  return (
    <section aria-label="Visão geral" className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
      <OverviewCard title="Compras por mês" sub="valor dos pedidos · passe o mouse nas barras" kpi={brl.format(cur.value)} note={<>neste mês<br /><Trend d={dv} /></>}>
        <div className="px-4 pb-3 pt-1"><MiniBars values={months.map((m) => m.value)} labels={labels} titles={months.map((m, i) => `${labels[i]} · ${m.orders} pedido(s)`)} highlight={months.length - 1} fmt={(v) => brl.format(v)} trend /></div>
      </OverviewCard>
      <OverviewCard title="Volume de café" sub="kg comprados por mês" kpi={kgFmt(cur.kg)} note={<>neste mês<br /><Trend d={dk} /></>}>
        <div className="px-4 pb-3 pt-1"><MiniBars values={months.map((m) => m.kg)} labels={labels} titles={labels} highlight={months.length - 1} fmt={kgFmt} trend /></div>
      </OverviewCard>
      <OverviewCard title="Pedidos por etapa" sub="clique para ver os pedidos da etapa" kpi={String(live.length)} note={<>pedidos<br />no total</>}
        action={inAnalysis ? { label: "Ver pedidos em análise", href: "#pedidos-signa", why: `${inAnalysis} pedido(s) aguardando a análise da Bispo. Você é avisado aqui assim que for aprovado.`, tone: "ok" } : null}>
        <OverviewRows max={Math.max(...stageRows.map((r) => r.n), 1)} rows={stageRows.map((r) => ({ key: r.st.label, label: r.st.label, value: brl.format(r.value), bar: r.n, count: r.n, onClick: () => go(r.st.label) }))} />
      </OverviewCard>
      <OverviewCard title="Pagamentos" sub="boletos e Pix dos pedidos" kpi={brl.format(openSum)} note={<>saldo a pagar<br />{nextDue?.dueDate ? `próximo em ${String(nextDue.dueDate).slice(8, 10)}/${String(nextDue.dueDate).slice(5, 7)}` : "nada a vencer"}</>}
        action={overdue.length ? { label: "Pagar agora", href: "#pagamentos-signa", why: `${overdue.length} pagamento(s) vencido(s). Pagar pelo Pix baixa na hora.`, tone: "urgent" } : open.length ? { label: "Ver pagamentos", href: "#pagamentos-signa", why: "Os boletos e o Pix de cada pedido ficam em Pagamentos.", tone: "ok" } : null}>
        {open.length + paid.length > 0
          ? <MiniDonut parts={[["pagos", paid.length, "#1f6b4f"], ["a vencer", open.length - overdue.length, "#d9a91a"], ["vencidos", overdue.length, "#c62828"]]} />
          : <p className="px-4 pb-3 text-[12.5px] text-stone-500">Nenhum pagamento em aberto.</p>}
      </OverviewCard>
      <OverviewCard title="Quem mais compra" sub="clientes atendidos · valor dos pedidos" kpi={byClient[0]?.[0] ? String(byClient.length) : "—"} note={<>clientes<br />com pedidos</>}>
        <OverviewRows max={byClient[0]?.[1].value || 1} rows={byClient.map(([name, v]) => ({ key: name, label: name, value: brl.format(v.value), bar: v.value, count: v.n, href: "#clientes-signa" }))} />
      </OverviewCard>
      <OverviewCard title="Notas fiscais" sub="pedidos com NF autorizada" kpi={total ? `${Math.round((nfValue / total) * 100)}%` : "—"} note={<>{brl.format(nfValue)}<br />com NF</>}>
        <OverviewRows max={Math.max(total, 1)} rows={[
          { key: "nf", label: "Com NF autorizada", value: brl.format(nfValue), bar: nfValue, count: withNf.length, href: "#pedidos-signa" },
          { key: "sem", label: "Ainda sem NF", value: brl.format(total - nfValue), bar: total - nfValue, count: live.length - withNf.length, href: "#pedidos-signa" },
        ]} />
      </OverviewCard>
    </section>
  );
}
