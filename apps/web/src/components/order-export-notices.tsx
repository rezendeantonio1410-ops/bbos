"use client";

import { useCallback, useEffect, useState } from "react";
import { Check, Copy, Mail, MessageCircle, RefreshCw } from "lucide-react";
import { getApiBaseUrl } from "@/lib/api-url";
import { openWhats, whatsUrl } from "@/lib/whatsapp";

type Stage = { stage: string; label: string; sentAt: string | null; whatsText: string };
type Notices = { trackingUrl: string | null; phone: string | null; email: string | null; stages: Stage[] };

const when = (iso: string) =>
  new Date(iso).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });

/**
 * Avisar o cliente do envio internacional: cada etapa entra na página de
 * acompanhamento, o e-mail sai sozinho e o WhatsApp abre com a mensagem pronta.
 */
export function OrderExportNotices({ orderId, confirmed }: { orderId: string; confirmed: boolean }) {
  const [data, setData] = useState<Notices | null>(null);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);

  const load = useCallback(async () => {
    const response = await fetch(`${getApiBaseUrl()}/sales-orders/${orderId}/export-notices`, { credentials: "include", cache: "no-store" });
    const payload = (await response.json().catch(() => ({}))) as Notices & { message?: string };
    if (!response.ok) throw new Error(payload.message ?? "Não foi possível carregar os avisos.");
    setData(payload);
  }, [orderId]);

  useEffect(() => {
    load().catch((cause) => setError(cause instanceof Error ? cause.message : "Não foi possível carregar os avisos."));
  }, [load]);

  const notify = async (stage: Stage) => {
    setBusy(stage.stage);
    setError("");
    // Abre a aba já no clique: depois da espera da API o navegador bloquearia a janela.
    const native = (window as unknown as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor?.isNativePlatform?.();
    const tab = !native && whatsUrl(data?.phone ?? "", "x") ? window.open("", "_blank") : null;
    try {
      let next = data;
      if (!stage.sentAt) {
        const response = await fetch(`${getApiBaseUrl()}/sales-orders/${orderId}/export-notices`, {
          method: "POST",
          credentials: "include",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ stage: stage.stage }),
        });
        const payload = (await response.json().catch(() => ({}))) as Notices & { message?: string };
        if (!response.ok) throw new Error(payload.message ?? "Não foi possível registrar a etapa.");
        next = payload;
        setData(payload);
      }
      const text = next?.stages.find((s) => s.stage === stage.stage)?.whatsText ?? stage.whatsText;
      const url = whatsUrl(next?.phone ?? "", text);
      if (url && tab) {
        tab.opener = null;
        tab.location.href = url;
      } else if (url) openWhats(url);
      else tab?.close();
    } catch (cause) {
      tab?.close();
      setError(cause instanceof Error ? cause.message : "Não foi possível avisar o cliente.");
    } finally {
      setBusy("");
    }
  };

  const copyLink = async () => {
    if (!data?.trackingUrl) return;
    try {
      await navigator.clipboard.writeText(data.trackingUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setError("Não foi possível copiar o link.");
    }
  };

  if (!data) return error ? <p role="alert" className="text-xs text-red-700">{error}</p> : null;
  const hasWhats = Boolean(whatsUrl(data.phone ?? "", "x"));

  return (
    <div className="space-y-2 rounded-xl border border-stone-200 bg-white p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-[12px] font-bold text-stone-800">Avisar o cliente</p>
        {data.trackingUrl && (
          <button type="button" onClick={() => void copyLink()} className="inline-flex items-center gap-1 text-[12px] font-bold text-[#0a6ed1] hover:underline">
            {copied ? <Check size={13} /> : <Copy size={13} />} {copied ? "Link copiado" : "Copiar link de acompanhamento"}
          </button>
        )}
      </div>
      <div className="grid grid-cols-2 gap-2">
        {data.stages.map((stage) => (
          <button
            key={stage.stage}
            type="button"
            disabled={!confirmed || Boolean(busy)}
            onClick={() => void notify(stage)}
            className={`flex min-h-12 min-w-0 flex-col items-start justify-center rounded-xl border px-3 py-2 text-left text-xs font-bold disabled:opacity-50 ${stage.sentAt ? "border-emerald-200 bg-emerald-50 text-emerald-900" : "border-stone-200 text-stone-800 hover:bg-stone-50"}`}
          >
            <span className="flex min-w-0 items-center gap-1.5 leading-tight">
              {busy === stage.stage ? <RefreshCw size={13} className="shrink-0 animate-spin" /> : stage.sentAt ? <Check size={13} className="shrink-0" /> : <MessageCircle size={13} className="shrink-0" />}
              {stage.label}
            </span>
            <span className="mt-0.5 text-[10px] font-medium text-stone-500">{stage.sentAt ? `avisado ${when(stage.sentAt)}` : "avisar agora"}</span>
          </button>
        ))}
      </div>
      <div className="space-y-1 text-[11px] leading-snug text-stone-500">
        <p className="flex gap-1.5"><Mail size={12} className="mt-0.5 shrink-0" /> <span>{data.email ? `E-mail automático para ${data.email}` : "Sem e-mail no cadastro: o aviso por e-mail não sai."}</span></p>
        <p className="flex gap-1.5"><MessageCircle size={12} className="mt-0.5 shrink-0" /> <span>{hasWhats ? "WhatsApp abre com a mensagem pronta." : "Sem celular válido no cadastro (de fora do Brasil, use + e o código do país)."}</span></p>
      </div>
      {!confirmed && <p className="text-[11px] text-amber-700">Confirme o pedido para liberar os avisos.</p>}
      {error && <p role="alert" className="text-xs text-red-700">{error}</p>}
    </div>
  );
}
