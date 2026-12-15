"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { AlertTriangle, ArrowLeft, Check, Copy, MessageCircle, Printer } from "lucide-react";
import { ExportInvoiceDocument } from "@/components/export-invoice-document";
import { PACKAGE_LABEL, type InvoiceSnapshot } from "@/lib/export-invoice-document";
import { exportsApi } from "@/lib/exports";
import { openWhats, whatsNumber } from "@/lib/whatsapp";

type Summary = {
  contract: { code: string; product: string; quantityKg: number; currency: string; hasPrice: boolean; buyerName: string };
  currencies: string[];
  suggestion: { hsCode: string; netKg: number; exporterAddress?: string | null; bankDetails?: string | null; fdaRegistration?: string | null };
  contractChanged: boolean;
  invoices: Array<{ id: string; code: string; status: "ACTIVE" | "SUPERSEDED"; currency: string; total: number; createdAt: string }>;
};
type Doc = { id: string; status: string; snapshot: InvoiceSnapshot; shareUrl: string | null; buyerPhone: string | null };
type Form = Record<"currency" | "exchangeRate" | "exchangeRateDate" | "packages" | "packageType" | "netKg" | "grossKg" | "hsCode" | "lot" | "awb" | "notifyParty" | "exporterAddress" | "bankDetails" | "fdaRegistration", string>;

const input = "mt-1 block w-full rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm text-stone-900 outline-none focus:border-[#e76500]";
// O tema do sistema troca o fundo branco dos campos; a cor vai direto no estilo.
const fill = (value: string) => ({ background: value ? "#ffffff" : "#fff8ee", borderColor: value ? undefined : "#f0b56f" });
const brl = (n: number) => n.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** Commercial invoice do contrato: preencher o embarque, gerar, imprimir ou mandar o link. */
export default function ContractInvoicePage() {
  const params = useParams<{ id: string }>();
  const id = typeof params?.id === "string" ? params.id : "";
  const [summary, setSummary] = useState<Summary | null>(null);
  const [doc, setDoc] = useState<Doc | null>(null);
  const [form, setForm] = useState<Form | null>(null);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [copied, setCopied] = useState(false);
  const [rateNote, setRateNote] = useState("");

  const openDoc = useCallback(async (invoiceId: string) => {
    const next = await exportsApi<Doc>(`/invoices/${invoiceId}/document`);
    setDoc(next);
    return next;
  }, []);

  const fetchRate = useCallback(async () => {
    setRateNote("Buscando a cotação do Banco Central…");
    try {
      const { rate } = await exportsApi<{ rate: { value: number; date: string } | null }>("/exchange-rate/usd");
      if (!rate) { setRateNote("Não deu para buscar a cotação agora. Digite a cotação do dia."); return; }
      setForm((f) => (f ? { ...f, exchangeRate: String(rate.value), exchangeRateDate: rate.date } : f));
      setRateNote(`PTAX de venda de ${rate.date.split("-").reverse().join("/")} (Banco Central). Dá para mudar.`);
    } catch {
      setRateNote("Não deu para buscar a cotação agora. Digite a cotação do dia.");
    }
  }, []);

  useEffect(() => {
    if (!id) return;
    (async () => {
      try {
        const s = await exportsApi<Summary>(`/contracts/${id}/invoices`);
        setSummary(s);
        const active = s.invoices.find((i) => i.status === "ACTIVE") ?? s.invoices[0];
        const last = active ? await openDoc(active.id) : null;
        const p = last?.snapshot;
        const currency = p?.currency ?? (s.currencies.includes("USD") ? "USD" : s.currencies[0]!);
        setForm({
          currency,
          exchangeRate: p?.exchangeRate ? String(p.exchangeRate) : "",
          exchangeRateDate: p?.exchangeRateDate ?? "",
          packages: p ? String(p.item.packages) : "",
          packageType: p?.item.packageType ?? "BAGS",
          netKg: String(p?.item.netKg ?? s.suggestion.netKg),
          grossKg: p ? String(p.item.grossKg) : "",
          hsCode: p?.item.hsCode ?? s.suggestion.hsCode,
          lot: p?.item.lot ?? "",
          awb: p?.awb ?? "",
          notifyParty: p?.notifyParty ?? "",
          exporterAddress: p?.exporter.address ?? s.suggestion.exporterAddress ?? "",
          bankDetails: p?.bankDetails ?? s.suggestion.bankDetails ?? "",
          fdaRegistration: p?.fdaRegistration ?? s.suggestion.fdaRegistration ?? "",
        });
        if (!p && currency !== s.contract.currency) void fetchRate();
      } catch (reason) {
        setError(reason instanceof Error ? reason.message : "Não foi possível abrir.");
      }
    })();
  }, [id, openDoc, fetchRate]);

  const set = (key: keyof Form) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => setForm((f) => (f ? { ...f, [key]: e.target.value } : f));
  const needsRate = Boolean(form && summary && form.currency !== summary.contract.currency);
  // "53,5", "53.5" e "1.234,5" valem o mesmo.
  const numberOf = (value: string) => Number(value.includes(",") ? value.replace(/\./g, "").replace(",", ".") : value);

  async function generate(event: React.FormEvent) {
    event.preventDefault();
    if (!form) return;
    setSaving(true);
    setError("");
    try {
      const next = await exportsApi<Doc>(`/contracts/${id}/invoices`, {
        method: "POST",
        body: {
          ...form,
          exchangeRate: form.exchangeRate ? Number(form.exchangeRate.replace(",", ".")) : null,
          packages: numberOf(form.packages),
          netKg: numberOf(form.netKg),
          grossKg: numberOf(form.grossKg),
        },
      });
      setDoc(next);
      setSummary(await exportsApi<Summary>(`/contracts/${id}/invoices`));
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Não foi possível gerar a invoice.");
    } finally {
      setSaving(false);
    }
  }

  const copy = async () => {
    if (!doc?.shareUrl) return;
    try { await navigator.clipboard.writeText(doc.shareUrl); setCopied(true); setTimeout(() => setCopied(false), 2000); } catch { setError("Não foi possível copiar o link."); }
  };
  const sendWhats = () => {
    if (!doc?.shareUrl || !summary) return;
    const first = summary.contract.buyerName.trim().split(/\s+/)[0];
    const text = `Olá${first ? `, ${first}` : ""}! Aqui é da Bispo Coffees. Segue a commercial invoice ${doc.snapshot.code} (contrato ${doc.snapshot.contractCode}): ${doc.shareUrl}`;
    openWhats(`https://wa.me/${whatsNumber(doc.buyerPhone)}?text=${encodeURIComponent(text)}`);
  };

  const active = summary?.invoices.find((i) => i.status === "ACTIVE");
  const viewingOld = Boolean(doc && doc.status !== "ACTIVE");

  return (
    <div className="space-y-4 pb-10">
      <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
        <Link href="/exportacoes/contratos" className="inline-flex items-center gap-1 text-sm font-semibold text-[var(--bbos-text-secondary)] hover:underline">
          <ArrowLeft size={15} /> Contratos
        </Link>
        {doc && (
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => (doc.shareUrl ? window.open(`${doc.shareUrl}&print=1`, "_blank") : window.print())} className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-stone-300 bg-white px-4 text-sm font-bold text-stone-800 hover:bg-stone-50">
              <Printer size={15} /> Imprimir ou salvar PDF
            </button>
            <button type="button" disabled={!doc.shareUrl} onClick={() => void copy()} className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-stone-300 bg-white px-4 text-sm font-bold text-stone-800 hover:bg-stone-50 disabled:opacity-50">
              {copied ? <Check size={15} /> : <Copy size={15} />} {copied ? "Link copiado" : "Copiar link"}
            </button>
            <button type="button" disabled={!doc.shareUrl || viewingOld} onClick={sendWhats} className="inline-flex min-h-10 items-center gap-2 rounded-xl bg-[#1f6b45] px-4 text-sm font-bold text-white hover:bg-[#185a3a] disabled:opacity-50">
              <MessageCircle size={15} /> Enviar por WhatsApp
            </button>
          </div>
        )}
      </div>

      {summary?.contractChanged && (
        <p className="flex items-start gap-2 rounded-xl bg-[#fff4e5] p-3 text-sm text-[#8a4b00] print:hidden">
          <AlertTriangle size={16} className="mt-0.5 shrink-0" />
          O contrato mudou depois da invoice {active?.code}. Confira os dados e gere uma nova versão; a anterior fica marcada como substituída.
        </p>
      )}
      {error && <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-700 print:hidden">{error}</p>}
      {!summary && !error && <p className="text-sm text-[var(--bbos-text-secondary)]">Carregando…</p>}

      {summary && form && (
        <div className="grid items-start gap-4 lg:grid-cols-[360px_minmax(0,1fr)]">
          <form onSubmit={(e) => void generate(e)} className="rounded-2xl border border-[var(--bbos-border)] bg-white p-4 print:hidden lg:sticky lg:top-4">
            <p className="text-[11px] font-bold uppercase tracking-[.12em] text-[#e76500]">Contrato {summary.contract.code}</p>
            <h1 className="mt-0.5 text-lg font-bold text-[var(--bbos-text)]">{active ? "Commercial invoice" : "Gerar commercial invoice"}</h1>
            <p className="text-xs text-[var(--bbos-text-secondary)]">Comprador, produto, quantidade, preço, frete, Incoterm, rota e pagamento vêm do contrato. Complete só o que é do embarque.</p>

            <p className="mt-4 text-[11px] font-bold uppercase tracking-wide text-[var(--bbos-text-secondary)]">Moeda da invoice</p>
            <div className="mt-1 grid grid-flow-col overflow-hidden rounded-xl border border-stone-300">
              {summary.currencies.map((c) => (
                <button key={c} type="button" onClick={() => { setForm({ ...form, currency: c }); if (c !== summary.contract.currency && !form.exchangeRate) void fetchRate(); }} className={`px-3 py-2 text-sm ${form.currency === c ? "bg-[#1d2d3e] font-bold text-white" : "bg-white text-stone-700"}`}>
                  {c === "USD" ? "USD (dólar)" : c === "BRL" ? "BRL (real)" : c}{c === summary.contract.currency ? " · contrato" : ""}
                </button>
              ))}
            </div>
            {(needsRate || form.currency === "USD") && (
              <div className="mt-2 grid grid-cols-[1fr_auto] items-end gap-2">
                <label className="text-xs font-semibold">Cotação: 1 USD = R$ {needsRate ? "" : "(opcional)"}
                  <input inputMode="decimal" required={needsRate} value={form.exchangeRate} onChange={set("exchangeRate")} className={input} placeholder="5,4167" />
                </label>
                <button type="button" onClick={() => void fetchRate()} className="rounded-xl border border-stone-300 px-3 py-2 text-xs font-bold">Buscar PTAX</button>
              </div>
            )}
            {rateNote && <p className="mt-1 text-[11px] text-[var(--bbos-text-secondary)]">{rateNote}</p>}

            <p className="mt-4 text-[11px] font-bold uppercase tracking-wide text-[var(--bbos-text-secondary)]">Do embarque</p>
            <div className="grid grid-cols-2 gap-2">
              <label className="mt-2 block text-xs font-semibold">Volumes<input required inputMode="numeric" value={form.packages} onChange={set("packages")} className={input} style={fill(form.packages)} placeholder="10" /></label>
              <label className="mt-2 block text-xs font-semibold">Embalagem
                <select value={form.packageType} onChange={set("packageType")} className={input}>
                  {Object.entries(PACKAGE_LABEL).map(([k, v]) => <option key={k} value={k}>{v.pt[0]!.toUpperCase() + v.pt.slice(1)} ({v.en})</option>)}
                </select>
              </label>
              <label className="mt-2 block text-xs font-semibold">Peso líquido (kg)<input required inputMode="decimal" value={form.netKg} onChange={set("netKg")} className={input} /></label>
              <label className="mt-2 block text-xs font-semibold">Peso bruto (kg)<input required inputMode="decimal" value={form.grossKg} onChange={set("grossKg")} className={input} style={fill(form.grossKg)} placeholder="com embalagem" /></label>
            </div>
            <div className="grid grid-cols-[1fr_110px] gap-2">
              <label className="mt-2 block text-xs font-semibold">Lote do café<input required value={form.lot} onChange={set("lot")} className={input} style={fill(form.lot)} placeholder="Ex.: LT-2026-118" /></label>
              <label className="mt-2 block text-xs font-semibold">Código HS<input required value={form.hsCode} onChange={set("hsCode")} className={input} /></label>
            </div>
            <label className="mt-2 block text-xs font-semibold">AWB / conhecimento <span className="font-normal text-stone-500">(opcional, pode pôr depois)</span><input value={form.awb} onChange={set("awb")} className={input} placeholder="Ex.: 001-12345675" /></label>
            <label className="mt-2 block text-xs font-semibold">Notify party <span className="font-normal text-stone-500">(se for diferente do comprador)</span><textarea rows={2} value={form.notifyParty} onChange={set("notifyParty")} className={input} placeholder="Igual ao comprador" /></label>

            <details className="mt-3 rounded-xl bg-stone-50 p-2.5" open={!form.exporterAddress || !form.bankDetails}>
              <summary className="cursor-pointer text-xs font-bold">Dados da Bispo <span className="font-normal text-stone-500">(ficam guardados para a próxima)</span></summary>
              <label className="mt-2 block text-xs font-semibold">Endereço do exportador<textarea rows={2} value={form.exporterAddress} onChange={set("exporterAddress")} className={input} placeholder="Rua, número · cidade-UF · CEP" /></label>
              <label className="mt-2 block text-xs font-semibold">Dados bancários para receber do exterior<textarea rows={3} value={form.bankDetails} onChange={set("bankDetails")} className={input} placeholder={"Beneficiary: …\nBank: … · SWIFT …\nIBAN …"} /></label>
              <label className="mt-2 block text-xs font-semibold">Registro FDA <span className="font-normal text-stone-500">(11 dígitos, se já tiver)</span><input value={form.fdaRegistration} onChange={set("fdaRegistration")} className={input} /></label>
            </details>

            <button type="submit" disabled={saving} className="mt-4 w-full rounded-xl bg-[#e76500] px-4 py-3 text-sm font-bold text-white disabled:opacity-50">
              {saving ? "Gerando…" : active ? "Gerar nova versão" : "Gerar invoice"}
            </button>
            {active && <p className="mt-2 text-[11px] text-[var(--bbos-text-secondary)]">A nova versão ganha outro número; a {active.code} fica marcada como substituída.</p>}

            {summary.invoices.length > 1 && (
              <div className="mt-4 border-t border-stone-100 pt-3">
                <p className="text-[11px] font-bold uppercase tracking-wide text-[var(--bbos-text-secondary)]">Versões</p>
                <ul className="mt-1 space-y-1">
                  {summary.invoices.map((i) => (
                    <li key={i.id}>
                      <button type="button" onClick={() => void openDoc(i.id)} className={`flex w-full justify-between rounded-lg px-2 py-1.5 text-left text-xs ${doc?.id === i.id ? "bg-stone-100 font-bold" : "hover:bg-stone-50"}`}>
                        <span>{i.code} {i.status === "ACTIVE" ? "· atual" : "· substituída"}</span>
                        <span className="tabular-nums">{i.currency} {brl(i.total)}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </form>

          <section className="min-w-0">
            {doc ? (
              <div className="overflow-hidden rounded-2xl border border-[var(--bbos-border)] bg-white shadow-sm print:border-0 print:shadow-none">
                <ExportInvoiceDocument data={doc.snapshot} superseded={viewingOld} />
              </div>
            ) : (
              <div className="grid min-h-[320px] place-items-center rounded-2xl border border-dashed border-stone-300 bg-white p-6 text-center text-sm text-[var(--bbos-text-secondary)] print:hidden">
                <p className="max-w-sm">Preencha o embarque ao lado e toque em <b className="text-stone-800">Gerar invoice</b>. O documento aparece aqui, pronto para imprimir ou mandar o link.</p>
              </div>
            )}
            {doc && !doc.shareUrl && <p className="mt-2 text-xs text-amber-700 print:hidden">O link para o cliente não está disponível neste ambiente. Use Imprimir ou salvar PDF.</p>}
          </section>
        </div>
      )}
    </div>
  );
}
