"use client";

import * as React from "react";
import { createPortal } from "react-dom";
import { Copy, Landmark, QrCode, Send, X } from "lucide-react";
import { originOf, payee, type BoardPayable } from "@/lib/payables-board";

type BankAccount = {
  id: string;
  bankName: string;
  bankCode?: string | null;
  agency?: string | null;
  accountNumber?: string | null;
  accountType?: string | null;
  holderName: string;
  holderTaxId: string;
  pixKey?: string | null;
  pixType?: string | null;
};

const money = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
const dateBr = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;
const PIX_TYPES = [["CNPJ", "CNPJ"], ["CPF", "CPF"], ["EMAIL", "E-mail"], ["PHONE", "Telefone"], ["RANDOM", "Chave aleatória"]] as const;
const masked = (value?: string | null) => !!value && value.includes("•");

/**
 * "Enviar para pagamento": gathers what the bank needs (payee, Pix or account, amount, NF)
 * so the bill can be paid now by copying the data, and later sent straight to the bank.
 */
export function PayableSendDrawer({ row, onClose, onPaid }: { row: BoardPayable; onClose: () => void; onPaid: () => void }) {
  const supplierId = row.supplier?.id ?? null;
  const [accounts, setAccounts] = React.useState<BankAccount[] | null>(supplierId ? null : []);
  const [error, setError] = React.useState("");
  const [copied, setCopied] = React.useState("");
  const [adding, setAdding] = React.useState(false);

  const load = React.useCallback(async () => {
    if (!supplierId) return;
    setError("");
    try {
      const response = await fetch(`/api/green-coffee-purchases/suppliers/${supplierId}/bank-accounts`, { credentials: "include", cache: "no-store" });
      const body = await response.json().catch(() => []);
      if (!response.ok) throw new Error(body?.message ?? "Não foi possível ler os dados de pagamento.");
      setAccounts(Array.isArray(body) ? body : []);
    } catch (cause) {
      setAccounts([]);
      setError(cause instanceof Error ? cause.message : "Não foi possível ler os dados de pagamento.");
    }
  }, [supplierId]);
  React.useEffect(() => { void load(); }, [load]);

  const invoices = row.invoiceNumbers ?? [];
  const origin = originOf(row);
  const amount = Number(row.openAmount || 0);
  const reference = [row.accountNumber, invoices.length ? `NF ${invoices.join("/")}` : null].filter(Boolean).join(" · ");

  const copy = async (label: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(label);
      window.setTimeout(() => setCopied(""), 1800);
    } catch {
      setError("Não foi possível copiar. Selecione o texto e copie manualmente.");
    }
  };

  const [mounted, setMounted] = React.useState(false);
  React.useEffect(() => setMounted(true), []);
  if (!mounted) return null;
  return createPortal(
    <div data-bbos-theme className="fixed inset-0 z-[200] flex justify-end bg-[rgba(29,45,62,.35)]" role="dialog" aria-modal="true" aria-label="Enviar para pagamento" onClick={onClose}>
      <aside className="flex h-full w-full max-w-[480px] flex-col overflow-y-auto bg-[#fff] text-[#1d2d3e] shadow-xl" onClick={(e) => e.stopPropagation()}>
        <header className="flex items-start justify-between gap-3 border-b border-[#d9e1e8] px-5 py-4">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-[.06em] text-[#556b82]">Enviar para pagamento</p>
            <h2 className="mt-0.5 text-[18px] font-bold">{row.accountNumber ?? "Conta"} · {money.format(amount)}</h2>
            <p className="text-[12.5px] text-[#556b82]">{payee(row)}</p>
          </div>
          <button type="button" onClick={onClose} aria-label="Fechar" className="rounded-lg p-1.5 text-[#556b82] hover:bg-[#f7f9fb]"><X size={18} /></button>
        </header>

        <div className="space-y-4 px-5 py-4">
          <dl className="grid grid-cols-2 gap-x-4 gap-y-2 rounded-xl border border-[#d9e1e8] p-3.5 text-[13px]">
            <Item label="Valor a pagar" value={<b>{money.format(amount)}</b>} />
            <Item label="Vencimento" value={dateBr(row.dueDate)} />
            <Item label="Nota fiscal" value={invoices.length ? invoices.map((nf) => `NF ${nf}`).join(", ") : "sem NF"} />
            <Item label="Origem" value={`${origin.title}${origin.detail ? ` · ${origin.detail}` : ""}`} />
          </dl>

          <section>
            <h3 className="mb-2 text-[13px] font-bold">Pagar para</h3>
            {accounts === null ? (
              <p className="text-[13px] text-[#556b82]">Lendo os dados de pagamento…</p>
            ) : !supplierId ? (
              <p className="rounded-xl border border-[#d9e1e8] p-3.5 text-[13px] text-[#556b82]">Esta conta não tem fornecedor ligado. Para enviar ao banco, ligue um fornecedor com Pix ou conta cadastrados.</p>
            ) : accounts.length === 0 || adding ? (
              <BankForm supplierId={supplierId} holderSuggestion={row.supplier?.name ?? ""} onSaved={() => { setAdding(false); void load(); }} onCancel={accounts.length ? () => setAdding(false) : undefined} />
            ) : (
              <div className="space-y-2">
                {accounts.map((account) => {
                  const pix = account.pixKey;
                  const bank = [account.bankCode ? `${account.bankName} (${account.bankCode})` : account.bankName, account.agency && `ag. ${account.agency}`, account.accountNumber && `conta ${account.accountNumber}`].filter(Boolean).join(" · ");
                  const hidden = masked(pix) || masked(account.accountNumber);
                  return (
                    <div key={account.id} className="rounded-xl border border-[#d9e1e8] p-3.5 text-[13px]">
                      <p className="font-semibold">{account.holderName}</p>
                      <p className="text-[12px] text-[#556b82]">{account.holderTaxId}</p>
                      {pix && (
                        <div className="mt-2 flex items-center justify-between gap-2 rounded-lg bg-[#f3f8fd] px-3 py-2">
                          <span className="min-w-0"><span className="flex items-center gap-1 text-[11px] font-bold uppercase tracking-[.05em] text-[#0a6ed1]"><QrCode size={12} /> Pix {account.pixType ? `· ${PIX_TYPES.find(([k]) => k === account.pixType)?.[1] ?? account.pixType}` : ""}</span><span className="block truncate font-mono text-[13px]">{pix}</span></span>
                          {!hidden && <CopyButton label="Copiar Pix" done={copied === `pix-${account.id}`} onClick={() => copy(`pix-${account.id}`, pix)} />}
                        </div>
                      )}
                      {(account.agency || account.accountNumber) && (
                        <div className="mt-2 flex items-center justify-between gap-2 rounded-lg border border-[#eef1f4] px-3 py-2">
                          <span className="min-w-0"><span className="flex items-center gap-1 text-[11px] font-bold uppercase tracking-[.05em] text-[#556b82]"><Landmark size={12} /> Conta bancária</span><span className="block truncate text-[13px]">{bank}</span></span>
                          {!hidden && <CopyButton label="Copiar" done={copied === `bank-${account.id}`} onClick={() => copy(`bank-${account.id}`, `${account.holderName}\n${account.holderTaxId}\n${bank}`)} />}
                        </div>
                      )}
                      {hidden && <p className="mt-2 text-[12px] text-[#556b82]">Dados ocultos: só o financeiro vê a chave e a conta completas.</p>}
                    </div>
                  );
                })}
                <button type="button" onClick={() => setAdding(true)} className="text-[12.5px] font-semibold text-[#0a6ed1] hover:underline">+ cadastrar outra chave ou conta</button>
              </div>
            )}
          </section>

          {reference && (
            <div className="flex items-center justify-between gap-2 rounded-xl border border-[#d9e1e8] px-3.5 py-2.5 text-[13px]">
              <span><span className="block text-[11px] font-bold uppercase tracking-[.05em] text-[#556b82]">Descrição no comprovante</span>{reference}</span>
              <CopyButton label="Copiar" done={copied === "ref"} onClick={() => copy("ref", reference)} />
            </div>
          )}

          {error && <p className="rounded-lg bg-[#fbeaea] px-3 py-2 text-[12.5px] text-[#aa0808]">{error}</p>}
        </div>

        <footer className="mt-auto space-y-2 border-t border-[#d9e1e8] px-5 py-4">
          <button type="button" disabled className="flex w-full items-center justify-center gap-2 rounded-lg bg-[#0a6ed1] px-4 py-2.5 text-[13.5px] font-semibold text-white opacity-50" title="Liga quando o envio de pagamentos pelo banco for ativado">
            <Send size={15} /> Enviar ao banco
          </button>
          <p className="text-center text-[11.5px] text-[#556b82]">O envio direto ao banco liga quando a integração de pagamentos for ativada. Por enquanto, copie os dados, pague no app do banco e dê a baixa.</p>
          <button type="button" onClick={onPaid} className="w-full rounded-lg border border-[#d9e1e8] px-4 py-2.5 text-[13.5px] font-semibold hover:bg-[#f7f9fb]">Já paguei · dar baixa</button>
        </footer>
      </aside>
    </div>,
    document.querySelector("[data-bbos-app-shell]") ?? document.body,
  );
}

function BankForm({ supplierId, holderSuggestion, onSaved, onCancel }: { supplierId: string; holderSuggestion: string; onSaved: () => void; onCancel?: () => void }) {
  const [form, setForm] = React.useState({ bankName: "", bankCode: "", agency: "", accountNumber: "", holderName: holderSuggestion, holderTaxId: "", pixType: "CNPJ", pixKey: "" });
  const [saving, setSaving] = React.useState(false);
  const [error, setError] = React.useState("");
  const set = (key: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setForm({ ...form, [key]: e.target.value });

  const save = async () => {
    if (!form.holderName.trim() || !form.holderTaxId.trim()) return setError("Informe o titular e o CPF/CNPJ do titular.");
    if (!form.pixKey.trim() && !form.accountNumber.trim()) return setError("Informe uma chave Pix ou a conta bancária.");
    setSaving(true);
    setError("");
    try {
      const response = await fetch(`/api/green-coffee-purchases/suppliers/${supplierId}/bank-accounts`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          bankName: form.bankName.trim() || "Pix",
          bankCode: form.bankCode.trim() || undefined,
          agency: form.agency.trim() || undefined,
          accountNumber: form.accountNumber.trim() || undefined,
          holderName: form.holderName.trim(),
          holderTaxId: form.holderTaxId.trim(),
          pixKey: form.pixKey.trim() || undefined,
          pixType: form.pixKey.trim() ? form.pixType : undefined,
        }),
      });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(body?.message ?? "Não foi possível salvar.");
      onSaved();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Não foi possível salvar.");
    } finally {
      setSaving(false);
    }
  };

  const input = "w-full rounded-lg border border-[#d9e1e8] px-3 py-2 text-[13px] outline-none focus:border-[#0a6ed1]";
  return (
    <div className="space-y-3 rounded-xl border border-[#d9e1e8] p-3.5 text-[13px]">
      <p className="text-[12.5px] text-[#556b82]">Ainda não há Pix nem conta para este fornecedor. Cadastre uma vez e fica salvo para os próximos pagamentos.</p>
      <div className="grid grid-cols-2 gap-2">
        <Labeled label="Titular"><input className={input} value={form.holderName} onChange={set("holderName")} /></Labeled>
        <Labeled label="CPF/CNPJ do titular"><input className={input} value={form.holderTaxId} onChange={set("holderTaxId")} /></Labeled>
        <Labeled label="Tipo de chave Pix"><select className={input} value={form.pixType} onChange={set("pixType")}>{PIX_TYPES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Labeled>
        <Labeled label="Chave Pix"><input className={input} value={form.pixKey} onChange={set("pixKey")} /></Labeled>
      </div>
      <details className="text-[12.5px]">
        <summary className="cursor-pointer font-semibold text-[#0a6ed1]">ou conta bancária (TED)</summary>
        <div className="mt-2 grid grid-cols-2 gap-2">
          <Labeled label="Banco"><input className={input} value={form.bankName} onChange={set("bankName")} /></Labeled>
          <Labeled label="Código do banco"><input className={input} value={form.bankCode} onChange={set("bankCode")} inputMode="numeric" /></Labeled>
          <Labeled label="Agência"><input className={input} value={form.agency} onChange={set("agency")} inputMode="numeric" /></Labeled>
          <Labeled label="Conta com dígito"><input className={input} value={form.accountNumber} onChange={set("accountNumber")} /></Labeled>
        </div>
      </details>
      {error && <p className="text-[12.5px] text-[#aa0808]">{error}</p>}
      <div className="flex justify-end gap-2">
        {onCancel && <button type="button" onClick={onCancel} className="rounded-lg px-3 py-2 text-[12.5px] font-semibold text-[#556b82]">Cancelar</button>}
        <button type="button" data-bbos-write-action disabled={saving} onClick={save} className="rounded-lg bg-[#0a6ed1] px-3.5 py-2 text-[12.5px] font-semibold text-white disabled:opacity-50">{saving ? "Salvando…" : "Salvar dados de pagamento"}</button>
      </div>
    </div>
  );
}

function Item({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-[11px] font-bold uppercase tracking-[.05em] text-[#556b82]">{label}</dt>
      <dd className="truncate">{value}</dd>
    </div>
  );
}

function Labeled({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block min-w-0">
      <span className="mb-1 block text-[11.5px] font-semibold text-[#556b82]">{label}</span>
      {children}
    </label>
  );
}

function CopyButton({ label, done, onClick }: { label: string; done: boolean; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className="inline-flex shrink-0 items-center gap-1 rounded-md border border-[#d9e1e8] bg-[#fff] px-2 py-1 text-[12px] font-semibold text-[#0a6ed1] hover:bg-[#f7f9fb]">
      <Copy size={12} /> {done ? "Copiado" : label}
    </button>
  );
}
