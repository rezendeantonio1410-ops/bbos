"use client";

import { useParams } from "next/navigation";
import { useEffect, useState } from "react";
import { Printer } from "lucide-react";
import { ExportInvoiceDocument } from "@/components/export-invoice-document";
import type { InvoiceSnapshot } from "@/lib/export-invoice-document";
import { getApiBaseUrl } from "@/lib/api-url";

/** O cliente ou o despachante abre a invoice pelo link enviado (WhatsApp ou e-mail), sem login. */
export default function SharedInvoicePage() {
  const params = useParams<{ id: string }>();
  const id = typeof params?.id === "string" ? params.id : "";
  const [data, setData] = useState<{ status: string; snapshot: InvoiceSnapshot } | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!id) return;
    const token = new URLSearchParams(window.location.search).get("token") || "";
    fetch(`${getApiBaseUrl()}/exports/public/invoices/${encodeURIComponent(id)}?token=${encodeURIComponent(token)}`, { cache: "no-store" })
      .then(async (response) => {
        const payload = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(payload.message || "Invoice not available · Invoice indisponível.");
        setData(payload);
        if (new URLSearchParams(window.location.search).get("print") === "1") setTimeout(() => window.print(), 400);
      })
      .catch((reason) => setError(reason instanceof Error ? reason.message : "Invoice not available · Invoice indisponível."));
  }, [id]);

  return (
    <main className="min-h-screen bg-[#F5F3EE] px-0 py-6 sm:px-4 sm:py-10 print:min-h-0 print:bg-white print:p-0">
      {data && (
        <div className="mx-auto mb-4 flex max-w-[794px] justify-end px-4 sm:px-0 print:hidden">
          <button type="button" onClick={() => window.print()} className="inline-flex min-h-10 items-center gap-2 rounded-xl bg-stone-900 px-4 text-sm font-bold text-white">
            <Printer size={15} /> Print or save PDF · Imprimir ou salvar PDF
          </button>
        </div>
      )}
      {error && <p role="alert" className="mx-auto max-w-md rounded-2xl bg-white p-6 text-center text-sm text-red-700">{error}</p>}
      {!data && !error && <p className="text-center text-sm text-stone-500">Loading · Carregando…</p>}
      {data && <div className="mx-auto max-w-[794px] shadow-sm print:max-w-none print:shadow-none"><ExportInvoiceDocument data={data.snapshot} superseded={data.status !== "ACTIVE"} /></div>}
    </main>
  );
}
