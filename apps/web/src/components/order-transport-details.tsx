"use client";

import { useState } from "react";
import { ChevronDown, MapPin, RefreshCw } from "lucide-react";

export type OrderTransportDetailsData = {
  lastCheckedAt?: string | null;
  carrierCheckedAt?: string | null;
  carrierMessage?: string | null;
  carrierStatusText?: string | null;
  progressStatus?: string | null;
  coverage?: string;
  estimatedDeliveryAt?: string | null;
  carrierName?: string;
  serviceName?: string;
  events: Array<{
    eventType: string;
    title: string;
    detail: string;
    location?: string | null;
    occurredAt: string;
    source: string;
  }>;
};
const formatDate = (value: string) => new Date(value).toLocaleString("pt-BR");

export function OrderTransportDetails({
  data,
  onRefresh,
}: {
  data?: OrderTransportDetailsData | null;
  onRefresh: () => Promise<void>;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function refresh() {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      await onRefresh();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Não foi possível atualizar o transporte.",
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <details
      className="mt-4 rounded-2xl border border-emerald-100 bg-white"
      onToggle={(event) => {
        if (event.currentTarget.open) void refresh();
      }}
    >
      <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-3 rounded-2xl px-4 py-3 text-[11px] font-bold text-emerald-950 focus-visible:outline focus-visible:outline-2 focus-visible:outline-emerald-700 [&::-webkit-details-marker]:hidden">
        Ver detalhes do transporte{" "}
        <ChevronDown className="size-4 shrink-0" aria-hidden="true" />
      </summary>
      <div className="border-t border-emerald-100 p-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h4 className="text-xs font-bold text-emerald-950">
              Histórico do transporte
            </h4>
            <p className="mt-1 text-[10px] text-stone-600">
              {[data?.carrierName, data?.serviceName]
                .filter(Boolean)
                .join(" · ")}
            </p>
            {data?.estimatedDeliveryAt && (
              <p className="mt-1 text-[11px] font-bold text-emerald-900">
                Previsão informada:{" "}
                {new Date(data.estimatedDeliveryAt).toLocaleDateString("pt-BR")}
              </p>
            )}
            <p className="mt-1 text-[10px] text-stone-500">
              {data?.lastCheckedAt
                ? `Última consulta ao Melhor Envio: ${formatDate(data.lastCheckedAt)}`
                : "Consulta ao provedor ainda não realizada nesta tela."}
            </p>
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={() => void refresh()}
            className="flex min-h-11 items-center gap-2 rounded-xl border border-emerald-200 px-3 py-2 text-[11px] font-bold text-emerald-900 disabled:opacity-50"
          >
            <RefreshCw
              className={`size-3.5 ${busy ? "animate-spin" : ""}`}
              aria-hidden="true"
            />
            {busy ? "Consultando…" : "Atualizar transporte"}
          </button>
        </div>
        <p className="mt-3 rounded-xl bg-stone-50 px-3 py-2 text-[10px] leading-relaxed text-stone-600">
          {data?.coverage === "CARRIER_EVENTS"
            ? "Histórico da transportadora via 17TRACK, a mesma integração usada nas amostras de exportação."
            : "Eventos disponibilizados pelo Melhor Envio. O histórico detalhado depende do retorno da transportadora."}
        </p>
        {data?.carrierStatusText && (
          <p className="mt-3 text-[11px] font-bold text-emerald-900">
            {data.carrierStatusText}
            {data.carrierCheckedAt
              ? ` · consultado em ${formatDate(data.carrierCheckedAt)}`
              : ""}
          </p>
        )}
        {data?.carrierMessage && (
          <p className="mt-2 text-[11px] text-stone-600">
            {data.carrierMessage}
          </p>
        )}
        {error && (
          <p
            role="alert"
            className="mt-3 rounded-xl bg-red-50 p-3 text-[11px] text-red-800"
          >
            {error} Os dados já recebidos foram preservados.
          </p>
        )}
        <div aria-live="polite">
          {!data?.events?.length ? (
            <p className="mt-3 text-[11px] text-stone-600">
              {busy
                ? "Buscando os eventos do transporte…"
                : "Nenhuma movimentação disponibilizada pela integração até o momento."}
            </p>
          ) : (
            <ol className="mt-4 space-y-4">
              {data.events.map((event, index) => (
                <li
                  key={`${event.eventType}-${event.occurredAt}-${index}`}
                  className="grid grid-cols-[14px_1fr] gap-3"
                >
                  <span
                    className="mt-1 size-2.5 rounded-full bg-emerald-700 ring-4 ring-emerald-50"
                    aria-hidden="true"
                  />
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-baseline justify-between gap-2">
                      <p className="text-[11px] font-bold text-stone-900">
                        {event.title}
                      </p>
                      <time
                        dateTime={event.occurredAt}
                        className="text-[10px] text-stone-500"
                      >
                        {formatDate(event.occurredAt)}
                      </time>
                    </div>
                    {event.detail && (
                      <p className="mt-1 text-[11px] leading-relaxed text-stone-600">
                        {event.detail}
                      </p>
                    )}
                    {event.location && (
                      <p className="mt-1 flex items-center gap-1 text-[10px] font-semibold text-emerald-900">
                        <MapPin className="size-3" aria-hidden="true" />
                        {event.location}
                      </p>
                    )}
                  </div>
                </li>
              ))}
            </ol>
          )}
        </div>
      </div>
    </details>
  );
}
