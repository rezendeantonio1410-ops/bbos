"use client";

import * as React from "react";
import { Barcode, CircleDollarSign, Search } from "lucide-react";
import {
  customerName,
  dueKey,
  filterRows,
  groupRows,
  isSettled,
  orderCode,
  statusOf,
  summary,
  type BoardReceivable,
  type ReceivableView,
} from "@/lib/receivables-board";

const money = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
const dateBr = (key: string) => `${key.slice(8, 10)}/${key.slice(5, 7)}/${key.slice(0, 4)}`;

const TONE = {
  paid: "bg-[#eaf4ec] text-[#256f3a]",
  cancelled: "bg-[#f1f3f5] text-[#556b82]",
  late: "bg-[#fbeaea] text-[#aa0808]",
  today: "bg-[#fff3e6] text-[#b04d00]",
  open: "bg-[#eef4fb] text-[#0a6ed1]",
  partial: "bg-[#fff3e6] text-[#b04d00]",
} as const;

export function ReceivablesBoard<T extends BoardReceivable>({
  rows,
  today,
  loading,
  failed,
  boletoLabel,
  onReceive,
  onBoleto,
}: {
  rows: T[];
  today: string;
  loading: boolean;
  failed: boolean;
  boletoLabel: (row: T) => string;
  onReceive: (row: T) => void;
  onBoleto: (row: T) => void;
}) {
  const [view, setView] = React.useState<ReceivableView>("open");
  const [query, setQuery] = React.useState("");
  const totals = React.useMemo(() => summary(rows, today), [rows, today]);
  const groups = React.useMemo(() => groupRows(filterRows(rows, view, query), today), [rows, view, query, today]);

  return (
    <div className="space-y-3 text-[#1d2d3e]">
      <div className="grid overflow-hidden rounded-xl border border-[#d9e1e8] bg-[#fff] sm:grid-cols-4">
        <Kpi label="Vencido" value={money.format(totals.late.total)} tone={totals.late.count ? "late" : undefined} note={totals.late.count ? `${plural(totals.late.count, "título")} para cobrar` : "nada atrasado"} />
        <Kpi label="Vence hoje" value={money.format(totals.today.total)} tone={totals.today.count ? "today" : undefined} note={totals.today.count ? plural(totals.today.count, "título") : "nada para hoje"} />
        <Kpi label="Próximos 7 dias" value={money.format(totals.week.total)} note={totals.week.count ? plural(totals.week.count, "título") : "nada na semana"} />
        <Kpi label="Total a receber" value={money.format(totals.open.total)} note={plural(totals.open.count, "título")} />
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <div role="group" aria-label="Mostrar" className="inline-flex overflow-hidden rounded-lg border border-[#d9e1e8] bg-[#fff]">
          {([["open", "Em aberto"], ["paid", "Recebidos"], ["all", "Todos"]] as Array<[ReceivableView, string]>).map(([key, label]) => (
            <button key={key} type="button" aria-pressed={view === key} onClick={() => setView(key)}
              className={`border-r border-[#d9e1e8] px-3 py-1.5 text-[12.5px] font-semibold last:border-r-0 ${view === key ? "bg-[#e8f1fb] text-[#0a6ed1]" : "text-[#556b82] hover:bg-[#f7f9fb]"}`}>
              {label}
            </button>
          ))}
        </div>
        <label className="relative ml-auto w-full sm:w-[340px]">
          <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-[#8396a8]" />
          <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Buscar por nº do título, NF, pedido ou cliente"
            className="w-full rounded-lg border border-[#d9e1e8] bg-[#fff] py-2 pl-9 pr-3 text-[13px] outline-none focus:border-[#0a6ed1]" />
        </label>
      </div>

      <div className="overflow-hidden rounded-xl border border-[#d9e1e8] bg-[#fff]">
        <div className="hidden gap-3 border-b border-[#d9e1e8] px-4 py-2.5 text-[11px] font-bold uppercase tracking-[.05em] text-[#556b82] lg:grid lg:grid-cols-[84px_minmax(0,1.6fr)_80px_minmax(120px,1fr)_92px_108px_108px_150px_210px]">
          <span>Nº título</span><span>Cliente</span><span>NF</span><span>Pedido</span><span>Vencimento</span>
          <span className="text-right">Valor</span><span className="text-right">Em aberto</span><span>Status</span><span />
        </div>
        {loading ? (
          <p className="p-10 text-center text-sm text-[#556b82]">Carregando títulos…</p>
        ) : failed ? (
          <p className="p-10 text-center text-sm text-[#aa0808]">Não foi possível carregar os títulos. Nenhum valor substituto foi exibido.</p>
        ) : groups.length === 0 ? (
          <p className="p-10 text-center text-sm text-[#556b82]">{query ? "Nenhum título encontrado para essa busca." : "Nenhum título nesta visão."}</p>
        ) : (
          groups.map((group) => (
            <section key={group.key}>
              <h3 className="flex items-center gap-2 border-b border-[#d9e1e8] px-4 py-2 text-[12px] font-bold">
                {group.tone !== "done" && <i className={`inline-block size-2 rounded-full ${group.tone === "late" ? "bg-[#aa0808]" : group.tone === "today" ? "bg-[#e76500]" : "bg-[#0a6ed1]"}`} />}
                {group.title} · {plural(group.rows.length, "título")} · {money.format(group.total)}
              </h3>
              {group.rows.map((row) => (
                <Row key={row.id} row={row} today={today} boletoLabel={boletoLabel(row)} onReceive={onReceive} onBoleto={onBoleto} />
              ))}
            </section>
          ))
        )}
      </div>
    </div>
  );
}

function Row<T extends BoardReceivable>({ row, today, boletoLabel, onReceive, onBoleto }: { row: T; today: string; boletoLabel: string; onReceive: (row: T) => void; onBoleto: (row: T) => void }) {
  const status = statusOf(row, today);
  const settled = isSettled(row);
  const paid = Number(row.amount || 0) - Number(row.openAmount || 0);
  return (
    <div className="grid grid-cols-2 gap-x-3 gap-y-1.5 border-b border-[#eef1f4] px-4 py-3 text-[13px] last:border-b-0 lg:items-center lg:grid-cols-[84px_minmax(0,1.6fr)_80px_minmax(120px,1fr)_92px_108px_108px_150px_210px]">
      <span className="font-mono text-[12.5px] font-bold">{row.accountNumber ?? "—"}</span>
      <span className="col-span-2 min-w-0 lg:col-span-1">
        <b className="line-clamp-2 block" title={customerName(row)}>{customerName(row)}</b>
        {row.status === "PARTIALLY_PAID" && paid > 0 && <span className="block text-[12px] text-[#556b82]">já recebido {money.format(paid)}</span>}
      </span>
      <span>
        {row.invoiceNumber
          ? <span className="rounded-md border border-[#cfe3f8] bg-[#f3f8fd] px-1.5 py-0.5 text-[12px] font-bold text-[#0a6ed1]">NF {row.invoiceNumber}</span>
          : <span className="text-[12px] text-[#8396a8]">sem NF</span>}
      </span>
      <span className="truncate">{orderCode(row) ?? "—"}</span>
      <span className="tabular-nums">{dateBr(dueKey(row))}</span>
      <span className="tabular-nums lg:text-right">{money.format(Number(row.amount || 0))}</span>
      <span className="font-bold tabular-nums lg:text-right">{money.format(Number(row.openAmount || 0))}</span>
      <span><span className={`inline-block whitespace-nowrap rounded-full px-2.5 py-0.5 text-[12px] font-semibold ${TONE[status.tone]}`}>{status.label}</span></span>
      <span className="col-span-2 flex justify-end gap-1.5 lg:col-span-1">
        {settled ? (
          <span className="text-[12px] text-[#8396a8]">Concluído</span>
        ) : (
          <>
            <button type="button" data-bbos-write-action onClick={() => onReceive(row)}
              className="inline-flex min-h-9 items-center gap-1 whitespace-nowrap rounded-lg bg-[#0a6ed1] px-2.5 text-[12px] font-semibold text-white hover:bg-[#0858a8]">
              <CircleDollarSign size={13} /> Recebido
            </button>
            <button type="button" data-bbos-write-action onClick={() => onBoleto(row)}
              className="inline-flex min-h-9 items-center gap-1 whitespace-nowrap rounded-lg border border-[#d9e1e8] px-2.5 text-[12px] font-semibold text-[#1d2d3e] hover:bg-[#f7f9fb]">
              <Barcode size={13} /> {boletoLabel}
            </button>
          </>
        )}
      </span>
    </div>
  );
}

function Kpi({ label, value, note, tone }: { label: string; value: string; note: string; tone?: "today" | "late" }) {
  return (
    <div className="border-b border-[#d9e1e8] px-4 py-3 last:border-b-0 sm:border-b-0 sm:border-r sm:last:border-r-0">
      <p className="text-[11px] font-bold uppercase tracking-[.06em] text-[#556b82]">{label}</p>
      <p className={`mt-1 text-[21px] font-bold tabular-nums ${tone === "today" ? "text-[#e76500]" : tone === "late" ? "text-[#aa0808]" : ""}`}>{value}</p>
      <p className="text-[12px] text-[#556b82]">{note}</p>
    </div>
  );
}

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;
