"use client";

import Image from "next/image";
import { formatDeliveryDate } from "@/lib/delivery-date";
import { useEffect, useMemo, useState } from "react";
import type { ReactNode } from "react";
import { useParams } from "next/navigation";
import { CheckCircle2, Copy, RefreshCw, ShieldCheck, Truck } from "lucide-react";
import { getApiBaseUrl } from "@/lib/api-url";

const money = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
const freightLabels: Record<string, string> = {
  BISPO: "Frete negociado pela Bispo",
  CUSTOMER: "Frete cotado pela plataforma Bispo",
  CUSTOMER_CARRIER: "Transportadora indicada pelo distribuidor",
  PICKUP: "Retirada na Bispo Coffees",
};

type Snapshot = {
  orderNumber: string;
  customerName: string;
  subtotal: number;
  discount: number;
  freight: number;
  totalAmount: number;
  paymentType?: string | null;
  paymentTerms?: string | null;
  freightResponsibility?: string | null;
  carrierName?: string | null;
  shippingServiceName?: string | null;
  estimatedDeliveryDays?: number | null;
  expectedDeliveryDate?: string | null;
  customerReference?: string | null;
  notes?: string | null;
  items: Array<{ productName: string; sku: string; quantity: number; unitPrice: number; totalAmount: number }>;
};

type Approval = {
  id: string;
  status: string;
  expiresAt: string;
  acceptedByName?: string | null;
  acceptedAt?: string | null;
  verificationRequired: boolean;
  emailConfigured: boolean;
  termsText: string;
  snapshot: Snapshot;
  payment?: {
    status: string;
    method: "PIX";
    amountCents: number;
    ticketUrl?: string | null;
    qrCode?: string | null;
    qrCodeBase64?: string | null;
    expiresAt?: string | null;
    paidAt?: string | null;
    manualConfirmation?: boolean;
  } | null;
  paymentPreview?: {
    mode: "CREDIT" | "PIX" | "BLOCKED";
    reason: string;
  };
};

export default function PublicOrderApprovalPage() {
  const params = useParams<{ token: string }>();
  const token = typeof params?.token === "string" ? params.token : "";
  const [approval, setApproval] = useState<Approval | null>(null);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(true);
  const [sending, setSending] = useState(false);
  const [retryingPix, setRetryingPix] = useState(false);
  const [copiedPix, setCopiedPix] = useState(false);
  const [error, setError] = useState("");
  const api = `${getApiBaseUrl()}/sales-order-approvals/public/${token}`;

  const load = async () => {
    if (!token) return;
    setBusy(true);
    setError("");
    const response = await fetch(api, { cache: "no-store" });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) setError(payload.message ?? "Este pedido não está disponível para confirmação.");
    else {
      setApproval(payload);
      setName((current) => current || payload.snapshot?.customerName || "");
    }
    setBusy(false);
  };

  useEffect(() => { void load(); }, [token]);

  const paymentLabel = useMemo(() => {
    if (!approval) return "—";
    if (approval.paymentPreview?.mode === "PIX") return "Pix após a confirmação";
    return approval.snapshot.paymentType === "TERM" ? (approval.snapshot.paymentTerms || "A prazo") : "Pix";
  }, [approval]);

  const approve = async () => {
    if (!name.trim()) return setError("Confirme o nome de quem está aprovando.");
    if (!approval?.emailConfigured && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) return setError("Informe um e-mail válido para receber a confirmação.");
    if (approval?.verificationRequired && !/^\d{6}$/.test(code)) return setError("Digite o código de seis dígitos recebido no WhatsApp.");
    setSending(true);
    setError("");
    const response = await fetch(`${api}/accept`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ name, email: email.trim() || undefined, code }),
    });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) setError(payload.message ?? "Não foi possível confirmar o pedido.");
    else await load();
    setSending(false);
  };

  const retryPix = async () => {
    setRetryingPix(true);
    setError("");
    const response = await fetch(`${api}/pix`, { method: "POST" });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) setError(payload.message ?? "Não foi possível preparar o Pix agora.");
    await load();
    setRetryingPix(false);
  };

  const copyPix = async () => {
    if (!approval?.payment?.qrCode) return;
    await navigator.clipboard.writeText(approval.payment.qrCode);
    setCopiedPix(true);
    window.setTimeout(() => setCopiedPix(false), 1800);
  };

  if (busy) return <Shell><div className="rounded-3xl bg-white p-8 text-sm text-stone-500">Carregando seu pedido…</div></Shell>;
  if (!approval) return <Shell><div className="rounded-3xl bg-white p-8"><h1 className="text-xl font-bold">Pedido indisponível</h1><p className="mt-3 text-sm text-stone-500">{error}</p></div></Shell>;

  const order = approval.snapshot;
  const approved = approval.status === "APPROVED";
  const expires = new Date(approval.expiresAt).toLocaleDateString("pt-BR");
  const delivery = order.expectedDeliveryDate
    ? formatDeliveryDate(order.expectedDeliveryDate)
    : order.estimatedDeliveryDays
      ? `Até ${order.estimatedDeliveryDays} dias úteis`
      : "A combinar";
  const freightService = [order.carrierName, order.shippingServiceName].filter(Boolean).join(" · ");

  return (
    <Shell>
      <header className="mb-4 flex items-end justify-between gap-3">
        <div><p className="text-[10px] font-bold uppercase tracking-[.2em] text-[#76604e]">Confirmação do cliente</p><h1 className="mt-1 text-2xl font-bold text-stone-950">Pedido {order.orderNumber}</h1><p className="mt-1 text-sm text-stone-500">Preparado para <strong className="text-stone-700">{order.customerName}</strong></p></div>
        <span className="shrink-0 rounded-full border bg-white px-3 py-1.5 text-[10px] font-semibold text-stone-500">Até {expires}</span>
      </header>

      <section className="overflow-hidden rounded-3xl border border-stone-200 bg-white shadow-sm">
        {order.items.map((item) => (
          <div key={`${item.sku}-${item.productName}`} className="grid grid-cols-[1fr_auto] gap-3 border-b px-4 py-3 last:border-b-0">
            <div><strong className="block text-sm text-stone-900">{item.productName}</strong><span className="text-[10px] text-stone-400">{item.quantity} un. · {item.sku} · {money.format(item.unitPrice)}/un.</span></div>
            <strong className="self-center text-sm">{money.format(item.totalAmount)}</strong>
          </div>
        ))}
      </section>

      <section className="mt-3 rounded-2xl border bg-white p-4">
        <div className="flex items-start gap-3"><Truck size={18} className="mt-0.5 text-emerald-800"/><div className="min-w-0"><p className="text-[10px] font-bold uppercase tracking-wider text-stone-400">Entrega e frete</p><p className="mt-1 text-sm font-semibold">{freightService || freightLabels[order.freightResponsibility ?? ""] || "A combinar"}</p><p className="mt-0.5 text-xs text-stone-500">{delivery} · {freightLabels[order.freightResponsibility ?? ""] || "Condição a combinar"}</p></div></div>
      </section>

      {order.freightResponsibility === "CUSTOMER_CARRIER" && (
        <section className="mt-3 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-xs leading-5 text-amber-900">
          A transportadora foi indicada pelo distribuidor. Contratação, custo, seguro, coleta, rastreamento e risco do transporte ficam sob responsabilidade do distribuidor.
        </section>
      )}

      {order.freightResponsibility === "PICKUP" && (
        <section className="mt-3 rounded-2xl border border-stone-200 bg-stone-50 p-4 text-xs leading-5 text-stone-600">
          A retirada será agendada na Bispo Coffees depois da liberação financeira e fiscal do pedido.
        </section>
      )}

      <section className="mt-3 rounded-3xl bg-stone-950 p-5 text-white">
        <MoneyLine label="Produtos" value={order.subtotal} />
        {order.discount > 0 && <MoneyLine label="Desconto" value={-order.discount} />}
        <MoneyLine label="Frete" value={order.freight} />
        <div className="mt-3 flex items-end justify-between border-t border-white/20 pt-4"><div><p className="text-[10px] uppercase tracking-wider text-stone-400">Total do pedido</p><p className="mt-1 text-xs text-stone-300">{paymentLabel}</p></div><strong className="text-2xl">{money.format(order.totalAmount)}</strong></div>
      </section>

      {order.notes && <section className="mt-3 rounded-2xl bg-white p-4"><p className="text-[9px] font-bold uppercase tracking-wider text-stone-400">Observações</p><p className="mt-1 text-sm leading-6 text-stone-700">{order.notes}</p></section>}

      {!approved && approval.paymentPreview?.mode === "PIX" && (
        <section className="mt-3 rounded-2xl border border-amber-200 bg-amber-50 p-4">
          <p className="text-xs font-bold text-amber-950">Pix preparado após a confirmação</p>
          <p className="mt-1 text-xs leading-5 text-amber-800">Esta compra não utiliza limite de crédito. Ao confirmar, você receberá o QR Code e o código copia-e-cola nesta mesma página e por e-mail.</p>
        </section>
      )}

      {approved ? (
        <>
          <section className="mt-4 rounded-3xl border border-emerald-200 bg-emerald-50 p-6 text-center"><CheckCircle2 className="mx-auto text-emerald-700" size={34}/><h2 className="mt-3 text-lg font-bold text-emerald-950">Pedido confirmado</h2><p className="mt-1 text-sm text-emerald-800">Confirmado por {approval.acceptedByName}{approval.acceptedAt ? ` em ${new Date(approval.acceptedAt).toLocaleString("pt-BR")}` : ""}.</p><p className="mt-2 text-xs text-emerald-700">A Bispo Coffees já recebeu sua confirmação.</p></section>
          {approval.payment?.status === "PAID" ? (
            <section id="pagamento" className="mt-4 rounded-3xl bg-stone-950 p-6 text-center text-white">
              <CheckCircle2 className="mx-auto text-emerald-300" size={34}/>
              <p className="mt-3 text-[10px] font-bold uppercase tracking-[.18em] text-emerald-200">Pix confirmado</p>
              <h2 className="mt-2 text-xl font-bold">Pagamento recebido</h2>
              <p className="mt-2 text-sm text-stone-300">O pedido seguirá para separação e preparação.</p>
            </section>
          ) : approval.payment?.qrCode && ["CREATING", "AWAITING_PAYMENT", "PROCESSING"].includes(approval.payment.status) ? (
            <section id="pagamento" className="mt-4 rounded-3xl border border-stone-200 bg-white p-5">
              <p className="text-[10px] font-bold uppercase tracking-[.18em] text-[#76604e]">Pagamento seguro</p>
              <h2 className="mt-2 text-xl font-bold text-stone-950">Conclua com Pix</h2>
              <p className="mt-1 text-xs leading-5 text-stone-500">{approval.payment.manualConfirmation ? "Pix direto para a conta da Bispo Coffees (CNPJ 13.008.726/0001-12). Confirmamos o pedido assim que conferirmos o recebimento." : "Como esta compra não utiliza limite de crédito, o Pix foi preparado automaticamente."}</p>
              {approval.payment.qrCodeBase64 && (
                <div className="mx-auto mt-5 w-fit rounded-2xl border bg-white p-3">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={approval.payment.qrCodeBase64.startsWith("data:") ? approval.payment.qrCodeBase64 : `data:image/png;base64,${approval.payment.qrCodeBase64}`} alt="QR Code Pix" className="h-52 w-52" />
                </div>
              )}
              <button onClick={() => void copyPix()} className="mt-5 flex w-full items-center justify-center gap-2 rounded-xl bg-stone-950 py-4 text-sm font-bold text-white"><Copy size={16}/>{copiedPix ? "Código copiado" : "Copiar código Pix"}</button>
              {approval.payment.ticketUrl && <a href={approval.payment.ticketUrl} target="_blank" rel="noreferrer" className="mt-3 block text-center text-xs font-semibold text-emerald-800 underline underline-offset-4">Abrir ambiente do pagamento</a>}
              {approval.payment.expiresAt && <p className="mt-4 text-center text-[10px] text-stone-400">Válido até {new Date(approval.payment.expiresAt).toLocaleString("pt-BR")}</p>}
            </section>
          ) : (
            <section id="pagamento" className="mt-4 rounded-3xl border border-amber-200 bg-amber-50 p-5 text-center">
              <h2 className="text-lg font-bold text-amber-950">Preparar pagamento Pix</h2>
              <p className="mt-2 text-xs leading-5 text-amber-800">O pedido está confirmado, mas o Pix ainda não foi gerado. Você pode tentar novamente com segurança; não criaremos cobrança duplicada.</p>
              <button disabled={retryingPix} onClick={() => void retryPix()} className="mt-4 inline-flex items-center gap-2 rounded-xl bg-stone-950 px-5 py-3 text-xs font-bold text-white disabled:opacity-50"><RefreshCw size={14}/>{retryingPix ? "Preparando…" : "Gerar Pix"}</button>
              {error && <p className="mt-3 text-xs text-red-700">{error}</p>}
            </section>
          )}
        </>
      ) : (
        <section className="mt-4 rounded-3xl border bg-white p-5">
          <div className="flex items-start gap-3"><ShieldCheck className="mt-0.5 text-violet-700" size={19}/><div><h2 className="text-base font-bold">Tudo certo com o pedido?</h2><p className="mt-1 text-xs leading-5 text-stone-500">Confira os itens, o frete e o total. A confirmação vale para esta versão exata.</p></div></div>
          <label className="mt-4 block text-xs font-semibold">Confirmado por<input value={name} onChange={(event) => setName(event.target.value)} className="mt-2 w-full rounded-xl border px-3 py-3 text-sm" /></label>
          {!approval.emailConfigured && <label className="mt-3 block text-xs font-semibold">E-mail para confirmação e acompanhamento<input type="email" value={email} onChange={(event) => setEmail(event.target.value)} autoComplete="email" className="mt-2 w-full rounded-xl border px-3 py-3 text-sm" placeholder="nome@empresa.com.br" /></label>}
          {approval.verificationRequired && <label className="mt-3 block text-xs font-semibold">Código recebido no WhatsApp<input value={code} onChange={(event) => setCode(event.target.value.replace(/\D/g, "").slice(0, 6))} inputMode="numeric" autoComplete="one-time-code" className="mt-2 w-full rounded-xl border px-3 py-3 text-center text-xl font-bold tracking-[.35em]" placeholder="000000" /></label>}
          <p className="mt-3 text-[10px] leading-4 text-stone-400">{approval.termsText || "Ao tocar no botão, você declara que conferiu e concorda com os produtos, valores e condições desta proposta."}</p>
          {error && <p className="mt-3 rounded-xl bg-red-50 px-3 py-2 text-xs text-red-700">{error}</p>}
          <button disabled={sending} onClick={() => void approve()} className="mt-4 w-full rounded-xl bg-stone-950 py-4 text-sm font-bold text-white disabled:opacity-50">{sending ? "Confirmando…" : "Confirmar meu pedido"}</button>
        </section>
      )}
    </Shell>
  );
}

function Shell({ children }: { children: ReactNode }) {
  return <main className="min-h-screen bg-[#F5F3EE] px-4 py-5 sm:py-8"><div className="mx-auto max-w-xl"><div className="mb-6 flex justify-center"><Image src="/brand/logo/bispo-logo-official-transparent.png" alt="Bispo Coffees" width={170} height={64} priority className="h-auto w-[150px]" /></div>{children}<p className="py-6 text-center text-[10px] text-stone-400">Ambiente seguro · Bispo Coffees</p></div></main>;
}

function MoneyLine({ label, value }: { label: string; value: number }) {
  return <div className="mb-2 flex justify-between text-xs text-stone-300"><span>{label}</span><span>{money.format(value)}</span></div>;
}
