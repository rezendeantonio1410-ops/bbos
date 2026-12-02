"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Bean, Check, ChevronLeft, Handshake, MapPinned, Package, Scale, ShieldCheck } from "lucide-react";
import { Button, Card } from "@bbos/ui";
import { fetchSessionIdentity, type SessionIdentity } from "@/lib/auth-session";
import { getApiBaseUrl } from "@/lib/api-url";

const ROOT = getApiBaseUrl();
const API = `${ROOT}/green-coffee-purchases`;
const input = "w-full rounded-lg border border-[var(--bbos-border)] bg-[var(--bbos-surface-elevated)] px-3 py-2 text-sm text-[var(--bbos-text-primary)] outline-none transition focus:border-[var(--bbos-focus-ring)] focus:ring-2 focus:ring-[var(--bbos-focus-ring)]/15 disabled:cursor-not-allowed disabled:bg-[var(--bbos-surface-subtle)] disabled:opacity-60";

const brazilStates = "AC AL AP AM BA CE DF ES GO MA MT MS MG PA PB PR PE PI RJ RN RS RO RR SC SP SE TO".split(" ");

const packagingWeights: Record<string, number | null> = {
  BAG_30_KG: 30,
  BAG_60_KG: 60,
  BIG_BAG: null,
  OTHER: null,
};
const packagingLabels: Record<string, string> = {
  BAG_30_KG: "Saca 30 kg",
  BAG_60_KG: "Saca 60 kg",
  BIG_BAG: "Big Bag",
  OTHER: "Outro",
};

type Contact = {
  id: string;
  name: string;
  role?: string | null;
  whatsapp?: string | null;
  email?: string | null;
  isPrimary: boolean;
  canConfirmBusiness: boolean;
  active: boolean;
};
type OriginUnit = {
  id: string;
  name: string;
  country: string;
  state: string;
  municipality?: string | null;
  coffeeRegionId?: string | null;
  coffeeRegion?: { id: string; name: string; state: string } | null;
  productions?: { speciesId: string; cultivarId?: string | null }[];
};
type Supplier = {
  id: string;
  name: string;
  legalName?: string;
  taxId?: string;
  supplierType?: "RURAL_PERSON" | "COMPANY" | "COOPERATIVE" | "ASSOCIATION" | "EXPORTER" | "OTHER";
  city?: string;
  state?: string;
  country?: string;
  originUnits?: OriginUnit[];
};
type Species = {
  id: string;
  code: string;
  name: string;
  varieties: { id: string; code: string; name: string }[];
};
type ReferenceData = {
  species: Species[];
  regions: { id: string; state: string; name: string; country: string }[];
  screenClassifications: { id: string; code: string; name: string }[];
  suppliers: Supplier[];
};
type Options = { users: { id: string; name: string; role: string }[] };
type Broker = {
  id: string;
  name: string;
  legalName?: string | null;
  tradeName?: string | null;
  active: boolean;
};
type ApprovedSample = { id: string; code: string; supplierId?: string | null; originUnitId?: string | null; state?: string | null; municipality?: string | null; region?: string | null; harvest?: string | null; species?: string | null; cultivar?: string | null; process?: string | null; screen?: string | null; informedDefects?: number | null; informedMoisture?: number | null; supplierLotCode?: string | null; supplier?: { name: string } | null; originUnit?: { name: string; state: string; municipality?: string | null; coffeeRegion?: { id: string; name: string } | null } | null; evaluations: { score?: number | null }[] };

async function req<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, { credentials: "include", ...init });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw Object.assign(new Error(data.message ?? "Falha na operação."), { status: response.status });
  return data as T;
}

const brl = (value: number) =>
  value.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

function currentHarvest() {
  const now = new Date();
  const year = now.getFullYear();
  const start = now.getMonth() >= 6 ? year : year - 1;
  return `${start}/${String((start + 1) % 100).padStart(2, "0")}`;
}

function harvestOptions() {
  const items: string[] = [];
  const currentStart = Number(currentHarvest().slice(0, 4));
  for (let start = 2023; start <= currentStart + 4; start += 1) {
    items.push(`${start}/${String((start + 1) % 100).padStart(2, "0")}`);
  }
  return items;
}

export default function PurchaseFormV2Page() {
  const searchParams = useSearchParams();
  const sampleId = searchParams.get("sampleId");
  const [references, setReferences] = useState<ReferenceData | null>(null);
  const [options, setOptions] = useState<Options | null>(null);
  const [brokers, setBrokers] = useState<Broker[]>([]);
  const [sessionUser, setSessionUser] = useState<SessionIdentity | null>(null);
  const [supplierId, setSupplierId] = useState("");
  const [supplierState, setSupplierState] = useState("");
  const [wizardStep, setWizardStep] = useState<1 | 2 | 3>(1);
  const [advancedQuality, setAdvancedQuality] = useState(false);
  const [originUnitId, setOriginUnitId] = useState("");
  const [addedOriginUnits, setAddedOriginUnits] = useState<Record<string, OriginUnit[]>>({});
  const [showNewOrigin, setShowNewOrigin] = useState(false);
  const [newOriginName, setNewOriginName] = useState("");
  const [newOriginState, setNewOriginState] = useState("");
  const [newOriginMunicipality, setNewOriginMunicipality] = useState("");
  const [newOriginRegionId, setNewOriginRegionId] = useState("");
  const [originError, setOriginError] = useState("");
  const [savingOrigin, setSavingOrigin] = useState(false);
  const [speciesCode, setSpeciesCode] = useState("");
  const [cultivarId, setCultivarId] = useState("");
  const [supplierContacts, setSupplierContacts] = useState<Contact[]>([]);
  const [selectedContactId, setSelectedContactId] = useState("");
  const [showNewContact, setShowNewContact] = useState(false);
  const [newContactName, setNewContactName] = useState("");
  const [newContactRole, setNewContactRole] = useState("");
  const [newContactWhatsapp, setNewContactWhatsapp] = useState("");
  const [newContactEmail, setNewContactEmail] = useState("");
  const [savingContact, setSavingContact] = useState(false);
  const [harvest, setHarvest] = useState(currentHarvest());
  const [packagingType, setPackagingType] = useState("BAG_60_KG");
  const [volumes, setVolumes] = useState(1);
  const [unitWeight, setUnitWeight] = useState(60);
  const [pricePerBag, setPricePerBag] = useState(0);
  const [brokerId, setBrokerId] = useState("");
  const [brokerCommissionPercent, setBrokerCommissionPercent] = useState(0);
  const [paymentTermType, setPaymentTermType] = useState("CASH");
  const [installmentCount, setInstallmentCount] = useState(1);
  const [daysAfterPurchase, setDaysAfterPurchase] = useState(30);
  const [firstDueDate, setFirstDueDate] = useState(new Date().toISOString().slice(0, 10));
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [submittedNumber, setSubmittedNumber] = useState<string | null>(null);
  const [submittedPurchaseId, setSubmittedPurchaseId] = useState<string | null>(null);
  const [submittedStatus, setSubmittedStatus] = useState<string | null>(null);
  const [approvedSample, setApprovedSample] = useState<ApprovedSample | null>(null);

  useEffect(() => {
    void Promise.all([
      req<Options>(`${ROOT}/receipts/options`),
      req<Broker[]>(`${ROOT}/brokers?role=GREEN_COFFEE`),
      fetchSessionIdentity(ROOT),
    ])
      .then(([currentOptions, currentBrokers, identity]) => {
        setOptions(currentOptions);
        setBrokers(currentBrokers);
        setSessionUser(identity);
      })
      .catch((cause) => setError(cause instanceof Error ? cause.message : "Falha ao carregar sessão."));
  }, []);

  useEffect(() => {
    if (!sampleId) return;
    void req<ApprovedSample>(`${ROOT}/professional-samples/${sampleId}`)
      .then((sample) => setApprovedSample(sample))
      .catch((cause) => setError(cause instanceof Error ? cause.message : "Não foi possível carregar a amostra aprovada."));
  }, [sampleId]);

  useEffect(() => {
    // Commercial suppliers are not restricted to the state where coffee was grown.
    void req<ReferenceData>(`${API}/references`)
      .then((data) => {
        setReferences(data);
        setSupplierId("");
        setOriginUnitId("");
        setSpeciesCode("");
        setCultivarId("");
      })
      .catch((cause) => setError(cause instanceof Error ? cause.message : "Falha ao carregar origem."));
  }, []);

  useEffect(() => {
    if (!approvedSample || !references) return;
    const sampleSupplier = references.suppliers.find((item) => item.id === approvedSample.supplierId);
    if (sampleSupplier?.state) {
      setSupplierState(sampleSupplier.state.trim().toUpperCase());
      setSupplierId(sampleSupplier.id);
    }
    setOriginUnitId(approvedSample.originUnitId ?? "");
    setSpeciesCode(approvedSample.species ?? "");
    if (approvedSample.harvest) setHarvest(approvedSample.harvest);
  }, [approvedSample, references]);

  useEffect(() => {
    if (!supplierId) {
      setSupplierContacts([]);
      setSelectedContactId("");
      setOriginUnitId("");
      return;
    }
    // A unique registered unit is not necessarily the agricultural origin of this lot.
    setOriginUnitId("");
    void req<Contact[]>(`${API}/suppliers/${supplierId}/contacts`)
      .then((contacts) => {
        const active = contacts.filter((item) => item.active);
        setSupplierContacts(active);
        const preferred = active.find((item) => item.isPrimary && item.canConfirmBusiness) ?? active.find((item) => item.canConfirmBusiness) ?? active[0];
        setSelectedContactId(preferred?.id ?? "");
      })
      .catch(() => setSupplierContacts([]));
  }, [supplierId, references?.suppliers]);

  useEffect(() => {
    setShowNewOrigin(false);
    setNewOriginName("");
    setNewOriginState("");
    setNewOriginMunicipality("");
    setNewOriginRegionId("");
    setOriginError("");
  }, [supplierId]);

  const createOrigin = async () => {
    if (!supplierId || savingOrigin) return;
    if (!newOriginName.trim() || !newOriginState || !newOriginMunicipality.trim()) {
      setOriginError("Informe o nome da fazenda, a UF e o município de produção.");
      return;
    }
    const targetSupplierId = supplierId;
    setSavingOrigin(true);
    setOriginError("");
    try {
      const created = await req<OriginUnit>(`${API}/suppliers/${targetSupplierId}/origin-units`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: newOriginName.trim(), originType: "FARM", country: "Brasil", state: newOriginState, municipality: newOriginMunicipality.trim(), coffeeRegionId: newOriginRegionId || null }),
      });
      const region = references?.regions.find((item) => item.id === created.coffeeRegionId);
      const unit = { ...created, coffeeRegion: region ?? null };
      setAddedOriginUnits((current) => ({ ...current, [targetSupplierId]: [...(current[targetSupplierId] ?? []).filter((item) => item.id !== unit.id), unit] }));
      setOriginUnitId(unit.id);
      setShowNewOrigin(false);
      setNewOriginName("");
      setNewOriginMunicipality("");
      setNewOriginRegionId("");
      setMessage(`Fazenda ${unit.name} cadastrada e selecionada.`);
    } catch (cause) {
      if (cause instanceof Error && "status" in cause && cause.status === 409) {
        try {
          const units = await req<OriginUnit[]>(`${API}/suppliers/${targetSupplierId}/origin-units`);
          setAddedOriginUnits((current) => ({ ...current, [targetSupplierId]: units.filter((unit) => (unit as OriginUnit & { active?: boolean }).active !== false) }));
          const existing = units.find((unit) => unit.name === newOriginName.trim() && (unit as OriginUnit & { active?: boolean }).active !== false);
          if (existing) {
            setOriginUnitId(existing.id);
            setShowNewOrigin(false);
            setMessage(`Fazenda ${existing.name} já cadastrada e selecionada. Confira os dados de origem abaixo.`);
            return;
          }
        } catch {
          // Preserve the form and the actionable conflict message if refresh fails.
        }
      }
      setOriginError(cause instanceof Error ? cause.message : "Não foi possível cadastrar a fazenda.");
    } finally {
      setSavingOrigin(false);
    }
  };

  const createContact = async () => {
    if (!supplierId || !newContactName.trim() || savingContact) return;
    setSavingContact(true);
    setError("");
    try {
      const created = await req<Contact>(`${API}/suppliers/${supplierId}/contacts`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: newContactName.trim(),
          role: newContactRole.trim() || undefined,
          whatsapp: newContactWhatsapp.trim() || undefined,
          email: newContactEmail.trim() || undefined,
          isPrimary: supplierContacts.length === 0,
          canConfirmBusiness: true,
          active: true,
        }),
      });
      setSupplierContacts((current) => [created, ...current.filter((item) => item.id !== created.id)]);
      setSelectedContactId(created.id);
      setShowNewContact(false);
      setNewContactName("");
      setNewContactRole("");
      setNewContactWhatsapp("");
      setNewContactEmail("");
      setMessage(`Contato ${created.name} cadastrado e selecionado.`);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Não foi possível cadastrar o contato.");
    } finally {
      setSavingContact(false);
    }
  };

  useEffect(() => {
    if (paymentTermType === "CASH") setInstallmentCount(1);
  }, [paymentTermType]);

  const supplierStates = Array.from(new Set((references?.suppliers ?? []).map((item) => item.state?.trim().toUpperCase()).filter((state): state is string => Boolean(state)))).sort();
  const suppliersInState = (references?.suppliers ?? []).filter((item) => item.state?.trim().toUpperCase() === supplierState);
  const supplier = suppliersInState.find((item) => item.id === supplierId);
  const originUnits = Array.from(new Map([...(supplier?.originUnits ?? []), ...(addedOriginUnits[supplierId] ?? [])].map((unit) => [unit.id, unit])).values());
  const originUnit = originUnits.find((item) => item.id === originUnitId);
  const unitProductions = originUnit?.productions ?? [];
  const availableSpecies = references?.species.filter((item) => !unitProductions.length || unitProductions.some((production) => production.speciesId === item.id)) ?? [];
  const species = availableSpecies.find((item) => item.code === speciesCode);
  const availableCultivars = species?.varieties.filter((item) => !unitProductions.length || unitProductions.some((production) => production.speciesId === species.id && production.cultivarId === item.id)) ?? [];
  const cultivar = availableCultivars.find((item) => item.id === cultivarId);
  const selectedContact = supplierContacts.find((item) => item.id === selectedContactId);
  const totalWeight = volumes * unitWeight;
  const priceKg = unitWeight > 0 ? pricePerBag / unitWeight : 0;
  const totalValue = volumes * pricePerBag;
  const selectedBroker = brokers.find((item) => item.id === brokerId);
  const brokerCommissionAmount = Math.round(totalValue * brokerCommissionPercent) / 100;
  const totalOperationCost = totalValue + brokerCommissionAmount;
  const currentApprovers = options?.users.filter((item) => ["EXECUTIVE", "ADMIN"].includes(item.role)) ?? [];

  const installments = useMemo(() => {
    const count = paymentTermType === "CASH" ? 1 : Math.max(1, installmentCount);
    const due = new Date(`${firstDueDate}T12:00:00`);
    if (paymentTermType === "DAYS_AFTER_PURCHASE") due.setDate(new Date().getDate() + Math.max(0, daysAfterPurchase));
    return Array.from({ length: count }, (_, index) => {
      const date = new Date(due);
      if (paymentTermType === "INSTALLMENTS" && index > 0) date.setMonth(date.getMonth() + index);
      const amount = Math.round((totalValue / count) * 100) / 100;
      return { installmentNumber: index + 1, percentage: Math.round((100 / count) * 100) / 100, amount, dueDate: date.toISOString() };
    });
  }, [daysAfterPurchase, firstDueDate, installmentCount, paymentTermType, totalValue]);

  const submit = async (event: React.FormEvent<HTMLFormElement>, action: "SUBMIT" | "APPROVE" = "SUBMIT") => {
    event.preventDefault();
    if (submitting || submittedNumber || savingOrigin) return;
    setError("");
    setMessage("");
    if (!supplierState || !supplier || !species) { setWizardStep(1); return setError("Selecione a UF, o fornecedor comercial desse estado e a espécie do café."); }
    if (totalWeight <= 0 || totalValue <= 0) { setWizardStep(2); return setError("Informe quantidade e preço válidos."); }
    const form = new FormData(event.currentTarget);
    const quality = String(form.get("qualityCategory") || "");
    if (["Especial", "Gourmet"].includes(quality) && !form.get("screenClassificationId")) { setWizardStep(2); return setError("Informe a peneira contratada para café especial/gourmet."); }
    setSubmitting(true);
    try {
      const result = await req<{ id: string; purchaseNumber: string; status?: string; approvalStatus?: string }>(API, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          supplierId,
          professionalSampleId: approvedSample?.id,
          originUnitId: originUnit?.id || undefined,
          idempotencyKey: crypto.randomUUID(),
          action,
          department: "COMPRAS",
          approverName: form.get("approverName"),
          purchasedAt: new Date().toISOString(),
          species: species.code,
          speciesId: species.id,
          // Never infer coffee-growing origin from the invoice supplier address.
          originRegion: originUnit?.coffeeRegion?.name ?? "",
          municipality: originUnit?.municipality ?? undefined,
          state: originUnit?.state ?? undefined,
          country: originUnit?.country ?? "Brasil",
          farmName: originUnit?.name ?? undefined,
          harvest,
          variety: cultivar?.code ?? undefined,
          cultivarId: cultivar?.id ?? undefined,
          process: form.get("process"),
          qualityCategory: form.get("qualityCategory"),
          contractedScreen: references?.screenClassifications.find((item) => item.id === form.get("screenClassificationId"))?.name,
          screenClassificationId: form.get("screenClassificationId"),
          coffeeRegionId: originUnit?.coffeeRegionId ?? undefined,
          maxDefects: Number(form.get("maxDefects")) || undefined,
          maxMoisturePercent: Number(form.get("maxMoisturePercent")) || undefined,
          minimumScore: form.get("minimumScore") ? Number(form.get("minimumScore")) : undefined,
          packagingType,
          volumeQuantity: volumes,
          nominalUnitWeightKg: unitWeight,
          contractedWeightKg: totalWeight,
          weightTolerancePercent: Number(form.get("weightTolerancePercent")) || 0,
          pricePerKg: priceKg,
          currency: "BRL",
          totalValue,
          ...(selectedBroker
            ? { brokerId: selectedBroker.id, brokerCommissionPercent }
            : {}),
          paymentTermType,
          paymentTermData: { installmentCount: installments.length, daysAfterPurchase: paymentTermType === "DAYS_AFTER_PURCHASE" ? daysAfterPurchase : undefined },
          installments,
          expectedAt: form.get("expectedAt") ? new Date(String(form.get("expectedAt"))).toISOString() : undefined,
          contractReference: form.get("externalReference") || undefined,
          commercialNotes: form.get("commercialNotes"),
        }),
      });
      setSubmittedPurchaseId(result.id);
      setSubmittedNumber(result.purchaseNumber);
      setSubmittedStatus(result.approvalStatus ?? result.status ?? (action === "APPROVE" ? "APPROVED" : "PENDING_APPROVAL"));
      setMessage(action === "APPROVE" ? `${result.purchaseNumber} registrada como compra já realizada. Aprovação comercial dispensada pela alçada do usuário.` : `${result.purchaseNumber} enviada para aprovação.`);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Falha ao salvar compra.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="mx-auto max-w-6xl pb-16">
      <Link href="/compras-cafe-verde" className="inline-flex items-center gap-2 text-sm font-bold text-forest-700"><ChevronLeft size={16} /> Compras</Link>
      <div className="mt-4 flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-bold uppercase tracking-[.15em] text-forest-700">Ficha de compra V2 · checkpoint</p>
          <h1 className="mt-2 text-3xl font-bold">Nova compra de café verde</h1>
          <p className="mt-2 text-sm text-stone-500">Fornecedor e origem · Café e negociação · Conferência e aprovação.</p>
        </div>
      </div>
      {approvedSample && <div className="mt-3 rounded-2xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-900">Dados da amostra aprovada <b>{approvedSample.code}</b> carregados para esta compra. Revise os campos comerciais antes de enviar.</div>}
      {message && <p className="mt-3 flex items-center gap-2 rounded-xl border border-[var(--bbos-success-border)] bg-[var(--bbos-success-soft)] p-3 text-sm font-semibold text-[var(--bbos-state-success)]"><Check size={15} aria-hidden="true" />{message}</p>}
      {error && <p className="mt-3 rounded-xl border border-[var(--bbos-danger-border)] bg-[var(--bbos-danger-soft)] p-3 text-sm font-semibold text-[var(--bbos-state-critical)]" role="alert">{error}</p>}

      <nav className="mt-4 grid grid-cols-3 gap-2 rounded-xl border border-[var(--bbos-border)] bg-[var(--bbos-surface-subtle)] p-2" aria-label="Etapas da compra">
        {(["Fornecedor e origem", "Café e negociação", "Conferir e confirmar"] as const).map((label, index) => {
          const step = (index + 1) as 1 | 2 | 3;
          return <button key={label} type="button" onClick={() => setWizardStep(step)} aria-current={wizardStep === step ? "step" : undefined} className={`rounded-lg px-2 py-3 text-left text-xs font-semibold transition ${wizardStep === step ? "bg-[var(--bbos-surface-elevated)] text-[var(--bbos-coffee-green)] shadow-sm ring-1 ring-[var(--bbos-border)]" : "text-[var(--bbos-text-secondary)] hover:bg-[var(--bbos-surface-elevated)]"}`}><span className="mr-2 rounded-full border px-2 py-1">{step}</span>{label}</button>;
        })}
      </nav>

      <form key={approvedSample?.id ?? "new-purchase"} onSubmit={submit} noValidate className="mt-3 space-y-2.5">
        <fieldset disabled={Boolean(submittedNumber)} className="contents">
        <div className={wizardStep === 1 ? "block" : "hidden"} aria-hidden={wizardStep !== 1}>
        <Section title="1 · Fornecedor e origem produtiva" tone="origin" icon={MapPinned}>
          <Field label="UF do fornecedor"><select required disabled={savingOrigin} className={input} value={supplierState} onChange={(e) => { setSupplierState(e.target.value); setSupplierId(""); setOriginUnitId(""); setSpeciesCode(""); setCultivarId(""); setSupplierContacts([]); setSelectedContactId(""); }}><option value="">Selecione o estado</option>{supplierStates.map((state) => <option key={state} value={state}>{state}</option>)}</select></Field>
          <Field label="Fornecedor comercial / fiscal"><select required className={input} disabled={!supplierState || savingOrigin} value={supplierId} onChange={(e) => { setSupplierId(e.target.value); setOriginUnitId(""); setSpeciesCode(""); setCultivarId(""); }}><option value="">{supplierState ? "Selecione o fornecedor" : "Primeiro selecione a UF"}</option>{suppliersInState.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></Field>
          <div><Field label={supplier?.supplierType === "RURAL_PERSON" ? "Fazenda de origem do café" : "Origem produtiva (quando conhecida)"}><select className={input} disabled={!supplierId || savingOrigin} value={originUnitId} onChange={(e) => { setOriginUnitId(e.target.value); setSpeciesCode(""); setCultivarId(""); }}><option value="">Não informada — não vincular fazenda</option>{originUnits.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></Field><button type="button" disabled={!supplierId || savingOrigin} aria-expanded={showNewOrigin} aria-controls="new-purchase-farm" onClick={() => { setShowNewOrigin((value) => !value); setOriginError(""); }} className="mt-1 rounded-lg border border-[var(--bbos-border)] bg-[var(--bbos-surface-elevated)] px-3 py-2 text-xs font-bold text-[var(--bbos-coffee-green)] disabled:opacity-50">+ Cadastrar fazenda</button></div>
          <Field label="Safra"><select required className={input} value={harvest} onChange={(e) => setHarvest(e.target.value)}>{harvestOptions().map((item) => <option key={item}>{item}</option>)}</select></Field>
          {showNewOrigin && supplier && <div id="new-purchase-farm" onKeyDown={(event) => { if (event.key === "Enter" && !(event.target instanceof HTMLButtonElement)) event.preventDefault(); }} className="rounded-xl border border-[var(--bbos-border)] bg-[var(--bbos-surface-subtle)] p-4 sm:col-span-2 lg:col-span-4">
            <h3 className="text-sm font-bold">Cadastrar fazenda</h3><p className="mt-1 text-xs text-[var(--bbos-text-secondary)]">Vinculada a {supplier.name}. A UF de produção pode ser diferente da UF do fornecedor.</p>
            <div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
              <Field label="Nome da fazenda *"><input disabled={savingOrigin} className={input} value={newOriginName} onChange={(e) => setNewOriginName(e.target.value)} /></Field>
              <Field label="UF da fazenda *"><select disabled={savingOrigin} className={input} value={newOriginState} onChange={(e) => { setNewOriginState(e.target.value); setNewOriginRegionId(""); }}><option value="">Selecione a UF de produção</option>{brazilStates.map((state) => <option key={state}>{state}</option>)}</select></Field>
              <Field label="Município da fazenda *"><input disabled={savingOrigin} className={input} value={newOriginMunicipality} onChange={(e) => setNewOriginMunicipality(e.target.value)} /></Field>
              <Field label="Região cafeeira (quando conhecida)"><select disabled={!newOriginState || savingOrigin} className={input} value={newOriginRegionId} onChange={(e) => setNewOriginRegionId(e.target.value)}><option value="">Não informada</option>{references?.regions.filter((region) => region.state === newOriginState).map((region) => <option key={region.id} value={region.id}>{region.name}</option>)}</select></Field>
            </div>
            {originError && <p role="alert" className="mt-2 text-sm text-[var(--bbos-state-critical)]">{originError}</p>}
            <div className="mt-3 flex justify-end gap-2"><button type="button" disabled={savingOrigin} onClick={() => setShowNewOrigin(false)} className="rounded-lg border px-3 py-2 text-xs font-bold">Cancelar cadastro</button><button type="button" disabled={savingOrigin || !newOriginName.trim() || !newOriginState || !newOriginMunicipality.trim()} onClick={() => void createOrigin()} className="rounded-lg bg-forest-900 px-4 py-2 text-xs font-bold text-white disabled:opacity-50">{savingOrigin ? "Salvando fazenda..." : "Salvar e selecionar fazenda"}</button></div>
          </div>}
          {supplier && <div className="rounded-lg border border-[var(--bbos-border)] bg-[var(--bbos-surface-subtle)] px-3 py-2 text-xs text-[var(--bbos-text-secondary)] sm:col-span-2 lg:col-span-4">
            <b className="text-[var(--bbos-text-primary)]">{supplier.supplierType === "RURAL_PERSON" ? "Produtor rural pessoa física" : supplier.supplierType === "COOPERATIVE" ? "Cooperativa" : "Fornecedor comercial / fiscal"}</b>
            {" · "}{supplier.supplierType === "RURAL_PERSON"
              ? "Um mesmo CPF pode ter várias fazendas. Selecione a propriedade efetiva deste lote, sem associar automaticamente a primeira fazenda."
              : "A empresa fornecedora não é necessariamente a fazenda produtora. Origem não informada não gera propriedade fictícia."}
          </div>}
          <Field label="UF de produção"><input readOnly className={input} value={originUnit?.state ?? "Origem não informada"} /></Field>
          <Field label="Região cafeeira"><input readOnly className={input} value={originUnit?.coffeeRegion?.name ?? "Origem não informada"} /></Field>
          <Field label="Município de produção"><input readOnly className={input} value={originUnit?.municipality ?? "Origem não informada"} /></Field>
          <Field label="Espécie"><select required className={input} disabled={!supplierId} value={speciesCode} onChange={(e) => { setSpeciesCode(e.target.value); setCultivarId(""); }}><option value="">Selecione</option>{availableSpecies.map((item) => <option key={item.id} value={item.code}>{item.name}</option>)}</select></Field>
          <Field label="Cultivar (quando conhecida)"><select className={input} disabled={!speciesCode} value={cultivarId} onChange={(e) => setCultivarId(e.target.value)}><option value="">Selecione</option>{availableCultivars.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></Field>
          <div className="rounded-xl border bg-stone-50 p-4 sm:col-span-2 lg:col-span-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div><p className="text-xs font-bold uppercase text-stone-500">Contato comercial</p><b className="mt-1 block text-sm">{selectedContact?.name ?? "Nenhum contato autorizado selecionado"}</b><p className="text-xs text-stone-500">{selectedContact?.role ?? ""}{selectedContact?.whatsapp ? ` · ${selectedContact.whatsapp}` : selectedContact?.email ? ` · ${selectedContact.email}` : ""}</p></div>
              <div className="flex flex-wrap gap-2"><select className="rounded-lg border bg-white px-3 py-2 text-xs" value={selectedContactId} onChange={(e) => setSelectedContactId(e.target.value)}><option value="">Selecionar contato</option>{supplierContacts.map((contact) => <option key={contact.id} value={contact.id}>{contact.name}{contact.canConfirmBusiness ? " ✓" : ""}</option>)}</select><button type="button" onClick={() => setShowNewContact((value) => !value)} className="rounded-lg border bg-white px-3 py-2 text-xs font-bold text-forest-700">+ Cadastrar contato</button></div>
            </div>
            {showNewContact && <div className="mt-3 grid gap-2 border-t pt-3 sm:grid-cols-2 lg:grid-cols-4"><Field label="Nome *"><input className={input} value={newContactName} onChange={(e) => setNewContactName(e.target.value)} /></Field><Field label="Função"><input className={input} value={newContactRole} onChange={(e) => setNewContactRole(e.target.value)} /></Field><Field label="WhatsApp"><input className={input} value={newContactWhatsapp} onChange={(e) => setNewContactWhatsapp(e.target.value)} /></Field><Field label="E-mail"><input type="email" className={input} value={newContactEmail} onChange={(e) => setNewContactEmail(e.target.value)} /></Field><div className="sm:col-span-2 lg:col-span-4 flex justify-end gap-2"><button type="button" onClick={() => setShowNewContact(false)} className="rounded-lg border bg-white px-3 py-2 text-xs font-bold">Cancelar</button><button type="button" disabled={!newContactName.trim() || savingContact} onClick={() => void createContact()} className="rounded-lg bg-forest-900 px-4 py-2 text-xs font-bold text-white disabled:opacity-50">{savingContact ? "Salvando..." : "Salvar e selecionar"}</button></div></div>}
          </div>
        </Section>
        </div>

        <div className={wizardStep === 2 ? "space-y-2.5" : "hidden"} aria-hidden={wizardStep !== 2}>
        <Section title="B · Especificação contratada" tone="quality" icon={Bean}>
          <Field label="Processo"><select name="process" defaultValue={approvedSample?.process ?? "Natural"} className={input}>{["Natural", "Cereja Descascado", "Honey", "Lavado", "Fermentado", "Outro"].map((value) => <option key={value}>{value}</option>)}</select></Field>
          <Field label="Qualidade"><select name="qualityCategory" className={input}>{["Especial", "Gourmet", "Fine Cup", "Good Cup", "Comercial", "Outra"].map((value) => <option key={value}>{value}</option>)}</select></Field>
          <Field label="Peneira contratada"><select name="screenClassificationId" className={input} defaultValue=""><option value="">Selecione quando aplicável</option>{references?.screenClassifications.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></Field>
          <Field label="Umidade máxima (%)"><select name="maxMoisturePercent" defaultValue={approvedSample?.informedMoisture?.toString() ?? "12.0"} className={input}>{Array.from({ length: 26 }, (_, index) => (10 + index / 10).toFixed(1)).map((value) => <option key={value} value={value}>{value.replace(".", ",")} %</option>)}</select></Field>
          {advancedQuality && <><Field label="Máx. defeitos"><input name="maxDefects" type="number" min="0" defaultValue={approvedSample?.informedDefects ?? undefined} className={input} /></Field>
          <Field label="Pontuação mínima"><input name="minimumScore" type="number" step=".25" defaultValue={approvedSample?.evaluations?.[0]?.score ?? undefined} className={input} /></Field></>}
          <div className="sm:col-span-2 lg:col-span-4"><button type="button" onClick={() => setAdvancedQuality((v) => !v)} className="text-xs font-semibold text-[var(--bbos-coffee-green)] underline underline-offset-2">{advancedQuality ? "Ocultar especificações avançadas" : "Mostrar defeitos e pontuação"}</button></div>
        </Section>

        <Section title="C · Quantidade / embalagem" tone="quantity" icon={Scale}>
          <Field label="Acondicionamento"><select className={input} value={packagingType} onChange={(e) => { const next = e.target.value; setPackagingType(next); const weight = packagingWeights[next] ?? null; if (weight !== null) setUnitWeight(weight); }}><option value="BAG_30_KG">Saca 30 kg</option><option value="BAG_60_KG">Saca 60 kg</option><option value="BIG_BAG">Big Bag</option><option value="OTHER">Outro</option></select></Field>
          <Field label={packagingType === "BAG_60_KG" ? "Quantidade de sacas" : "Número de volumes"}><input required type="number" min="1" className={input} inputMode="numeric" value={volumes || ""} onChange={(e) => setVolumes(e.target.value === "" ? 0 : Math.max(1, Number(e.target.value)))} onBlur={() => setVolumes((v) => v || 1)} /></Field>
          <Field label="Peso nominal/volume"><input required type="number" min=".01" step=".01" className={input} value={unitWeight} readOnly={packagingWeights[packagingType] !== null} onChange={(e) => setUnitWeight(Number(e.target.value))} /></Field>
          <Field label="Tolerância de peso (%)"><input name="weightTolerancePercent" type="number" min="0" step=".01" defaultValue="0" className={input} /></Field>
          <Metric label="Peso total contratado" value={`${totalWeight.toLocaleString("pt-BR")} kg`} />
        </Section>

        <Section title="D · Comercial" tone="commercial" icon={Handshake}>
          <Field label={packagingType === "BAG_60_KG" ? "Preço por saca de 60 kg" : "Preço por volume"}><input required type="number" min=".01" step=".01" className={input} value={pricePerBag || ""} onChange={(e) => setPricePerBag(Number(e.target.value))} /></Field>
          <Metric label="Equivalente fiscal" value={`${brl(priceKg)}/kg`} />
          <Metric label="Valor total da compra" value={brl(totalValue)} />
          <Field label="Entrega prevista"><input name="expectedAt" type="date" className={input} /></Field>
          <Field label="Condição de pagamento"><select className={input} value={paymentTermType} onChange={(e) => setPaymentTermType(e.target.value)}><option value="CASH">À vista</option><option value="DAYS_AFTER_PURCHASE">X dias</option><option value="FIXED_DATE">Data definida</option><option value="INSTALLMENTS">Parcelado</option><option value="ADVANCE_AND_BALANCE">Antecipado + saldo</option><option value="AFTER_RECEIPT">Após recebimento</option><option value="CUSTOM">Customizado</option></select></Field>
          {paymentTermType === "DAYS_AFTER_PURCHASE" && <Field label="Dias após compra"><input type="number" min="0" value={daysAfterPurchase} onChange={(e) => setDaysAfterPurchase(Number(e.target.value))} className={input} /></Field>}
          {paymentTermType === "INSTALLMENTS" && <Field label="Número de parcelas"><input type="number" min="2" max="24" value={installmentCount} onChange={(e) => setInstallmentCount(Number(e.target.value))} className={input} /></Field>}
          {!["CASH", "DAYS_AFTER_PURCHASE"].includes(paymentTermType) && <Field label="Primeiro vencimento"><input type="date" value={firstDueDate} onChange={(e) => setFirstDueDate(e.target.value)} className={input} /></Field>}
          <Field label="Referência externa (opcional)"><input name="externalReference" className={input} /></Field>
          <Field label="Observações"><input name="commercialNotes" className={input} /></Field>
          <div className="rounded-lg border border-[var(--bbos-coffee-caramel)]/40 bg-[var(--bbos-surface-warm)] px-3 py-2 sm:col-span-2 lg:col-span-4">
            <div className="flex flex-wrap items-center gap-2"><span className="text-[11px] font-bold uppercase tracking-wide text-[var(--bbos-coffee-caramel)]">Intermediação</span><select aria-label="Corretor" className="rounded-lg border border-[var(--bbos-border)] bg-[var(--bbos-surface-elevated)] px-2 py-1.5 text-xs" value={brokerId} onChange={(event) => setBrokerId(event.target.value)}><option value="">Sem corretor ✓</option>{brokers.filter((item) => item.active).map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select>{!selectedBroker && <span className="text-xs text-[var(--bbos-text-secondary)]">Custo total: {brl(totalValue)}</span>}</div>
            {selectedBroker && <div className="mt-2 grid gap-2 sm:grid-cols-3"><Field label="Comissão (%)"><input type="number" min="0" max="100" step="0.01" className={input} value={brokerCommissionPercent || ""} onChange={(event) => setBrokerCommissionPercent(Math.max(0, Number(event.target.value)))} /></Field><Metric label="Comissão estimada" value={brl(brokerCommissionAmount)} /><div className="rounded-lg border border-[var(--bbos-success-border)] bg-[var(--bbos-success-soft)] px-3 py-2"><span className="text-[11px] text-[var(--bbos-text-secondary)]">Custo total · fornecedor não muda</span><b className="mt-0.5 block text-base text-[var(--bbos-state-success)]">{brl(totalOperationCost)}</b></div></div>}
          </div>
        </Section>

        </div>

        <div className={wizardStep === 3 ? "space-y-2.5" : "hidden"} aria-hidden={wizardStep !== 3}>
        <Section title="E · Governança" tone="governance" icon={ShieldCheck}>
          <div className="rounded-lg bg-[var(--bbos-surface-subtle)] px-3 py-2"><p className="text-[11px] text-[var(--bbos-text-secondary)]">Comprador</p><b className="ml-1 text-sm">{sessionUser?.name ?? "—"} ✓</b></div>
          <Field label="Diretor aprovador"><select name="approverName" className={input} defaultValue=""><option value="">Seleção automática / próximo disponível</option>{currentApprovers.map((user) => <option key={user.id} value={user.name}>{user.name} · {user.role}</option>)}</select></Field>
          <div className="rounded-lg border border-[var(--bbos-success-border)] bg-[var(--bbos-success-soft)] px-3 py-2 text-xs"><ShieldCheck size={16} className="mr-1 inline text-[var(--bbos-state-success)]" /><b>Trilha registrada ✓</b></div>
        </Section>

        <Card data-purchase-id={submittedPurchaseId ?? undefined} className="border-[var(--bbos-success-border)] bg-[var(--bbos-success-soft)] p-3">
          <p className="text-xs font-bold uppercase tracking-[.12em] text-[var(--bbos-state-success)]">Confirmação da negociação</p>
          <div className="mt-2 grid gap-2 text-sm sm:grid-cols-2 lg:grid-cols-4">
            <Summary label="Origem produtiva" value={`${originUnit?.name ?? "Não informada"} · Safra ${harvest}`} />
            <Summary label="Café" value={`${species?.name ?? "—"}${cultivar ? ` · ${cultivar.name}` : ""}`} />
            <Summary label="Quantidade" value={`${volumes} × ${unitWeight} kg = ${totalWeight} kg`} />
            <Summary label="Comercial" value={`${brl(pricePerBag)}/saca · ${brl(priceKg)}/kg · ${brl(totalValue)}`} />
            <Summary label="Corretagem" value={selectedBroker ? `${selectedBroker.name} · ${brokerCommissionPercent.toFixed(2)}% · ${brl(brokerCommissionAmount)}` : "Sem corretor"} />
            <Summary label="Custo total da operação" value={brl(totalOperationCost)} />
            <Summary label="Valor ao fornecedor" value={brl(totalValue)} />
            <Summary label="Embalagem" value={packagingLabels[packagingType] ?? "Outro"} />
            <Summary label="Pagamento" value={paymentTermType === "CASH" ? "À vista · 1 parcela" : `${installments.length} parcela(s)`} />
            <Summary label="Contato" value={selectedContact?.name ?? "—"} />
            <Summary label="Aprovação" value={submittedStatus ? "AGUARDANDO APROVAÇÃO" : sessionUser && ["ADMIN", "EXECUTIVE"].includes(sessionUser.role) ? "Usuário possui alçada" : "Enviar para aprovação"} />
          </div>
        </Card>
        </div>

        </fieldset>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
          <span className="text-xs text-[var(--bbos-text-secondary)]">Etapa {wizardStep} de 3 · Salvo somente após a confirmação</span>
          <div className="flex flex-wrap justify-end gap-2">
          {wizardStep > 1 && <button type="button" onClick={() => setWizardStep((v) => (v === 3 ? 2 : 1))} className="min-h-11 rounded-xl border px-4 text-sm font-semibold">Voltar</button>}
          {wizardStep < 3 && <button type="button" onClick={() => { if (wizardStep === 1 && (!supplierState || !supplier)) { setError("Selecione a UF e um fornecedor cadastrado nesse estado antes de continuar."); return; } if (wizardStep === 2 && (!species || totalWeight <= 0 || totalValue <= 0)) { setError("Informe espécie, quantidade e preço antes de continuar."); return; } setError(""); setWizardStep((v) => (v === 1 ? 2 : 3)); }} className="min-h-11 rounded-xl bg-[var(--bbos-coffee-green)] px-4 text-sm font-bold text-white">Próximo</button>}
          {wizardStep === 3 && <>

          <Link href="/compras-cafe-verde" className="inline-flex min-h-11 items-center rounded-xl border bg-white px-4 text-sm font-bold">Cancelar</Link>
          <button type="button" disabled={submitting || Boolean(submittedNumber)} onClick={(event) => { const form = event.currentTarget.closest("form"); if (form) void submit({ preventDefault: () => undefined, currentTarget: form } as unknown as React.FormEvent<HTMLFormElement>, "APPROVE"); }} className="min-h-11 rounded-xl border border-forest-800 bg-white px-4 text-sm font-bold text-forest-900 disabled:opacity-50">{submitting ? "Registrando..." : "Compra já realizada · Tenho NF"}</button>\n          <Button type="submit" disabled={submitting || Boolean(submittedNumber)} aria-disabled={submitting || Boolean(submittedNumber)}>{submitting ? "Enviando..." : submittedNumber ? "✓ Registrada" : "Enviar para aprovação"}</Button>
          </>}
          </div>
        </div>
      </form>
    </div>
  );
}

type SectionTone = "origin" | "quality" | "quantity" | "commercial" | "governance";
function Section({ title, tone, icon: Icon, children }: { title: string; tone: SectionTone; icon: typeof MapPinned; children: React.ReactNode }) {
  const accent = { origin: "border-l-[var(--bbos-coffee-green)]", quality: "border-l-[var(--bbos-coffee-roasted)]", quantity: "border-l-[var(--bbos-state-information)]", commercial: "border-l-[var(--bbos-coffee-caramel)]", governance: "border-l-[var(--bbos-state-attention)]" }[tone];
  return <section className={`rounded-xl border border-[var(--bbos-border)] border-l-4 bg-[var(--bbos-surface-elevated)] px-3 py-2.5 ${accent}`}><h2 className="flex items-center gap-2 text-sm font-bold text-[var(--bbos-text-primary)]"><Icon size={15} aria-hidden="true" />{title}</h2><div className="mt-2 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">{children}</div></section>;
}
function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return <label className="block"><span className="mb-0.5 block text-[11px] font-semibold text-[var(--bbos-text-secondary)]">{label}</span>{children}</label>;
}
function Metric({ label, value }: { label: string; value: string }) {
  return <div className="rounded-lg border border-[var(--bbos-success-border)] bg-[var(--bbos-success-soft)] px-3 py-2"><span className="text-[11px] text-[var(--bbos-text-secondary)]">{label}</span><b className="mt-0.5 block text-base text-[var(--bbos-state-success)]">{value}</b></div>;
}
function Summary({ label, value }: { label: string; value: string }) {
  return <div><p className="text-[11px] font-bold uppercase tracking-wide text-stone-400">{label}</p><p className="mt-1 font-semibold text-stone-800">{value}</p></div>;
}
