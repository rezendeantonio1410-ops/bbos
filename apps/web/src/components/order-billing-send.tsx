"use client";
import { useCallback, useEffect, useState } from "react";
import { Mail, MessageCircle } from "lucide-react";

type Send = { title: string; detail: string | null; occurredAt: string };

const brTime = (iso: string) =>
  new Date(iso)
    .toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })
    .replace(",", "");

/** Enviar a cobrança ao cliente (e-mail com PDF/boleto ou WhatsApp com Pix) e ver quando foi enviada. */
export function OrderBillingSend({ orderId }: { orderId: string }) {
  const [busy, setBusy] = useState<"" | "EMAIL" | "WHATSAPP">("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [sends, setSends] = useState<Send[]>([]);
  const base = `/api/sales-orders/${encodeURIComponent(orderId)}/billing`;

  const load = useCallback(async () => {
    const response = await fetch(`${base}/sends`, { credentials: "include", cache: "no-store" }).catch(() => null);
    if (response?.ok) setSends(await response.json());
  }, [base]);
  useEffect(() => { void load(); }, [load]);

  const send = async (channel: "EMAIL" | "WHATSAPP") => {
    setBusy(channel);
    setError("");
    setMessage("");
    // Abre a aba já no clique para o navegador não bloquear o WhatsApp.
    const tab = channel === "WHATSAPP" ? window.open("", "_blank") : null;
    try {
      const response = await fetch(`${base}/send`, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ channel }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.message || "Não foi possível enviar a cobrança.");
      if (channel === "WHATSAPP" && data.url) {
        if (tab) tab.location.href = data.url;
        else window.location.href = data.url;
        setMessage(`WhatsApp aberto para ${data.to}. Confira e toque em enviar.`);
      } else {
        tab?.close();
        setMessage(`Cobrança enviada por e-mail para ${data.to}.`);
      }
      void load();
    } catch (cause) {
      tab?.close();
      setError(cause instanceof Error ? cause.message : "Não foi possível enviar a cobrança.");
    } finally {
      setBusy("");
    }
  };

  const button = "inline-flex items-center gap-2 rounded-xl border border-stone-200 bg-white px-4 py-3 text-xs font-bold text-stone-800 disabled:opacity-50";
  return (
    <div className="max-w-sm" onClick={(event) => event.stopPropagation()}>
      <div className="flex flex-wrap gap-2">
        <button type="button" disabled={Boolean(busy)} onClick={() => void send("EMAIL")} className={button}>
          <Mail size={14} />
          {busy === "EMAIL" ? "Enviando…" : "Cobrança por e-mail"}
        </button>
        <button type="button" disabled={Boolean(busy)} onClick={() => void send("WHATSAPP")} className={button}>
          <MessageCircle size={14} />
          {busy === "WHATSAPP" ? "Abrindo…" : "Cobrança por WhatsApp"}
        </button>
      </div>
      {message && <p role="status" className="mt-2 text-xs font-semibold" style={{ color: "#1f6b4f" }}>{message}</p>}
      {error && <p role="alert" className="mt-2 text-xs text-red-700">{error}</p>}
      {sends.length > 0 && (
        <ul className="mt-2 space-y-0.5 text-[11px] text-stone-500">
          {sends.slice(0, 3).map((item) => (
            <li key={`${item.occurredAt}-${item.title}`}>
              {item.title} · {brTime(item.occurredAt)}{item.detail ? ` · ${item.detail}` : ""}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
