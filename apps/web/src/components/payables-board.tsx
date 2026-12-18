"use client";

import * as React from "react";
import { Search, Send } from "lucide-react";
import {
  categoryLabel,
  filterRows,
  groupRows,
  isSettled,
  originOf,
  payee,
  statusOf,
  summary,
  type BoardPayable,
  type BoardView,
} from "@/lib/payables-board";

const money = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
const dateBr = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;

const TONE = {
  paid: "bg-[#eaf4ec] text-[#256f3a]",
  cancelled: "bg-[#f1f3f5] text-[#556b82]",
  late: "bg-[#fbeaea] text-[#aa0808]",
  today: "bg-[#fff3e6] text-[#b04d00]",
  open: "bg-[#eef4fb] text-[#0a6ed1]",
} as const;

export function PayablesBoard<T extends BoardPayable>({
  rows,
  today,
  loading,
  onPay,
  onSend,
}: {
  rows: T[];
  today: string;
  loading: boolean;
  onPay: (row: T) => void;
  onSend: (row: T) => void;
}) {
  const [view, setView] = React.useState<BoardView>("open");
  const [showCancelled, setShowCancelled] = React.useState(false);
  const [query, setQuery] = React.useState("");
  const totals = React.useMemo(() => summary(rows, today), [rows, today]);
  const visible = React.useMemo(() => filterRows(rows, view, showCancelled, query) as T[], [rows, view, showCancelled, query]);
  const groups = React.useMemo(() => groupRows(visible, today), [visible, today]);

  return (
    <div className="space-y-3 text-[#1d2d3e]">
      <div className="grid overflow-hidden rounded-xl border border-[#d9e1e8] bg-[#fff] sm:grid-cols-4">
        <Kpi label="Vence hoje" value={money.format(totals.today.total)} tone={totals.today.count ? "today" : undefined}
          note={totals.today.count ? `${plural(totals.today.count, "conta")}${totals.today.invoices.length ? ` · NF ${totals.today.invoices.join(" e ")}` : ""}` : "nada para hoje"} />
        <Kpi label="Próximos 7 dias" value={money.format(totals.week.total)} note={totals.week.count ? plural(totals.week.count, "conta") : "nada na semana"} />
        <Kpi label="Vencido" value={money.format(totals.late.total)} tone={totals.late.count ? "late" : undefined} note={totals.late.count ? plural(totals.late.count, "conta") : "nada atrasado"} />
        <Kpi label="Total em aberto" value={money.format(totals.open.total)} note={plural(totals.open.count, "conta")} />
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <div role="group" aria-label="Mostrar" className="inline-flex overflow-hidden rounded-lg border border-[#d9e1e8] bg-[#fff]">
          {([["open", "Em aberto"], ["paid", "Pagas"], ["all", "Todas"]] as Array<[BoardView, string]>).map(([key, label]) => (
            <button key={key} type="button" aria-pressed={view === key} onClick={() => setView(key)}
              className={`border-r border-[#d9e1e8] px-3 py-1.5 text-[12.5px] font-semibold last:border-r-0 ${view === key ? "bg-[#e8f1fb] text-[#0a6ed1]" : "text-[#556b82] hover:bg-[#f7f9fb]"}`}>
              {label}
            </button>
          ))}
        </div>
        {totals.cancelled > 0 && (
          <label className="inline-flex items-center gap-1.5 text-[12.5px] text-[#556b82]">
            <input type="checkbox" checked={showCancelled} onChange={(e) => setShowCancelled(e.target.checked)} className="size-4 accent-[#0a6ed1]" />
            mostrar canceladas ({totals.cancelled})
          </label>
        )}
        <label className="relative ml-auto w-full sm:w-[320px]">
          <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-[#8396a8]" />
          <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Buscar por nº da conta, NF ou fornecedor"
            className="w-full rounded-lg border border-[#d9e1e8] bg-[#fff] py-2 pl-9 pr-3 text-[13px] outline-none focus:border-[#0a6ed1]" />
        </label>
      </div>

      <div className="overflow-hidden rounded-xl border border-[#d9e1e8] bg-[#fff]">
        <div className="hidden grid-cols-[84px_minmax(0,1.5fr)_88px_minmax(176px,1.3fr)_92px_108px_108px_96px_188px] gap-3 border-b border-[#d9e1e8] px-4 py-2.5 text-[11px] font-bold uppercase tracking-[.05em] text-[#556b82] lg:grid">
          <span>Nº da conta</span><span>Fornecedor</span><span>NF</span><span>Origem</span><span>Vencimento</span>
          <span className="text-right">Valor</span><span className="text-right">Em aberto</span><span>Status</span><span />
        </div>
        {loading ? (
          <p className="p-10 text-center text-sm text-[#556b82]">Carregando contas…</p>
        ) : groups.length === 0 ? (
          <p className="p-10 text-center text-sm text-[#556b82]">{query ? "Nenhuma conta encontrada para essa busca." : "Nenhuma conta nesta visão."}</p>
        ) : (
          groups.map((group) => (
            <section key={group.key}>
              <h3 className="flex items-center gap-2 border-b border-[#d9e1e8] px-4 py-2 text-[12px] font-bold">
                {group.tone !== "done" && <i className={`inline-block size-2 rounded-full ${group.tone === "late" ? "bg-[#aa0808]" : group.tone === "today" ? "bg-[#e76500]" : "bg-[#0a6ed1]"}`} />}
                {group.title} · {plural(group.rows.length, "conta")}
                {group.tone !== "done" && <> · {money.format(group.total)}</>}
              </h3>
              {(group.rows as T[]).map((row) => (
                <Row key={row.id} row={row} today={today} onPay={onPay} onSend={onSend} />
              ))}
            </section>
          ))
        )}
      </div>
    </div>
  );
}

function Row<T extends BoardPayable>({ row, today, onPay, onSend }: { row: T; today: string; onPay: (row: T) => void; onSend: (row: T) => void }) {
  const status = statusOf(row, today);
  const origin = originOf(row);
  const settled = isSettled(row);
  const cancelled = row.status === "CANCELLED";
  const invoices = row.invoiceNumbers ?? [];
  return (
    <div className={`grid grid-cols-2 gap-x-3 gap-y-1.5 border-b border-[#eef1f4] px-4 py-3 text-[13px] last:border-b-0 lg:grid-cols-[84px_minmax(0,1.5fr)_88px_minmax(176px,1.3fr)_92px_108px_108px_96px_188px] lg:items-center ${cancelled ? "opacity-60" : ""}`}>
      <span className="font-mono text-[12.5px] font-bold">{row.accountNumber ?? "—"}</span>
      <span className="col-span-2 min-w-0 lg:col-span-1">
        <b className="line-clamp-2 block" title={payee(row)}>{payee(row)}</b>
        <span className="block truncate text-[12px] text-[#556b82]">{categoryLabel(row.category)}{row.costCenter?.name ? ` · ${row.costCenter.name}` : ""}</span>
      </span>
      <span className="flex flex-wrap gap-1">
        {invoices.length ? invoices.map((nf) => (
          <span key={nf} className="rounded-md border border-[#cfe3f8] bg-[#f3f8fd] px-1.5 py-0.5 text-[12px] font-bold text-[#0a6ed1]">NF {nf}</span>
        )) : <span className="text-[12px] text-[#8396a8]">sem NF</span>}
      </span>
      <span className="min-w-0">
        <span className="block truncate">{origin.title}</span>
        {origin.detail && <span className="block truncate text-[12px] text-[#556b82]">{origin.detail}</span>}
      </span>
      <span className="tabular-nums">{dateBr(row.dueDate)}</span>
      <span className="tabular-nums lg:text-right">{money.format(Number(row.amount || 0))}</span>
      <span className="font-bold tabular-nums lg:text-right">{money.format(Number(row.openAmount || 0))}</span>
      <span><span className={`inline-block rounded-full px-2.5 py-0.5 text-[12px] font-semibold ${TONE[status.tone]}`}>{status.label}</span></span>
      <span className="col-span-2 flex justify-end gap-1.5 lg:col-span-1">
        {settled ? (
          <span className="text-[12px] text-[#8396a8]">{cancelled ? "Não será paga" : "Concluído"}</span>
        ) : (
          <>
            <button type="button" onClick={() => onSend(row)} title="Enviar para pagamento"
              className="inline-flex min-h-9 items-center gap-1 whitespace-nowrap rounded-lg bg-[#0a6ed1] px-2.5 text-[12px] font-semibold text-white hover:bg-[#0858a8]">
              <Send size={13} /> Pagar
            </button>
            <button type="button" data-bbos-write-action onClick={() => onPay(row)}
              className="min-h-9 whitespace-nowrap rounded-lg border border-[#d9e1e8] px-2.5 text-[12px] font-semibold text-[#1d2d3e] hover:bg-[#f7f9fb]">
              Dar baixa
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
