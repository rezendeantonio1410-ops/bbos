"use client";

import { useEffect, useState } from "react";
import { Link2, RefreshCw } from "lucide-react";
import { getApiBaseUrl } from "@/lib/api-url";

type Loose = { openAmount: number; incomes: Array<{ id: string; amount: number; date: string }> };
const money = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });

/**
 * O extrato entrou antes do pedido: os Pix do cliente ficaram como "venda sem
 * pedido". Mostra esses Pix e troca pela baixa do pedido com um toque.
 */
export function OrderStatementLink({ orderId, onDone }: { orderId: string; onDone: () => void | Promise<void> }) {
  const [data, setData] = useState<Loose | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    fetch(`${getApiBaseUrl()}/finance/statement-import/orders/${orderId}/loose-incomes`, { credentials: "include", cache: "no-store" })
      .then((response) => (response.ok ? response.json() : null))
      .then((payload: Loose | null) => setData(payload))
      .catch(() => setData(null));
  }, [orderId]);

  if (!data?.incomes.length) return null;
  const total = data.incomes.reduce((sum, i) => sum + i.amount, 0);
  const list = data.incomes
    .map((i) => `${money.format(i.amount)} em ${i.date.split("-").reverse().slice(0, 2).join("/")}`)
    .join(" + ");

  const link = async () => {
    setBusy(true);
    setError("");
    try {
      const response = await fetch(`${getApiBaseUrl()}/finance/statement-import/orders/${orderId}/loose-incomes/link`, { method: "POST", credentials: "include" });
      const payload = (await response.json().catch(() => ({}))) as { message?: string };
      if (!response.ok) throw new Error(payload.message ?? "Não foi possível vincular.");
      setData(null);
      await onDone();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Não foi possível vincular.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mt-2 rounded-lg border border-emerald-200 bg-emerald-50 p-2.5 text-[12px] text-emerald-950">
      <p>
        <b>Pix já no extrato:</b> {list} {data.incomes.length > 1 ? `= ${money.format(total)}` : ""}. Entraram como venda sem pedido antes do pedido existir.
      </p>
      <button type="button" disabled={busy} onClick={() => void link()} className="mt-2 inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-emerald-800 px-3 text-[12px] font-bold text-white disabled:opacity-50">
        {busy ? <RefreshCw size={13} className="animate-spin" /> : <Link2 size={13} />} Dar baixa no pedido com estes Pix
      </button>
      <p className="mt-1 text-[11px] text-emerald-800">O caixa não muda: a entrada avulsa vira o recebimento do pedido.</p>
      {error && <p role="alert" className="mt-1 text-[11px] text-red-700">{error}</p>}
    </div>
  );
}
