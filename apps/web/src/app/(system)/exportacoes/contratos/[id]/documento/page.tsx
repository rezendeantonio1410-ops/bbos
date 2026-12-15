"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useState } from "react";
import { ArrowLeft, Check, Copy, MessageCircle, Printer, Receipt } from "lucide-react";
import { ExportContractDocument } from "@/components/export-contract-document";
import type { ContractDocumentData } from "@/lib/export-contract-document";
import { exportsApi } from "@/lib/exports";
import { openWhats, whatsNumber } from "@/lib/whatsapp";

type Data = ContractDocumentData & { shareUrl: string | null; buyerPhone: string | null };

/** Contrato pronto para enviar: imprimir/salvar PDF, copiar o link ou mandar pelo WhatsApp. */
export default function ExportContractDocumentPage() {
  const params = useParams<{ id: string }>();
  const id = typeof params?.id === "string" ? params.id : "";
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!id) return;
    exportsApi<Data>(`/contracts/${id}/document`)
      .then(setData)
      .catch((reason) => setError(reason instanceof Error ? reason.message : "Não foi possível abrir o contrato."));
  }, [id]);

  const message = data
    ? `Olá${data.buyerName ? `, ${data.buyerName.trim().split(/\s+/)[0]}` : ""}! Aqui é da Bispo Coffees. Segue o contrato ${data.code} para sua conferência e assinatura: ${data.shareUrl ?? ""}`
    : "";
  const sendWhats = () => {
    if (!data?.shareUrl) return;
    const number = whatsNumber(data.buyerPhone);
    openWhats(`https://wa.me/${number}?text=${encodeURIComponent(message)}`);
  };
  const copy = async () => {
    if (!data?.shareUrl) return;
    try {
      await navigator.clipboard.writeText(data.shareUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setError("Não foi possível copiar o link.");
    }
  };

  return (
    <div className="space-y-4 pb-10">
      <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
        <Link href="/exportacoes/contratos" className="inline-flex items-center gap-1 text-sm font-semibold text-[var(--bbos-text-secondary)] hover:underline">
          <ArrowLeft size={15} /> Contratos
        </Link>
        {data && (
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => (data.shareUrl ? window.open(`${data.shareUrl}&print=1`, "_blank") : window.print())} className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-stone-300 bg-white px-4 text-sm font-bold text-stone-800 hover:bg-stone-50">
              <Printer size={15} /> Imprimir ou salvar PDF
            </button>
            <button type="button" disabled={!data.shareUrl} onClick={() => void copy()} className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-stone-300 bg-white px-4 text-sm font-bold text-stone-800 hover:bg-stone-50 disabled:opacity-50">
              {copied ? <Check size={15} /> : <Copy size={15} />} {copied ? "Link copiado" : "Copiar link"}
            </button>
            {data.unitPrice !== null && (
              <Link href={`/exportacoes/contratos/${encodeURIComponent(id)}/invoice`} className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-stone-300 bg-white px-4 text-sm font-bold text-stone-800 hover:bg-stone-50">
                <Receipt size={15} /> Commercial invoice
              </Link>
            )}
            <button type="button" disabled={!data.shareUrl} onClick={sendWhats} className="inline-flex min-h-10 items-center gap-2 rounded-xl bg-[#1f6b45] px-4 text-sm font-bold text-white hover:bg-[#185a3a] disabled:opacity-50">
              <MessageCircle size={15} /> Enviar por WhatsApp
            </button>
          </div>
        )}
      </div>
      {data && !data.shareUrl && <p className="text-xs text-amber-700 print:hidden">O link para o cliente não está disponível neste ambiente. Use Imprimir ou salvar PDF.</p>}
      {data && data.shareUrl && !whatsNumber(data.buyerPhone) && (
        <p className="text-xs text-[var(--bbos-text-secondary)] print:hidden">Sem celular no cadastro do cliente: o WhatsApp abre para você escolher o contato. Número de fora do Brasil: use + e o código do país.</p>
      )}
      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
      {!data && !error && <p className="text-sm text-[var(--bbos-text-secondary)]">Carregando o contrato…</p>}
      {data && (
        <div className="overflow-hidden rounded-2xl border border-[var(--bbos-border)] bg-white shadow-sm print:border-0 print:shadow-none">
          <ExportContractDocument data={data} />
        </div>
      )}
    </div>
  );
}
