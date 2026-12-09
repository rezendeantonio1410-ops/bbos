"use client";

import { useEffect, useState } from "react";
import { Mail, RefreshCw } from "lucide-react";
import { getApiBaseUrl } from "@/lib/api-url";

type Delivery = "delivered" | "bounced" | "complained" | "delayed" | "sent" | "opened" | null;
type Send = { id: string; destination: string; status: string; createdAt: string; sentAt: string | null; lastError: string | null; manual: boolean; requestedBy: string | null; delivery: Delivery };
type State = { authorized: boolean; invoiceNumber: string | null; customerEmail: string | null; sends: Send[] };

const when = (iso: string) =>
  new Date(iso).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }).replace(",", " às");

/** Texto e cor de cada situação do e-mail da NF. */
export function invoiceEmailLine(send: Send): { tone: "ok" | "wait" | "bad"; text: string } {
  if (send.status === "PENDING" || send.status === "PROCESSING") return { tone: "wait", text: "na fila, sai em instantes" };
  if (send.status === "FAILED") return { tone: "bad", text: "não saiu, o sistema vai tentar de novo" };
  if (send.status === "CANCELLED") return { tone: "bad", text: "não enviado" };
  const at = when(send.sentAt ?? send.createdAt);
  switch (send.delivery) {
    case "delivered": return { tone: "ok", text: `entregue · ${at}` };
    case "opened": return { tone: "ok", text: `entregue e aberto · ${at}` };
    case "bounced": return { tone: "bad", text: `voltou: o endereço recusou · ${at}` };
    case "complained": return { tone: "bad", text: `marcado como spam pelo cliente · ${at}` };
    case "delayed": return { tone: "wait", text: `enviado, entrega atrasada · ${at}` };
    default: return { tone: "ok", text: `enviado · ${at}` };
  }
}

const TONE = { ok: "text-[#256f3a]", wait: "text-[#e76500]", bad: "text-[#bb0000]" } as const;
const ICON = { ok: "✓", wait: "…", bad: "!" } as const;

/**
 * Linha "E-mail da NF" na ficha do pedido: para onde foi, se chegou, e o
 * botão para reenviar (pode trocar o e-mail antes).
 */
export function OrderInvoiceEmail({ orderId, canResend }: { orderId: string; canResend: boolean }) {
  const [state, setState] = useState<State | null>(null);
  const [open, setOpen] = useState(false);
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  const load = async () => {
    const response = await fetch(`${getApiBaseUrl()}/sales-orders/${orderId}/invoice-email`, { credentials: "include", cache: "no-store" }).catch(() => null);
    if (response?.ok) setState(await response.json());
  };
  useEffect(() => {
    void load();
  }, [orderId]);
  // Enquanto houver envio na fila, atualiza sozinho.
  const waiting = state?.sends.some((s) => s.status === "PENDING" || s.status === "PROCESSING");
  useEffect(() => {
    if (!waiting) return;
    const timer = setInterval(() => void load(), 5000);
    return () => clearInterval(timer);
  }, [waiting, orderId]);

  if (!state?.authorized) return null;
  const last = state.sends[0];
  const line = last ? invoiceEmailLine(last) : null;

  const resend = async () => {
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const response = await fetch(`${getApiBaseUrl()}/sales-orders/${orderId}/invoice-email/resend`, {
        method: "POST",
        credentials: "include",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ email: email.trim() }),
      });
      const payload = (await response.json().catch(() => ({}))) as { message?: string; destination?: string };
      if (!response.ok) throw new Error(payload.message ?? "Não foi possível reenviar.");
      setOpen(false);
      setMessage(`NF ${state.invoiceNumber ?? ""} enviada para ${payload.destination}. Peça ao cliente para olhar também o spam.`);
      await load();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Não foi possível reenviar.");
    } finally {
      setBusy(false);
    }
  };

  const tone = line?.tone ?? "wait";
  return (
    <div className={`mt-2 rounded-lg border px-3.5 py-2.5 text-[12.5px] ${tone === "bad" ? "border-[#f3b4b4] bg-[#fff5f5]" : "border-[#d9e1e8]"}`} style={tone === "bad" ? undefined : { background: "#fff" }}>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <span className="inline-flex items-center gap-1.5 font-bold text-[#1d2d3e]"><Mail size={14} className="text-[#556b82]" /> E-mail da NF{state.invoiceNumber ? ` ${state.invoiceNumber}` : ""}</span>
        {last ? (
          <>
            <span className="min-w-0 break-words font-semibold text-[#1d2d3e]">{last.destination}</span>
            <span className={`font-semibold ${TONE[tone]}`}>
              {ICON[tone]} {line!.text}
              {last.manual && last.requestedBy ? ` · reenviado por ${last.requestedBy}` : ""}
            </span>
          </>
        ) : (
          <span className="font-semibold text-[#e76500]">
            {state.customerEmail ? "ainda não enviado" : "cliente sem e-mail no cadastro"}
          </span>
        )}
        {canResend && !open && (
          <button
            type="button"
            disabled={Boolean(waiting)}
            onClick={() => { setOpen(true); setEmail(last?.destination ?? state.customerEmail ?? ""); setMessage(""); setError(""); }}
            className="ml-auto inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-[#0a6ed1] px-3 text-[12px] font-bold text-[#0a6ed1] hover:bg-[#eef5fc] disabled:opacity-50"
          >
            <RefreshCw size={13} /> {last ? "Reenviar NF por e-mail" : "Enviar NF por e-mail"}
          </button>
        )}
      </div>
      {tone === "bad" && !open && <p className="mt-1 text-[11.5px] text-[#556b82]">Confira o e-mail com o cliente e reenvie.</p>}
      {message && <p className="mt-1.5 text-[12px] font-semibold text-[#256f3a]">{message}</p>}
      {open && (
        <div className="mt-2.5 border-t border-[#e5e9ee] pt-2.5">
          <div className="flex flex-wrap items-end gap-2">
            <label className="min-w-[240px] flex-1 text-[11px] font-semibold text-[#556b82]">
              Enviar para
              <input
                type="email"
                inputMode="email"
                autoComplete="off"
                value={email}
                maxLength={160}
                onChange={(e) => setEmail(e.target.value)}
                className="mt-1 block w-full rounded-lg border border-[#d9e1e8] px-3 py-2 text-[13px] text-[#1d2d3e]"
              />
            </label>
            <button type="button" disabled={busy || !email.trim()} onClick={() => void resend()} className="inline-flex min-h-10 items-center gap-1.5 rounded-lg bg-[#0a3d2e] px-4 text-[12.5px] font-bold text-white disabled:opacity-50">
              <Mail size={14} /> {busy ? "Enviando…" : "Enviar"}
            </button>
            <button type="button" onClick={() => setOpen(false)} className="min-h-10 rounded-lg border border-[#d9e1e8] px-4 text-[12.5px] font-semibold text-[#1d2d3e]">
              Cancelar
            </button>
          </div>
          <p className="mt-1.5 text-[11px] text-[#556b82]">Vai com o PDF, o XML e a cobrança, igual ao primeiro envio. O cadastro do cliente não muda.</p>
        </div>
      )}
      {error && <p className="mt-1.5 text-[12px] font-semibold text-[#bb0000]">{error}</p>}
    </div>
  );
}
