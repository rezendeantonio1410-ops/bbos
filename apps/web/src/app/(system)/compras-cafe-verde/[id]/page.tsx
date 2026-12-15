"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { ArrowLeft, Check, ExternalLink, FileCheck2, FileUp, Send } from "lucide-react";
import { Button, Card } from "@bbos/ui";
import { getApiBaseUrl } from "@/lib/api-url";
import { fetchSessionIdentity, type SessionIdentity } from "@/lib/auth-session";

const API_ROOT = getApiBaseUrl();
const financial: Record<string, string> = {
  NOT_COMMITTED: "Não comprometido",
  SCHEDULED: "Programado",
  PARTIALLY_PAID: "Parcialmente pago",
  PAID: "Pago",
  CANCELLED: "Cancelado",
};
const external: Record<string, string> = {
  NOT_SENT: "Não enviado",
  SENT: "Enviado",
  VIEWED: "Visualizado",
  ACCEPTED: "Confirmado",
  DECLINED: "Recusado",
  EXPIRED: "Expirado",
};
const speciesLabel: Record<string, string> = { ARABICA: "Arábica", ROBUSTA: "Robusta", ROBUSTA_CONILON: "Robusta/Conilon", CANEPHORA: "Canephora/Robusta/Conilon" };
const processLabel: Record<string, string> = { NATURAL: "Natural", CEREJA_DESCASCADO: "Cereja descascado", HONEY: "Honey", LAVADO: "Lavado", FERMENTADO: "Fermentado", OUTRO: "Outro" };
const formatCatalog = (value?: string | null) => value ? value.replaceAll("_", " ").replace(/\bIPR\s+(\d+)/i, "IPR $1").replace(/\b\w/g, (letter) => letter.toUpperCase()) : "—";
type Purchase = {
  id: string;
  purchaseNumber: string;
  approvalStatus: string;
  operationalStatus: string;
  financialStatus: string;
  externalAcceptanceStatus: string;
  supplier: { id?: string; name: string; taxId?: string | null; farmName?: string | null; city?: string | null; state?: string | null; whatsapp?: string | null; contactEmail?: string | null; contacts?: { id: string; name: string; role?: string | null; whatsapp?: string | null; email?: string | null }[] };
  farmName?: string | null;
  municipality?: string | null;
  state?: string | null;
  species: string;
  originRegion: string;
  harvest: string;
  variety?: string | null;
  process?: string | null;
  supplierLotCode?: string | null;
  qualityCategory?: string | null;
  contractedScreen?: string | null;
  maxDefects?: number | null;
  maxMoisturePercent?: number | null;
  minimumScore?: number | null;
  volumeQuantity: number;
  nominalUnitWeightKg?: number | string | null;
  contractedWeightKg: number;
  receivedKg: number;
  balanceKg: number;
  totalValue: number;
  pricePerKg?: number | null;
  expectedAt?: string | null;
  financial: { committed: number; paid: number; balance: number };
  createdByName?: string;
  createdAt?: string;
  approvedByName?: string;
  approvedAt?: string;
  rejectedByName?: string;
  rejectedAt?: string;
  rejectionReason?: string;
  returnedByUserId?: string | null;
  returnedByName?: string | null;
  returnedAt?: string | null;
  returnReason?: string | null;
  correctionRequest?: string | null;
  receipts?: { receiptNumber: string; netWeightKg: number; confirmedAt: string; coffeeLot?: { code: string; status?: string } | null }[];
  paymentTermType?: string;
  installments?: { installmentNumber: number; amount: number; dueDate: string; status?: string; paidAt?: string | null }[];
  termsVersion?: string;
  termsDocumentUrl?: string | null;
  acceptanceConditionText?: string | null;
  externalAcceptance?: { status?: string; channel?: string; destinationMasked?: string; contactName?: string; sentAt?: string; viewedAt?: string; acceptedAt?: string; termsVersion?: string; snapshot?: unknown; acceptedByName?: string | null; acceptedByRole?: string | null; documentHash?: string } | null;
  fiscalDocuments?: { id: string; status: string; number?: string | null; series?: string | null; accessKey: string; issueDate?: string | null; totalAmount: number; matchStatus: string; source: string; issuerName?: string | null; importedAt?: string | null }[];
};

export default function PurchaseDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const [purchase, setPurchase] = useState<Purchase | null>(null);
  const [sessionUser, setSessionUser] = useState<SessionIdentity | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [contractOpen, setContractOpen] = useState(false);
  const [rejectOpen, setRejectOpen] = useState(false);
  const [rejectReason, setRejectReason] = useState("");
  const [returnOpen, setReturnOpen] = useState(false);
  const [returnReason, setReturnReason] = useState("");
  const [correctionRequest, setCorrectionRequest] = useState("");
  const [approvedCorrectionOpen, setApprovedCorrectionOpen] = useState(false);
  const [approvedCorrectionTotal, setApprovedCorrectionTotal] = useState("");
  const [approvedCorrectionVolumes, setApprovedCorrectionVolumes] = useState("");
  const [approvedCorrectionReason, setApprovedCorrectionReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [acceptanceUrl, setAcceptanceUrl] = useState("");
  const [copyStatus, setCopyStatus] = useState<"idle" | "copied" | "failed">("idle");
  const [selectedContactId, setSelectedContactId] = useState("");
  const acceptanceInputRef = useRef<HTMLInputElement>(null);
  const [approvalConfirmOpen, setApprovalConfirmOpen] = useState(false);
  const [validationMissing, setValidationMissing] = useState<string[]>([]);
  const [xmlBusy, setXmlBusy] = useState(false);
  const load = async (id: string) => {
    const [purchaseResponse, sessionIdentity] = await Promise.all([
      fetch(`${API_ROOT}/green-coffee-purchases/${id}`, { credentials: "include" }),
      fetchSessionIdentity(API_ROOT),
    ]);
    const data = await purchaseResponse.json();
    if (!purchaseResponse.ok) throw new Error(data.message ?? "Compra não encontrada.");
    setPurchase(data);
    if (data.externalAcceptanceStatus === "ACCEPTED") setAcceptanceUrl("");
    if (data.supplier?.contacts?.length === 1) setSelectedContactId(data.supplier.contacts[0].id);
    setSessionUser(sessionIdentity);
  };
  useEffect(() => {
    void params.then(({ id }) => load(id)).catch((cause) => setError(cause instanceof Error ? cause.message : "Falha ao carregar compra."));
  }, [params]);
  if (error) return <div className="mx-auto max-w-4xl"><Link href="/compras-cafe-verde" className="text-sm font-semibold text-forest-700">← Voltar para compras</Link><p className="mt-6 rounded-xl bg-red-50 p-4 text-sm text-red-700">{error}</p></div>;
  if (!purchase) return <div className="mx-auto max-w-4xl text-sm text-stone-500">Carregando ficha…</div>;
  const money = (value: number) => Number(value ?? 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
  const date = (value?: string) => value ? new Date(value).toLocaleString("pt-BR") : "—";
  // A identidade do shell é a fonte da sessão. A lista da API só confirma
  // que esse mesmo usuário existe, está ativo e pertence à empresa.
  const actor = sessionUser && ["EXECUTIVE", "ADMIN"].includes(sessionUser.role) ? sessionUser : null;
  const activeUser = sessionUser;
  const returnedForAdjustment = purchase.approvalStatus === "DRAFT" && Boolean(purchase.returnReason || purchase.returnedAt);
  const matchedInvoice = purchase.fiscalDocuments?.find((document) => document.status === "AUTHORIZED" && document.matchStatus === "MATCHED");
  const businessConfirmed = purchase.externalAcceptanceStatus === "ACCEPTED" || Boolean(matchedInvoice);
  const confirmationLabel = matchedInvoice ? "Confirmado pela NF-e" : external[purchase.externalAcceptanceStatus] ?? purchase.externalAcceptanceStatus;
  const approvalMissing = () => {
    const missing: string[] = [];
    if (!purchase.supplier.id) missing.push("Fornecedor");
    if (!purchase.supplier.name) missing.push("Nome/razão social do fornecedor");
    if (!purchase.supplier.taxId) missing.push("CPF/CNPJ do fornecedor");
    if (!purchase.supplier.city && !purchase.municipality) missing.push("Município do fornecedor");
    if (!purchase.supplier.state && !purchase.state) missing.push("Estado do fornecedor");
    if (!purchase.species) missing.push("Espécie");
    if (!purchase.harvest) missing.push("Safra");
    if (!purchase.contractedWeightKg) missing.push("Quantidade contratada");
    if (!purchase.pricePerKg && !purchase.totalValue) missing.push("Preço ou valor total");
    if (!purchase.paymentTermType) missing.push("Condição de pagamento");
    if (!purchase.expectedAt) missing.push("Data/período de entrega");
    if (!purchase.process) missing.push("Processo");
    if (["ESPECIAL", "GOURMET", "SPECIAL"].some((value) => (purchase.qualityCategory ?? "").toUpperCase().includes(value))) {
      if (!purchase.contractedScreen) missing.push("Peneira");
      if (purchase.maxMoisturePercent == null) missing.push("Umidade máxima");
    }
    return [...new Set(missing)];
  };
  const decision = async (action: "approve" | "reject", confirmed = false) => {
    if (!actor) return setError("Aguardando aprovação da Diretoria.");
    if (action === "approve" && !confirmed) {
      const missing = approvalMissing();
      if (missing.length) { setValidationMissing(missing); return; }
      setApprovalConfirmOpen(true); return;
    }
    if (action === "reject" && !rejectReason.trim()) return setError("Informe o motivo da reprovação.");
    setBusy(true);
    try {
      const response = await fetch(`${API_ROOT}/green-coffee-purchases/${purchase.id}/${action}`, { method: "PATCH", credentials: "include", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...(action === "reject" ? { reason: rejectReason } : {}) }) });
      const data = await response.json();
      if (!response.ok) { if (Array.isArray(data.missingFields)) setValidationMissing(data.missingFields); throw new Error(data.message ?? "Falha na decisão."); }
      setRejectOpen(false); setRejectReason(""); setNotice(action === "approve" ? "Compra aprovada internamente." : "Compra reprovada.");
      await load(purchase.id);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Falha na decisão."); }
    finally { setBusy(false); }
  };
  const sendAcceptance = async () => {
    if (!activeUser) return setError("Usuário responsável não encontrado.");
    setBusy(true);
    try {
      const response = await fetch(`${API_ROOT}/green-coffee-purchases/${purchase.id}/acceptance/send`, { method: "POST", credentials: "include", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ channel: "WHATSAPP", ...(selectedContactId ? { supplierContactId: selectedContactId } : {}) }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message ?? "Falha ao enviar para aceite.");
      setAcceptanceUrl(data.url ?? "");
      setNotice(data.url ? "Link de aceite gerado." : "Convite enviado.");
      await load(purchase.id);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Falha ao enviar para aceite."); }
    finally { setBusy(false); }
  };
  const submitForApproval = async () => {
    const missing = approvalMissing();
    if (missing.length) { setValidationMissing(missing); return; }
    setBusy(true);
    try {
      const response = await fetch(`${API_ROOT}/green-coffee-purchases/${purchase.id}/submit`, { method: "PATCH", credentials: "include" });
      const data = await response.json();
      if (!response.ok) { if (Array.isArray(data.missingFields)) setValidationMissing(data.missingFields); throw new Error(data.message ?? "Não foi possível enviar para aprovação."); }
      setNotice("Compra enviada para aprovação."); await load(purchase.id);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Não foi possível enviar para aprovação."); }
    finally { setBusy(false); }
  };
  const returnForAdjustment = async () => {
    if (!returnReason.trim() || !correctionRequest.trim()) return;
    setBusy(true);
    try {
      const response = await fetch(`${API_ROOT}/green-coffee-purchases/${purchase.id}/return-adjustment`, { method: "PATCH", credentials: "include", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ returnReason, correctionRequest }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message ?? "Não foi possível devolver para ajuste.");
      setReturnOpen(false); setReturnReason(""); setCorrectionRequest(""); setNotice("Compra devolvida para ajuste."); await load(purchase.id);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Não foi possível devolver para ajuste."); }
    finally { setBusy(false); }
  };
  const correctApprovedValue = async () => {
    if (!actor || !purchase || busy) return;
    const corrected = Number(approvedCorrectionTotal);
    const volumes = Number(approvedCorrectionVolumes);
    if (!Number.isInteger(volumes) || volumes < 1) {
      setError("Informe a quantidade de sacas (número inteiro).");
      return;
    }
    if (!Number.isFinite(corrected) || corrected <= 0 ||
        Math.abs(corrected * 100 - Math.round(corrected * 100)) > 0.000001 ||
        approvedCorrectionReason.trim().length < 10) {
      setError("Informe o valor correto em reais e uma justificativa com pelo menos 10 caracteres.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      const response = await fetch(`${API_ROOT}/green-coffee-purchases/${purchase.id}/correct-approved-value`, {
        method: "PATCH",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          expectedTotalValue: purchase.totalValue,
          totalValue: corrected,
          reason: approvedCorrectionReason.trim(),
          ...(volumes !== purchase.volumeQuantity ? { expectedVolumeQuantity: purchase.volumeQuantity, volumeQuantity: volumes } : {}),
        }),
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.message ?? "Correção não autorizada.");
      await load(purchase.id);
      setApprovedCorrectionOpen(false);
      setApprovedCorrectionTotal("");
      setApprovedCorrectionReason("");
      setNotice(volumes !== purchase.volumeQuantity
        ? "Quantidade, valor e parcela corrigidos com registro de auditoria."
        : "Valor da compra e parcela corrigidos com registro de auditoria.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Não foi possível corrigir a compra.");
    } finally {
      setBusy(false);
    }
  };
  const uploadInvoiceXml = async (file: File) => {
    setXmlBusy(true); setError(""); setNotice("");
    try {
      const xmlContent = await file.text();
      const response = await fetch(`${API_ROOT}/fiscal-inbound/import-xml`, {
        method: "POST", credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ xmlContent, purchaseId: purchase.id }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.message ?? "Não foi possível importar o XML.");
      if (!data.id) throw new Error("A NF-e foi importada, mas o BBOS não retornou o identificador fiscal.");
      const matchResponse = await fetch(`${API_ROOT}/fiscal-inbound/${data.id}/match-purchase`, {
        method: "POST", credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ purchaseId: purchase.id }),
      });
      const matchData = await matchResponse.json().catch(() => ({}));
      if (!matchResponse.ok) throw new Error(matchData.message ?? "NF-e importada, mas não foi possível vinculá-la à compra.");
      if (matchData.matchStatus !== "MATCHED") throw new Error(`NF-e vinculada com divergência de valor: ${Number(matchData.valueDifference ?? 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}.`);
      setNotice("NF-e importada e vinculada a esta compra com correspondência fiscal confirmada.");
      await load(purchase.id);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Não foi possível importar o XML."); }
    finally { setXmlBusy(false); }
  };
  const copyAcceptanceLink = async () => {
    if (!acceptanceUrl) return;
    const selectLink = () => {
      const input = acceptanceInputRef.current;
      if (!input) return;
      input.focus();
      input.select();
      input.setSelectionRange(0, input.value.length);
    };
    let copied = false;
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(acceptanceUrl);
        copied = true;
      }
    } catch {
      copied = false;
    }
    if (!copied) {
      selectLink();
      try { copied = document.execCommand("copy"); } catch { copied = false; }
    }
    setCopyStatus(copied ? "copied" : "failed");
    if (copied) window.setTimeout(() => setCopyStatus("idle"), 2200);
    else window.setTimeout(() => setCopyStatus("idle"), 5000);
  };
  const selectAcceptanceLink = () => {
    const input = acceptanceInputRef.current;
    if (!input) return;
    input.focus();
    input.select();
    input.setSelectionRange(0, input.value.length);
  };
  const stages = [
    { label: "Compra", done: true },
    { label: "Aprovada", done: purchase.approvalStatus === "APPROVED" },
    { label: "Aceite", done: businessConfirmed },
    { label: "Entrega", done: purchase.receivedKg > 0 && purchase.balanceKg <= 0 },
    { label: "Laboratório", done: Boolean(purchase.receipts?.length) && (purchase.receipts ?? []).every((r) => r.coffeeLot?.status && !["RECEIVED", "QUALITY_REVIEW"].includes(r.coffeeLot.status)) },
    { label: "Liberado", done: (purchase.receipts ?? []).some((r) => r.coffeeLot?.status === "APPROVED" || r.coffeeLot?.status === "CONSUMED") },
  ];
  const currentStage = purchase.approvalStatus === "REJECTED" ? -1 : stages.findIndex((st) => !st.done);
  const pricePerKg = purchase.pricePerKg ?? (purchase.contractedWeightKg ? purchase.totalValue / purchase.contractedWeightKg : 0);
  const nextInstallment = (purchase.installments ?? []).filter((i) => i.status !== "PAID" && i.status !== "CANCELLED").sort((x, y) => x.dueDate.localeCompare(y.dueDate))[0];
  const nextStep = purchase.approvalStatus === "REJECTED" ? `compra reprovada${purchase.rejectionReason ? `: ${purchase.rejectionReason}` : "."}`
    : purchase.approvalStatus === "DRAFT" ? (returnedForAdjustment ? "a Diretoria devolveu para ajuste. Edite e reenvie para aprovação." : "complete a compra e envie para aprovação.")
    : purchase.approvalStatus === "PENDING_APPROVAL" ? "aprovar ou devolver para ajuste (José ou Suzi)."
    : !businessConfirmed ? "enviar a confirmação para o fornecedor aceitar o negócio, ou vincular a NF-e."
    : purchase.balanceKg > 0 ? `registrar a entrega${purchase.receivedKg > 0 ? ` dos ${purchase.balanceKg.toLocaleString("pt-BR")} kg restantes` : ""}${purchase.expectedAt ? ` (previsão ${new Date(purchase.expectedAt).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" })})` : ""}.`
    : currentStage === 4 ? "concluir a análise do laboratório para liberar o lote."
    : nextInstallment ? `pagar a parcela de ${money(nextInstallment.amount)} em ${day(nextInstallment.dueDate)}.`
    : null;
  const anchors: Array<[string, string]> = [["compra-resumo", "Resumo"], ["compra-qualidade", "Qualidade"], ["compra-recebimentos", "Recebimentos"], ["compra-parcelas", "Parcelas"], ["compra-historico", "Histórico"]];
  return <div className="mx-auto max-w-[1180px] text-[#1d2d3e]">
    {notice && <p className="mb-3 rounded-lg border border-[#b9dcc3] bg-[#e7f4ea] px-3 py-2 text-[12.5px] text-[#256f3a]"><Check className="mr-2 inline" size={14} />{notice}</p>}
    {error && <p className="mb-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-[12.5px] text-red-700">{error}</p>}
    <section className="overflow-hidden rounded-xl border border-[#d9e1e8] bg-white">
      <div className="flex flex-wrap items-start justify-between gap-3 px-4 pb-2.5 pt-3.5 sm:px-5">
        <div className="min-w-0">
          <p className="text-[11.5px] text-[#556b82]"><Link href="/compras-cafe-verde" className="inline-flex items-center gap-1 hover:text-[#0a6ed1]"><ArrowLeft size={12} />Compras</Link> › {purchase.purchaseNumber}</p>
          <h1 className="mt-0.5 flex flex-wrap items-center gap-2 text-[21px] font-bold">{purchase.purchaseNumber}<span className="rounded-full bg-[#f1f3f5] px-2 py-0.5 text-[10.5px] font-bold uppercase tracking-[.05em] text-[#556b82]">Safra {purchase.harvest}</span></h1>
          <p className="text-[12px] text-[#556b82]">{purchase.supplier.name} · {purchase.supplier.taxId ?? "documento não informado"}{purchase.createdByName ? ` · comprador ${purchase.createdByName}` : ""}</p>
        </div>
      </div>
      <dl className="grid grid-cols-2 border-t border-[#d9e1e8] sm:grid-cols-3 lg:grid-cols-5">
        {[
          { label: "Total", value: money(purchase.totalValue), note: `${purchase.contractedWeightKg.toLocaleString("pt-BR")} kg · ${money(pricePerKg)}/kg` },
          { label: "Café", value: [purchase.variety ? formatCatalog(purchase.variety.toLowerCase()) : speciesLabel[purchase.species] ?? formatCatalog(purchase.species), purchase.process ? (processLabel[purchase.process] ?? formatCatalog(purchase.process)).toLowerCase() : null].filter(Boolean).join(" · "), note: [purchase.minimumScore ? `mín. ${purchase.minimumScore} pts` : null, purchase.contractedScreen ? `peneira ${purchase.contractedScreen}` : null].filter(Boolean).join(" · ") || purchase.originRegion },
          { label: "Recebido", value: `${purchase.receivedKg.toLocaleString("pt-BR")} de ${purchase.contractedWeightKg.toLocaleString("pt-BR")} kg`, note: purchase.balanceKg > 0 ? `falta ${purchase.balanceKg.toLocaleString("pt-BR")} kg` : "completo", tone: purchase.balanceKg > 0 && businessConfirmed ? "warn" : purchase.balanceKg <= 0 ? "ok" : undefined },
          { label: "Pagamento", value: `${money(purchase.financial.paid)} pago`, note: purchase.financial.balance > 0 ? `saldo ${money(purchase.financial.balance)}${nextInstallment ? ` · próxima ${day(nextInstallment.dueDate)}` : ""}` : "quitado", tone: purchase.financial.balance <= 0 ? "ok" : undefined },
          { label: "Nota fiscal", value: matchedInvoice ? `nº ${matchedInvoice.number ?? "—"}` : "não vinculada", note: matchedInvoice ? "conciliada" : purchase.approvalStatus === "APPROVED" ? "vincule o XML" : undefined, tone: matchedInvoice ? "ok" : undefined },
        ].map((fact) => (
          <div key={fact.label} className="border-b border-r border-[#d9e1e8] px-4 py-2.5 lg:border-b-0 lg:last:border-r-0 sm:px-5">
            <dt className="text-[10.5px] font-bold uppercase tracking-[.06em] text-[#556b82]">{fact.label}</dt>
            <dd className="mt-0.5 text-[15px] font-bold leading-snug">{fact.value || "—"}</dd>
            {fact.note && <dd className={`text-[11.5px] ${fact.tone === "warn" ? "font-bold text-[#e76500]" : fact.tone === "ok" ? "font-semibold text-[#256f3a]" : "text-[#556b82]"}`}>{fact.note}</dd>}
          </div>
        ))}
      </dl>
      <ol aria-label="Fluxo da compra" className="flex items-center gap-1 overflow-x-auto border-t border-[#d9e1e8] bg-[#fafbfc] px-4 py-2 sm:px-5">
        {stages.map((st, i) => (
          <li key={st.label} className={`flex min-w-0 flex-1 items-center gap-1.5 text-[12px] ${i === currentStage ? "font-extrabold text-[#e76500]" : st.done ? "text-[#1d2d3e]" : "text-[#8396a8]"}`} aria-current={i === currentStage ? "step" : undefined}>
            <span className={`grid size-5 shrink-0 place-items-center rounded-full text-[10px] font-extrabold ${st.done ? "bg-[#256f3a] text-white" : i === currentStage ? "border-2 border-[#e76500] bg-white text-[#e76500]" : "bg-[#e3e7eb] text-[#556b82]"}`}>{st.done ? "✓" : i + 1}</span>
            <span className="whitespace-nowrap">{st.label}</span>
            {i < stages.length - 1 && <span aria-hidden className={`mx-1 h-0.5 min-w-3 flex-1 rounded ${st.done ? "bg-[#256f3a]" : "bg-[#d9e1e8]"}`} />}
          </li>
        ))}
      </ol>
      <nav aria-label="Partes da ficha" className="flex gap-1 overflow-x-auto border-t border-[#d9e1e8] px-2 sm:px-3">
        {anchors.map(([id, label], i) => <button key={id} type="button" onClick={() => document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" })} className={`whitespace-nowrap border-b-[3px] px-2.5 py-2 text-[12.5px] font-semibold ${i === 0 ? "border-[#0a6ed1] text-[#0a6ed1]" : "border-transparent text-[#556b82] hover:text-[#1d2d3e]"}`}>{label}</button>)}
      </nav>
    </section>
    {nextStep && <div className="mt-3 flex flex-wrap items-center gap-2 rounded-lg border border-[#f5c48a] bg-[#fff8ef] px-3 py-2 text-[12.5px]"><span aria-hidden className="text-[#e76500]">⚠</span><span className="min-w-0 flex-1"><b className="text-[#e76500]">Próxima ação: </b>{nextStep}</span></div>}
    <div className="mt-3 flex flex-wrap items-center justify-end gap-2 rounded-lg border border-[#d9e1e8] bg-white px-3 py-2 text-[12.5px] [&_a]:min-h-9 [&_a]:rounded-lg [&_a]:py-1.5 [&_a]:text-[12.5px] [&_button]:min-h-9 [&_button]:rounded-lg [&_button]:py-1.5 [&_button]:text-[12.5px] [&_label]:min-h-9 [&_label]:rounded-lg [&_label]:py-1.5 [&_label]:text-[12.5px] [&_select]:min-h-9 [&_span]:min-h-9 [&_span]:rounded-lg [&_span]:py-1.5 [&_span]:text-[12.5px]">
      {purchase.approvalStatus === "APPROVED" && !matchedInvoice && <label className="inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-xl border-2 border-forest-700 bg-emerald-50 px-4 py-2.5 text-sm font-bold text-forest-900"><FileUp size={15}/>{xmlBusy ? "Importando XML…" : "Vincular NF/XML"}<input type="file" accept=".xml,text/xml,application/xml" className="hidden" disabled={xmlBusy} onChange={(event) => { const file=event.target.files?.[0]; if(file) void uploadInvoiceXml(file); event.currentTarget.value=""; }}/></label>}
      {matchedInvoice && <span className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-emerald-50 px-4 py-2.5 text-sm font-semibold text-emerald-800"><FileCheck2 size={15} />NF-e {matchedInvoice.number ?? "vinculada"}</span>}

      {purchase.approvalStatus === "DRAFT" && <><span className={`rounded-xl px-4 py-3 text-sm font-semibold ${returnedForAdjustment ? "bg-amber-50 text-amber-900" : "bg-stone-100 text-stone-700"}`}>{returnedForAdjustment ? "Devolvida para ajuste" : "Rascunho"}</span><Link className="inline-flex min-h-11 items-center rounded-xl border px-4 py-2.5 text-sm font-semibold" href={`/compras-cafe-verde/${purchase.id}/editar`}>Editar compra</Link>{approvalMissing().length === 0 && <Button disabled={busy} onClick={() => void submitForApproval()}>{returnedForAdjustment ? "Reenviar para aprovação" : "Enviar para aprovação"}</Button>}</>}
      {purchase.approvalStatus === "PENDING_APPROVAL" && actor && <><Button disabled={busy} onClick={() => void decision("approve")}>Aprovar compra</Button><button disabled={busy} className="min-h-11 rounded-xl border border-amber-300 px-4 py-2.5 text-sm font-semibold text-amber-800" onClick={() => setReturnOpen(true)}>Devolver para ajuste</button></>}
      {purchase.approvalStatus === "PENDING_APPROVAL" && !actor && <span className="rounded-xl bg-amber-50 px-4 py-3 text-sm font-semibold text-amber-800">Aguardando aprovação da Diretoria</span>}
      {purchase.approvalStatus === "APPROVED" && actor && !businessConfirmed && purchase.receivedKg === 0 && purchase.financial.paid === 0 && (
         <button type="button" disabled={busy} onClick={() => {
           setApprovedCorrectionTotal(purchase.totalValue.toFixed(2));
           setApprovedCorrectionVolumes(String(purchase.volumeQuantity));
           setApprovedCorrectionReason("");
           setApprovedCorrectionOpen(true);
         }} className="inline-flex min-h-11 items-center rounded-xl border border-amber-300 bg-amber-50 px-4 text-sm font-bold text-amber-950">
           Corrigir quantidade ou valor
         </button>
       )}
       {purchase.approvalStatus === "APPROVED" && !businessConfirmed && <>{(purchase.supplier.contacts?.length ?? 0) > 1 && <select aria-label="Enviar confirmação para" className="min-h-11 rounded-xl border px-3 py-2.5 text-sm" value={selectedContactId} onChange={(event) => setSelectedContactId(event.target.value)}><option value="">Enviar confirmação para</option>{purchase.supplier.contacts?.map((contact) => <option key={contact.id} value={contact.id}>{contact.name}{contact.role ? ` · ${contact.role}` : ""}{contact.whatsapp ? ` · ${contact.whatsapp}` : contact.email ? ` · ${contact.email}` : ""}</option>)}</select>}<Button disabled={busy} onClick={() => void sendAcceptance()}><Send size={15} />{purchase.supplier.whatsapp ? "Enviar por WhatsApp" : "Gerar link de confirmação"}</Button><button className="min-h-11 rounded-xl border px-4 py-2.5 text-sm font-semibold" onClick={() => setContractOpen((value) => !value)}>{contractOpen ? "Fechar contrato" : "Visualizar contrato"}</button></>}
      {purchase.approvalStatus === "APPROVED" && businessConfirmed && <><span className="inline-flex min-h-11 items-center rounded-xl bg-emerald-50 px-4 py-2.5 text-sm font-semibold text-emerald-800">✓ {matchedInvoice ? "Negócio confirmado pela NF-e" : "Negócio confirmado"}</span><button className="min-h-11 rounded-xl border px-4 py-2.5 text-sm font-semibold" onClick={() => setContractOpen((value) => !value)}>{contractOpen ? "Fechar contrato" : "Visualizar contrato"}</button></>}
      {purchase.approvalStatus === "APPROVED" && purchase.externalAcceptanceStatus === "ACCEPTED" && <a className="inline-flex min-h-11 items-center rounded-xl border px-4 py-2.5 text-sm font-semibold text-forest-800" href={`${API_ROOT}/green-coffee-purchases/${purchase.id}/contract.pdf`}>Baixar PDF</a>}
    </div>
    {matchedInvoice && <Card className="mt-3 rounded-lg border-[#b9dcc3] bg-[#f1f8f3] px-3 py-2 [&_a]:min-h-9 [&_a]:rounded-lg [&_a]:py-1.5 [&_a]:text-[12.5px]"><div className="flex flex-wrap items-center justify-between gap-3"><div className="text-[12.5px]"><p className="font-bold text-emerald-950">NF-e {matchedInvoice.number ?? "vinculada"} autorizada e conciliada</p><p className="text-[12px] text-emerald-800">{money(matchedInvoice.totalAmount)}{matchedInvoice.issueDate ? ` · emitida em ${new Date(matchedInvoice.issueDate).toLocaleDateString("pt-BR")}` : ""}. O negócio está confirmado; a próxima etapa é o recebimento físico.</p></div><div className="flex flex-wrap gap-2"><Link href="/notas-entrada" className="inline-flex min-h-11 items-center rounded-xl border border-emerald-700 bg-white px-4 py-2.5 text-sm font-semibold text-emerald-900">Abrir nota fiscal</Link>{purchase.balanceKg > 0 && <Link href={`/recebimento?purchaseId=${purchase.id}`} className="inline-flex min-h-11 items-center rounded-xl bg-forest-900 px-4 py-2.5 text-sm font-semibold text-white">Registrar recebimento</Link>}</div></div></Card>}
    {purchase.approvalStatus === "APPROVED" && !businessConfirmed && !purchase.supplier.whatsapp && <p className="mt-3 rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-900">Fornecedor sem WhatsApp cadastrado. Gere o link de confirmação e compartilhe por outro canal.</p>}
    {acceptanceUrl && !businessConfirmed && <Card className="mt-3 p-4"><div className="flex flex-wrap items-center justify-between gap-3"><input ref={acceptanceInputRef} aria-label="Link de confirmação" readOnly value={acceptanceUrl} className="min-h-11 min-w-0 flex-1 select-text rounded-xl border border-stone-200 bg-stone-50 px-3 text-sm text-stone-600" onClick={selectAcceptanceLink} onFocus={selectAcceptanceLink} /><button type="button" className="min-h-11 rounded-xl border px-4 text-sm font-semibold" onClick={() => void copyAcceptanceLink()}>{copyStatus === "copied" ? "Link copiado ✓" : "Copiar link de confirmação"}</button></div>{copyStatus === "copied" && <p role="status" className="mt-3 rounded-xl bg-emerald-50 px-3 py-2 text-sm font-semibold text-emerald-800">Link copiado com sucesso.</p>}{copyStatus === "failed" && <p role="status" className="mt-3 rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-900">Não foi possível copiar automaticamente. Pressione ⌘C para copiar.</p>}</Card>}
    {(validationMissing.length > 0 || (purchase.approvalStatus === "DRAFT" && approvalMissing().length > 0)) && <Card className="mt-4 border-amber-200 bg-amber-50 p-5"><h2 className="text-sm font-bold text-amber-900">{returnedForAdjustment ? "Devolvida para ajuste" : purchase.approvalStatus === "DRAFT" ? "Rascunho incompleto" : "Esta compra ainda não pode ser aprovada."}</h2><p className="mt-1 text-sm text-amber-800">{returnedForAdjustment ? "A Diretoria solicitou alterações nesta compra. Revise as correções abaixo, edite a ficha e envie novamente para aprovação." : "Complete as informações contratuais abaixo antes de continuar."}</p>{returnedForAdjustment && <div className="mt-4 rounded-xl border border-amber-200 bg-white/70 p-4 text-sm text-amber-950"><p><strong>Motivo da devolução:</strong> {purchase.returnReason}</p><p className="mt-2"><strong>Correção solicitada:</strong> {purchase.correctionRequest}</p><p className="mt-2"><strong>Devolvido por:</strong> {purchase.returnedByName ?? purchase.returnedByUserId ?? "—"}</p><p className="mt-2"><strong>Data/hora:</strong> {date(purchase.returnedAt ?? undefined)}</p></div>}{approvalMissing().length > 0 && <ul className="mt-3 list-disc space-y-1 pl-5 text-sm text-amber-900">{(validationMissing.length > 0 ? validationMissing : approvalMissing()).map((field) => <li key={field}>{field}</li>)}</ul>}<div className="mt-4 flex flex-wrap gap-2"><button className="min-h-11 rounded-xl border border-amber-300 bg-white px-4 text-sm font-semibold" onClick={() => setValidationMissing([])}>Voltar para ficha</button><Link className="inline-flex min-h-11 items-center rounded-xl bg-forest-800 px-4 text-sm font-semibold text-white" href={`/compras-cafe-verde/${purchase.id}/editar`}>Editar compra</Link></div></Card>}
    {approvalConfirmOpen && <Card className="mt-4 border-forest-100 bg-forest-50 p-5"><h2 className="text-base font-bold text-forest-950">Confirmar aprovação</h2><p className="mt-1 text-sm text-stone-600">{purchase.purchaseNumber}</p><div className="mt-4 grid gap-3 sm:grid-cols-2"><Detail label="Fornecedor" value={purchase.supplier.name} /><Detail label="Café" value={`${speciesLabel[purchase.species] ?? formatCatalog(purchase.species)} / ${purchase.qualityCategory ?? "—"} / ${purchase.harvest}`} /><Detail label="Quantidade" value={`${purchase.contractedWeightKg.toLocaleString("pt-BR")} kg`} /><Detail label="Preço" value={money(purchase.pricePerKg ?? 0)} /><Detail label="Valor total" value={money(purchase.totalValue)} /><Detail label="Entrega" value={date(purchase.expectedAt ?? undefined)} /><Detail label="Pagamento" value={formatCatalog(purchase.paymentTermType)} /></div><p className="mt-4 text-sm text-stone-700">Ao confirmar, esta compra será aprovada internamente e seguirá para formalização e aceite do fornecedor.</p><div className="mt-4 flex justify-end gap-2"><button className="min-h-11 rounded-xl border bg-white px-4 text-sm font-semibold" onClick={() => setApprovalConfirmOpen(false)}>Cancelar</button><Button disabled={busy} onClick={() => { setApprovalConfirmOpen(false); void decision("approve", true); }}>Aprovar compra</Button></div></Card>}
    {rejectOpen && <Card className="mt-4 border-red-100 p-5"><h2 className="text-sm font-bold text-red-800">Reprovar compra</h2><p className="mt-1 text-sm text-stone-500">O motivo ficará registrado na auditoria.</p><textarea className="mt-4 min-h-24 w-full rounded-xl border p-3 text-sm" value={rejectReason} onChange={(event) => setRejectReason(event.target.value)} placeholder="Informe o motivo" /><div className="mt-3 flex justify-end gap-2"><button className="min-h-11 rounded-xl border px-4 text-sm font-semibold" onClick={() => setRejectOpen(false)}>Cancelar</button><button className="min-h-11 rounded-xl bg-red-700 px-4 text-sm font-semibold text-white" disabled={busy || !rejectReason.trim()} onClick={() => void decision("reject")}>Confirmar reprovação</button></div></Card>}
    {returnOpen && <Card className="mt-4 border-amber-200 bg-amber-50 p-5"><h2 className="text-sm font-bold text-amber-900">Devolver para ajuste</h2><p className="mt-1 text-sm text-amber-800">Os dois campos são obrigatórios e ficarão preservados no histórico.</p><label className="mt-4 block text-sm font-semibold text-stone-700">Motivo da devolução<textarea required className="mt-2 min-h-20 w-full rounded-xl border p-3 text-sm" value={returnReason} onChange={(event) => setReturnReason(event.target.value)} /></label><label className="mt-3 block text-sm font-semibold text-stone-700">Correção solicitada<textarea required className="mt-2 min-h-20 w-full rounded-xl border p-3 text-sm" value={correctionRequest} onChange={(event) => setCorrectionRequest(event.target.value)} /></label><div className="mt-3 flex justify-end gap-2"><button className="min-h-11 rounded-xl border bg-white px-4 text-sm font-semibold" onClick={() => setReturnOpen(false)}>Cancelar</button><button className="min-h-11 rounded-xl bg-amber-700 px-4 text-sm font-semibold text-white" disabled={busy || !returnReason.trim() || !correctionRequest.trim()} onClick={() => void returnForAdjustment()}>Confirmar devolução</button></div></Card>}
    {approvedCorrectionOpen && actor && (
       <Card className="mt-4 border-amber-200 bg-amber-50 p-5">
         <h2 className="text-base font-bold text-amber-950">Corrigir quantidade ou valor da compra aprovada</h2>
         <p className="mt-2 text-sm text-amber-900">
           Compra {purchase.purchaseNumber} · {purchase.volumeQuantity} {purchase.volumeQuantity === 1 ? "volume" : "volumes"} · {purchase.contractedWeightKg.toLocaleString("pt-BR")} kg · valor atual {money(purchase.totalValue)}.
           A correção altera a quantidade, o total e a parcela ainda não paga; a justificativa fica na auditoria.
         </p>
         <div className="mt-4 grid gap-3 sm:grid-cols-2">
           <label className="grid gap-1 text-sm font-semibold text-stone-800">
             Sacas / volumes
             <input type="number" min="1" step="1" required value={approvedCorrectionVolumes}
               onChange={event => {
                 const next = event.target.value;
                 const unitPrice = purchase.volumeQuantity > 0 ? purchase.totalValue / purchase.volumeQuantity : 0;
                 // Mantém o preço por saca ao mudar a quantidade (o valor pode ser ajustado em seguida).
                 if (Number.isInteger(Number(next)) && Number(next) > 0 && unitPrice > 0) setApprovedCorrectionTotal((unitPrice * Number(next)).toFixed(2));
                 setApprovedCorrectionVolumes(next);
               }}
               className="min-h-11 rounded-xl border border-amber-300 bg-white px-3 text-sm"/>
           </label>
           <label className="grid gap-1 text-sm font-semibold text-stone-800">
             Valor correto (R$)
             <input type="number" min="0.01" step="0.01" required value={approvedCorrectionTotal}
               onChange={event => setApprovedCorrectionTotal(event.target.value)}
               className="min-h-11 rounded-xl border border-amber-300 bg-white px-3 text-sm"/>
           </label>
           {(() => {
             const volumes = Number(approvedCorrectionVolumes);
             const unitKg = Number(purchase.nominalUnitWeightKg ?? 0) || (purchase.volumeQuantity > 0 ? purchase.contractedWeightKg / purchase.volumeQuantity : 0);
             const total = Number(approvedCorrectionTotal);
             if (!Number.isInteger(volumes) || volumes < 1 || !unitKg || !(total > 0)) return null;
             const kgTotal = volumes * unitKg;
             return (
               <p className="text-sm text-amber-950 sm:col-span-2">
                 Fica: <b>{volumes} × {unitKg.toLocaleString("pt-BR")} kg = {kgTotal.toLocaleString("pt-BR")} kg</b> · {money(total / volumes)} por volume · {money(total / kgTotal)}/kg
               </p>
             );
           })()}
           <label className="grid gap-1 text-sm font-semibold text-stone-800 sm:col-span-2">
             Justificativa obrigatória
             <textarea rows={2} maxLength={500} required value={approvedCorrectionReason}
               onChange={event => setApprovedCorrectionReason(event.target.value)}
               placeholder="Ex.: valor total lançado incorretamente antes de receber o XML."
               className="rounded-xl border border-amber-300 bg-white p-3 text-sm"/>
           </label>
         </div>
         <p className="mt-3 text-xs text-amber-800">
           Correção bloqueada após aceite, pagamento, recebimento ou confirmação contratual. Se houver NF-e vinculada, o novo total deve ser idêntico ao valor da nota autorizada; a conciliação fiscal permanece sujeita à conferência.
         </p>
         <div className="mt-4 flex flex-wrap justify-end gap-2">
           <button type="button" disabled={busy} onClick={() => setApprovedCorrectionOpen(false)}
             className="min-h-11 rounded-xl border border-stone-300 bg-white px-4 text-sm font-semibold">Cancelar</button>
           <button type="button" disabled={busy || !approvedCorrectionReason.trim() || !approvedCorrectionTotal}
             onClick={() => void correctApprovedValue()}
             className="min-h-11 rounded-xl bg-amber-900 px-4 text-sm font-bold text-white disabled:opacity-50">
             {busy ? "Corrigindo…" : "Confirmar correção"}
           </button>
         </div>
       </Card>
     )}
     {contractOpen && <ContractCard purchase={purchase} money={money} date={date} />}
    <section id="compra-resumo" className="mt-4 scroll-mt-24">
      <h2 className="mb-2 text-[14px] font-bold">Resumo</h2>
      <div className="grid overflow-hidden rounded-lg border border-[#d9e1e8] bg-white md:grid-cols-3">
        <SapGroup color="#0a6ed1" title="Negociação">
          <SapRow label="Preço" value={`${money(pricePerKg)}/kg · ${money(pricePerKg * 60)}/saca`} />
          <SapRow label="Volumes" value={`${purchase.volumeQuantity} · ${purchase.contractedWeightKg.toLocaleString("pt-BR")} kg`} />
          <SapRow label="Entrega" value={day(purchase.expectedAt)} />
          <SapRow label="Aceite" value={confirmationLabel} />
        </SapGroup>
        <SapGroup color="#256f3a" title="Origem">
          <SapRow label="Fazenda" value={purchase.farmName ?? purchase.supplier.farmName} />
          <SapRow label="Município" value={`${purchase.municipality ?? purchase.supplier.city ?? "—"} / ${purchase.state ?? purchase.supplier.state ?? "—"}`} />
          <SapRow label="Região" value={purchase.originRegion} />
          <SapRow label="Café" value={`${speciesLabel[purchase.species] ?? formatCatalog(purchase.species)} · ${formatCatalog(purchase.variety?.toLowerCase())}`} />
          <SapRow label="Processo" value={processLabel[purchase.process ?? ""] ?? formatCatalog(purchase.process)} />
          {purchase.supplierLotCode && <SapRow label="Lote forn." value={purchase.supplierLotCode} />}
        </SapGroup>
        <SapGroup color="#e76500" title="Pagamento" last>
          <SapRow label="Condição" value={TERM_LABEL[purchase.paymentTermType ?? ""] ?? formatCatalog(purchase.paymentTermType)} />
          <SapRow label="Total" value={money(purchase.totalValue)} />
          <SapRow label="Pago" value={money(purchase.financial.paid)} />
          <SapRow label="Saldo" value={money(purchase.financial.balance)} />
          <SapRow label="Situação" value={financial[purchase.financialStatus] ?? purchase.financialStatus} />
        </SapGroup>
      </div>
    </section>
    <section id="compra-qualidade" className="mt-4 scroll-mt-24">
      <h2 className="mb-2 text-[14px] font-bold">Qualidade contratada</h2>
      <div className="grid overflow-hidden rounded-lg border border-[#d9e1e8] bg-white sm:grid-cols-5">
        {[["Categoria", purchase.qualityCategory], ["Peneira", purchase.contractedScreen], ["Máx. defeitos", purchase.maxDefects], ["Umidade máx.", purchase.maxMoisturePercent ? `${purchase.maxMoisturePercent}%` : null], ["Pontuação mín.", purchase.minimumScore]].map(([label, value]) => (
          <div key={String(label)} className="border-b border-r border-[#d9e1e8] px-3.5 py-2 last:border-r-0 sm:border-b-0"><p className="text-[10.5px] font-bold uppercase tracking-[.06em] text-[#556b82]">{label}</p><p className="text-[13px] font-semibold">{value == null || value === "" ? "—" : String(value)}</p></div>
        ))}
      </div>
    </section>
    <section id="compra-recebimentos" className="mt-4 scroll-mt-24">
      <h2 className="mb-2 flex items-center gap-2 text-[14px] font-bold">Recebimentos <span className="rounded-full bg-[#e8f1fb] px-2 py-px text-[11px] font-bold text-[#0a6ed1]">{purchase.receipts?.length ?? 0}</span></h2>
      <SapTable head={["Entrada", "Peso líquido", "Lote", "Situação do lote", "Data"]} right={[1]} empty="Nenhum recebimento ainda." rows={(purchase.receipts ?? []).map((r) => [<b key="n">{r.receiptNumber}</b>, `${Number(r.netWeightKg).toLocaleString("pt-BR")} kg`, r.coffeeLot?.code ?? "—", LOT_LABEL[r.coffeeLot?.status ?? ""] ?? "—", day(r.confirmedAt)])}
        foot={purchase.receipts?.length ? ["Total recebido", `${purchase.receivedKg.toLocaleString("pt-BR")} kg`, purchase.balanceKg > 0 ? `falta ${purchase.balanceKg.toLocaleString("pt-BR")} kg` : "completo", "", ""] : undefined} />
      {businessConfirmed && purchase.balanceKg > 0 && <div className="mt-2 text-right"><Link href={`/recebimento?purchaseId=${purchase.id}`} className="text-[12px] font-bold text-[#0a6ed1] hover:underline">Registrar recebimento ›</Link></div>}
    </section>
    <section id="compra-parcelas" className="mt-4 scroll-mt-24">
      <h2 className="mb-2 flex items-center gap-2 text-[14px] font-bold">Parcelas <span className="rounded-full bg-[#e8f1fb] px-2 py-px text-[11px] font-bold text-[#0a6ed1]">{purchase.installments?.length ?? 0}</span></h2>
      <SapTable head={["Parcela", "Vencimento", "Valor", "Situação"]} right={[2]} empty="Sem parcelas definidas." rows={(purchase.installments ?? []).map((i) => [`${i.installmentNumber}ª`, day(i.dueDate), money(i.amount), INSTALLMENT_LABEL[i.status ?? ""] ?? "prevista"])}
        foot={purchase.installments?.length ? ["Total", "", money((purchase.installments ?? []).reduce((sum, i) => sum + Number(i.amount), 0)), `pago ${money(purchase.financial.paid)}`] : undefined} />
    </section>
    <section id="compra-historico" className="mt-4 scroll-mt-24">
      <h2 className="mb-2 text-[14px] font-bold">Histórico</h2>
      <div className="grid overflow-hidden rounded-lg border border-[#d9e1e8] bg-white md:grid-cols-2">
        <SapGroup color="#556b82" title="Criação e aprovação">
          <SapRow label="Criado por" value={purchase.createdByName} />
          <SapRow label="Criado em" value={day(purchase.createdAt)} />
          <SapRow label="Aprovado por" value={purchase.approvedByName} />
          <SapRow label="Aprovado em" value={day(purchase.approvedAt)} />
        </SapGroup>
        <SapGroup color="#aa0808" title="Reprovação e ajustes" last>
          <SapRow label="Reprovado por" value={purchase.rejectedByName} />
          <SapRow label="Motivo" value={purchase.rejectionReason} />
          <SapRow label="Devolvido por" value={purchase.returnedByName ?? purchase.returnedByUserId} />
          <SapRow label="Correção" value={purchase.correctionRequest} />
        </SapGroup>
      </div>
    </section>
  </div>;
}
const LOT_LABEL: Record<string, string> = { RECEIVED: "aguardando análise", QUALITY_REVIEW: "em análise", APPROVED: "aprovado", BLOCKED: "bloqueado", CONSUMED: "consumido" };
const INSTALLMENT_LABEL: Record<string, string> = { PLANNED: "prevista", COMMITTED: "a pagar", PAID: "paga", CANCELLED: "cancelada" };
const day = (value?: string | null) => (value ? new Date(value).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" }) : "—");
const TERM_LABEL: Record<string, string> = { CASH: "À vista", INSTALLMENTS: "Parcelado", DAYS_AFTER_PURCHASE: "Prazo após a compra", FIXED_DATE: "Data fixa", ADVANCE_AND_BALANCE: "Sinal + saldo", AFTER_RECEIPT: "Após o recebimento", CUSTOM: "Personalizado" };
function SapGroup({ color, title, last = false, children }: { color: string; title: string; last?: boolean; children: React.ReactNode }) {
  return <div className={`border-b border-[#d9e1e8] px-3.5 py-2.5 md:border-b-0 ${last ? "" : "md:border-r"}`}><h3 className="mb-1.5 flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-[.07em]"><i aria-hidden className="inline-block size-2 rounded-sm" style={{ background: color }} />{title}</h3>{children}</div>;
}
function SapRow({ label, value }: { label: string; value?: React.ReactNode }) {
  return <div className="grid grid-cols-[96px_minmax(0,1fr)] gap-2 py-[3px] text-[12.5px]"><span className="text-[#556b82]">{label}</span><b className="break-words font-semibold">{value === undefined || value === null || value === "" ? "—" : value}</b></div>;
}
function SapTable({ head, rows, right = [], empty, foot }: { head: string[]; rows: React.ReactNode[][]; right?: number[]; empty: string; foot?: React.ReactNode[] }) {
  return <div className="overflow-x-auto rounded-lg border border-[#d9e1e8] bg-white"><table className="w-full min-w-[480px] text-[12.5px]"><thead><tr className="bg-[#f5f6f7] text-left text-[10.5px] uppercase tracking-[.05em] text-[#556b82]">{head.map((h, i) => <th key={h} className={`px-3 py-2 font-bold ${right.includes(i) ? "text-right" : ""}`}>{h}</th>)}</tr></thead><tbody>{rows.length === 0 ? <tr><td colSpan={head.length} className="px-3 py-4 text-center text-[#556b82]">{empty}</td></tr> : rows.map((row, k) => <tr key={k} className="border-t border-[#eef1f4]">{row.map((cell, i) => <td key={i} className={`px-3 py-2 ${right.includes(i) ? "text-right" : ""}`}>{cell}</td>)}</tr>)}</tbody>{foot && <tfoot><tr className="border-t border-[#d9e1e8] bg-[#f5f6f7] font-bold">{foot.map((cell, i) => <td key={i} className={`px-3 py-2 ${right.includes(i) ? "text-right" : ""}`}>{cell}</td>)}</tr></tfoot>}</table></div>;
}
function ContractCard({ purchase, money, date }: { purchase: Purchase; money: (value: number) => string; date: (value?: string) => string }) {
  const terms = purchase.acceptanceConditionText ?? "O café entregue estará sujeito à conferência de quantidade, documentação e análise de qualidade pela Compradora. A aceitação definitiva ocorrerá após a verificação de conformidade com as especificações desta Ficha de Compra. Eventuais divergências poderão resultar em reclassificação, ajuste comercial, substituição ou recusa, conforme aplicável e de acordo com os Termos Gerais de Compra.";
  const accepted = purchase.externalAcceptance?.status === "ACCEPTED";
  return <Card className="mt-4 border-forest-100 bg-[#fffdf8] p-6"><div className="flex flex-wrap items-start justify-between gap-3 border-b border-stone-200 pb-4"><div><p className="text-xs font-bold uppercase tracking-[.16em] text-forest-700">Bispo Coffees</p><h2 className="mt-1 text-xl font-bold">Ficha de compra / contrato de café verde</h2><p className="mt-1 text-sm text-stone-500">Contrato nº {purchase.purchaseNumber} · {date(purchase.createdAt)}</p></div>{purchase.termsDocumentUrl && <a className="inline-flex items-center gap-1 text-sm font-semibold text-forest-700 underline" href={purchase.termsDocumentUrl} target="_blank" rel="noreferrer">Termos gerais <ExternalLink size={14} /></a>}</div><div className="mt-5 grid gap-5 md:grid-cols-2"><ContractSection title="Comprador"><Detail label="Empresa" value="Bispo Coffees" /><Detail label="Referência" value={purchase.purchaseNumber} /></ContractSection><ContractSection title="Vendedor"><Detail label="Nome / razão social" value={purchase.supplier.name} /><Detail label="Documento" value={purchase.supplier.taxId} /><Detail label="Fazenda" value={purchase.farmName ?? purchase.supplier.farmName} /><Detail label="Município / UF" value={`${purchase.municipality ?? purchase.supplier.city ?? "—"} / ${purchase.state ?? purchase.supplier.state ?? "—"}`} /></ContractSection><ContractSection title="1. Objeto"><Detail label="Café" value={`${speciesLabel[purchase.species] ?? formatCatalog(purchase.species)} · ${purchase.harvest}`} /><Detail label="Variedade" value={formatCatalog(purchase.variety)} /><Detail label="Processo" value={processLabel[purchase.process ?? ""] ?? formatCatalog(purchase.process)} /><Detail label="Origem" value={purchase.originRegion} /></ContractSection><ContractSection title="2. Especificação contratada"><Detail label="Qualidade" value={purchase.qualityCategory} /><Detail label="Peneira" value={purchase.contractedScreen} /><Detail label="Máx. defeitos" value={purchase.maxDefects} /><Detail label="Umidade máxima" value={purchase.maxMoisturePercent ? `${purchase.maxMoisturePercent}%` : "—"} /><Detail label="Pontuação mínima" value={purchase.minimumScore} /></ContractSection><ContractSection title="3. Quantidade e preço"><Detail label="Volumes" value={purchase.volumeQuantity} /><Detail label="Peso contratado" value={`${purchase.contractedWeightKg.toLocaleString("pt-BR")} kg`} /><Detail label="Preço / valor total" value={money(purchase.totalValue)} /><Detail label="Tolerância" value="Conforme ficha e conferência" /></ContractSection><ContractSection title="4. Entrega"><Detail label="Previsão" value="Conforme programação da compra" /><Detail label="Local" value="Armazém Bispo Coffees" /></ContractSection><ContractSection title="5. Pagamento"><Detail label="Condição" value={formatCatalog(purchase.paymentTermType)} />{purchase.installments?.map((installment) => <Detail key={installment.installmentNumber} label={`Parcela ${installment.installmentNumber}`} value={`${money(installment.amount)} · ${date(installment.dueDate)}`} />)}</ContractSection></div><section className="mt-5 border-t border-stone-200 pt-5"><h3 className="text-sm font-bold">6. Inspeção e aceitação da mercadoria</h3><p className="mt-2 max-w-4xl text-sm leading-6 text-stone-600">{terms}</p></section><section className="mt-5 border-t border-stone-200 pt-5"><h3 className="text-sm font-bold">7. Rastreabilidade e documentação</h3><p className="mt-2 text-sm text-stone-600">A documentação fiscal, a identificação da origem e os registros de recebimento integram esta operação e permanecem vinculados à compra.</p><h3 className="mt-4 text-sm font-bold">8. Termos gerais</h3><p className="mt-2 text-sm text-stone-600">Termos Gerais de Compra Bispo Coffees — versão {purchase.termsVersion ?? "vigente"}.</p>{accepted && <p className="mt-4 rounded-xl bg-emerald-50 p-3 text-sm text-emerald-800">Contrato confirmado eletronicamente por {purchase.externalAcceptance?.acceptedByName ?? "fornecedor"} em {date(purchase.externalAcceptance?.acceptedAt)}. Esta visualização e o PDF utilizam a versão congelada no aceite.</p>}</section></Card>;
}
function ContractSection({ title, children }: { title: string; children: React.ReactNode }) { return <section className="rounded-xl border border-stone-100 bg-white/70 p-4"><h3 className="mb-3 text-sm font-bold text-stone-800">{title}</h3><div className="grid gap-3 sm:grid-cols-2">{children}</div></section>; }
function Detail({ label, value }: { label: string; value?: React.ReactNode }) { return <div><p className="text-[11px] uppercase tracking-wide text-stone-500">{label}</p><p className="mt-1 text-sm font-semibold">{value || "—"}</p></div>; }
