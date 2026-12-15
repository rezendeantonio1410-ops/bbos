"use client";
import { useState } from "react";
import { createPortal } from "react-dom";
import { LotLinesPicker } from "@/components/lot-lines-picker";
import { getApiBaseUrl } from "@/lib/api-url";

type Result = { receiptNumber: string; lotCode: string; sampleNumber: string };
export function GiftReceiptForm({
  warehouses,
  suppliers,
  close,
  done,
}: {
  warehouses: { id: string; name: string }[];
  suppliers: { id: string; name: string }[];
  close: () => void;
  done: (result: Result) => void;
}) {
  const [key] = useState(() => crypto.randomUUID());
  const [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const [data, setData] = useState({
    supplierId: "",
    donorName: "",
    warehouseId: warehouses.length === 1 ? warehouses[0]!.id : "",
    receivedOn: new Date().toLocaleDateString("en-CA", {
      timeZone: "America/Sao_Paulo",
    }),
    species: "ARABICA",
    origin: "",
    farmName: "",
    municipality: "",
    state: "",
    country: "",
    variety: "",
    harvest: "",
    process: "",
    netWeightKg: "",
    notes: "",
    intendedLines: [] as string[],
  });
  const field = (
    name: keyof typeof data,
    label: string,
    options: { required?: boolean; type?: string } = {},
  ) => (
    <label className="grid gap-1 text-sm">
      <span className="font-semibold">{label}</span>
      <input
        className="min-h-11 rounded-lg border px-3"
        type={options.type ?? "text"}
        required={options.required}
        {...(options.type === "number" ? { min: "0.001", step: "0.001" } : {})}
        {...(options.type === "date"
          ? {
              max: new Date().toLocaleDateString("en-CA", {
                timeZone: "America/Sao_Paulo",
              }),
            }
          : {})}
        value={String(data[name])}
        onChange={(e) => setData({ ...data, [name]: e.target.value })}
      />
    </label>
  );
  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Receber café de presente"
      className="fixed inset-0 z-[200] overflow-y-auto bg-black/40 p-4"
    >
      <form
        aria-label="Entrada de café recebido de presente"
        className="mx-auto max-w-2xl space-y-5 rounded-xl bg-white p-6"
        onSubmit={async (event) => {
          event.preventDefault();
          if (busy) return;
          setBusy(true);
          setError("");
          try {
            const response = await fetch(`${getApiBaseUrl()}/receipts/gifts`, {
              method: "POST",
              credentials: "include",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                ...data,
                donorName: data.supplierId ? undefined : data.donorName,
                netWeightKg: Number(data.netWeightKg),
                idempotencyKey: key,
              }),
            });
            const result = await response.json();
            if (!response.ok)
              throw new Error(
                result.message ?? "Não foi possível registrar o presente.",
              );
            done(result);
          } catch (e) {
            setError(
              e instanceof Error ? e.message : "Falha ao registrar entrada.",
            );
            setBusy(false);
          }
        }}
      >
        <div className="flex items-center justify-between gap-4">
          <h2 className="text-xl font-bold">Café recebido de presente</h2>
          <button
            type="button"
            disabled={busy}
            onClick={close}
            className="rounded-lg border px-3 py-2"
          >
            Fechar
          </button>
        </div>
        <p className="rounded-lg bg-emerald-50 p-3 text-sm">
          Entrada sem compra e sem conta a pagar. O lote fica em quarentena até
          a análise de qualidade. A coleta de amostra ainda deverá ser
          realizada.
        </p>
        {error && (
          <p
            role="alert"
            className="rounded-lg bg-red-50 p-3 text-sm text-red-700"
          >
            {error}
          </p>
        )}
        <fieldset disabled={busy} className="grid gap-4 sm:grid-cols-2">
          <label className="grid gap-1 text-sm">
            <span className="font-semibold">Doador cadastrado</span>
            <select
              className="min-h-11 rounded-lg border px-3"
              value={data.supplierId}
              onChange={(e) => setData({ ...data, supplierId: e.target.value })}
            >
              <option value="">Informar quem presenteou</option>
              {suppliers.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </label>
          {!data.supplierId &&
            field("donorName", "Quem presenteou", { required: true })}
          {field("receivedOn", "Data de recebimento", {
            type: "date",
            required: true,
          })}
          <label className="grid gap-1 text-sm">
            <span className="font-semibold">Armazém de café verde</span>
            <select
              required
              className="min-h-11 rounded-lg border px-3"
              value={data.warehouseId}
              onChange={(e) =>
                setData({ ...data, warehouseId: e.target.value })
              }
            >
              <option value="">Selecione</option>
              {warehouses.map((w) => (
                <option key={w.id} value={w.id}>
                  {w.name}
                </option>
              ))}
            </select>
          </label>
          <label className="grid gap-1 text-sm">
            <span className="font-semibold">Espécie</span>
            <select
              className="min-h-11 rounded-lg border px-3"
              value={data.species}
              onChange={(e) => setData({ ...data, species: e.target.value })}
            >
              <option value="ARABICA">Arábica</option>
              <option value="ROBUSTA_CONILON">Robusta / Conilon</option>
            </select>
          </label>
          {field("netWeightKg", "Peso líquido informado (kg)", {
            type: "number",
            required: true,
          })}
          {field("origin", "Origem / região", { required: true })}
          {field("farmName", "Fazenda")}
          {field("municipality", "Município")}
          {field("state", "Estado")}
          {field("country", "País")}
          {field("variety", "Variedade")}
          {field("harvest", "Safra (se conhecida)")}
          {field("process", "Processo (se conhecido)")}
          <div className="sm:col-span-2">
            <LotLinesPicker
              value={data.intendedLines}
              onChange={(lines) => setData({ ...data, intendedLines: lines })}
            />
          </div>
          <label className="grid gap-1 text-sm sm:col-span-2">
            <span className="font-semibold">
              Observações / referência do presente
            </span>
            <textarea
              className="rounded-lg border p-3"
              value={data.notes}
              onChange={(e) => setData({ ...data, notes: e.target.value })}
            />
          </label>
        </fieldset>
        <button
          disabled={busy || !warehouses.length}
          className="min-h-11 rounded-lg bg-forest-900 px-5 font-bold text-white disabled:opacity-40"
        >
          {busy ? "Registrando…" : "Confirmar entrada de presente"}
        </button>
      </form>
    </div>,
    document.body,
  );
}
