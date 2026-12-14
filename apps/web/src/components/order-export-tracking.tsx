"use client";

import { useState } from "react";
import { PackageSearch, RefreshCw } from "lucide-react";
import { getApiBaseUrl } from "@/lib/api-url";

/** Informar ou corrigir o código de rastreio do envio internacional. */
export function OrderExportTracking({ orderId, current, onDone }: { orderId: string; current: string | null; onDone: () => void | Promise<void> }) {
  const [open, setOpen] = useState(false);
  const [code, setCode] = useState(current ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const save = async () => {
    setBusy(true);
    setError("");
    try {
      const response = await fetch(`${getApiBaseUrl()}/sales-orders/${orderId}/export-tracking`, {
        method: "PATCH",
        credentials: "include",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ trackingCode: code }),
      });
      const payload = (await response.json().catch(() => ({}))) as { message?: string };
      if (!response.ok) throw new Error(payload.message ?? "Não foi possível salvar o rastreio.");
      setOpen(false);
      await onDone();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Não foi possível salvar o rastreio.");
    } finally {
      setBusy(false);
    }
  };

  if (!open)
    return (
      <button type="button" onClick={() => { setCode(current ?? ""); setOpen(true); }} className="inline-flex items-center gap-1 text-[12px] font-bold text-[#0a6ed1] hover:underline">
        <PackageSearch size={14} /> {current ? "Corrigir rastreio" : "Informar rastreio"}
      </button>
    );

  return (
    <div className="space-y-2 rounded-xl border border-stone-200 bg-white p-3">
      <label className="block text-[11px] font-semibold text-stone-600">Código de rastreio (AWB ou da transportadora)
        <input value={code} onChange={(e) => setCode(e.target.value)} maxLength={60} placeholder="Ex.: 123-45678901" className="mt-1 block w-full rounded-lg border border-stone-200 px-3 py-2.5 text-sm" />
      </label>
      {error && <p role="alert" className="text-xs text-red-700">{error}</p>}
      <div className="flex gap-2">
        <button type="button" onClick={() => { setOpen(false); setError(""); }} className="min-h-10 rounded-xl border px-4 text-xs font-bold text-stone-600">Cancelar</button>
        <button type="button" disabled={busy} onClick={() => void save()} className="inline-flex min-h-10 items-center gap-2 rounded-xl bg-stone-900 px-4 text-xs font-bold text-white disabled:opacity-50">
          {busy ? <RefreshCw size={14} className="animate-spin" /> : <PackageSearch size={14} />} Salvar rastreio
        </button>
      </div>
    </div>
  );
}
