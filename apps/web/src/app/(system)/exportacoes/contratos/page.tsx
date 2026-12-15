"use client";

import * as React from "react";
import { useSearchParams } from "next/navigation";
import { FileText, Pencil, Plus, Receipt } from "lucide-react";
import { CONTRACT_STATUS_LABEL, CURRENCIES, INCOTERMS, PRICE_UNIT_LABEL, SEA_ONLY_INCOTERMS, exportsApi, flag, freightClause, type FreightTerms } from "@/lib/exports";
import { ErrorNote, Field, Sheet, buttonClass, cardClass, inputClass, primaryClass } from "@/components/exports-ui";

type Buyer = { id: string; name: string; country: string; currency: string; incoterm: string | null };
type Contract = {
  id: string; buyerId: string; buyerName: string; buyerCountry: string; code: string; product: string; quantityKg: number;
  unitPrice: number | null; priceUnit: string; currency: string; incoterm: string | null; shipmentFrom: string | null;
  shipmentTo: string | null; status: string; notes: string | null;
  salesOrderId: string | null; salesOrderCode: string | null; salesOrderStatus: string | null;
};
/** Contrato fechado (assinado em diante) é venda: precisa de um pedido de venda ligado. */
const CLOSED = new Set(["SIGNED", "SHIPPED", "COMPLETED"]);
const ORDER_STATUS: Record<string, string> = {
  DRAFT: "rascunho, ainda não conta", CONFIRMED: "confirmado", RESERVED: "reservado", PICKING: "em separação",
  READY_TO_SHIP: "pronto para envio", INVOICED: "faturado", IN_PRODUCTION: "em produção", SHIPPED: "enviado", DELIVERED: "entregue",
};
const kg = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 0 });
const STATUS_TONE: Record<string, string> = {
  NEGOTIATING: "bg-[var(--bbos-warning-soft)] text-[var(--bbos-warning)]",
  SIGNED: "bg-[#e8f0fb] text-[#1d4f91]",
  SHIPPED: "bg-[#e8f0fb] text-[#1d4f91]",
  COMPLETED: "bg-[var(--bbos-success-soft)] text-[var(--bbos-success)]",
  CANCELLED: "bg-[var(--bbos-surface-subtle)] text-[var(--bbos-text-secondary)]",
};

function ContractsInner() {
  const params = useSearchParams();
  const [contracts, setContracts] = React.useState<Contract[]>([]);
  const [buyers, setBuyers] = React.useState<Buyer[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState("");
  const [creating, setCreating] = React.useState<Record<string, string> | null>(null);

  const load = React.useCallback(async () => {
    try {
      const [list, buyerList] = await Promise.all([exportsApi<Contract[]>("/contracts"), exportsApi<Buyer[]>("/buyers")]);
      setContracts(Array.isArray(list) ? list : []);
      setBuyers(Array.isArray(buyerList) ? buyerList : []);
      setError("");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Não foi possível carregar.");
    } finally {
      setLoading(false);
    }
  }, []);
  React.useEffect(() => { void load(); }, [load]);

  // "Transformar em contrato" from an approved sample opens the form pre-filled.
  React.useEffect(() => {
    if (params.get("novo") === "1")
      setCreating({ buyerId: params.get("cliente") ?? "", sampleId: params.get("amostra") ?? "", product: params.get("produto") ?? "", currency: "USD", priceUnit: "PER_LB" });
  }, [params]);

  const [launching, setLaunching] = React.useState("");
  async function launchSale(contract: Contract) {
    setLaunching(contract.id);
    try {
      const result = await exportsApi<{ customerId: string | null; reference: string; salesOrderId: string | null }>(
        `/contracts/${contract.id}/sales-customer`, { method: "POST", body: {} });
      window.location.href = result.salesOrderId
        ? `/pedidos?pedido=${encodeURIComponent(result.salesOrderId)}`
        : `/pedidos?novo=1&cliente=${encodeURIComponent(result.customerId ?? "")}&referencia=${encodeURIComponent(result.reference)}`;
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Não foi possível lançar a venda.");
      setLaunching("");
    }
  }

  async function changeStatus(contract: Contract, status: string) {
    try {
      await exportsApi(`/contracts/${contract.id}`, { method: "PATCH", body: { status } });
      void load();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Não foi possível alterar.");
    }
  }

  return (
    <div className="mx-auto w-full max-w-[1300px] space-y-4 pb-24 sm:pb-6">
      <section className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-[22px] font-semibold">Contratos de exportação</h1>
          <p className="text-sm text-[var(--bbos-text-secondary)]">Do aprovado ao embarque</p>
        </div>
        <button type="button" className={primaryClass} disabled={!buyers.length} onClick={() => setCreating({ buyerId: buyers[0]?.id ?? "", currency: buyers[0]?.currency ?? "USD", priceUnit: "PER_LB" })}><Plus size={16} /> Novo contrato</button>
      </section>
      <ErrorNote message={error} />
      <section className={`${cardClass} divide-y divide-[#eef1ed]`}>
        {loading ? <p className="p-5 text-sm">Carregando…</p> : !contracts.length ? (
          <p className="p-5 text-sm text-[var(--bbos-text-secondary)]">Nenhum contrato ainda. Uma amostra aprovada pode virar contrato com um toque.</p>
        ) : contracts.map((c) => (
          <article key={c.id} className="grid gap-2 p-4 sm:grid-cols-[1fr_1.4fr_1.2fr_auto_auto] sm:items-center">
            <div><p className="font-semibold">{c.code}</p><p className="text-xs text-[var(--bbos-text-secondary)]">{flag(c.buyerCountry)} {c.buyerName}</p></div>
            <div><p className="font-semibold">{c.product}</p><p className="text-xs text-[var(--bbos-text-secondary)]">{kg.format(c.quantityKg)} kg ≈ {kg.format(c.quantityKg / 60)} sacas{c.unitPrice !== null ? ` · ${c.currency} ${c.unitPrice} ${PRICE_UNIT_LABEL[c.priceUnit]}` : ""}{c.incoterm ? ` · ${c.incoterm}` : ""}</p></div>
            <div className="text-xs text-[var(--bbos-text-secondary)]">{c.shipmentFrom || c.shipmentTo ? `Embarque ${[c.shipmentFrom, c.shipmentTo].filter(Boolean).map((d) => d!.split("-").reverse().slice(0, 2).join("/")).join(" a ")}` : "embarque a definir"}</div>
            <div className="text-xs sm:text-right">
              {c.salesOrderId ? (
                <a href={`/pedidos?pedido=${encodeURIComponent(c.salesOrderId)}`} className="font-semibold text-[var(--bbos-success)] underline-offset-2 hover:underline">
                  Venda {c.salesOrderCode} · {ORDER_STATUS[c.salesOrderStatus ?? ""] ?? c.salesOrderStatus}
                </a>
              ) : CLOSED.has(c.status) ? (
                <button type="button" className={primaryClass} disabled={launching === c.id} onClick={() => void launchSale(c)}>
                  {launching === c.id ? "Abrindo…" : "Lançar venda"}
                </button>
              ) : (
                <span className="text-[var(--bbos-text-secondary)]">Vira venda ao assinar</span>
              )}
            </div>
            <div className="flex items-center gap-2">
            {c.status !== "CANCELLED" && (
              <a href={`/exportacoes/contratos/${encodeURIComponent(c.id)}/documento`} aria-label={`Contrato ${c.code} para enviar`} title="Contrato para imprimir ou enviar" className={buttonClass}>
                <FileText size={14} /> Contrato
              </a>
            )}
            {c.status !== "CANCELLED" && c.unitPrice !== null && (
              <a href={`/exportacoes/contratos/${encodeURIComponent(c.id)}/invoice`} aria-label={`Commercial invoice do contrato ${c.code}`} title="Gerar ou abrir a commercial invoice" className={buttonClass}>
                <Receipt size={14} /> Invoice
              </a>
            )}
            {c.status !== "CANCELLED" && (
              <button type="button" aria-label={`Editar contrato ${c.code}`} title="Editar contrato" className={buttonClass} onClick={() => setCreating({
                id: c.id, buyerId: c.buyerId, product: c.product, quantityKg: String(c.quantityKg),
                unitPrice: c.unitPrice === null ? "" : String(c.unitPrice), priceUnit: c.priceUnit, currency: c.currency,
                incoterm: c.incoterm ?? "", shipmentFrom: c.shipmentFrom ?? "", shipmentTo: c.shipmentTo ?? "", notes: c.notes ?? "",
                hasSale: c.salesOrderId ? "1" : "",
              })}><Pencil size={14} /> Editar</button>
            )}
            <select aria-label={`Situação do contrato ${c.code}`} value={c.status} onChange={(e) => void changeStatus(c, e.target.value)} className={`min-h-10 rounded-full border-0 px-3 text-xs font-bold ${STATUS_TONE[c.status]}`}>
              {Object.entries(CONTRACT_STATUS_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
            </div>
          </article>
        ))}
      </section>
      {creating && <ContractForm initial={creating} buyers={buyers} onClose={() => setCreating(null)} onSaved={() => { setCreating(null); void load(); }} />}
    </div>
  );
}

function ContractForm({ initial, buyers, onClose, onSaved }: { initial: Record<string, string>; buyers: Buyer[]; onClose: () => void; onSaved: () => void }) {
  const [form, setForm] = React.useState<Record<string, string>>(initial);
  const [error, setError] = React.useState("");
  const [saving, setSaving] = React.useState(false);
  const editing = Boolean(initial.id);
  const set = (key: string) => (event: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => setForm((f) => ({ ...f, [key]: event.target.value }));
  const [freight, setFreight] = React.useState<Omit<FreightTerms, "incoterm" | "currency">>({
    namedPlace: "", mode: "AIR", arrangedBy: "SELLER", paidBy: "BUYER", insurance: true, freightAmount: "", insuranceAmount: "",
  });
  const incoterm = form.incoterm ?? "";
  const seaOnlyWrong = Boolean(incoterm) && freight.mode !== "SEA" && SEA_ONLY_INCOTERMS.has(incoterm);
  function insertClause() {
    if (!incoterm || !freight.namedPlace.trim()) {
      setError("Escolha o Incoterm e informe o local nomeado para gerar a cláusula.");
      return;
    }
    const clause = freightClause({ ...freight, namedPlace: freight.namedPlace.trim(), incoterm, currency: form.currency || "USD" });
    setForm((f) => ({ ...f, notes: [f.notes?.trim(), clause].filter(Boolean).join("\n\n").slice(0, 2000) }));
    setError("");
  }
  async function save(event: React.FormEvent) {
    event.preventDefault();
    setSaving(true);
    try {
      if (editing) await exportsApi(`/contracts/${initial.id}`, { method: "PUT", body: form });
      else await exportsApi("/contracts", { method: "POST", body: form });
      onSaved();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Não foi possível salvar.");
    } finally {
      setSaving(false);
    }
  }
  return (
    <Sheet title={editing ? "Editar contrato" : "Novo contrato"} onClose={onClose}>
      <form onSubmit={save} className="grid gap-3 sm:grid-cols-2">
        {editing && form.hasSale && (
          <p className="rounded-xl bg-[var(--bbos-warning-soft)] p-3 text-xs text-[var(--bbos-warning)] sm:col-span-2">
            Este contrato já tem venda lançada. A edição muda só o contrato: o pedido de venda continua como está.
          </p>
        )}
        <Field label="Cliente externo" wide>
          <select className={inputClass} value={form.buyerId} onChange={set("buyerId")} disabled={editing}>{buyers.map((b) => <option key={b.id} value={b.id}>{flag(b.country)} {b.name}</option>)}</select>
        </Field>
        {form.sampleId && <p className="text-xs text-[var(--bbos-text-secondary)] sm:col-span-2">Ligado à amostra aprovada.</p>}
        <Field label="Café" wide><input className={inputClass} required value={form.product ?? ""} onChange={set("product")} /></Field>
        <Field label="Quantidade (kg)" hint="1 saca = 60 kg"><input className={inputClass} required inputMode="decimal" value={form.quantityKg ?? ""} onChange={set("quantityKg")} /></Field>
        <Field label="Preço"><input className={inputClass} inputMode="decimal" value={form.unitPrice ?? ""} onChange={set("unitPrice")} /></Field>
        <Field label="Unidade do preço"><select className={inputClass} value={form.priceUnit} onChange={set("priceUnit")}>{Object.entries(PRICE_UNIT_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></Field>
        <Field label="Moeda"><select className={inputClass} value={form.currency} onChange={set("currency")}>{CURRENCIES.map((c) => <option key={c}>{c}</option>)}</select></Field>
        <Field label="Incoterm" hint={seaOnlyWrong ? `${incoterm} é termo marítimo nas Incoterms 2020; no ${freight.mode === "AIR" ? "aéreo" : "rodoviário"} o equivalente é ${incoterm === "CIF" ? "CIP" : incoterm === "CFR" ? "CPT" : "FCA"}. Pode manter ${incoterm} se o comprador exige.` : undefined}><select className={inputClass} value={incoterm} onChange={set("incoterm")}><option value="">—</option>{INCOTERMS.map((c) => <option key={c}>{c}</option>)}</select></Field>
        <Field label="Embarque de"><input className={inputClass} type="date" value={form.shipmentFrom ?? ""} onChange={set("shipmentFrom")} /></Field>
        <Field label="Embarque até"><input className={inputClass} type="date" value={form.shipmentTo ?? ""} onChange={set("shipmentTo")} /></Field>
        <fieldset className="grid gap-3 rounded-xl border border-[#e3e8e2] p-3 sm:col-span-2 sm:grid-cols-2">
          <legend className="px-1 text-[13px] font-semibold">Frete e seguro</legend>
          <Field label="Transporte">
            <select className={inputClass} value={freight.mode} onChange={(e) => setFreight((f) => ({ ...f, mode: e.target.value as FreightTerms["mode"] }))}>
              <option value="AIR">Aéreo</option><option value="SEA">Marítimo</option><option value="ROAD">Rodoviário</option>
            </select>
          </Field>
          <Field label="Local nomeado do Incoterm" hint="CPT/CIP/CFR/CIF e D: o destino. EXW/FCA/FAS/FOB: a origem.">
            <input className={inputClass} value={freight.namedPlace} placeholder="Ex.: Orlando International Airport (MCO)" onChange={(e) => setFreight((f) => ({ ...f, namedPlace: e.target.value }))} />
          </Field>
          <Field label="Quem contrata o transporte">
            <select className={inputClass} value={freight.arrangedBy} onChange={(e) => setFreight((f) => ({ ...f, arrangedBy: e.target.value as FreightTerms["arrangedBy"] }))}>
              <option value="SELLER">Bispo contrata</option><option value="BUYER">Cliente contrata</option>
            </select>
          </Field>
          <Field label="Quem paga o frete">
            <select className={inputClass} value={freight.paidBy} onChange={(e) => setFreight((f) => ({ ...f, paidBy: e.target.value as FreightTerms["paidBy"] }))}>
              <option value="BUYER">Cliente paga (destacado na invoice)</option><option value="SELLER">Bispo paga (embutido no preço)</option>
            </select>
          </Field>
          <Field label={`Frete estimado (${form.currency || "USD"}) · opcional`}>
            <input className={inputClass} inputMode="decimal" value={freight.freightAmount ?? ""} onChange={(e) => setFreight((f) => ({ ...f, freightAmount: e.target.value }))} />
          </Field>
          <Field label={`Seguro estimado (${form.currency || "USD"}) · opcional`}>
            <input className={inputClass} inputMode="decimal" value={freight.insuranceAmount ?? ""} disabled={!freight.insurance} onChange={(e) => setFreight((f) => ({ ...f, insuranceAmount: e.target.value }))} />
          </Field>
          <label className="flex items-center gap-2 text-[13px] sm:col-span-2">
            <input type="checkbox" checked={freight.insurance} onChange={(e) => setFreight((f) => ({ ...f, insurance: e.target.checked }))} /> Com seguro da carga (obrigatório no CIP e no CIF)
          </label>
          <div className="sm:col-span-2">
            <button type="button" className={buttonClass} onClick={insertClause}>Inserir cláusula de frete nas observações</button>
            <p className="mt-1 text-xs text-[var(--bbos-text-secondary)]">Gera o texto em inglês, pronto para o contrato. Revise antes de salvar.</p>
          </div>
        </fieldset>
        <Field label="Observações" wide><textarea className={`${inputClass} min-h-24 py-2`} maxLength={2000} value={form.notes ?? ""} onChange={set("notes")} /></Field>
        <div className="sm:col-span-2"><ErrorNote message={error} /></div>
        <div className="flex gap-2 sm:col-span-2">
          <button type="button" className={buttonClass} onClick={onClose}>Cancelar</button>
          <button type="submit" className={`${primaryClass} flex-1`} disabled={saving}>{saving ? "Salvando…" : editing ? "Salvar alterações" : "Criar contrato"}</button>
        </div>
      </form>
    </Sheet>
  );
}

export default function ExportContractsPage() {
  return <React.Suspense fallback={null}><ContractsInner /></React.Suspense>;
}
