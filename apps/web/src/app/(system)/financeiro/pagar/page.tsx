"use client";

import * as React from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import {
  CheckCircle2,
  CircleDollarSign,
  FileText,
  Link2,
  Plus,
  Repeat2,
  WalletCards,
  X,
} from "lucide-react";
import { PayablesBoard } from "@/components/payables-board";
import { PayableSendDrawer } from "@/components/payable-send-drawer";
import type { BoardPayable } from "@/lib/payables-board";

type Payable = BoardPayable & {
  id: string;
  description: string;
  category: string;
  issueDate: string;
  competenceDate?: string | null;
  dueDate: string;
  amount: number | string;
  openAmount: number | string;
  status: string;
  notes?: string | null;
  documentNumber?: string | null;
  recurrenceIndex?: number | null;
  recurrenceCount?: number | null;
  supplier?: { id?: string; name?: string | null } | null;
  costCenter?: { name?: string | null } | null;
  costEvent?: { id: string } | null;
};

type ExpenseOptions = {
  suppliers: Array<{ id: string; name: string }>;
  costCenters: Array<{
    id: string;
    code: string;
    name: string;
    category: "INDUSTRIAL" | "LOGISTICS_INVENTORY" | "CORPORATE";
  }>;
  accounts: Array<{ id: string; name: string; type: string; currency: string }>;
};

const categories = [
  "Água",
  "Energia elétrica",
  "Gás",
  "Insumos / material de consumo",
  "Embalagens",
  "Manutenção",
  "Aluguel",
  "Internet / telefonia",
  "Contabilidade",
  "Funcionários / salários",
  "Encargos trabalhistas",
  "Frete / logística",
  "Impostos e taxas",
  "Serviços terceirizados",
  "Despesa administrativa",
  "Segurança",
  "Outras despesas",
];

const paymentMethods = [
  ["PIX", "Pix"],
  ["BANK_TRANSFER", "Transferência bancária"],
  ["BOLETO", "Boleto"],
  ["CREDIT_CARD", "Cartão de crédito"],
  ["DEBIT_CARD", "Cartão de débito"],
  ["CASH", "Dinheiro"],
  ["OTHER", "Outro"],
] as const;

const money = new Intl.NumberFormat("pt-BR", {
  style: "currency",
  currency: "BRL",
});
const today = () => {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/Sao_Paulo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());
  const value = Object.fromEntries(
    parts.map((part) => [part.type, part.value]),
  );
  return `${value.year}-${value.month}-${value.day}`;
};
const month = () => today().slice(0, 7);
const operationKey = () =>
  globalThis.crypto?.randomUUID?.() ??
  `expense-${Date.now()}-${Math.random().toString(16).slice(2)}`;

function initialForm() {
  return {
    description: "",
    category: "",
    amount: "",
    issueDate: today(),
    competence: month(),
    dueDate: today(),
    supplierId: "",
    costCenterId: "",
    notes: "",
    documentType: "",
    documentNumber: "",
    documentUrl: "",
    createCost: true,
    repeatMonthly: false,
    repeatCount: "12",
    paidNow: false,
    financialAccountId: "",
    paymentMethod: "PIX",
    paidAt: today(),
    idempotencyKey: operationKey(),
  };
}

function parseMoney(value: string) {
  const normalized = value.trim().replace(/\s/g, "");
  return normalized.includes(",")
    ? Number(normalized.replace(/\./g, "").replace(",", "."))
    : Number(normalized);
}

function recommendedCenter(category: string) {
  if (category === "Frete / logística") return "LOGISTICS_INVENTORY";
  if (
    [
      "Água",
      "Energia elétrica",
      "Gás",
      "Insumos / material de consumo",
      "Embalagens",
      "Manutenção",
    ].includes(category)
  )
    return "INDUSTRIAL";
  return "CORPORATE";
}

export default function PayablesPage() {
  const [rows, setRows] = React.useState<Payable[]>([]);
  const [options, setOptions] = React.useState<ExpenseOptions | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState("");
  const [message, setMessage] = React.useState("");
  const [showNew, setShowNew] = React.useState(false);
  const [saving, setSaving] = React.useState(false);
  const [form, setForm] = React.useState(initialForm);
  const [payable, setPayable] = React.useState<Payable | null>(null);
  const [paying, setPaying] = React.useState(false);
  const [sending, setSending] = React.useState<Payable | null>(null);
  const [payment, setPayment] = React.useState({
    amount: "",
    financialAccountId: "",
    method: "PIX",
    paidAt: today(),
    notes: "",
    idempotencyKey: operationKey(),
  });

  const load = React.useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const [payablesResponse, optionsResponse] = await Promise.all([
        fetch("/api/finance/payables", {
          credentials: "include",
          cache: "no-store",
        }),
        fetch("/api/finance/expense-options", {
          credentials: "include",
          cache: "no-store",
        }),
      ]);
      const payablesBody = await payablesResponse.json().catch(() => []);
      const optionsBody = await optionsResponse.json().catch(() => null);
      if (!payablesResponse.ok)
        throw new Error(
          payablesBody?.message ?? "Não foi possível carregar as despesas.",
        );
      if (!optionsResponse.ok)
        throw new Error(
          optionsBody?.message ??
            "Não foi possível carregar as opções financeiras.",
        );
      setRows(Array.isArray(payablesBody) ? payablesBody : []);
      setOptions(optionsBody);
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "Não foi possível carregar as despesas.",
      );
    } finally {
      setLoading(false);
    }
  }, []);

  React.useEffect(() => {
    void load();
  }, [load]);

  const changeCategory = (category: string) => {
    const suggested = options?.costCenters.find(
      (center) => center.category === recommendedCenter(category),
    );
    setForm((current) => ({
      ...current,
      category,
      costCenterId: suggested?.id ?? current.costCenterId,
    }));
  };

  const openNew = () => {
    setError("");
    setMessage("");
    setForm(initialForm());
    setShowNew(true);
  };

  const create = async () => {
    const amount = parseMoney(form.amount);
    if (!form.description.trim())
      return setError("Informe uma descrição para a despesa.");
    if (!form.category) return setError("Escolha uma categoria.");
    if (!Number.isFinite(amount) || amount <= 0)
      return setError("Informe um valor maior que zero.");
    if (form.createCost && !form.costCenterId)
      return setError("Selecione o centro de custo.");
    if (form.paidNow && !form.financialAccountId)
      return setError("Selecione a conta utilizada no pagamento.");
    setSaving(true);
    setError("");
    try {
      const response = await fetch("/api/finance/payables", {
        method: "POST",
        headers: { "content-type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          ...form,
          amount,
          competenceDate: `${form.competence}-01`,
          repeatCount: Number(form.repeatCount),
        }),
      });
      const body = await response.json().catch(() => ({}));
      if (!response.ok)
        throw new Error(body?.message ?? "Não foi possível lançar a despesa.");
      const created = Array.isArray(body?.payables) ? body.payables.length : 1;
      setShowNew(false);
      setMessage(
        created > 1
          ? `${created} compromissos mensais registrados com segurança.`
          : form.paidNow
            ? "Despesa e pagamento registrados com segurança."
            : "Despesa registrada em Contas a Pagar e Custos.",
      );
      await load();
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "Não foi possível lançar a despesa.",
      );
    } finally {
      setSaving(false);
    }
  };

  const openPayment = (row: Payable) => {
    setError("");
    setPayable(row);
    setPayment({
      amount: String(Number(row.openAmount || 0).toFixed(2)).replace(".", ","),
      // Conta do banco primeiro, não a primeira da lista em ordem alfabética.
      financialAccountId: (options?.accounts.find((a) => a.type === "BANK") ?? options?.accounts[0])?.id ?? "",
      method: "PIX",
      paidAt: today(),
      notes: "",
      idempotencyKey: operationKey(),
    });
  };

  const registerPayment = async () => {
    if (!payable) return;
    const amount = parseMoney(payment.amount);
    if (!Number.isFinite(amount) || amount <= 0)
      return setError("Informe um valor pago maior que zero.");
    if (!payment.financialAccountId)
      return setError("Selecione a conta utilizada no pagamento.");
    setPaying(true);
    setError("");
    try {
      const response = await fetch(
        `/api/finance/payables/${payable.id}/payments`,
        {
          method: "POST",
          headers: { "content-type": "application/json" },
          credentials: "include",
          // Envia o valor já convertido ("15,10" → 15.1); o texto com vírgula virava NaN na API.
          body: JSON.stringify({ ...payment, amount }),
        },
      );
      const body = await response.json().catch(() => ({}));
      if (!response.ok)
        throw new Error(
          body?.message ?? "Não foi possível registrar o pagamento.",
        );
      setPayable(null);
      setMessage(
        "Pagamento registrado e enviado para a conciliação financeira.",
      );
      await load();
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "Não foi possível registrar o pagamento.",
      );
    } finally {
      setPaying(false);
    }
  };

  return (
    <div className="mx-auto max-w-[1500px] space-y-5">
      <header className="flex flex-wrap items-end justify-between gap-4 text-[#1d2d3e]">
        <div>
          <h1 className="text-[26px] font-bold leading-tight">Contas a pagar</h1>
          <p className="mt-1 text-[13.5px] text-[#556b82]">
            Cada conta com seu número, a nota fiscal e de onde veio. Um lançamento alimenta financeiro, custos e conciliação.
          </p>
        </div>
        <button
          data-bbos-write-action
          onClick={openNew}
          className="inline-flex min-h-10 items-center gap-1.5 rounded-lg bg-[#0a6ed1] px-4 text-[13.5px] font-semibold text-white hover:bg-[#0858a8]"
        >
          <Plus size={16} /> Nova despesa
        </button>
      </header>

      {message && (
        <div className="flex items-center gap-2 rounded-lg border border-[#cfe5d4] bg-[#f3faf4] px-3 py-2.5 text-[13px] text-[#256f3a]">
          <CheckCircle2 size={17} /> {message}
        </div>
      )}
      {error && !showNew && !payable && <ErrorMessage>{error}</ErrorMessage>}

      <PayablesBoard rows={rows} today={today()} loading={loading} onPay={openPayment} onSend={setSending} />

      <p className="text-[12px] text-[#556b82]">
        Despesas gerais entram aqui. Café verde vem das Compras e notas com estoque entram pela caixa de notas, para não lançar duas vezes.
      </p>

      {sending && (
        <PayableSendDrawer
          row={sending}
          onClose={() => setSending(null)}
          onPaid={() => {
            const row = sending;
            setSending(null);
            openPayment(row);
          }}
        />
      )}

      {showNew && (
        <Drawer
          title="Nova despesa"
          subtitle="Registre uma vez; o BBOS distribui para financeiro e custos."
          onClose={() => setShowNew(false)}
        >
          <div className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Categoria">
                <select
                  value={form.category}
                  onChange={(event) => changeCategory(event.target.value)}
                >
                  <option value="">Selecione</option>
                  {categories.map((category) => (
                    <option key={category}>{category}</option>
                  ))}
                </select>
              </Field>
              <Field label="Valor (R$)">
                <div className="relative">
                  <CircleDollarSign
                    className="absolute left-3 top-3.5 text-stone-400"
                    size={16}
                  />
                  <input
                    className="pl-9"
                    inputMode="decimal"
                    value={form.amount}
                    onChange={(event) =>
                      setForm({ ...form, amount: event.target.value })
                    }
                    placeholder="0,00"
                  />
                </div>
              </Field>
            </div>
            <Field label="Descrição">
              <input
                value={form.description}
                onChange={(event) =>
                  setForm({ ...form, description: event.target.value })
                }
                placeholder="Ex.: Energia elétrica — novembro"
              />
            </Field>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Fornecedor / beneficiário">
                <select
                  value={form.supplierId}
                  onChange={(event) =>
                    setForm({ ...form, supplierId: event.target.value })
                  }
                >
                  <option value="">Não informado</option>
                  {options?.suppliers.map((supplier) => (
                    <option key={supplier.id} value={supplier.id}>
                      {supplier.name}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Centro de custo">
                <select
                  value={form.costCenterId}
                  onChange={(event) =>
                    setForm({ ...form, costCenterId: event.target.value })
                  }
                >
                  <option value="">Selecione</option>
                  {options?.costCenters.map((center) => (
                    <option key={center.id} value={center.id}>
                      {center.code} · {center.name}
                    </option>
                  ))}
                </select>
              </Field>
            </div>
            <div className="grid gap-4 sm:grid-cols-3">
              <Field label="Competência">
                <input
                  type="month"
                  value={form.competence}
                  onChange={(event) =>
                    setForm({ ...form, competence: event.target.value })
                  }
                />
              </Field>
              <Field label="Emissão">
                <input
                  type="date"
                  value={form.issueDate}
                  onChange={(event) =>
                    setForm({ ...form, issueDate: event.target.value })
                  }
                />
              </Field>
              <Field label="Vencimento">
                <input
                  type="date"
                  value={form.dueDate}
                  onChange={(event) =>
                    setForm({ ...form, dueDate: event.target.value })
                  }
                />
              </Field>
            </div>

            {["Embalagens", "Insumos / material de consumo"].includes(
              form.category,
            ) && (
              <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs leading-5 text-amber-900">
                Se este material controla saldo físico, prefira a{" "}
                <Link href="/notas-entrada" className="font-bold underline">
                  entrada pela NF-e
                </Link>
                . Use esta tela apenas para consumo sem estoque ou documento sem
                entrada fiscal.
              </div>
            )}

            <details className="rounded-lg border border-[#d9e1e8] bg-[#fff] p-3">
              <summary className="cursor-pointer text-sm font-bold text-stone-700">
                Documento, recorrência e outras opções
              </summary>
              <div className="mt-4 space-y-4">
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field label="Tipo de documento">
                    <select
                      value={form.documentType}
                      onChange={(event) =>
                        setForm({ ...form, documentType: event.target.value })
                      }
                    >
                      <option value="">Sem documento</option>
                      <option value="INVOICE">Nota fiscal</option>
                      <option value="UTILITY_BILL">Conta de consumo</option>
                      <option value="BOLETO">Boleto</option>
                      <option value="RECEIPT">Recibo</option>
                      <option value="OTHER">Outro</option>
                    </select>
                  </Field>
                  <Field label="Número / referência">
                    <input
                      value={form.documentNumber}
                      onChange={(event) =>
                        setForm({ ...form, documentNumber: event.target.value })
                      }
                      placeholder="Ex.: UC 123456 · nov/2026"
                    />
                  </Field>
                </div>
                <Field label="Link do documento ou anexo">
                  <div className="relative">
                    <Link2
                      className="absolute left-3 top-3.5 text-stone-400"
                      size={16}
                    />
                    <input
                      className="pl-9"
                      value={form.documentUrl}
                      onChange={(event) =>
                        setForm({ ...form, documentUrl: event.target.value })
                      }
                      placeholder="https://…"
                    />
                  </div>
                </Field>
                <Toggle
                  checked={form.createCost}
                  onChange={(checked) =>
                    setForm({ ...form, createCost: checked })
                  }
                  icon={<FileText size={17} />}
                  title="Apropriar automaticamente aos custos"
                  detail="Recomendado para despesas operacionais e administrativas."
                />
                <Toggle
                  checked={form.repeatMonthly}
                  onChange={(checked) =>
                    setForm({
                      ...form,
                      repeatMonthly: checked,
                      paidNow: checked ? false : form.paidNow,
                    })
                  }
                  icon={<Repeat2 size={17} />}
                  title="Repetir o mesmo valor mensalmente"
                  detail="Use apenas para contratos de valor fixo, como aluguel e contabilidade."
                />
                {form.repeatMonthly && (
                  <Field label="Quantidade de meses">
                    <input
                      type="number"
                      min="2"
                      max="24"
                      value={form.repeatCount}
                      onChange={(event) =>
                        setForm({ ...form, repeatCount: event.target.value })
                      }
                    />
                  </Field>
                )}
                <Toggle
                  checked={form.paidNow}
                  disabled={form.repeatMonthly}
                  onChange={(checked) => setForm({ ...form, paidNow: checked })}
                  icon={<WalletCards size={17} />}
                  title="Esta despesa já foi paga"
                  detail="Registra a saída financeira no mesmo lançamento."
                />
                {form.paidNow && (
                  <div className="grid gap-4 sm:grid-cols-3">
                    <Field label="Conta utilizada">
                      <select
                        value={form.financialAccountId}
                        onChange={(event) =>
                          setForm({
                            ...form,
                            financialAccountId: event.target.value,
                          })
                        }
                      >
                        <option value="">Selecione</option>
                        {options?.accounts.map((account) => (
                          <option key={account.id} value={account.id}>
                            {account.name}
                          </option>
                        ))}
                      </select>
                    </Field>
                    <Field label="Forma">
                      <select
                        value={form.paymentMethod}
                        onChange={(event) =>
                          setForm({
                            ...form,
                            paymentMethod: event.target.value,
                          })
                        }
                      >
                        {paymentMethods.map(([value, label]) => (
                          <option key={value} value={value}>
                            {label}
                          </option>
                        ))}
                      </select>
                    </Field>
                    <Field label="Data do pagamento">
                      <input
                        type="date"
                        value={form.paidAt}
                        onChange={(event) =>
                          setForm({ ...form, paidAt: event.target.value })
                        }
                      />
                    </Field>
                  </div>
                )}
                <Field label="Observações">
                  <textarea
                    rows={3}
                    value={form.notes}
                    onChange={(event) =>
                      setForm({ ...form, notes: event.target.value })
                    }
                    placeholder="Detalhes úteis para conferência e contabilidade…"
                  />
                </Field>
              </div>
            </details>
          </div>
          {error && <ErrorMessage>{error}</ErrorMessage>}
          <DrawerAction disabled={saving} onClick={() => void create()}>
            {saving
              ? "Salvando…"
              : form.paidNow
                ? "Registrar despesa e pagamento"
                : "Registrar despesa"}
          </DrawerAction>
        </Drawer>
      )}

      {payable && (
        <Drawer
          title="Registrar pagamento"
          subtitle={[payable.accountNumber, payable.invoiceNumbers?.length ? `NF ${payable.invoiceNumbers.join("/")}` : null, payable.description, `${money.format(Number(payable.openAmount))} em aberto`].filter(Boolean).join(" · ")}
          onClose={() => setPayable(null)}
        >
          <div className="space-y-4">
            <Field label="Valor pago (R$)">
              <input
                inputMode="decimal"
                value={payment.amount}
                onChange={(event) =>
                  setPayment({ ...payment, amount: event.target.value })
                }
              />
            </Field>
            <Field label="Conta utilizada">
              <select
                value={payment.financialAccountId}
                onChange={(event) =>
                  setPayment({
                    ...payment,
                    financialAccountId: event.target.value,
                  })
                }
              >
                <option value="">Selecione</option>
                {options?.accounts.map((account) => (
                  <option key={account.id} value={account.id}>
                    {account.name}
                  </option>
                ))}
              </select>
            </Field>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Forma de pagamento">
                <select
                  value={payment.method}
                  onChange={(event) =>
                    setPayment({ ...payment, method: event.target.value })
                  }
                >
                  {paymentMethods.map(([value, label]) => (
                    <option key={value} value={value}>
                      {label}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Data">
                <input
                  type="date"
                  value={payment.paidAt}
                  onChange={(event) =>
                    setPayment({ ...payment, paidAt: event.target.value })
                  }
                />
              </Field>
            </div>
            <Field label="Observações">
              <textarea
                rows={3}
                value={payment.notes}
                onChange={(event) =>
                  setPayment({ ...payment, notes: event.target.value })
                }
                placeholder="Comprovante ou referência bancária…"
              />
            </Field>
          </div>
          {error && <ErrorMessage>{error}</ErrorMessage>}
          <DrawerAction
            disabled={paying}
            onClick={() => void registerPayment()}
          >
            {paying ? "Registrando…" : "Confirmar pagamento"}
          </DrawerAction>
        </Drawer>
      )}
    </div>
  );
}

function Drawer({
  title,
  subtitle,
  onClose,
  children,
}: {
  title: string;
  subtitle: string;
  onClose: () => void;
  children: React.ReactNode;
}) {
  const [mounted, setMounted] = React.useState(false);
  React.useEffect(() => setMounted(true), []);
  if (!mounted) return null;
  return createPortal(
    <div data-bbos-theme className="fixed inset-0 z-[200] flex justify-end bg-[rgba(29,45,62,.35)]">
      <aside className="flex h-dvh w-full max-w-2xl flex-col bg-[#fff] text-[#1d2d3e] shadow-xl">
        <div className="flex items-start justify-between border-b border-[#d9e1e8] px-4 pb-4 pt-[max(1rem,env(safe-area-inset-top))] sm:px-6">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-[.06em] text-[#556b82]">
              Contas a pagar
            </p>
            <h2 className="mt-0.5 text-[20px] font-bold">{title}</h2>
            <p className="mt-0.5 text-[13px] text-[#556b82]">{subtitle}</p>
          </div>
          <button
            onClick={onClose}
            className="min-h-10 min-w-10 rounded-lg p-2 text-[#556b82] hover:bg-[#f7f9fb]"
            aria-label="Fechar"
          >
            <X className="mx-auto" size={18} />
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto p-4 pb-36 sm:p-6 sm:pb-36">
          {children}
        </div>
      </aside>
    </div>,
    document.querySelector("[data-bbos-app-shell]") ?? document.body,
  );
}

function DrawerAction({
  disabled,
  onClick,
  children,
}: {
  disabled: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <div className="fixed bottom-0 right-0 z-10 w-full max-w-2xl border-t border-[#d9e1e8] bg-[#fff] px-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-3 backdrop-blur sm:px-6">
      <button
        disabled={disabled}
        onClick={onClick}
        className="min-h-11 w-full rounded-lg bg-[#0a6ed1] px-4 text-[14px] font-semibold text-white hover:bg-[#0858a8] disabled:opacity-50"
      >
        {children}
      </button>
    </div>
  );
}

function Toggle({
  checked,
  disabled = false,
  onChange,
  icon,
  title,
  detail,
}: {
  checked: boolean;
  disabled?: boolean;
  onChange: (checked: boolean) => void;
  icon: React.ReactNode;
  title: string;
  detail: string;
}) {
  return (
    <label
      className={`flex items-start gap-3 rounded-lg border border-[#d9e1e8] bg-[#fff] p-3 ${disabled ? "opacity-50" : "cursor-pointer"}`}
    >
      <span className="mt-0.5 text-[#0a6ed1]">{icon}</span>
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-bold">{title}</span>
        <span className="mt-0.5 block text-xs leading-5 text-stone-500">
          {detail}
        </span>
      </span>
      <input
        type="checkbox"
        checked={checked}
        disabled={disabled}
        onChange={(event) => onChange(event.target.checked)}
        className="mt-1 h-5 w-5 accent-[#0a6ed1]"
      />
    </label>
  );
}

function Field({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <label className="block text-[13px] font-semibold text-[#556b82]">
      <span>{label}</span>
      <div className="mt-1 [&_input]:min-h-12 [&_input]:w-full [&_input]:rounded-lg [&_input]:border [&_input]:border-[#d9e1e8] [&_input]:px-3 [&_select]:min-h-12 [&_select]:w-full [&_select]:rounded-lg [&_select]:border [&_select]:border-[#d9e1e8] [&_select]:bg-white [&_select]:px-3 [&_textarea]:w-full [&_textarea]:rounded-lg [&_textarea]:border [&_textarea]:border-[#d9e1e8] [&_textarea]:px-3 [&_textarea]:py-3 [&_input]:text-base [&_select]:text-base [&_textarea]:text-base [&_input]:outline-none [&_select]:outline-none [&_textarea]:outline-none">
        {children}
      </div>
    </label>
  );
}

function ErrorMessage({ children }: { children: React.ReactNode }) {
  return (
    <div className="mt-4 rounded-lg border border-[#f1c9c9] bg-[#fdf3f3] px-3 py-2.5 text-[13px] text-[#aa0808]">
      {children}
    </div>
  );
}
