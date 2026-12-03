"use client";

import * as React from "react";
import { ArrowRight, CircleAlert, Clock3, Package, Sparkles, Wallet } from "lucide-react";
import { MiniBars } from "@/components/overview-kit";
import { signaMonths } from "@/components/signa-overview";
import { SignaJourneyBoard } from "@/components/signa-journey";
import { signaCommand, type CommandOrder, type CommandStage } from "@/lib/signa-command";
import { bispoWhatsNumber, whatsLink, whatsMessage } from "@/lib/signa-whats";
import { openWhats } from "@/lib/whatsapp";

const brl = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 0 });
const kg = (v: number) => `${v.toLocaleString("pt-BR", { maximumFractionDigits: 1 })} kg`;
const MON = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
const card = "overflow-hidden rounded-2xl border border-[#e6e6e1] bg-white";
const n = (v: number, one: string, many: string) => `${v} ${v === 1 ? one : many}`;
const go = (id: string) => document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" });

function Delta({ d, prev }: { d: number | null; prev: string }) {
  if (d === null) return <span>sem compras no mesmo período de {prev}</span>;
  return <span><b className={d >= 0 ? "text-[#1f6b4f]" : "text-[#a15c1d]"}>{d >= 0 ? "▲" : "▼"} {Math.abs(d)}%</b> vs mesmo período de {prev}</span>;
}

/** Cartão-indicador (padrão SAP "KPI tile"): número grande, contexto e um clique leva ao detalhe. */
function Tile({ label, value, sub, cta, onClick, tone }: { label: string; value: string; sub: React.ReactNode; cta: string; onClick: () => void; tone?: "bad" | "warn" }) {
  const bar = tone === "bad" ? "before:bg-[#b0473a]" : tone === "warn" ? "before:bg-[#c8792f]" : "before:bg-[#25734c]";
  return (
    <button type="button" onClick={onClick}
      className={`group relative flex flex-col overflow-hidden rounded-2xl border border-[#e6e6e1] bg-white px-4 pb-3 pt-3.5 text-left transition before:absolute before:inset-x-0 before:top-0 before:h-[3px] hover:-translate-y-0.5 hover:shadow-[0_8px_24px_rgba(10,10,10,.07)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#25734c] ${bar}`}>
      <span className="text-[11px] font-bold uppercase tracking-[.08em] text-[#6b6b66]">{label}</span>
      <b className={`mt-1 text-[28px] font-extrabold leading-none tracking-tight tabular-nums ${tone === "bad" ? "text-[#8f2d1f]" : "text-[#0A0A0A]"}`}>{value}</b>
      <span className="mt-1.5 min-h-[34px] text-[12.5px] leading-snug text-[#55554f]">{sub}</span>
      <span className="mt-2 inline-flex items-center gap-1 text-[12.5px] font-bold text-[#1f6b4f]">{cta}<ArrowRight size={14} className="transition group-hover:translate-x-0.5" aria-hidden /></span>
    </button>
  );
}

/**
 * Central do parceiro: a frase da BISU, 4 indicadores que levam ao detalhe
 * com um clique, a jornada dos pedidos, o que precisa da Signa, as compras
 * dos últimos 6 meses e quem mais compra.
 */
export function SignaCommand({ orders, stages, onFilter, onOpenOrder, partnerName = "Signa", stageLabel = (s) => s }: {
  orders: CommandOrder[]; stages: readonly CommandStage[]; onFilter: (label: string) => void; onOpenOrder: (id: string) => void; partnerName?: string; stageLabel?: (status: string) => string;
}) {
  const c = React.useMemo(() => signaCommand(orders, stages), [orders, stages]);
  const months = React.useMemo(() => signaMonths(orders.filter((o) => o.status !== "CANCELLED")), [orders]);
  const [unit, setUnit] = React.useState<"value" | "kg">("value");
  const labels = months.map((m) => MON[Number(m.key.slice(5, 7)) - 1] ?? m.key);
  const filter = (label: string) => { onFilter(label); go("pedidos-signa"); };

  const todo: Array<{ key: string; icon: React.ReactNode; tone: string; text: React.ReactNode; cta?: { label: string; onClick: () => void; whats?: boolean } }> = [];
  if (c.pay.overdueCount) todo.push({ key: "overdue", icon: <CircleAlert size={18} />, tone: "bg-[#fbe5e1] text-[#8f2d1f]", text: <><b>{n(c.pay.overdueCount, "boleto vencido", "boletos vencidos")}</b> · {brl.format(c.pay.overdue)}</>, cta: { label: "Pagar com Pix", onClick: () => go("pagamentos-signa") } });
  if (c.pay.soon.length) todo.push({ key: "soon", icon: <Wallet size={18} />, tone: "bg-[#fdf3e6] text-[#a15c1d]", text: <><b>{n(c.pay.soon.length, "boleto vence", "boletos vencem")} em até 7 dias</b> · primeiro em {String(c.pay.soon[0]!.dueDate).slice(8, 10)}/{String(c.pay.soon[0]!.dueDate).slice(5, 7)}</>, cta: { label: "Ver boletos", onClick: () => go("pagamentos-signa") } });
  if (c.late.length) {
    const first = c.late[0]!;
    const number = bispoWhatsNumber();
    todo.push({ key: "late", icon: <Clock3 size={18} />, tone: "bg-[#fdf3e6] text-[#a15c1d]", text: <><b>{n(c.late.length, "pedido passou", "pedidos passaram")} da previsão</b> · {first.code} era para {String(first.expectedDeliveryDate).slice(8, 10)}/{String(first.expectedDeliveryDate).slice(5, 7)}</>,
      cta: number ? { label: "WhatsApp", whats: true, onClick: () => openWhats(whatsLink(number, whatsMessage("LATE", first, stageLabel(first.status), partnerName))) } : { label: "Ver pedido", onClick: () => onOpenOrder(first.id) } });
  }
  if (c.readyToShip.length) todo.push({ key: "ship", icon: <Package size={18} />, tone: "bg-[#e3f2e8] text-[#1d5c3a]", text: <><b>{n(c.readyToShip.length, "pedido faturado", "pedidos faturados")}</b> aguardando expedição · NF-e pronta</>, cta: c.readyToShip.length === 1 ? { label: "Ver pedido e NF-e", onClick: () => onOpenOrder(c.readyToShip[0]!.id) } : { label: `Ver os ${c.readyToShip.length}`, onClick: () => filter(stages[5]!.label) } });
  if (c.awaiting) todo.push({ key: "accept", icon: <Clock3 size={18} />, tone: "bg-[#f1f1ee] text-[#55554f]", text: <><b>{n(c.awaiting, "pedido", "pedidos")}</b> aguardando o aceite da Bispo — você é avisado aqui</>, cta: { label: "Ver", onClick: () => filter(stages[0]!.label) } });

  return (
    <section aria-label="Central do parceiro" className="space-y-3">
      <div className="flex items-start gap-2.5 rounded-2xl border border-[#d8d0fb] bg-[linear-gradient(90deg,#f3f0ff,#eef6f1)] px-4 py-3 text-[14px] leading-snug text-[#0A0A0A]">
        <Sparkles size={18} className="mt-0.5 shrink-0 text-[#5b3fd1]" aria-hidden />
        <p><b className="text-[#5b3fd1]">BISU:</b> {c.bisu.charAt(0).toUpperCase() + c.bisu.slice(1)}.</p>
      </div>

      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        <Tile label="Em andamento" value={String(c.progressCount)} sub={<>{brl.format(c.progressValue)} em pedidos{c.awaiting ? ` · ${c.awaiting} aguardando aceite` : ""}</>} cta="Ver pedidos" onClick={() => filter("Todos")} />
        <Tile label="A pagar" value={brl.format(c.pay.open)} tone={c.pay.overdueCount ? "bad" : c.pay.soon.length ? "warn" : undefined}
          sub={c.pay.overdueCount ? <><b>{n(c.pay.overdueCount, "vencido", "vencidos")}</b> · {brl.format(c.pay.overdue)}</> : c.pay.openCount ? <>{n(c.pay.openCount, "boleto", "boletos")} · próximo em {c.pay.nextDue}</> : "nada em aberto"} cta="Ver pagamentos" onClick={() => go("pagamentos-signa")} />
        <Tile label={`Compras · ${c.monthName}`} value={brl.format(c.month.value)} sub={<><span className="block">até dia {c.day} · {n(c.month.n, "pedido", "pedidos")}</span><Delta d={c.deltaValue} prev={c.prevMonthName} /></>} cta="Ver relatórios" onClick={() => go("relatorios-signa")} />
        <Tile label={`Café · ${c.monthName}`} value={kg(c.month.kg)} sub={<><span className="block">até dia {c.day}</span><Delta d={c.deltaKg} prev={c.prevMonthName} /></>} cta="Ver produtos" onClick={() => go("relatorios-signa")} />
      </div>

      <div className={card}>
        <div className="flex flex-wrap items-end justify-between gap-2 border-b border-[#f1f1ee] px-4 pb-2.5 pt-3.5 sm:px-5">
          <div><h2 className="text-[16px] font-bold text-[#0A0A0A]">Jornada dos pedidos</h2><p className="text-[12.5px] text-[#6b6b66]">do pedido feito à entrega · toque numa etapa para ver os pedidos</p></div>
          {c.waiting && <span className="inline-flex items-center gap-1.5 rounded-full bg-[#fdf3e6] px-3 py-1 text-[12px] font-bold text-[#a15c1d]"><Clock3 size={13} aria-hidden />maior espera: {c.waiting.label} · {c.waiting.oldestDays} dias</span>}
        </div>
        <div className="px-2 pb-3 pt-4 sm:px-4">
          <SignaJourneyBoard bottleneck={c.waiting?.step ?? null} onPick={(step) => filter(stages[step - 1]!.label)}
            stops={c.journey.map((s) => ({ step: s.step, count: s.count, value: brl.format(s.value), oldestDays: s.oldestDays }))} />
        </div>
      </div>

      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
        <div className={`${card} md:col-span-2 xl:col-span-1`}>
          <div className="border-b border-[#f1f1ee] px-4 pb-2.5 pt-3.5"><h2 className="text-[15px] font-bold">Precisa de você</h2><p className="text-[12.5px] text-[#6b6b66]">o que a Signa pode resolver agora</p></div>
          {todo.length ? (
            <ul className="divide-y divide-[#f1f1ee]">
              {todo.map((t) => (
                <li key={t.key} className="flex items-center gap-3 px-4 py-3">
                  <span className={`grid size-9 shrink-0 place-items-center rounded-full ${t.tone}`} aria-hidden>{t.icon}</span>
                  <p className="min-w-0 flex-1 text-[13px] leading-snug text-[#3d3d39]">{t.text}</p>
                  {t.cta && <button type="button" onClick={t.cta.onClick} className={`shrink-0 rounded-lg px-3 py-2 text-[12.5px] font-bold text-white ${t.cta.whats ? "bg-[#25d366] hover:bg-[#1fb859]" : "bg-[#0A0A0A] hover:bg-[#262626]"}`}>{t.cta.label}</button>}
                </li>
              ))}
            </ul>
          ) : <p className="grid min-h-[140px] place-items-center px-4 text-center text-[14px] font-bold text-[#1d5c3a]">Tudo em dia.<br /><span className="text-[12.5px] font-normal text-[#6b6b66]">nada pede a Signa agora</span></p>}
        </div>

        <div className={card}>
          <div className="flex items-start justify-between gap-2 border-b border-[#f1f1ee] px-4 pb-2.5 pt-3.5">
            <div><h2 className="text-[15px] font-bold">Compras · 6 meses</h2><p className="text-[12.5px] text-[#6b6b66]">{c.monthName} ainda em andamento · passe o mouse nas barras</p></div>
            <div role="radiogroup" aria-label="Medida" className="flex shrink-0 rounded-lg bg-[#f1f1ee] p-0.5 text-[12px] font-bold">
              {(["value", "kg"] as const).map((u) => <button key={u} type="button" role="radio" aria-checked={unit === u} onClick={() => setUnit(u)} className={`rounded-md px-2.5 py-1 ${unit === u ? "bg-white text-[#0A0A0A] shadow-sm" : "text-[#6b6b66]"}`}>{u === "value" ? "R$" : "kg"}</button>)}
            </div>
          </div>
          <div className="px-4 pb-3 pt-3">
            <MiniBars values={months.map((m) => (unit === "value" ? m.value : m.kg))} labels={labels} titles={months.map((m, i) => `${labels[i]} · ${m.orders} pedido(s)`)} highlight={months.length - 1} fmt={unit === "value" ? (v) => brl.format(v) : kg} trend />
          </div>
        </div>

        <div className={card}>
          <div className="flex items-start justify-between gap-2 border-b border-[#f1f1ee] px-4 pb-2.5 pt-3.5">
            <div><h2 className="text-[15px] font-bold">Quem mais compra</h2><p className="text-[12.5px] text-[#6b6b66]">{n(c.clientCount, "cliente atendido", "clientes atendidos")} · valor dos pedidos</p></div>
          </div>
          {c.clients.map(([name, v], i) => (
            <button key={name} type="button" onClick={() => go("clientes-signa")} className="grid w-full grid-cols-[18px_1fr_auto] items-center gap-x-2.5 gap-y-1 border-b border-[#f6f6f3] px-4 py-2 text-left text-[13px] hover:bg-[#fafaf8]">
              <b className="text-[12px] text-[#8a8a84]">{i + 1}</b>
              <span className="truncate">{name}</span>
              <b className="tabular-nums">{brl.format(v.value)}</b>
              <span />
              <span className="col-span-2 h-1.5 rounded-full bg-[#f1f1ee]"><i className="block h-full rounded-full bg-[#3d6f5c]" style={{ width: `${Math.max(3, (v.value / (c.clients[0]![1].value || 1)) * 100)}%` }} /></span>
            </button>
          ))}
          {c.nfShare !== null && <p className="px-4 py-2.5 text-[12px] text-[#6b6b66]"><b className="text-[#0A0A0A]">{c.nfShare}%</b> do valor dos pedidos já tem NF-e autorizada</p>}
        </div>
      </div>
    </section>
  );
}
