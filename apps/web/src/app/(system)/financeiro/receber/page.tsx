"use client";

import * as React from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { CheckCircle2, Copy, Printer, X } from "lucide-react";
import { Badge } from "@bbos/ui";
import { getApiBaseUrl } from "@/lib/api-url";
import { spDay } from "@/lib/receivable-agenda";
import { ReceivablesBoard } from "@/components/receivables-board";
import { formatDigitableLine, itfBars } from "@/lib/boleto-barcode";

type Payment = {
  id: string;
  amount: number | string;
  paidAt: string;
  method: string;
  notes?: string | null;
};

type Receivable = {
  id: string;
  invoiceId?: string | null;
  issueDate: string;
  dueDate: string;
  amount: number | string;
  openAmount: number | string;
  status: string;
  invoiceNumber?: string | null;
  accountNumber?: string | null;
  customer?: { name?: string | null } | null;
  salesOrder?: { code?: string | null; orderNumber?: string | null } | null;
  payments?: Payment[];
};

type FinancialAccount = {
  id: string;
  name: string;
  currency: string;
  financialInstitution?: { name?: string | null } | null;
};

type Boleto = {
  id: string;
  accountsReceivableId: string;
  mode: "teste" | "sandbox" | "producao";
  status: "ISSUED" | "PAID" | "CANCELLED";
  ourNumber: string;
  digitableLine: string;
  barcode: string;
  pixCopyPaste: string | null;
  amount: string;
  dueDate: string;
  issuedByName: string | null;
  paidAt: string | null;
};
type BoletoMode = Boleto["mode"];


const API = `${getApiBaseUrl()}/finance`;
const money = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
const date = new Intl.DateTimeFormat("pt-BR");
const field = "mt-1.5 min-h-11 w-full rounded-lg border border-[#d9e1e8] bg-[#fff] px-3 text-[14px] font-normal text-[#1d2d3e] outline-none transition focus:border-[#0a6ed1]";

function localDate() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
}

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, { credentials: "include", cache: "no-store", ...init });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(body.message ?? "Não foi possível concluir a operação.");
  return body;
}

export default function ReceivablesPage() {
  const [rows, setRows] = React.useState<Receivable[]>([]);
  const [accounts, setAccounts] = React.useState<FinancialAccount[]>([]);
  const [status, setStatus] = React.useState<"loading" | "ready" | "error">("loading");
  const [selected, setSelected] = React.useState<Receivable | null>(null);
  const [notice, setNotice] = React.useState("");
  const [boletos, setBoletos] = React.useState<Boleto[]>([]);
  const [boletoMode, setBoletoMode] = React.useState<BoletoMode>("teste");
  const [boletoFor, setBoletoFor] = React.useState<Receivable | null>(null);

  const load = React.useCallback(async () => {
    setStatus("loading");
    try {
      const [nextRows, nextAccounts] = await Promise.all([
        request<Receivable[]>(`${API}/receivables`),
        request<FinancialAccount[]>(`${API}/accounts`),
      ]);
      setRows(Array.isArray(nextRows) ? nextRows : []);
      setAccounts(Array.isArray(nextAccounts) ? nextAccounts : []);
      setStatus("ready");
      // Boletos are optional: the page works the same if this call fails.
      request<{ mode: BoletoMode; boletos: Boleto[] }>(`${API}/boletos`)
        .then((result) => { setBoletos(result.boletos ?? []); setBoletoMode(result.mode ?? "teste"); })
        .catch(() => setBoletos([]));
    } catch {
      setRows([]);
      setAccounts([]);
      setStatus("error");
    }
  }, []);

  React.useEffect(() => { void load(); }, [load]);

  const boletoOf = (row: Receivable) => boletos.find((item) => item.accountsReceivableId === row.id && item.status !== "CANCELLED");

  return (
    <div className="mx-auto max-w-[1500px] space-y-5 pb-12">
      <header className="flex flex-wrap items-end justify-between gap-4 text-[#1d2d3e]">
        <div>
          <h1 className="text-[26px] font-bold leading-tight">Contas a receber</h1>
          <p className="mt-1 text-[13.5px] text-[#556b82]">
            Cada título com seu número, a nota fiscal e o pedido. Os vencidos ficam no topo para cobrar primeiro.
          </p>
        </div>
      </header>

      {notice && (
        <div className="flex items-center gap-2 rounded-lg border border-[#cfe5d4] bg-[#f3faf4] px-3 py-2.5 text-[13px] text-[#256f3a]">
          <CheckCircle2 size={16} /> {notice}
        </div>
      )}

      <ReceivablesBoard
        rows={rows}
        today={spDay(new Date())}
        loading={status === "loading"}
        failed={status === "error"}
        boletoLabel={(row) => {
          const boleto = boletoOf(row);
          return boleto ? (boleto.status === "PAID" ? "Boleto pago" : "Ver boleto") : "Boleto";
        }}
        onReceive={(row) => { setNotice(""); setSelected(row); }}
        onBoleto={(row) => { setNotice(""); setBoletoFor(row); }}
      />

      {boletoFor && (
        <BoletoDialog
          receivable={boletoFor}
          mode={boletoMode}
          boleto={boletos.find((item) => item.accountsReceivableId === boletoFor.id && item.status !== "CANCELLED") ?? null}
          onClose={() => setBoletoFor(null)}
          onChanged={(next, message) => {
            setBoletos((list) => [next, ...list.filter((item) => item.id !== next.id)]);
            if (message) setNotice(message);
          }}
          onCancelled={(id) => { setBoletos((list) => list.filter((item) => item.id !== id)); setBoletoFor(null); setNotice("Boleto de teste cancelado."); }}
        />
      )}

      {selected && (
        <ReceiptDialog
          receivable={selected}
          accounts={accounts}
          onClose={() => setSelected(null)}
          onDone={async (message) => {
            setSelected(null);
            setNotice(message);
            await load();
          }}
        />
      )}
    </div>
  );
}

function ReceiptDialog({ receivable, accounts, onClose, onDone }: { receivable: Receivable; accounts: FinancialAccount[]; onClose: () => void; onDone: (message: string) => Promise<void> }) {
  // Conta do banco primeiro (a ordem alfabética punha uma conta digital como padrão).
  const [accountId, setAccountId] = React.useState(
    (accounts.find((a) => /ita[uú]|banco|bank/i.test(`${a.name} ${a.financialInstitution?.name ?? ""}`)) ??
      accounts.find((a) => !/frete|melhor envio|mercado pago/i.test(a.name)) ??
      accounts[0])?.id ?? "",
  );
  const [amount, setAmount] = React.useState(Number(receivable.openAmount).toFixed(2));
  const [paidAt, setPaidAt] = React.useState(localDate());
  const [method, setMethod] = React.useState("PIX");
  const [notes, setNotes] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState("");
  const [idempotencyKey] = React.useState(() => crypto.randomUUID());
  const openAmount = Number(receivable.openAmount);
  const numericAmount = Number(amount);
  const isFull = Number.isFinite(numericAmount) && Math.abs(numericAmount - openAmount) < 0.005;
  const valid = Boolean(accountId && paidAt && numericAmount > 0 && numericAmount <= openAmount);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!valid || busy) return;
    setBusy(true);
    setError("");
    try {
      const paidAtIso = (paidAt === localDate() ? new Date() : new Date(`${paidAt}T12:00:00`)).toISOString();
      await request(`${API}/receivables/${receivable.id}/payments`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          financialAccountId: accountId,
          amount: numericAmount,
          paidAt: paidAtIso,
          method,
          notes,
          idempotencyKey,
        }),
      });
      await onDone(isFull ? "Pagamento registrado. O título foi marcado como pago." : "Pagamento parcial registrado. O saldo em aberto foi atualizado.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Não foi possível registrar o pagamento.");
    } finally {
      setBusy(false);
    }
  }

  if (typeof document === "undefined") return null;
  return createPortal(
    <div data-bbos-theme className="fixed inset-0 z-[200] grid place-items-center bg-[rgba(29,45,62,.35)] p-4 text-[#1d2d3e]" role="dialog" aria-modal="true" aria-labelledby="receipt-dialog-title">
      <div className="max-h-[92vh] w-full max-w-xl overflow-y-auto rounded-xl bg-[#fff] shadow-xl">
        <header className="flex items-start justify-between border-b border-[#d9e1e8] px-5 py-4">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-[.06em] text-[#556b82]">Contas a receber{receivable.accountNumber ? ` · ${receivable.accountNumber}` : ""}</p>
            <h2 id="receipt-dialog-title" className="mt-0.5 text-[19px] font-bold">Registrar recebimento</h2>
          </div>
          <button type="button" aria-label="Fechar" onClick={onClose} disabled={busy} className="grid size-10 place-items-center rounded-lg text-[#556b82] hover:bg-[#f7f9fb]"><X size={17} /></button>
        </header>

        <form onSubmit={submit} className="p-5">
          <div className="rounded-lg border border-[#d9e1e8] p-4 text-[13px]">
            <p className="font-bold">{receivable.customer?.name ?? "Cliente não identificado"}</p>
            <p className="mt-1 text-[12.5px] text-[#556b82]">{[receivable.invoiceNumber ? `NF ${receivable.invoiceNumber}` : null, receivable.salesOrder?.orderNumber ?? receivable.salesOrder?.code].filter(Boolean).join(" · ") || "Documento não informado"}</p>
            <div className="mt-3 flex items-center justify-between border-t border-[#eef1f4] pt-3"><span className="text-[12.5px] text-[#556b82]">Saldo em aberto</span><strong>{money.format(openAmount)}</strong></div>
          </div>

          {accounts.length === 0 ? (
            <div className="mt-4 rounded-xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-900">
              Nenhuma conta financeira ativa está cadastrada. <Link href="/financeiro/bancos-contas" className="font-bold underline">Cadastre uma conta antes de registrar a baixa.</Link>
            </div>
          ) : (
            <div className="mt-5 grid gap-4 sm:grid-cols-2">
              <label className="text-[12.5px] font-semibold text-[#556b82] sm:col-span-2">Conta de recebimento
                <select value={accountId} onChange={(event) => setAccountId(event.target.value)} required className={field}>
                  <option value="">Selecione</option>
                  {accounts.map((account) => <option key={account.id} value={account.id}>{account.financialInstitution?.name ?? "Sem banco"} · {account.name} ({account.currency})</option>)}
                </select>
              </label>
              <label className="text-[12.5px] font-semibold text-[#556b82]">Valor recebido
                <input type="number" min="0.01" max={openAmount} step="0.01" value={amount} onChange={(event) => setAmount(event.target.value)} required className={field} />
              </label>
              <label className="text-[12.5px] font-semibold text-[#556b82]">Data do recebimento
                <input type="date" max={localDate()} value={paidAt} onChange={(event) => setPaidAt(event.target.value)} required className={field} />
              </label>
              <label className="text-[12.5px] font-semibold text-[#556b82] sm:col-span-2">Forma de pagamento
                <select value={method} onChange={(event) => setMethod(event.target.value)} className={field}>
                  <option value="PIX">Pix</option>
                  <option value="BANK_TRANSFER">Transferência bancária</option>
                  <option value="CASH">Dinheiro</option>
                  <option value="CREDIT_CARD">Cartão de crédito</option>
                  <option value="DEBIT_CARD">Cartão de débito</option>
                  <option value="BOLETO">Boleto</option>
                  <option value="OTHER">Outro</option>
                </select>
              </label>
              <label className="text-[12.5px] font-semibold text-[#556b82] sm:col-span-2">Observação (opcional)
                <textarea value={notes} onChange={(event) => setNotes(event.target.value)} maxLength={500} rows={3} placeholder="Ex.: comprovante, referência bancária ou observação interna" className={`${field} py-3`} />
              </label>
            </div>
          )}

          <p className="mt-4 text-[12px] leading-relaxed text-[#556b82]">A confirmação cria o pagamento e a movimentação financeira no histórico. Se o valor for menor que o saldo, o título permanecerá parcialmente pago.</p>
          {error && <p className="mt-3 rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-800">{error}</p>}
          <footer className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <button type="button" onClick={onClose} disabled={busy} className="min-h-10 rounded-lg border border-[#d9e1e8] px-4 text-[13.5px] font-semibold text-[#1d2d3e] hover:bg-[#f7f9fb]">Cancelar</button>
            <button type="submit" disabled={!valid || busy || accounts.length === 0} className="min-h-10 rounded-lg bg-[#0a6ed1] px-5 text-[13.5px] font-semibold text-white hover:bg-[#0858a8] disabled:cursor-not-allowed disabled:opacity-50">
              {busy ? "Registrando…" : isFull ? "Confirmar e marcar como pago" : "Registrar pagamento parcial"}
            </button>
          </footer>
        </form>
      </div>
    </div>,
    document.querySelector("[data-bbos-app-shell]") ?? document.body,
  );
}

const MODE_TEXT: Record<BoletoMode, string> = {
  teste: "Modo teste: nada é enviado ao Itaú e nenhuma conta é baixada.",
  sandbox: "Ambiente de testes do Itaú (sandbox): o boleto não vale para pagamento.",
  producao: "Boleto real, registrado no Itaú.",
};

function dateInput(value: string) {
  const due = new Date(value);
  const today = localDate();
  const iso = `${due.getFullYear()}-${String(due.getMonth() + 1).padStart(2, "0")}-${String(due.getDate()).padStart(2, "0")}`;
  return iso < today ? today : iso;
}

function BarcodeSvg({ digits }: { digits: string }) {
  const { bars, width } = itfBars(digits);
  return (
    <svg viewBox={`0 0 ${width} 50`} preserveAspectRatio="none" className="h-14 w-full max-w-[520px]" role="img" aria-label="Código de barras do boleto">
      {bars.map(([x, w], index) => <rect key={index} x={x} y={0} width={w} height={50} fill="#111" />)}
    </svg>
  );
}

/** Gera, mostra e imprime o boleto com Pix de uma conta a receber. */
function BoletoDialog({ receivable, mode, boleto, onClose, onChanged, onCancelled }: {
  receivable: Receivable;
  mode: BoletoMode;
  boleto: Boleto | null;
  onClose: () => void;
  onChanged: (boleto: Boleto, message?: string) => void;
  onCancelled: (id: string) => void;
}) {
  const [dueDate, setDueDate] = React.useState(dateInput(receivable.dueDate));
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState("");
  const [copied, setCopied] = React.useState("");
  const shown = boleto;
  const isTest = (shown?.mode ?? mode) !== "producao";
  const customer = receivable.customer?.name ?? "Cliente";

  const run = async (action: () => Promise<void>) => {
    setBusy(true);
    setError("");
    try { await action(); } catch (reason) { setError(reason instanceof Error ? reason.message : "Não foi possível concluir."); } finally { setBusy(false); }
  };
  const issue = () => run(async () => {
    const result = await request<{ boleto: Boleto }>(`${API}/boletos`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ receivableId: receivable.id, dueDate }) });
    onChanged(result.boleto, `Boleto ${result.boleto.mode === "producao" ? "emitido" : "de teste gerado"} para ${customer}.`);
  });
  const simulate = () => run(async () => {
    if (!shown) return;
    const result = await request<{ boleto: Boleto; message: string }>(`${API}/boletos/${shown.id}/simulate-payment`, { method: "POST" });
    onChanged(result.boleto, result.message);
  });
  const cancel = () => run(async () => {
    if (!shown) return;
    await request(`${API}/boletos/${shown.id}/cancel`, { method: "POST" });
    onCancelled(shown.id);
  });
  const copy = async (text: string, what: string) => {
    try { await navigator.clipboard.writeText(text); setCopied(what); } catch { setCopied(""); }
  };

  if (typeof document === "undefined") return null;
  // Portal: the page sits in a stacking context below the mobile dock.
  return createPortal(
    <div data-bbos-theme className="fixed inset-0 z-[200] grid place-items-end bg-[rgba(29,45,62,.35)] p-0 text-[#1d2d3e] sm:place-items-center sm:p-4" role="dialog" aria-modal="true" aria-labelledby="boleto-dialog-title">
      <style>{"@media print{body *{visibility:hidden}.boleto-print,.boleto-print *{visibility:visible}.boleto-print{position:absolute;inset:0 auto auto 0;max-height:none!important;overflow:visible!important;box-shadow:none!important}}"}</style>
      <div className="boleto-print max-h-[92dvh] w-full max-w-2xl overflow-y-auto rounded-t-xl bg-[#fff] p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] shadow-xl sm:rounded-xl">
        <div className="flex items-start justify-between gap-3 print:hidden">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-[.06em] text-[#556b82]">{[receivable.accountNumber, customer].filter(Boolean).join(" · ")}</p>
            <h2 id="boleto-dialog-title" className="mt-1 text-lg font-bold">{shown ? "Boleto com Pix" : "Gerar boleto com Pix"}</h2>
          </div>
          <button type="button" aria-label="Fechar" onClick={onClose} disabled={busy} className="grid size-10 place-items-center rounded-lg text-[#556b82] hover:bg-[#f7f9fb]"><X size={17} /></button>
        </div>

        {isTest && <p className="mt-3 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs font-semibold text-amber-900">{MODE_TEXT[shown?.mode ?? mode]}</p>}

        {!shown ? (
          <div className="mt-4 space-y-4">
            <dl className="grid grid-cols-2 gap-3 text-sm">
              <div><dt className="text-xs text-stone-500">Valor em aberto</dt><dd className="text-lg font-bold">{money.format(Number(receivable.openAmount))}</dd></div>
              <div><dt className="text-xs text-[#556b82]">Pedido / NF</dt><dd className="font-semibold">{[receivable.salesOrder?.orderNumber ?? receivable.salesOrder?.code, receivable.invoiceNumber ? `NF ${receivable.invoiceNumber}` : null].filter(Boolean).join(" · ") || "—"}</dd></div>
            </dl>
            <label className="block text-xs font-bold text-stone-600">Vencimento do boleto
              <input type="date" min={localDate()} value={dueDate} onChange={(event) => setDueDate(event.target.value)} className={field} />
            </label>
            <p className="text-sm text-stone-700">Emitir boleto de <b>{money.format(Number(receivable.openAmount))}</b> para <b>{customer}</b>, vencimento <b>{date.format(new Date(`${dueDate}T12:00:00`))}</b>?</p>
            <p className="text-xs text-stone-500">O cliente precisa ter CPF/CNPJ, endereço, cidade, UF e CEP no cadastro.</p>
          </div>
        ) : (
          <div className="mt-4 rounded-xl border border-stone-200 p-4 text-sm">
            <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-stone-100 pb-3">
              <span className="text-base font-bold">Itaú <span className="font-mono text-stone-500">341-7</span></span>
              <span className="font-mono text-[13px] font-semibold tracking-tight">{formatDigitableLine(shown.digitableLine)}</span>
            </div>
            {isTest && <p className="mt-2 text-center text-xs font-black uppercase tracking-[.3em] text-amber-700">Boleto de teste · não pagar</p>}
            <dl className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
              <div><dt className="text-[11px] text-stone-500">Beneficiário</dt><dd className="font-semibold">Bispo Coffees Ltda</dd></div>
              <div><dt className="text-[11px] text-stone-500">Pagador</dt><dd className="font-semibold">{customer}</dd></div>
              <div><dt className="text-[11px] text-stone-500">Vencimento</dt><dd className="font-semibold">{date.format(new Date(shown.dueDate))}</dd></div>
              <div><dt className="text-[11px] text-stone-500">Valor</dt><dd className="font-bold">{money.format(Number(shown.amount))}</dd></div>
              <div><dt className="text-[11px] text-stone-500">{receivable.invoiceNumber ?? receivable.invoiceId ? "NF-e" : "Pedido"}</dt><dd className="font-semibold">{receivable.invoiceNumber ?? receivable.invoiceId ? `nº ${(receivable.invoiceNumber ?? receivable.invoiceId ?? "").replace(/^0+(?=\d)/, "")}` : receivable.salesOrder?.orderNumber ?? receivable.salesOrder?.code ?? "—"}</dd></div>
              <div><dt className="text-[11px] text-stone-500">Nosso número</dt><dd className="font-mono">109/{shown.ourNumber}</dd></div>
              <div><dt className="text-[11px] text-stone-500">Situação</dt><dd>{shown.status === "PAID" ? <Badge tone="success">Pago{shown.paidAt ? ` em ${date.format(new Date(shown.paidAt))}` : ""}</Badge> : <Badge tone="neutral">Em aberto</Badge>}</dd></div>
            </dl>
            <div className="mt-4"><BarcodeSvg digits={shown.barcode} /></div>
            {shown.pixCopyPaste && (
              <div className="mt-3 rounded-lg bg-stone-50 p-3">
                <p className="text-[11px] font-bold text-stone-500">Pix copia e cola</p>
                <p className="mt-1 break-all font-mono text-[11px]">{shown.pixCopyPaste}</p>
              </div>
            )}
          </div>
        )}

        {error && <p className="mt-3 rounded-xl border border-red-200 bg-red-50 p-3 text-xs font-semibold text-red-800" role="alert">{error}</p>}
        {copied && <p className="mt-3 text-xs font-semibold text-emerald-700" role="status">{copied} copiada.</p>}

        <div className="mt-5 flex flex-wrap justify-end gap-2 print:hidden">
          {!shown ? (
            <>
              <button type="button" onClick={onClose} disabled={busy} className="min-h-11 rounded-xl border px-4 text-sm font-bold text-stone-700">Cancelar</button>
              <button data-bbos-write-action type="button" onClick={issue} disabled={busy || !dueDate} className="min-h-11 rounded-xl bg-[#0a6ed1] px-5 text-sm font-semibold text-white hover:bg-[#0858a8] disabled:opacity-50">{busy ? "Gerando…" : mode === "producao" ? "Emitir boleto" : "Gerar boleto de teste"}</button>
            </>
          ) : (
            <>
              {shown.status === "ISSUED" && shown.mode === "teste" && (
                <>
                  <button data-bbos-write-action type="button" onClick={cancel} disabled={busy} className="min-h-11 rounded-xl border px-4 text-sm font-bold text-stone-700">Cancelar boleto</button>
                  <button data-bbos-write-action type="button" onClick={simulate} disabled={busy} className="min-h-11 rounded-xl border border-amber-300 bg-amber-50 px-4 text-sm font-bold text-amber-900">Simular pagamento</button>
                </>
              )}
              {shown.pixCopyPaste && <button type="button" onClick={() => copy(shown.pixCopyPaste!, "Chave Pix")} className="inline-flex min-h-11 items-center gap-2 rounded-xl border px-4 text-sm font-bold text-stone-700"><Copy size={15} /> Copiar Pix</button>}
              <button type="button" onClick={() => copy(shown.digitableLine, "Linha digitável")} className="inline-flex min-h-11 items-center gap-2 rounded-xl border px-4 text-sm font-bold text-stone-700"><Copy size={15} /> Copiar linha</button>
              <button type="button" onClick={() => window.print()} className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-[#0a6ed1] px-5 text-sm font-semibold text-white hover:bg-[#0858a8]"><Printer size={15} /> Imprimir / PDF</button>
            </>
          )}
        </div>
      </div>
    </div>,
    document.querySelector("[data-bbos-app-shell]") ?? document.body,
  );
}
