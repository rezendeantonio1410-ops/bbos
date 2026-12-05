"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { AlertTriangle, CheckCircle2, Copy, Eye, MessageCircle, PhoneCall, RefreshCw, ShieldCheck } from "lucide-react";
import { getApiBaseUrl } from "@/lib/api-url";

type ApprovalHistory = {
  id: string;
  status: string;
  expiresAt: string;
  createdAt: string;
  viewedAt?: string | null;
  acceptedByName?: string | null;
  acceptedAt?: string | null;
  destinationMasked?: string | null;
  verificationRequired?: boolean;
};

type ManualOptions = {
  paymentRequired: boolean;
  paymentReason: string | null;
  canConfirmWithoutPayment: boolean;
  reasons: Array<{ value: string; label: string }>;
};

const todayInBrazil = () => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date());

type GeneratedLink = {
  url: string;
  whatsappUrl?: string | null;
  message: string;
  destinationMasked?: string | null;
  verificationRequired: boolean;
  confirmationCode?: string | null;
};

export function OrderCustomerApprovalActions({ orderId, onAccepted }: { orderId: string; onAccepted?: () => void | Promise<void> }) {
  const [history, setHistory] = useState<ApprovalHistory[]>([]);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [generated, setGenerated] = useState<GeneratedLink | null>(null);
  const [manualOpen, setManualOpen] = useState(false);
  const [channel, setChannel] = useState("WHATSAPP");
  const [contact, setContact] = useState("");
  const [note, setNote] = useState("");
  const [options, setOptions] = useState<ManualOptions | null>(null);
  const [paymentReason, setPaymentReason] = useState("");
  const [paymentNote, setPaymentNote] = useState("");
  const [dueDate, setDueDate] = useState(todayInBrazil);
  const acceptedNotified = useRef(false);
  const base = `${getApiBaseUrl()}/sales-order-approvals`;

  const load = async () => {
    const response = await fetch(`${base}/${orderId}/history`, { credentials: "include", cache: "no-store" });
    if (!response.ok) return;
    const payload = await response.json();
    setHistory(payload);
    if (payload[0]?.status === "APPROVED" && !acceptedNotified.current) {
      acceptedNotified.current = true;
      await onAccepted?.();
    }
  };

  useEffect(() => {
    if (!manualOpen) return;
    let cancelled = false;
    void fetch(`${base}/${orderId}/manual-confirm/options`, { credentials: "include", cache: "no-store" })
      .then((response) => (response.ok ? response.json() : null))
      .then((payload) => { if (!cancelled) setOptions(payload); })
      .catch(() => { if (!cancelled) setOptions(null); });
    return () => { cancelled = true; };
  }, [manualOpen, orderId, base]);

  useEffect(() => {
    void load();
    const timer = window.setInterval(() => void load(), 8000);
    return () => window.clearInterval(timer);
  }, [orderId]);

  const generate = async () => {
    const response = await fetch(`${base}/${orderId}/link`, {
      method: "POST",
      credentials: "include",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ expiresInDays: 7 }),
    });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(payload.message ?? "Não foi possível gerar a confirmação.");
    setGenerated(payload);
    await load();
    return payload as GeneratedLink;
  };

  const sendWhatsApp = async () => {
    setBusy(true);
    setMessage("");
    const popup = window.open("", "_blank");
    try {
      const payload = await generate();
      if (payload.whatsappUrl) {
        if (popup) popup.location.href = payload.whatsappUrl;
        else window.location.href = payload.whatsappUrl;
        setMessage(`Mensagem pronta para ${payload.destinationMasked ?? "o cliente"}.`);
      } else {
        popup?.close();
        await navigator.clipboard.writeText(payload.message);
        setMessage("O cliente não possui WhatsApp cadastrado. Mensagem e link copiados.");
      }
    } catch (cause) {
      popup?.close();
      setMessage(cause instanceof Error ? cause.message : "Não foi possível preparar o envio.");
    } finally {
      setBusy(false);
    }
  };

  const copyLink = async () => {
    setBusy(true);
    setMessage("");
    try {
      const payload = generated ?? await generate();
      await navigator.clipboard.writeText(payload.url);
      setMessage("Link seguro copiado.");
    } catch (cause) {
      setMessage(cause instanceof Error ? cause.message : "Não foi possível copiar o link.");
    } finally {
      setBusy(false);
    }
  };

  const confirmManually = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setMessage("");
    try {
      const response = await fetch(`${base}/${orderId}/manual-confirm`, {
        method: "POST",
        credentials: "include",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          channel,
          customerContact: contact,
          note,
          ...(withoutPayment ? { withoutPayment: true, paymentReason, paymentNote, dueDate } : {}),
        }),
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(payload.message ?? "Não foi possível confirmar o pedido.");
      setManualOpen(false);
      setMessage(withoutPayment
        ? "Pedido confirmado sem Pix. A conta a receber ficou em aberto até a baixa do pagamento."
        : "Pedido confirmado. A aprovação do cliente ficou registrada no histórico.");
      await load();
    } catch (cause) {
      setMessage(cause instanceof Error ? cause.message : "Não foi possível confirmar o pedido.");
    } finally {
      setBusy(false);
    }
  };

  const paymentBlocked = Boolean(options?.paymentRequired && !options.canConfirmWithoutPayment);
  const withoutPayment = Boolean(options?.paymentRequired && options.canConfirmWithoutPayment);

  const latest = history[0];
  const approved = latest?.status === "APPROVED";
  const viewed = latest?.status === "VIEWED";

  return (
    <section className="mt-4 rounded-2xl border border-violet-100 bg-violet-50/30 p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div><p className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-violet-700"><ShieldCheck size={13}/> Confirmação do cliente</p><p className="mt-1 text-xs text-stone-600">Pedido provisório até o cliente aprovar esta versão.</p></div>
        {approved && <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-100 px-3 py-1.5 text-[10px] font-bold text-emerald-800"><CheckCircle2 size={13}/> Confirmado</span>}
        {!approved && viewed && <span className="inline-flex items-center gap-1.5 rounded-full bg-blue-50 px-3 py-1.5 text-[10px] font-bold text-blue-700"><Eye size={13}/> Cliente visualizou</span>}
      </div>

      {!approved && <div className="mt-4 grid gap-2 sm:grid-cols-2">
        <button disabled={busy} onClick={() => void sendWhatsApp()} className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#075E54] px-4 py-3 text-xs font-bold text-white disabled:opacity-50">{busy ? <RefreshCw size={14} className="animate-spin"/> : <MessageCircle size={15}/>} Enviar pelo WhatsApp</button>
        <button disabled={busy} onClick={() => void copyLink()} className="inline-flex items-center justify-center gap-2 rounded-xl border bg-white px-4 py-3 text-xs font-bold text-stone-700 disabled:opacity-50"><Copy size={14}/> Copiar link</button>
      </div>}

      {!approved && !manualOpen && <button type="button" disabled={busy} onClick={() => setManualOpen(true)} className="mt-2 inline-flex w-full items-center justify-center gap-2 rounded-xl border border-violet-200 bg-white px-4 py-3 text-xs font-bold text-violet-800 disabled:opacity-50"><PhoneCall size={14}/> Cliente já aprovou por telefone ou WhatsApp</button>}

      {!approved && manualOpen && <form onSubmit={(event) => void confirmManually(event)} className="mt-3 space-y-3 rounded-xl border border-violet-200 bg-white p-3">
        <p className="text-xs font-bold text-stone-800">Confirmar em nome do cliente</p>
        <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Como o cliente aprovou">
          {[["WHATSAPP", "WhatsApp"], ["PHONE", "Telefone"], ["IN_PERSON", "Pessoalmente"], ["EMAIL", "E-mail"]].map(([value, label]) => (
            <button key={value} type="button" role="radio" aria-checked={channel === value} onClick={() => setChannel(value!)} className={`rounded-full px-3 py-2 text-xs font-bold ${channel === value ? "bg-violet-700 text-white" : "bg-stone-100 text-stone-700"}`}>{label}</button>
          ))}
        </div>
        <label className="block text-[11px] font-semibold text-stone-600">Quem aprovou pelo cliente
          <input required minLength={2} maxLength={120} value={contact} onChange={(e) => setContact(e.target.value)} placeholder="Ex.: Ana, compradora" className="mt-1 block w-full rounded-lg border border-stone-200 px-3 py-2.5 text-sm" />
        </label>
        <label className="block text-[11px] font-semibold text-stone-600">Observação (opcional)
          <input maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Ex.: aprovou por áudio às 10h" className="mt-1 block w-full rounded-lg border border-stone-200 px-3 py-2.5 text-sm" />
        </label>
        {paymentBlocked && <p className="flex items-start gap-2 rounded-lg bg-amber-50 px-3 py-2.5 text-[11px] text-amber-900"><AlertTriangle size={14} className="mt-px shrink-0"/>Pedido à vista (ou acima do crédito do cliente): precisa do Pix pelo link. Confirmar sem Pix é liberado só para os sócios autorizados.</p>}
        {withoutPayment && <div className="space-y-2.5 rounded-lg border border-amber-200 bg-amber-50/60 p-3">
          <p className="flex items-start gap-2 text-[11px] font-semibold text-amber-900"><AlertTriangle size={14} className="mt-px shrink-0"/>Confirmar sem Pix · o pedido segue e fica uma conta a receber em aberto até a baixa.</p>
          <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Como o cliente vai pagar">
            {options!.reasons.map((reason) => (
              <button key={reason.value} type="button" role="radio" aria-checked={paymentReason === reason.value} onClick={() => setPaymentReason(reason.value)} className={`rounded-full px-3 py-2 text-xs font-bold ${paymentReason === reason.value ? "bg-amber-700 text-white" : "bg-white text-stone-700 ring-1 ring-amber-200"}`}>{reason.label}</button>
            ))}
          </div>
          <div className="grid gap-2 sm:grid-cols-[180px_1fr]">
            <label className="block text-[11px] font-semibold text-stone-600">Vencimento
              <input type="date" required value={dueDate} onChange={(e) => setDueDate(e.target.value)} className="mt-1 block w-full rounded-lg border border-stone-200 bg-white px-3 py-2.5 text-sm" />
            </label>
            <label className="block text-[11px] font-semibold text-stone-600">Detalhe do pagamento{paymentReason === "OTHER" ? "" : " (opcional)"}
              <input required={paymentReason === "OTHER"} minLength={paymentReason === "OTHER" ? 3 : undefined} maxLength={300} value={paymentNote} onChange={(e) => setPaymentNote(e.target.value)} placeholder="Ex.: transferência Itaú de 05/12" className="mt-1 block w-full rounded-lg border border-stone-200 bg-white px-3 py-2.5 text-sm" />
            </label>
          </div>
        </div>}
        <p className="text-[10px] text-stone-500">Fica registrado no histórico com seu nome, a data e a hora. As regras de crédito, desconto e Pix continuam valendo.</p>
        <div className="grid gap-2 sm:grid-cols-2">
          <button type="button" onClick={() => setManualOpen(false)} className="rounded-xl border px-4 py-3 text-xs font-bold text-stone-600">Cancelar</button>
          <button type="submit" disabled={busy || paymentBlocked || (withoutPayment && !paymentReason)} className={`inline-flex items-center justify-center gap-2 rounded-xl px-4 py-3 text-xs font-bold text-white disabled:opacity-50 ${withoutPayment ? "bg-amber-700" : "bg-violet-700"}`}>{busy ? <RefreshCw size={14} className="animate-spin"/> : <CheckCircle2 size={14}/>} {withoutPayment ? "Confirmar sem Pix" : "Confirmar pedido"}</button>
        </div>
      </form>}

      {generated?.verificationRequired && <p className="mt-3 rounded-xl bg-amber-50 px-3 py-2 text-[10px] text-amber-800">Por ser um pedido de R$ 10.000 ou mais, a mensagem inclui um código de seis dígitos.</p>}
      {message && <p className="mt-2 text-[10px] text-stone-600">{message}</p>}
      {latest && <div className="mt-3 border-t pt-3 text-[10px] text-stone-500">{approved ? <>Confirmado por <strong>{latest.acceptedByName}</strong>{latest.acceptedAt ? ` em ${new Date(latest.acceptedAt).toLocaleString("pt-BR")}` : ""}.</> : viewed ? <>O cliente abriu o pedido{latest.viewedAt ? ` em ${new Date(latest.viewedAt).toLocaleString("pt-BR")}` : ""}. Aguardando confirmação.</> : <>Link ativo até {new Date(latest.expiresAt).toLocaleDateString("pt-BR")}{latest.destinationMasked ? ` · enviado para final ${latest.destinationMasked.slice(-4)}` : ""}.</>}</div>}
    </section>
  );
}
