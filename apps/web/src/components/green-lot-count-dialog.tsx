"use client";

import * as React from "react";
import { X } from "lucide-react";
import { getApiBaseUrl } from "@/lib/api-url";

export type CountableLot = { id: string; code: string; detail?: string; currentKg: number };

const kg = (value: number) => `${value.toLocaleString("pt-BR", { maximumFractionDigits: 3 })} kg`;

/** Ajuste pela contagem física: o saldo do lote passa a ser o peso contado. */
export function GreenLotCountDialog({ lots, initialLotId, onClose, onSaved }: {
  lots: CountableLot[];
  initialLotId?: string;
  onClose: () => void;
  onSaved: (message: string) => void;
}) {
  const [lotId, setLotId] = React.useState(initialLotId ?? lots[0]?.id ?? "");
  const [counted, setCounted] = React.useState("");
  const [reason, setReason] = React.useState("Contagem física no armazém");
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState("");
  const lot = lots.find((item) => item.id === lotId);
  // "130", "130,5", "130.5" e "1.130,5"
  const countedKg = Number(counted.includes(",") ? counted.replace(/\./g, "").replace(",", ".") : counted);
  const valid = counted.trim() !== "" && Number.isFinite(countedKg) && countedKg >= 0;
  const diff = lot && valid ? Math.round((countedKg - lot.currentKg) * 1000) / 1000 : null;

  const save = async () => {
    if (!lot || !valid) return setError("Informe o peso contado em kg.");
    if (reason.trim().length < 5) return setError("Escreva o motivo do ajuste.");
    if (diff === 0) return setError("O saldo do lote já é esse peso.");
    setBusy(true);
    setError("");
    try {
      const response = await fetch(`${getApiBaseUrl()}/inventory/lots/${encodeURIComponent(lot.id)}/count`, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ countedKg, reason: reason.trim() }),
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(typeof payload.message === "string" ? payload.message : "Não foi possível salvar o ajuste.");
      onSaved(`${lot.code}: saldo ajustado de ${kg(payload.previousKg)} para ${kg(payload.countedKg)}.`);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Não foi possível salvar o ajuste.");
    } finally {
      setBusy(false);
    }
  };

  const input = "mt-1.5 w-full rounded-xl border border-[#d9e1e8] px-3 py-2.5 text-sm";
  return (
    <div className="fixed inset-0 z-50 grid place-items-center p-4" style={{ background: "rgba(14,25,29,.35)" }} role="dialog" aria-modal="true" aria-labelledby="lot-count-title">
      <div className="w-full max-w-md rounded-2xl p-5 shadow-2xl" style={{ background: "#ffffff", color: "#0e191d" }}>
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 id="lot-count-title" className="text-lg font-bold">Ajustar pela contagem</h2>
            <p className="mt-0.5 text-[12.5px]" style={{ color: "#556b82" }}>Pese o café verde do lote e informe o peso real. A diferença fica registrada com seu nome.</p>
          </div>
          <button type="button" onClick={onClose} aria-label="Fechar" className="rounded-lg border border-[#d9e1e8] p-1.5"><X size={16} /></button>
        </div>
        <div className="mt-4 grid gap-3">
          <label className="text-xs font-semibold">Lote
            <select value={lotId} onChange={(event) => setLotId(event.target.value)} className={input}>
              {lots.map((item) => <option key={item.id} value={item.id}>{item.code}{item.detail ? ` · ${item.detail}` : ""} · {kg(item.currentKg)}</option>)}
            </select>
          </label>
          <div className="grid grid-cols-2 gap-3">
            <div className="text-xs font-semibold">No sistema
              <p className="mt-1.5 rounded-xl px-3 py-2.5 text-sm" style={{ background: "#f4f6f8" }}>{lot ? kg(lot.currentKg) : "—"}</p>
            </div>
            <label className="text-xs font-semibold">Peso contado (kg)
              <input inputMode="decimal" autoFocus value={counted} onChange={(event) => setCounted(event.target.value)} placeholder="ex.: 130" className={input} />
            </label>
          </div>
          {diff !== null && diff !== 0 && (
            <p className="rounded-xl px-3 py-2 text-[13px] font-semibold" style={{ background: diff > 0 ? "#eef6f1" : "#fff4e5", color: diff > 0 ? "#1f6b4f" : "#b45309" }}>
              {diff > 0 ? `Entram ${kg(diff)} no saldo` : `Saem ${kg(-diff)} do saldo`}
            </p>
          )}
          <label className="text-xs font-semibold">Motivo
            <input value={reason} onChange={(event) => setReason(event.target.value)} maxLength={300} className={input} />
          </label>
          {error && <p className="text-[13px] font-semibold" style={{ color: "#aa0808" }}>{error}</p>}
        </div>
        <div className="mt-5 flex justify-end gap-2">
          <button type="button" onClick={onClose} className="rounded-xl border border-[#d9e1e8] px-4 py-2.5 text-sm font-semibold">Cancelar</button>
          <button type="button" onClick={save} disabled={busy || !valid} className="rounded-xl px-4 py-2.5 text-sm font-bold text-white disabled:opacity-50" style={{ background: "#0e191d" }}>{busy ? "Salvando..." : "Salvar ajuste"}</button>
        </div>
      </div>
    </div>
  );
}
