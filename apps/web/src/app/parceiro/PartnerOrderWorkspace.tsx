"use client";

import { CitySelect, StateSelect } from "@/components/city-select";
import { normalizeCnpj } from "@bbos/shared";

import { showToast } from "@/components/portal-toast";
import { lineColor } from "@/components/signa-sap";
import { FormEvent, useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  CalendarDays,
  Check,
  ClipboardCheck,
  Cloud,
  Minus,
  CreditCard,
  History,
  Lightbulb,
  Plus,
  RefreshCw,
  Send,
  ShoppingCart,
  Store,
  Truck,
  UserPlus,
  X,
} from "lucide-react";
import { brazilianCepDigits, formatBrazilianCep } from "@/lib/brazil-address";
import { useBrazilianCepAutofill } from "@/lib/use-brazilian-cep-autofill";
import { useCnpjRegistryAutofill } from "@/lib/use-cnpj-registry-autofill";
import { CnpjRegistryPanel, CnpjSearchButton } from "@/components/cnpj-registry-panel";
import { searchSignaEndCustomers } from "@/lib/signa-end-customer-search";
import { formatTaxId, looksLikeCpf, signaClientNfChecklist, validateSignaEndCustomerForm } from "@/lib/signa-end-customer-form";
import { parseSignaOrderSubmission, reuseOrCreateSignaOrderSubmission, signaOrderSubmissionStorageKey, type SignaOrderSubmission } from "@/lib/signa-order-submission";
import { createSignaOrderDraft, parseSignaOrderDraft, signaOrderDraftKey, signaServerDraftEditTarget, signaServerDraftRecoveryIsCurrent, type SignaOrderDraftScope } from "@/lib/signa-order-draft";

type AccessLevel = "VIEWER" | "SELLER" | "SALES_MANAGER" | "DISTRIBUTOR";
type Customer = {
  id: string;
  name: string;
  tradeName?: string | null;
  segment?: string | null;
  city?: string | null;
  state?: string | null;
  creditStatus?: "NOT_ANALYZED" | "UNDER_REVIEW" | "APPROVED" | "REJECTED";
  creditLimit?: number | string;
  creditReviewPending?: boolean;
  paymentTerms?: string | null;
  fiscalReadiness?: { ready: boolean; issues: string[] };
};
type Variant = {
  productVariantId: string;
  warehouseId: string;
  line: string;
  lineCode: string;
  product: string;
  internalLine?: string;
  internalProduct?: string;
  catalogSortOrder?: number;
  catalogPrice?: number | null;
  sku: string;
  presentationGrams: number;
  availableStock: number;
  productionToOrder?: boolean;
};
type CatalogInfo = {
  distributor: boolean;
  exclusive: boolean;
  productCount: number;
};
type Order = {
  id: string;
  code: string;
  status: string;
  totalAmount: number | string;
  orderedAt: string;
  customerName: string;
  paymentType?: "CASH" | "TERM" | null;
  paymentTermsSnapshot?: string | null;
  receivableStatus?: string | null;
  dueDate?: string | null;
  receivableAmount?: number | string | null;
  openAmount?: number | string | null;
  paymentDate?: string | null;
  invoiceNumber?: string | null;
  invoiceStatus?: string | null;
  invoicePdfAvailable?: boolean;
  billingAvailable?: boolean;
};
type Line = { id: string; productVariantId: string; quantity: number };
type ServerOrderDraft = {
  id: string;
  version: number;
  updatedAt: string;
  payload: {
    customerId: string | null;
    partnerEndCustomerId: string | null;
    billingRecipientId: string | null;
    items: Array<{ productVariantId: string; quantity: number }>;
    deliveryMode: "PICKUP" | "CUSTOMER_CARRIER";
    carrierName: string;
    expectedDeliveryDate: string;
    customerReference: string;
    notes: string;
  };
};
type Quote = {
  items: Array<{
    productVariantId: string;
    quantity: number;
    unitPrice: number;
    totalAmount: number;
    salesChannelName: string;
  }>;
  totalAmount: number;
};
type Visit = {
  id: string;
  customerId: string;
  recordedByName: string;
  visitAt: string;
  contactName?: string | null;
  purpose: string;
  outcome: string;
  facts: string;
  nextAction?: string | null;
  nextActionAt?: string | null;
};

const money = new Intl.NumberFormat("pt-BR", {
  style: "currency",
  currency: "BRL",
});
const newLine = (): Line => ({
  id: crypto.randomUUID(),
  productVariantId: "",
  quantity: 1,
});
const localDateTime = () => {
  const now = new Date();
  return new Date(now.getTime() - now.getTimezoneOffset() * 60_000)
    .toISOString()
    .slice(0, 16);
};
const statusLabel: Record<string, string> = {
  DRAFT: "Em conferência",
  CONFIRMED: "Confirmado",
  RESERVED: "Estoque reservado",
  PICKING: "Em separação",
  READY_TO_SHIP: "Pronto para envio",
  IN_PRODUCTION: "Em produção",
  INVOICED: "Faturado",
  SHIPPED: "Expedido",
  DELIVERED: "Entregue",
};
const purposeLabels: Record<string, string> = {
  PROSPECCAO: "Prospecção",
  APRESENTACAO: "Apresentação de produtos",
  NEGOCIACAO: "Negociação",
  POS_VENDA: "Pós-venda",
  COBRANCA: "Cobrança",
  OUTRO: "Outro",
};
const outcomeLabels: Record<string, string> = {
  ACOMPANHAR: "Acompanhar",
  INTERESSADO: "Cliente interessado",
  COTACAO: "Solicitou cotação",
  PEDIDO: "Pedido encaminhado",
  SEM_INTERESSE: "Sem interesse agora",
  NAO_LOCALIZADO: "Contato não localizado",
};
const creditStatusLabels: Record<string, string> = {
  NOT_ANALYZED: "não analisado",
  UNDER_REVIEW: "em análise",
  APPROVED: "aprovado",
  REJECTED: "não aprovado",
};
const receivableStatusLabels: Record<string, string> = {
  OPEN: "Em aberto",
  PARTIALLY_PAID: "Pago parcialmente",
  OVERDUE: "Vencido",
  PAID: "Pago",
  CANCELLED: "Cancelado",
};
const orderStatusTone = (order: Order) => {
  if (order.receivableStatus === "OVERDUE") {
    return {
      row: "bg-[var(--bbos-danger-soft)] hover:bg-red-100/60",
      badge: "bg-red-100 text-[var(--bbos-danger)]",
      card: "border-[var(--bbos-danger-border)] bg-[var(--bbos-danger-soft)]",
    };
  }
  if (order.status === "DELIVERED") {
    return {
      row: "bg-[var(--bbos-success-soft)] hover:bg-emerald-100/60",
      badge: "bg-emerald-100 text-[var(--bbos-success)]",
      card: "border-[var(--bbos-success-border)] bg-[var(--bbos-success-soft)]",
    };
  }
  if (
    ["INVOICED", "SHIPPED", "READY_TO_SHIP", "PICKING"].includes(order.status)
  ) {
    return {
      row: "bg-[var(--bbos-info-soft)] hover:bg-blue-100/60",
      badge: "bg-blue-100 text-[var(--bbos-info)]",
      card: "border-blue-200 bg-[var(--bbos-info-soft)]",
    };
  }
  if (["CONFIRMED", "RESERVED", "IN_PRODUCTION"].includes(order.status)) {
    return {
      row: "bg-[var(--bbos-warning-soft)] hover:bg-amber-100/60",
      badge: "bg-amber-100 text-[var(--bbos-warning)]",
      card: "border-[var(--bbos-warning-border)] bg-[var(--bbos-warning-soft)]",
    };
  }
  return {
    row: "bg-[var(--bbos-surface)] hover:bg-[var(--bbos-surface-subtle)]",
    badge: "bg-[var(--bbos-nav-active)] text-[var(--bbos-nav-active-text)]",
    card: "border-[var(--bbos-surface-border)] bg-[var(--bbos-surface)]",
  };
};
const purposeLabel = (value: string) => purposeLabels[value] || value;
const outcomeLabel = (value: string) => outcomeLabels[value] || value;
const creditStatusLabel = (value?: string) =>
  creditStatusLabels[value || ""] || "não analisado";
const emptyCustomerAddress = {
  postalCode: "",
  city: "",
  state: "",
  address: "",
  district: "",
};

async function portalApi<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`/api/partner-portal${path}`, {
    ...init,
    credentials: "include",
    headers: { "content-type": "application/json", ...(init?.headers || {}) },
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(payload.message || "Não foi possível concluir a operação.");
  }
  return payload as T;
}

export function PartnerOrderWorkspace({
  accessLevel,
  orders,
  onOrderCreated,
  catalogPage = true,
}: {
  accessLevel: AccessLevel;
  orders: Order[];
  onOrderCreated: () => Promise<void>;
  /** Portal Signa: a tabela de preços só aparece na página Catálogo. */
  catalogPage?: boolean;
}) {
  const isDistributor = accessLevel === "DISTRIBUTOR";
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [variants, setVariants] = useState<Variant[]>([]);
  const [catalog, setCatalog] = useState<CatalogInfo | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [draftStatus, setDraftStatus] = useState("");
  const [draftDirty, setDraftDirty] = useState(false);
  const [draftScope, setDraftScope] = useState<SignaOrderDraftScope | null>(null);
  const [serverDrafts, setServerDrafts] = useState<ServerOrderDraft[]>([]);
  const [serverDraftId, setServerDraftId] = useState("");
  // Only the draft actually recovered into this form can be overwritten.
  const [recoveredServerDraftId, setRecoveredServerDraftId] = useState("");
  const [serverDraftBusy, setServerDraftBusy] = useState(false);
  // Invalidate an in-flight GET when the selection, form or account context changes.
  const serverDraftRecoveryEpoch = useRef(0);
  const pendingSubmission = useRef<SignaOrderSubmission | null>(null);
  const [showCustomer, setShowCustomer] = useState(false);
  const [customerAddress, setCustomerAddress] = useState(emptyCustomerAddress);
  const [showOrder, setShowOrder] = useState(false);
  const [customerId, setCustomerId] = useState("");
  const draftKey = useMemo(() => isDistributor && draftScope && customerId
    ? signaOrderDraftKey(draftScope, customerId) : null,
    [isDistributor, draftScope, customerId]);
  const [billingEnabled, setBillingEnabled] = useState(false);
  const [billingLoading, setBillingLoading] = useState(false);
  const [billingRecipients, setBillingRecipients] = useState<Array<{
    id: string;
    name: string;
    documentType: "CNPJ" | "CPF";
    taxIdVerificationStatus: string;
    fiscalReady: boolean;
  }>>([]);
  const [billingRecipientId, setBillingRecipientId] = useState("");
  // "end-customer": NF in the name of the Signa client chosen above; Signa still pays.
  const [endCustomerOption, setEndCustomerOption] = useState("");

  const [endCustomers, setEndCustomers] = useState<Array<{id:string;name:string;taxId?:string|null;postalCode?:string|null;street?:string|null;number?:string|null;district?:string|null;complement?:string|null;city?:string|null;state?:string|null;stateRegistration?:string|null;email?:string|null;phone?:string|null;fiscalIssues?:string[]}>>([]);
  const [partnerEndCustomerId, setPartnerEndCustomerId] = useState("");
  const [endCustomerSearch, setEndCustomerSearch] = useState("");
  const [newEndCustomerName, setNewEndCustomerName] = useState("");
  const [newEndCustomerTaxId, setNewEndCustomerTaxId] = useState("");
  const [newEndCustomerCep, setNewEndCustomerCep] = useState("");
  const [newEndCustomerStreet, setNewEndCustomerStreet] = useState("");
  const [newEndCustomerNumber, setNewEndCustomerNumber] = useState("");
  const [newEndCustomerDistrict, setNewEndCustomerDistrict] = useState("");
  const [newEndCustomerComplement, setNewEndCustomerComplement] = useState("");
  const [newEndCustomerCity, setNewEndCustomerCity] = useState("");
  const [newEndCustomerState, setNewEndCustomerState] = useState("");
  const [newEndCustomerStateRegistration, setNewEndCustomerStateRegistration] = useState("");
  // IE situation for the NF-e: NUMBER (typed below), ISENTO or NAO CONTRIBUINTE.
  const [newEndCustomerIeKind, setNewEndCustomerIeKind] = useState<"" | "NUMBER" | "ISENTO" | "NAO CONTRIBUINTE">("");
  const [newEndCustomerEmail, setNewEndCustomerEmail] = useState("");
  const [newEndCustomerPhone, setNewEndCustomerPhone] = useState("");
  const [savingEndCustomer, setSavingEndCustomer] = useState(false);
  const [editingEndCustomerId, setEditingEndCustomerId] = useState("");
  // CEP loaded from a saved record: re-opening it for edit must not overwrite
  // the stored street/district/city with a fresh lookup.
  const endCustomerLoadedCep = useRef("");
  const endCustomerNumberInput = useRef<HTMLInputElement | null>(null);

  function closeOrder() {
    serverDraftRecoveryEpoch.current += 1;
    setBillingRecipientId("");
    setPartnerEndCustomerId("");
    setEndCustomerSearch("");
    setEditingEndCustomerId("");
    setShowOrder(false);
    setServerDraftId("");
    setRecoveredServerDraftId("");
  }

  // The main New order button must invalidate any in-flight draft recovery.
  // Toggling showOrder directly allowed a delayed GET to reopen stale form data.
  function toggleOrderForm() {
    if (showOrder) {
      closeOrder();
      return;
    }
    serverDraftRecoveryEpoch.current += 1;
    setServerDraftId("");
    setRecoveredServerDraftId("");
    setBillingRecipientId("");
    setPartnerEndCustomerId("");
    setShowOrder(true);
  }


  const [lines, setLines] = useState<Line[]>([newLine()]);
  const [quote, setQuote] = useState<Quote | null>(null);
  const [busy, setBusy] = useState(false);
  const [deliveryMode, setDeliveryMode] = useState<
    "PICKUP" | "CUSTOMER_CARRIER"
  >("PICKUP");
  const [carrierName, setCarrierName] = useState("");
  const [paymentType, setPaymentType] = useState<"CASH" | "TERM">("CASH");
  const [paymentTermDays, setPaymentTermDays] = useState(28);
  const [expectedDeliveryDate, setExpectedDeliveryDate] = useState("");
  // Signa: pagar à vista na emissão da NF-e ou numa data combinada.
  const [paymentDate, setPaymentDate] = useState("");
  const [payOnDate, setPayOnDate] = useState(false);
  const [customerReference, setCustomerReference] = useState("");
  const [notes, setNotes] = useState("");
  const [relationshipCustomerId, setRelationshipCustomerId] = useState("");
  const [showVisit, setShowVisit] = useState(false);
  const [showCredit, setShowCredit] = useState(false);
  const [visits, setVisits] = useState<Visit[]>([]);
  const [visitsLoading, setVisitsLoading] = useState(false);
  const endCustomerCepLookup = useBrazilianCepAutofill({
    postalCode: newEndCustomerCep,
    enabled: showOrder && isDistributor,
    onResolved: result => {
      if (result.postalCode && result.postalCode === endCustomerLoadedCep.current) return;
      setNewEndCustomerStreet(result.address);
      setNewEndCustomerDistrict(result.district);
      setNewEndCustomerCity(result.city);
      setNewEndCustomerState(result.state);
      endCustomerNumberInput.current?.focus();
    },
  });
  // Typing a complete CNPJ looks it up in the Receita Federal registry (free)
  // and fills every empty field; "Buscar na Receita" refills all. Editable.
  const endCustomerCnpjLookup = useCnpjRegistryAutofill({
    cnpj: newEndCustomerTaxId,
    enabled: showOrder && isDistributor && !editingEndCustomerId,
    onResolved: (record, context) => {
      const before = context.previous;
      const take = (current: string, value: string | null | undefined, previous: string | null | undefined) =>
        value && (context.overwrite || !current.trim() || current === previous) ? value : current;
      const keep = (current: string, value: string | null, key?: keyof typeof record) =>
        take(current, value, key && before ? (before[key] as string | null) : null);
      setNewEndCustomerName(current => keep(current, record.legalName, "legalName"));
      if (record.postalCode) {
        // The registry already brings the address: skip the CEP lookup overwrite.
        endCustomerLoadedCep.current = record.postalCode;
        setNewEndCustomerCep(current => keep(current, record.postalCode, "postalCode"));
      }
      setNewEndCustomerStreet(current => keep(current, record.street, "street"));
      setNewEndCustomerNumber(current => keep(current, record.number, "number"));
      setNewEndCustomerDistrict(current => keep(current, record.district, "district"));
      setNewEndCustomerComplement(current => keep(current, record.complement, "complement"));
      setNewEndCustomerCity(current => keep(current, record.city, "city"));
      setNewEndCustomerState(current => keep(current, record.state, "state"));
      setNewEndCustomerStateRegistration(current => keep(current, record.suggestedStateRegistration ?? null, "suggestedStateRegistration"));
      if (record.suggestedStateRegistration) setNewEndCustomerIeKind(current => current || "NUMBER");
    },
  });
  const customerCepLookup = useBrazilianCepAutofill({
    postalCode: customerAddress.postalCode,
    enabled: showCustomer,
    onResolved: (result) =>
      setCustomerAddress((current) => ({
        ...current,
        postalCode: result.postalCode,
        city: result.city,
        state: result.state,
        address: result.address || current.address,
        district: result.district || current.district,
      })),
  });

  const loadOptions = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const result = await portalApi<{
        customers: Customer[];
        variants: Variant[];
        catalog: CatalogInfo;
        draftScope: SignaOrderDraftScope | null;
      }>("/order-options");
      setCustomers(result.customers);
      setVariants(result.variants);
      setCatalog(result.catalog);
      setDraftScope(result.draftScope ?? null);
    } catch (cause) {
      setDraftScope(null);
      setError(
        cause instanceof Error
          ? cause.message
          : "Não foi possível carregar clientes e produtos.",
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadOptions();
  }, [loadOptions]);

  useEffect(() => {
    if (!isDistributor) return;
    let active = true;
    setBillingLoading(true);
    void portalApi<{
      enabled: boolean;
      endCustomerOption?: string;
      recipients: Array<{
        id: string;
        name: string;
        documentType: "CNPJ" | "CPF";
        taxIdVerificationStatus: string;
        fiscalReady: boolean;
      }>;
    }>("/billing-recipients")
      .then((result) => {
        if (!active) return;
        setBillingEnabled(result.enabled);
        setBillingRecipients(result.recipients);
        setEndCustomerOption(result.endCustomerOption ?? "");
        // A new order must never preselect its fiscal recipient.
        setBillingRecipientId("");
      })
      .catch(() => {
        if (active) setError("Não foi possível consultar os destinatários fiscais. Atualize a página antes de enviar o pedido.");
      })
      .finally(() => { if (active) setBillingLoading(false); });
    return () => { active = false; };
  }, [isDistributor]);

  useEffect(() => {
    if (!isDistributor) return;
    let active = true;
    void portalApi<{customers: Array<{id:string;name:string;city?:string|null;state?:string|null;fiscalIssues?:string[]}>}>("/end-customers")
      .then(result => { if(active) setEndCustomers(result.customers); })
      .catch(() => { /* Optional commercial customer list may not yet be configured. */ });
    return () => { active = false; };
  }, [isDistributor]);

  useEffect(() => {
    const distributorCustomer =
      isDistributor && customers.length === 1 ? customers[0] : null;
    if (!distributorCustomer) return;
    setCustomerId(distributorCustomer.id);
  }, [customers, isDistributor]);

  useEffect(() => {
    if (!isDistributor) return;
    const openNewOrder = () => {
      serverDraftRecoveryEpoch.current += 1;
      setError("");
      setMessage("");
      setBillingRecipientId("");
      setPartnerEndCustomerId("");
      setServerDraftId("");
      setRecoveredServerDraftId("");
      setEndCustomerSearch("");
      setShowOrder(true);
    };
    window.addEventListener("bbos:partner-order:new", openNewOrder);
    return () =>
      window.removeEventListener("bbos:partner-order:new", openNewOrder);
  }, [isDistributor]);

  const loadVisits = useCallback(async (selectedCustomerId: string) => {
    if (!selectedCustomerId) {
      setVisits([]);
      return;
    }
    setVisitsLoading(true);
    try {
      setVisits(
        await portalApi<Visit[]>(`/customers/${selectedCustomerId}/visits`),
      );
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "Não foi possível carregar o histórico de visitas.",
      );
    } finally {
      setVisitsLoading(false);
    }
  }, []);

  useEffect(() => {
    if (isDistributor) {
      setVisits([]);
      return;
    }
    void loadVisits(relationshipCustomerId);
  }, [isDistributor, loadVisits, relationshipCustomerId]);

  const cleanItems = useMemo(
    () =>
      lines
        .filter((line) => line.productVariantId && line.quantity > 0)
        .map((line) => ({
          productVariantId: line.productVariantId,
          quantity: line.quantity,
        })),
    [lines],
  );

  // Display-only estimate from the partner catalog price; the server quote
  // ("Conferir pedido") remains the only authoritative value for the order.
  const estimatedTotal = useMemo(() => {
    const priceById = new Map(variants.map((variant) => [variant.productVariantId, Number(variant.catalogPrice ?? 0)]));
    return cleanItems.reduce((sum, item) => sum + (priceById.get(item.productVariantId) ?? 0) * item.quantity, 0);
  }, [variants, cleanItems]);

  const invalidateQuote = () => {
    setQuote(null);
    if (isDistributor) setDraftDirty(true);
  };

  // Only product/quantity/date drafts persist locally. Customer, fiscal and prices never do.
  // Do not overwrite a previously saved valid draft with incomplete edits.
  useEffect(() => {
    if (!draftDirty || !draftKey || !showOrder || !variants.length) return;
    const allowed = new Set(variants.map(variant => variant.productVariantId));
    const draft = createSignaOrderDraft(lines, allowed, deliveryMode, expectedDeliveryDate);
    if (!draft) {
      setDraftStatus("Alterações ainda não salvas: confira produtos, quantidades e data.");
      return;
    }
    try {
      window.localStorage.setItem(draftKey, JSON.stringify(draft));
      setDraftDirty(false);
      setDraftStatus("Rascunho atualizado automaticamente neste navegador. Revise e recalcule a cotação antes de enviar.");
    } catch {
      setDraftStatus("Não foi possível salvar automaticamente. Use Salvar rascunho ou confira a privacidade do navegador.");
    }
  }, [draftDirty, draftKey, showOrder, variants, lines, deliveryMode, expectedDeliveryDate]);

  // Deliberately stores only a short-lived product/quantity draft in this browser.
  // Never persist clients, billing recipient, notes, payment details or quoted prices.
  function saveOrderDraft() {
    if (!draftKey || !variants.length) return;
    const allowed = new Set(variants.map(variant => variant.productVariantId));
    const draft = createSignaOrderDraft(lines, allowed, deliveryMode, expectedDeliveryDate);
    if (!draft) {
      setDraftStatus("Preencha produtos autorizados com quantidades inteiras positivas e uma data válida antes de salvar.");
      return;
    }
    try {
      window.localStorage.setItem(draftKey, JSON.stringify(draft));
      setDraftDirty(false);
      setDraftStatus("Rascunho parcial salvo neste navegador. Preços e dados fiscais não foram guardados.");
    } catch {
      setDraftStatus("O navegador não permitiu salvar o rascunho. Confira suas configurações de privacidade.");
    }
  }

  function restoreOrderDraft() {
    if (!draftKey || !variants.length) return;
    try {
      const raw = window.localStorage.getItem(draftKey);
      const allowed = new Set(variants.map(variant => variant.productVariantId));
      const draft = parseSignaOrderDraft(raw, allowed);
      if (!draft) {
        setDraftStatus("Nenhum rascunho válido: pode ter expirado ou o catálogo mudou. Nada foi enviado.");
        return;
      }
      serverDraftRecoveryEpoch.current += 1;
      // A local-browser draft is an independent document. Restoring it must
      // revoke the edit target of any account draft previously recovered here;
      // otherwise the next "Salvar na conta" could overwrite that other draft.
      setServerDraftId("");
      setRecoveredServerDraftId("");
      setLines(draft.lines.map(line => ({ id: crypto.randomUUID(), ...line })));
      setDeliveryMode(draft.deliveryMode);
      setExpectedDeliveryDate(draft.expectedDeliveryDate);
      setCarrierName("");
      setNotes("");
      setCustomerReference("");
      setPartnerEndCustomerId("");
      setBillingRecipientId("");
      setQuote(null);
      setDraftDirty(false);
      setDraftStatus("Rascunho recuperado. Escolha novamente o destinatário fiscal, revise entrega e solicite nova cotação antes de enviar.");
    } catch {
      setDraftStatus("Não foi possível ler o rascunho neste navegador.");
    }
  }

  // Descartar limpa a ficha inteira (antes só apagava a cópia salva e os
  // itens continuavam na tela, parecendo que nada tinha acontecido).
  function clearOrderDraft() {
    try {
      if (draftKey) window.localStorage.removeItem(draftKey);
    } catch {
      /* Storage may be disabled; the form is still cleared below. */
    }
    setLines([newLine()]);
    setQuote(null);
    setPayOnDate(false);
    setPaymentDate("");
    setExpectedDeliveryDate("");
    setCustomerReference("");
    setCarrierName("");
    setNotes("");
    setBillingRecipientId("");
    setPartnerEndCustomerId("");
    setEndCustomerSearch("");
    setServerDraftId("");
    setRecoveredServerDraftId("");
    setError("");
    setDraftDirty(false);
    setDraftStatus("Rascunho descartado. A ficha está limpa.");
  }


  // Server drafts belong to the signed-in Signa user, never to a shared browser.
  // The API validates the current catalog, fiscal recipient and commercial buyer.
  const refreshServerDrafts = useCallback(async () => {
    if (!isDistributor || !draftScope) return;
    const response = await portalApi<{ drafts: ServerOrderDraft[] }>("/order-drafts");
    setServerDrafts(response.drafts);
  }, [isDistributor, draftScope]);

  useEffect(() => {
    if (!draftScope || !isDistributor) {
      serverDraftRecoveryEpoch.current += 1;
      setServerDrafts([]);
      setServerDraftId("");
      setRecoveredServerDraftId("");
      return;
    }
    void refreshServerDrafts().catch(() => {
      setDraftStatus("Não foi possível carregar rascunhos da conta. O envio de pedidos não foi afetado.");
    });
  }, [draftScope, isDistributor, refreshServerDrafts]);

  async function saveServerDraft() {
    if (!draftScope || serverDraftBusy) return;
    setServerDraftBusy(true);
    setDraftStatus("");
    try {
      const payload = {
        customerId: customerId || null,
        partnerEndCustomerId: partnerEndCustomerId || null,
        billingRecipientId: billingRecipientId || null,
        items: cleanItems,
        deliveryMode, carrierName, expectedDeliveryDate, customerReference, notes,
      };
      const editTarget = signaServerDraftEditTarget(
        serverDraftId, recoveredServerDraftId, new Set(serverDrafts.map(draft => draft.id)),
      );
      const previous = serverDrafts.find(draft => draft.id === editTarget);
      const result = previous
        ? await portalApi<ServerOrderDraft>("/order-drafts/" + previous.id, {
            method: "PATCH", body: JSON.stringify({ version: previous.version, payload }),
          })
        : await portalApi<ServerOrderDraft>("/order-drafts", {
            method: "POST", body: JSON.stringify({ payload }),
          });
      setServerDraftId(result.id);
      setRecoveredServerDraftId(result.id);
      setServerDrafts(current =>
        [result, ...current.filter(draft => draft.id !== result.id)]
          .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)),
      );
      setDraftStatus("Rascunho salvo na conta. Pode recuperar noutro dispositivo. Recalcule a cotação antes de enviar.");
    } catch (cause) {
      setDraftStatus(
        (cause instanceof Error ? cause.message : "Não foi possível guardar o rascunho na conta.") +
        " Para editar o registro existente, recupere-o novamente; salvar sem recuperar cria uma cópia independente.",
      );
      // After a 409, refreshing list versions must not permit a blind second PATCH:
      // discard recovered edit authority until the user explicitly loads the current version.
      setRecoveredServerDraftId("");
      await refreshServerDrafts().catch(() => {});
    } finally {
      setServerDraftBusy(false);
    }
  }

  async function restoreServerDraft() {
    if (!serverDraftId || serverDraftBusy) return;
    const requestedId = serverDraftId;
    const requestEpoch = ++serverDraftRecoveryEpoch.current;
    // A failed or interrupted recovery must not retain permission to PATCH a prior draft.
    setRecoveredServerDraftId("");
    setServerDraftBusy(true);
    try {
      const saved = await portalApi<ServerOrderDraft>("/order-drafts/" + encodeURIComponent(requestedId));
      // Never apply a late response after selection, form or account context changes.
      if (!signaServerDraftRecoveryIsCurrent(requestedId, saved.id, requestEpoch, serverDraftRecoveryEpoch.current)) return;
      const allowed = new Set(variants.map(variant => variant.productVariantId));
      if (saved.payload.items.some(item => !allowed.has(item.productVariantId))) {
        setDraftStatus("Catálogo alterado. Este rascunho não pode ser recuperado sem revisão pela Bispo.");
        return;
      }
      if (saved.payload.customerId && !customers.some(customer => customer.id === saved.payload.customerId)) {
        setDraftStatus("O comprador do rascunho já não está autorizado para este acesso.");
        return;
      }
      setCustomerId(saved.payload.customerId || "");
      setLines(saved.payload.items.length
        ? saved.payload.items.map(item => ({ id: crypto.randomUUID(), ...item }))
        : [newLine()]);
      setPartnerEndCustomerId(
        endCustomers.some(customer => customer.id === saved.payload.partnerEndCustomerId)
          ? saved.payload.partnerEndCustomerId || "" : "",
      );
      setBillingRecipientId(
        billingRecipients.some(recipient => recipient.id === saved.payload.billingRecipientId)
          || (endCustomerOption && saved.payload.billingRecipientId === endCustomerOption)
          ? saved.payload.billingRecipientId || "" : "",
      );
      setDeliveryMode(saved.payload.deliveryMode);
      setCarrierName(saved.payload.carrierName);
      setExpectedDeliveryDate(saved.payload.expectedDeliveryDate);
      setCustomerReference(saved.payload.customerReference);
      setNotes(saved.payload.notes);
      setQuote(null);
      setDraftDirty(false);
      setShowOrder(true);
      setRecoveredServerDraftId(saved.id);
      setServerDrafts(current => [saved, ...current.filter(draft => draft.id !== saved.id)]);
      setDraftStatus("Rascunho recuperado da conta. Confirme destinatário fiscal, disponibilidade e cotação antes de enviar.");
    } catch (cause) {
      if (requestEpoch === serverDraftRecoveryEpoch.current) {
        setDraftStatus(cause instanceof Error ? cause.message : "Falha na recuperação do rascunho.");
      }
    } finally {
      setServerDraftBusy(false);
    }
  }

  // Copy the selected server draft as a new draft; never create or alter a SalesOrder.
  // Re-read under the current session so stale browser data cannot bypass server scope.
  async function duplicateServerDraft() {
    if (!draftScope || !serverDraftId || serverDraftBusy) return;
    setServerDraftBusy(true);
    setDraftStatus("");
    try {
      const saved = await portalApi<ServerOrderDraft>(
        "/order-drafts/" + encodeURIComponent(serverDraftId),
      );
      const copy = await portalApi<ServerOrderDraft>("/order-drafts", {
        method: "POST",
        body: JSON.stringify({ payload: saved.payload }),
      });
      setServerDrafts(current =>
        [copy, ...current].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)),
      );
      setServerDraftId(copy.id);
      setRecoveredServerDraftId("");
      setDraftStatus("Cópia independente criada na conta. Recupere-a para editar e confira os dados antes de enviar.");
    } catch (cause) {
      setDraftStatus(cause instanceof Error ? cause.message : "Não foi possível duplicar o rascunho.");
      await refreshServerDrafts().catch(() => {});
    } finally {
      setServerDraftBusy(false);
    }
  }

  async function discardServerDraft() {
    const previous = serverDrafts.find(draft => draft.id === serverDraftId);
    if (!previous || serverDraftBusy) return;
    setServerDraftBusy(true);
    try {
      await portalApi("/order-drafts/" + previous.id, {
        method: "DELETE", body: JSON.stringify({ version: previous.version }),
      });
      setServerDrafts(current => current.filter(draft => draft.id !== previous.id));
      setServerDraftId("");
      if (recoveredServerDraftId === previous.id) setRecoveredServerDraftId("");
      setDraftStatus("Rascunho descartado da conta. Nenhum pedido foi alterado.");
    } catch (cause) {
      setDraftStatus(cause instanceof Error ? cause.message : "Não foi possível descartar o rascunho.");
      await refreshServerDrafts().catch(() => {});
    } finally {
      setServerDraftBusy(false);
    }
  }

  async function createCustomer(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    const form = event.currentTarget;
    const data = new FormData(form);
    try {
      const customer = await portalApi<Customer>("/customers", {
        method: "POST",
        body: JSON.stringify(Object.fromEntries(data.entries())),
      });
      await loadOptions();
      setCustomerId(customer.id);
      setRelationshipCustomerId(customer.id);
      setShowCustomer(false);
      closeOrder();
      setShowVisit(true);
      setShowCredit(false);
      setMessage(
        "Cliente cadastrado. Registre agora os fatos desta primeira visita.",
      );
      form.reset();
      setCustomerAddress(emptyCustomerAddress);
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "Não foi possível cadastrar o cliente.",
      );
    } finally {
      setBusy(false);
    }
  }

  async function createVisit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!relationshipCustomerId) {
      setError("Selecione o cliente visitado.");
      return;
    }
    setBusy(true);
    setError("");
    const form = event.currentTarget;
    const data = new FormData(form);
    try {
      await portalApi(`/customers/${relationshipCustomerId}/visits`, {
        method: "POST",
        body: JSON.stringify(Object.fromEntries(data.entries())),
      });
      form.reset();
      const visitAt = form.elements.namedItem(
        "visitAt",
      ) as HTMLInputElement | null;
      if (visitAt) visitAt.value = localDateTime();
      setShowVisit(false);
      setMessage("Visita registrada no histórico do cliente.");
      await loadVisits(relationshipCustomerId);
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "Não foi possível registrar a visita.",
      );
    } finally {
      setBusy(false);
    }
  }

  async function requestCredit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!relationshipCustomerId) {
      setError("Selecione o cliente para solicitar crédito.");
      return;
    }
    setBusy(true);
    setError("");
    const form = event.currentTarget;
    const data = new FormData(form);
    try {
      await portalApi(`/customers/${relationshipCustomerId}/credit-request`, {
        method: "POST",
        body: JSON.stringify(Object.fromEntries(data.entries())),
      });
      setShowCredit(false);
      setMessage("Solicitação de crédito enviada para análise da Bispo.");
      form.reset();
      await loadOptions();
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "Não foi possível solicitar o crédito.",
      );
    } finally {
      setBusy(false);
    }
  }

  async function calculateQuote() {
    // Linha de produto vazia é ignorada; só bloqueia produto escolhido sem quantidade.
    const problem = !customerId
      ? "Selecione o cliente do pedido."
      : !cleanItems.length
        ? "Escolha ao menos um produto e a quantidade."
        : lines.some((line) => line.productVariantId && !(line.quantity > 0))
          ? "Informe a quantidade de todos os produtos escolhidos."
          : isDistributor && payOnDate && !paymentDate
            ? "Escolha a data de pagamento."
            : "";
    if (problem) {
      setError(problem);
      return;
    }
    setBusy(true);
    setError("");
    try {
      setQuote(
        await portalApi<Quote>("/quote", {
          method: "POST",
          body: JSON.stringify({ customerId, items: cleanItems }),
        }),
      );
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "Não foi possível conferir o pedido.",
      );
    } finally {
      setBusy(false);
    }
  }

  function endCustomerIeValue() {
    if (looksLikeCpf(newEndCustomerTaxId)) return "";
    if (newEndCustomerIeKind === "NUMBER") return newEndCustomerStateRegistration;
    return newEndCustomerIeKind;
  }

  function resetEndCustomerForm() {
    endCustomerLoadedCep.current = "";
    setEditingEndCustomerId("");
    setNewEndCustomerName("");
    setNewEndCustomerTaxId(""); setNewEndCustomerCep(""); setNewEndCustomerStreet("");
    setNewEndCustomerNumber(""); setNewEndCustomerDistrict(""); setNewEndCustomerComplement("");
    setNewEndCustomerCity("");
    setNewEndCustomerState("");
    setNewEndCustomerStateRegistration("");
    setNewEndCustomerIeKind(""); setNewEndCustomerEmail(""); setNewEndCustomerPhone("");
  }

  async function saveEndCustomer() {
    const validation = validateSignaEndCustomerForm({
      name: newEndCustomerName, taxId: newEndCustomerTaxId, postalCode: newEndCustomerCep,
      street: newEndCustomerStreet, number: newEndCustomerNumber, district: newEndCustomerDistrict,
      complement: newEndCustomerComplement, city: newEndCustomerCity, state: newEndCustomerState,
      stateRegistration: endCustomerIeValue(),
      email: newEndCustomerEmail, phone: newEndCustomerPhone,
    });
    if (!validation.ok) { setError(validation.error); return; }
    const payload = validation.payload;
    setSavingEndCustomer(true);
    setError("");
    const editingId = editingEndCustomerId;
    try {
      const result = await portalApi<{id:string;name:string;taxId?:string|null;postalCode?:string|null;street?:string|null;number?:string|null;district?:string|null;complement?:string|null;city?:string|null;state?:string|null;stateRegistration?:string|null;email?:string|null;phone?:string|null}>(
        editingId ? `/end-customers/${encodeURIComponent(editingId)}` : "/end-customers",
        {
          method: editingId ? "PATCH" : "POST",
          body: JSON.stringify(payload),
        },
      );
      const entry = {
        id: result.id, name: result.name ?? payload.name,
        taxId: result.taxId ?? payload.taxId, postalCode: result.postalCode ?? payload.postalCode,
        street: result.street ?? payload.street, number: result.number ?? payload.number,
        district: result.district ?? payload.district, complement: result.complement ?? (payload.complement || null),
        city: result.city ?? payload.city, state: result.state ?? payload.state,
        stateRegistration: result.stateRegistration ?? (payload.stateRegistration || null),
        email: result.email ?? (payload.email || null), phone: result.phone ?? (payload.phone || null),
      };
      setEndCustomers(previous => (
        editingId ? previous.map(customer => customer.id === editingId ? entry : customer) : [...previous, entry]
      ).sort((left,right) => left.name.localeCompare(right.name)));
      setEndCustomerSearch("");
      setPartnerEndCustomerId(result.id);
      resetEndCustomerForm();
      showToast(editingId ? "Cliente atualizado." : "Cliente cadastrado.");
      // The API says what the NF-e in this client's name still needs.
      void portalApi<{customers: typeof endCustomers}>("/end-customers").then(fresh => setEndCustomers(fresh.customers)).catch(() => undefined);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Não foi possível salvar o cliente comercial.");
    } finally { setSavingEndCustomer(false); }
  }

  async function createOrder(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    if (billingLoading) {
      setError("Aguarde a consulta dos destinatários fiscais antes de enviar o pedido.");
      return;
    }
    if (billingEnabled && !billingRecipientId) {
      setError("Selecione para quem sai a NF: Signa, Rodrigo ou o cliente escolhido.");
      return;
    }
    if (endCustomerOption && billingRecipientId === endCustomerOption && !partnerEndCustomerId) {
      setError("Escolha o cliente final que vai receber a NF.");
      return;
    }
    if (!quote) {
      setError("Confira o pedido antes de enviá-lo.");
      return;
    }
    // Must match the server fingerprint: the same content keeps the same key
    // across double clicks, timeouts and reloads; any change gets a new key.
    const orderBody = JSON.stringify({
            partnerEndCustomerId: isDistributor ? partnerEndCustomerId || null : undefined,
            customerId,
            billingRecipientId: billingEnabled ? billingRecipientId : undefined,
            items: cleanItems,
            deliveryMode,
            carrierName,
            paymentType: isDistributor ? (payOnDate ? "TERM" : "CASH") : paymentType,
            paymentDate: isDistributor && payOnDate ? paymentDate : undefined,
            paymentTermDays:
              !isDistributor && paymentType === "TERM"
                ? paymentTermDays
                : undefined,
            expectedDeliveryDate,
            customerReference,
            notes,
    });
    const submissionStorageKey = signaOrderSubmissionStorageKey(draftScope);
    let submission: SignaOrderSubmission;
    try {
      let stored: SignaOrderSubmission | null = null;
      try {
        stored = submissionStorageKey
          ? parseSignaOrderSubmission(window.sessionStorage.getItem(submissionStorageKey))
          : null;
      } catch { /* Storage may be disabled; the in-memory key still blocks double clicks. */ }
      submission = reuseOrCreateSignaOrderSubmission(
        stored ?? pendingSubmission.current, orderBody, Date.now(), () => window.crypto.randomUUID(),
      );
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Não foi possível preparar o envio.");
      return;
    }
    pendingSubmission.current = submission;
    if (submissionStorageKey) {
      try { window.sessionStorage.setItem(submissionStorageKey, JSON.stringify(submission)); } catch { /* ignore */ }
    }
    setBusy(true);
    setError("");
    try {
      const order = await portalApi<{ code: string; message: string; replayed?: boolean }>(
        "/orders",
        {
          method: "POST",
          body: JSON.stringify({ ...JSON.parse(orderBody), submissionKey: submission.key }),
        },
      );
      pendingSubmission.current = null;
      if (submissionStorageKey) {
        try { window.sessionStorage.removeItem(submissionStorageKey); } catch { /* ignore */ }
      }
      setMessage(order.replayed ? order.message : `${order.code} criado. ${order.message}`);
      showToast(order.replayed ? `Pedido ${order.code} já havia sido enviado.` : `Pedido ${order.code} enviado para aprovação.`);
      // Only remove the local draft after the server confirms the order.
      if (draftKey) {
        try { window.localStorage.removeItem(draftKey); } catch { /* Storage may be disabled. */ }
        setDraftStatus("");
        setDraftDirty(false);
      }
      closeOrder();
      setLines([newLine()]);
      const distributorCustomer =
        isDistributor && customers.length === 1 ? customers[0] : null;
      setCustomerId(distributorCustomer?.id ?? "");
      setBillingRecipientId("");
      setPartnerEndCustomerId("");
      setEndCustomerSearch("");
      setQuote(null);
      setCarrierName("");
      setPaymentType("CASH");
      setPaymentTermDays(28);
      setPayOnDate(false);
      setPaymentDate("");
      setExpectedDeliveryDate("");
      setCustomerReference("");
      setNotes("");
      await onOrderCreated();
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "Não foi possível criar o pedido.",
      );
    } finally {
      setBusy(false);
    }
  }

  const relationshipCustomer = customers.find(
    (customer) => customer.id === relationshipCustomerId,
  );
  const availableProductsByLine = useMemo(() => {
    const groups = new Map<string, Variant[]>();
    for (const variant of variants) {
      const line = variant.line || "Outros";
      groups.set(line, [...(groups.get(line) ?? []), variant]);
    }
    return [...groups.entries()]
      .sort(([, leftItems], [, rightItems]) => {
        const leftOrder = Math.min(
          ...leftItems.map((item) => item.catalogSortOrder ?? 9999),
        );
        const rightOrder = Math.min(
          ...rightItems.map((item) => item.catalogSortOrder ?? 9999),
        );
        return leftOrder - rightOrder;
      })
      .map(([line, items]) => ({
        line,
        items: items.sort(
          (left, right) =>
            (left.catalogSortOrder ?? 9999) -
              (right.catalogSortOrder ?? 9999) ||
            left.presentationGrams - right.presentationGrams,
        ),
      }));
  }, [variants]);

  // Signa: catálogo em cartões (linha → tamanhos), quantidade direto no cartão.
  const qtyOf = (variantId: string) =>
    lines.filter((line) => line.productVariantId === variantId).reduce((sum, line) => sum + (line.quantity || 0), 0);
  const setQty = (variantId: string, quantity: number) => {
    const next = Math.max(0, Math.min(99999, Math.floor(Number.isFinite(quantity) ? quantity : 0)));
    setLines((current) => {
      const filled = current.filter((line) => line.productVariantId);
      const existing = filled.find((line) => line.productVariantId === variantId);
      const others = filled.filter((line) => line.productVariantId !== variantId);
      const result = next > 0
        ? existing
          ? filled.filter((line) => line.productVariantId !== variantId || line.id === existing.id).map((line) => (line.id === existing.id ? { ...line, quantity: next } : line))
          : [...others, { ...newLine(), productVariantId: variantId, quantity: next }]
        : others;
      return result.length ? result : [newLine()];
    });
    invalidateQuote();
  };
  const catalogCards = useMemo(() => {
    const cards = new Map<string, Variant[]>();
    for (const group of availableProductsByLine) {
      for (const variant of group.items) {
        const name = variant.product || group.line;
        cards.set(name, [...(cards.get(name) ?? []), variant]);
      }
    }
    return [...cards.entries()].map(([name, items]) => ({ name, items }));
  }, [availableProductsByLine]);
  const sizeLabel = (grams: number) => (grams >= 1000 ? `${grams / 1000} kg` : `${grams} g`);
  const catalogBlock = (
    <section id="signa-step-1" className="scroll-mt-4 rounded-[20px] border border-stone-200 bg-white p-4 sm:p-5">
      <div className="mb-4 flex flex-wrap items-center gap-2.5">
        <span className={`grid size-7 place-items-center rounded-full text-[13px] font-bold text-white ${cleanItems.length ? "bg-[#1f6b4f]" : "bg-stone-900"}`}>{cleanItems.length ? <Check size={15} strokeWidth={3} /> : 1}</span>
        <h4 className="text-[17px] font-bold tracking-tight text-stone-900">Produtos</h4>
        <span className="ml-auto text-[13px] text-stone-500">Preços da tabela Signa</span>
      </div>
      {!variants.length && !loading && (
        <p className="rounded-xl bg-amber-50 p-3 text-xs text-amber-900">O catálogo Signa está sendo atualizado. Tente novamente em instantes.</p>
      )}
      {!customers.length && !loading && (
        <p className="mb-3 rounded-xl bg-amber-50 p-3 text-xs text-amber-900">Estamos preparando os dados da Signa para receber o próximo pedido. Tente novamente em instantes.</p>
      )}
      <div className="grid gap-3 sm:grid-cols-2">
        {catalogCards.map((card) => (
          <div key={card.name} className="rounded-[16px] border border-stone-200 p-4">
            <b className="text-[16px] text-stone-900">{card.name}</b>
            <div className="mt-3 space-y-2">
              {card.items.map((variant) => {
                const quantity = qtyOf(variant.productVariantId);
                return (
                  <div key={`${variant.productVariantId}-${variant.warehouseId}`} className="flex items-center gap-3">
                    <span className="w-12 text-[14px] text-stone-600">{sizeLabel(variant.presentationGrams)}</span>
                    <span className="flex-1 text-[14px] font-bold tabular-nums text-stone-900">{variant.catalogPrice != null ? money.format(Number(variant.catalogPrice)) : "—"}</span>
                    <div className={`flex h-10 items-center rounded-[10px] border ${quantity ? "border-[#1f6b4f] bg-[#eef6f1]" : "border-stone-200 bg-white"}`}>
                      <button type="button" aria-label={`Menos ${card.name} ${sizeLabel(variant.presentationGrams)}`} disabled={!quantity} onClick={() => setQty(variant.productVariantId, quantity - 1)} className="grid h-10 w-9 place-items-center text-stone-600 disabled:opacity-30"><Minus size={14} /></button>
                      <input
                        type="number"
                        inputMode="numeric"
                        min={0}
                        aria-label={`Quantidade de ${card.name} ${sizeLabel(variant.presentationGrams)}`}
                        value={quantity || ""}
                        placeholder="0"
                        onChange={(event) => setQty(variant.productVariantId, Number(event.target.value))}
                        className="h-10 w-12 border-0 bg-transparent p-0 text-center text-[14px] font-bold tabular-nums outline-none [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none"
                      />
                      <button type="button" aria-label={`Mais ${card.name} ${sizeLabel(variant.presentationGrams)}`} onClick={() => setQty(variant.productVariantId, quantity + 1)} className="grid h-10 w-9 place-items-center text-stone-800"><Plus size={14} /></button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        ))}
      </div>
      <p className="mt-3 text-[12.5px] text-stone-500">Sob encomenda: a Bispo produz depois da aprovação.</p>
    </section>
  );
  // Resumo (Signa): valor conferido pela Bispo quando houver; antes disso, tabela × quantidade.
  const summaryItems = cleanItems.map((item) => {
    const variant = variants.find((candidate) => candidate.productVariantId === item.productVariantId);
    const quoted = quote?.items.find((candidate) => candidate.productVariantId === item.productVariantId);
    const unit = quoted?.unitPrice ?? (variant?.catalogPrice != null ? Number(variant.catalogPrice) : 0);
    return {
      key: item.productVariantId,
      label: `${variant?.product ?? "Produto"} ${variant ? sizeLabel(variant.presentationGrams) : ""}`.trim(),
      quantity: item.quantity,
      unit,
      total: quoted?.totalAmount ?? unit * item.quantity,
    };
  });
  const summaryTotal = quote?.totalAmount ?? summaryItems.reduce((sum, item) => sum + item.total, 0);
  const summaryUnits = cleanItems.reduce((sum, item) => sum + item.quantity, 0);
  const stepDone = [
    cleanItems.length > 0,
    Boolean((!billingEnabled || billingRecipientId) && (!payOnDate || paymentDate)),
    Boolean(quote),
  ];
  const goToStep = (step: number) => document.getElementById(`signa-step-${step}`)?.scrollIntoView({ behavior: "smooth", block: "start" });

  // Products come first for distributors (step 1); other partner levels keep
  // the customer-first order.
  const productsBlock = (
    <>
    {!customers.length && !loading && (
      <p className="rounded-xl bg-amber-50 p-3 text-xs text-amber-900">
        {isDistributor
          ? "Estamos preparando os dados da Signa para receber o próximo pedido. Tente novamente em instantes."
          : "Cadastre um cliente ou peça à equipe Bispo para liberar um cliente existente."}
      </p>
    )}
    {!variants.length && !loading && (
      <p className="rounded-xl bg-amber-50 p-3 text-xs text-amber-900">
        {isDistributor
          ? "O catálogo Signa está sendo atualizado. Tente novamente em instantes."
          : "A equipe Bispo ainda precisa liberar produtos e preços para esta lista comercial."}
      </p>
    )}

    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <p className="font-display text-sm font-semibold text-[#0A0A0A]">{isDistributor && <span className="mr-1.5 inline-grid size-5 place-items-center rounded-full bg-[#0A0A0A] text-[11px] text-white">1</span>}Produtos</p>
        <button
          type="button"
          onClick={() => {
            setLines((current) => [...current, newLine()]);
            invalidateQuote();
          }}
          className="inline-flex min-h-9 items-center gap-1 rounded-lg px-2 text-xs font-semibold text-[#0A0A0A] hover:bg-[#f4f4f1]"
        >
          <Plus size={13} /> Produto
        </button>
      </div>
      {isDistributor && (
        <div className="hidden items-center gap-2 px-2 text-[11px] font-semibold uppercase text-stone-500 sm:grid sm:grid-cols-[minmax(0,1fr)_88px_100px_100px_32px]" aria-hidden="true">
          <span>Produto</span><span>Quantidade</span><span className="text-right">Unitário</span><span className="text-right">Subtotal</span><span />
        </div>
      )}
      {lines.map((line, index) => (
        <div
          key={line.id}
          className={`grid items-center gap-2 rounded-lg border border-stone-200 bg-white p-2 ${isDistributor ? "sm:grid-cols-[minmax(0,1fr)_88px_100px_100px_32px]" : "sm:grid-cols-[minmax(0,1fr)_88px_32px]"}`}
        >
          <select
            value={line.productVariantId}
            onChange={(event) => {
              setLines((current) =>
                current.map((item) =>
                  item.id === line.id
                    ? { ...item, productVariantId: event.target.value }
                    : item,
                ),
              );
              invalidateQuote();
            }}
            // Linha vazia é ignorada (não pode travar o envio do pedido).
          >
            <option value="">Selecione o produto</option>
            {availableProductsByLine.map((group) => (
              <optgroup key={group.line} label={group.line}>
                {group.items.map((variant) => (
                  <option
                    key={`${variant.productVariantId}-${variant.warehouseId}`}
                    value={variant.productVariantId}
                  >
                    {variant.product} ·{" "}
                    {variant.presentationGrams >= 1000
                      ? `${variant.presentationGrams / 1000} kg`
                      : `${variant.presentationGrams} g`}{" "}
                    {variant.catalogPrice != null
                      ? `· ${money.format(variant.catalogPrice)} `
                      : ""}
                    ·{" "}
                    {isDistributor
                      ? "disponível sob encomenda"
                      : `estoque ${variant.availableStock}`}
                  </option>
                ))}
              </optgroup>
            ))}
          </select>
          <input
            type="number"
            min={1}
            value={line.quantity}
            onChange={(event) => {
              setLines((current) =>
                current.map((item) =>
                  item.id === line.id
                    ? {
                        ...item,
                        quantity: Math.max(
                          1,
                          Number(event.target.value),
                        ),
                      }
                    : item,
                ),
              );
              invalidateQuote();
            }}
          />
          {isDistributor && (() => {
            // Preço da tabela da conta aparece assim que o produto é escolhido;
            // depois de "Conferir", vale o valor calculado pela Bispo.
            const quoted = quote?.items.find(item => item.productVariantId === line.productVariantId);
            const catalog = variants.find(variant => variant.productVariantId === line.productVariantId)?.catalogPrice;
            const unit = quoted?.unitPrice ?? (catalog != null ? Number(catalog) : null);
            const subtotal = quoted?.totalAmount ?? (unit != null && line.quantity > 0 ? unit * line.quantity : null);
            return (
              <>
                <span className="text-right text-xs text-stone-600 sm:text-sm" aria-label={`Preço unitário do produto ${index + 1}`}>
                  <span className="mr-1 text-[10px] text-stone-500 sm:hidden">Unitário:</span>
                  {unit != null ? money.format(unit) : "—"}
                </span>
                <span className="text-right text-xs font-semibold text-[#14201d] sm:text-sm" aria-label={`Subtotal do produto ${index + 1}`}>
                  <span className="mr-1 text-[10px] text-stone-500 sm:hidden">Subtotal:</span>
                  {subtotal != null ? money.format(subtotal) : "—"}
                </span>
              </>
            );
          })()}
          <button
            type="button"
            aria-label={`Remover produto ${index + 1}`}
            disabled={lines.length === 1}
            onClick={() => {
              setLines((current) =>
                current.filter((item) => item.id !== line.id),
              );
              invalidateQuote();
            }}
            className="grid place-items-center text-stone-400 disabled:opacity-20"
          >
            <X size={16} />
          </button>
        </div>
      ))}
    </div>
    </>
  );

  return (
    <section
      className={
        isDistributor
          ? "pb-24 sm:pb-0"
          : "rounded-3xl border border-[var(--bbos-surface-border)] bg-[var(--bbos-surface-subtle)] p-5 sm:p-7"
      }
    >
      {!isDistributor && <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          {!isDistributor && (
            <p className="text-xs font-bold uppercase tracking-[.16em] text-[var(--bbos-coffee-green)]">
              Operação liberada ·{" "}
              {accessLevel === "SALES_MANAGER"
                ? "Gerente comercial · carteira completa"
                : "Vendedor · somente sua carteira"}
            </p>
          )}
          <h2
            className={`mt-1 font-semibold ${isDistributor ? "text-xl" : "text-2xl"}`}
          >
            {isDistributor ? "Produtos disponíveis" : "Pedidos para clientes"}
          </h2>
          {!isDistributor && (
            <p className="mt-2 max-w-2xl text-sm leading-6 text-stone-600">
              Use clientes vinculados ao seu acesso ou cadastre um novo. O preço
              vem da tabela oficial e o pedido segue para conferência da Bispo.
            </p>
          )}
        </div>
        <div className="flex flex-wrap gap-2">
          {!isDistributor && (
            <button
              type="button"
              onClick={() => setShowCustomer((value) => !value)}
              className="inline-flex items-center gap-2 rounded-xl border border-emerald-800 bg-white px-4 py-3 text-xs font-bold text-emerald-900"
            >
              <UserPlus size={15} /> Cadastrar cliente
            </button>
          )}
          <button
            type="button"
            onClick={toggleOrderForm}
            disabled={
              (isDistributor && customers.length !== 1) || !variants.length
            }
            className="inline-flex items-center gap-2 rounded-xl bg-[var(--bbos-action-primary)] px-4 py-3 text-xs font-bold text-white shadow-sm transition hover:bg-[var(--bbos-action-primary-hover)] disabled:cursor-not-allowed disabled:opacity-45"
          >
            <ShoppingCart size={15} /> Novo pedido
          </button>
        </div>
      </div>}

      {loading && (!isDistributor || catalogPage) && (
        <p className="mt-5 text-xs text-stone-500">
          Carregando clientes e catálogo…
        </p>
      )}
      {error && (
        <div className="mt-5 flex items-start justify-between gap-3 rounded-xl bg-red-50 p-3 text-xs text-red-800">
          <span>{error}</span>
          <button type="button" onClick={() => setError("")}>
            <X size={14} />
          </button>
        </div>
      )}
      {message && (
        <p className="mt-5 rounded-xl bg-white p-3 text-xs font-semibold text-emerald-900">
          {message}
        </p>
      )}

      {isDistributor && catalogPage && availableProductsByLine.length > 0 && (() => {
        const sizes = [...new Set(variants.map((variant) => variant.presentationGrams))].sort((a, b) => a - b);
        const sizeLabel = (grams: number) => (grams >= 1000 ? `${grams / 1000} kg` : `${grams} g`);
        const perKg = (variant: Variant) => variant.catalogPrice != null && variant.presentationGrams > 0 ? Number(variant.catalogPrice) / (variant.presentationGrams / 1000) : null;
        // Maior economia por quilo entre a menor e a maior embalagem da mesma linha.
        const saving = availableProductsByLine
          .map((group) => {
            const priced = group.items.filter((item) => perKg(item) != null);
            if (priced.length < 2) return null;
            const small = priced[0]!, big = priced[priced.length - 1]!;
            const pct = Math.round((1 - perKg(big)! / perKg(small)!) * 100);
            return pct > 0 ? { line: group.line, small: sizeLabel(small.presentationGrams), big: sizeLabel(big.presentationGrams), pct } : null;
          })
          .filter((item): item is NonNullable<typeof item> => Boolean(item))
          .sort((a, b) => b.pct - a.pct)[0];
        return (
          <>
            <section id="catalogo-signa" className="mt-4 min-w-0 rounded-[4px] border border-[#d9d9d9] bg-white">
              <div className="border-b border-[#d9d9d9] px-3 py-2">
                <h2 className="text-[14px] font-bold text-[#1d1d1b]">Tabela de preços <span className="font-normal text-[#6a6d70]">({variants.length})</span></h2>
                <p className="text-[12px] text-[#6a6d70]">preço do pacote e, embaixo, quanto sai o quilo</p>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[560px] border-collapse text-left text-[13px]">
                  <thead className="bg-[#f7f7f7] text-[#6a6d70]">
                    <tr className="border-b border-[#d9d9d9]">
                      <th className="px-3 py-2 font-normal">Linha</th>
                      {sizes.map((grams) => <th key={grams} className="border-l border-[#d9d9d9] px-3 py-2 text-right font-normal">{sizeLabel(grams)}</th>)}
                    </tr>
                  </thead>
                  <tbody>
                    {availableProductsByLine.map((group) => (
                      <tr key={group.line} className="border-b border-[#e5e5e5] hover:bg-[#f5f5f5]">
                        <td className="px-3 py-2"><span aria-hidden className="mr-2 inline-block size-[10px] align-middle" style={{ background: lineColor(group.line) }} /><b>{group.line}</b></td>
                        {sizes.map((grams) => {
                          const variant = group.items.find((item) => item.presentationGrams === grams);
                          const kg = variant ? perKg(variant) : null;
                          return (
                            <td key={grams} className="border-l border-[#eeeeee] px-3 py-2 text-right tabular-nums">
                              {!variant ? <span className="text-[#89919a]">—</span> : variant.catalogPrice == null ? <span className="text-[#6a6d70]">Consultar</span> : <>
                                <span className="font-bold">{money.format(Number(variant.catalogPrice))}</span>
                                {kg != null && <span className="block text-[11px] text-[#6a6d70]">{money.format(kg)}/kg</span>}
                              </>}
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
            {saving && (
              <div className="mt-4 flex items-start gap-2 rounded-[4px] border border-[#d9d9d9] border-l-4 border-l-[#1d1d1b] bg-white px-3 py-2 text-[13px] text-[#1d1d1b]">
                <Lightbulb size={15} aria-hidden className="mt-0.5 shrink-0" />
                <p><b>Quilo mais barato:</b> em {saving.line}, o pacote de {saving.big} sai {saving.pct}% mais barato por quilo que o de {saving.small}.</p>
              </div>
            )}
          </>
        );
      })()}

      {showCustomer && !isDistributor && (
        <form
          onSubmit={createCustomer}
          className="mt-6 grid gap-3 rounded-2xl bg-white p-4 sm:grid-cols-2"
        >
          <PortalField label="Nome / razão social">
            <input name="name" required />
          </PortalField>
          <PortalField label="Razão social (CNPJ)">
            <input name="legalName" />
          </PortalField>
          <PortalField label="Nome fantasia">
            <input name="tradeName" />
          </PortalField>
          <PortalField label="CPF/CNPJ *">
            <input name="taxId" autoCapitalize="characters" autoComplete="off" spellCheck={false} required />
          </PortalField>
          <PortalField label="Segmento">
            <select name="segment" defaultValue="B2B">
              <option value="B2B">Empresa / B2B</option>
              <option value="Cafeteria">Cafeteria</option>
              <option value="Escritório">Escritório</option>
              <option value="Distribuidor">Distribuidor</option>
            </select>
          </PortalField>
          <PortalField label="E-mail">
            <input name="email" type="email" />
          </PortalField>
          <PortalField label="Telefone internacional">
            <input name="phone" placeholder="+5543999999999" />
          </PortalField>
          <PortalField label="CEP *">
            <input
              name="postalCode"
              inputMode="numeric"
              autoComplete="postal-code"
              placeholder="00000-000"
              value={formatBrazilianCep(customerAddress.postalCode)}
              onChange={(event) =>
                setCustomerAddress((current) => ({
                  ...current,
                  postalCode: brazilianCepDigits(event.target.value),
                }))
              }
              required
            />
            {customerCepLookup.statusText && (
              <span
                className={`mt-1 block text-xs ${
                  customerCepLookup.status === "found"
                    ? "text-emerald-700"
                    : customerCepLookup.status === "not-found" ||
                        customerCepLookup.status === "error"
                      ? "text-amber-700"
                      : "text-stone-500"
                }`}
              >
                {customerCepLookup.statusText}
              </span>
            )}
          </PortalField>
          <div className="grid grid-cols-[1fr_90px] gap-3">
            <PortalField label="Cidade">
              <CitySelect
                required
                state={customerAddress.state}
                value={customerAddress.city}
                onChange={(city) =>
                  setCustomerAddress((current) => ({ ...current, city }))
                }
              />
            </PortalField>
            <PortalField label="UF">
              <StateSelect
                required
                placeholder="UF"
                value={customerAddress.state}
                onChange={(state) =>
                  setCustomerAddress((current) => ({ ...current, state, city: "" }))
                }
              />
            </PortalField>
          </div>
          <PortalField label="Logradouro *">
            <input
              name="address"
              value={customerAddress.address}
              onChange={(event) =>
                setCustomerAddress((current) => ({
                  ...current,
                  address: event.target.value,
                }))
              }
              required
            />
          </PortalField>
          <PortalField label="Número *">
            <input
              name="addressNumber"
              placeholder="Use S/N quando necessário"
              required
            />
          </PortalField>
          <PortalField label="Complemento">
            <input name="addressComplement" />
          </PortalField>
          <PortalField label="Bairro *">
            <input
              name="district"
              value={customerAddress.district}
              onChange={(event) =>
                setCustomerAddress((current) => ({
                  ...current,
                  district: event.target.value,
                }))
              }
              required
            />
          </PortalField>
          <PortalField label="Situação da inscrição estadual">
            <select name="stateRegistrationType" defaultValue="">
              <option value="">Selecione para CNPJ</option>
              <option value="NUMBER">Contribuinte com IE</option>
              <option value="EXEMPT">Isento</option>
              <option value="NON_TAXPAYER">Não contribuinte</option>
            </select>
          </PortalField>
          <PortalField label="Inscrição estadual">
            <input name="stateRegistration" />
          </PortalField>
          <div className="flex justify-end gap-2 sm:col-span-2">
            <button
              type="button"
              onClick={() => setShowCustomer(false)}
              className="rounded-xl border px-4 py-2.5 text-xs font-bold"
            >
              Cancelar
            </button>
            <button
              disabled={busy}
              className="rounded-xl bg-[#14201d] px-4 py-2.5 text-xs font-bold text-white disabled:opacity-50"
            >
              Salvar cliente
            </button>
          </div>
        </form>
      )}

      {!isDistributor && (
        <section className="mt-6 rounded-2xl border border-emerald-900/10 bg-white p-4 sm:p-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <p className="text-[10px] font-bold uppercase tracking-[.16em] text-[#087568]">
                Relacionamento comercial
              </p>
              <h3 className="mt-1 text-lg font-semibold">
                Visitas, crédito e histórico
              </h3>
              <p className="mt-1 text-xs leading-5 text-stone-500">
                Registre o que aconteceu no cliente e deixe a próxima ação clara
                para toda a equipe.
              </p>
            </div>
            <History size={20} className="text-emerald-800" />
          </div>

          <div className="mt-4">
            <PortalField label="Cliente">
              <select
                value={relationshipCustomerId}
                onChange={(event) => {
                  setRelationshipCustomerId(event.target.value);
                  setShowVisit(false);
                  setShowCredit(false);
                }}
              >
                <option value="">Selecione o cliente</option>
                {customers.map((customer) => (
                  <option key={customer.id} value={customer.id}>
                    {customer.tradeName || customer.name}
                    {customer.city
                      ? ` · ${customer.city}/${customer.state || ""}`
                      : ""}
                  </option>
                ))}
              </select>
            </PortalField>
          </div>

          {relationshipCustomer && (
            <>
              <div
                className={`grid gap-2 ${isDistributor ? "mt-3 grid-cols-2" : "mt-4 sm:grid-cols-3"}`}
              >
                <button
                  type="button"
                  onClick={() => {
                    setShowVisit((value) => !value);
                    setShowCredit(false);
                  }}
                  className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#14201d] px-4 py-3 text-xs font-bold text-white"
                >
                  <CalendarDays size={15} /> Registrar visita
                </button>
                <button
                  type="button"
                  disabled={relationshipCustomer.creditReviewPending}
                  onClick={() => {
                    setShowCredit((value) => !value);
                    setShowVisit(false);
                  }}
                  className="inline-flex items-center justify-center gap-2 rounded-xl border border-violet-200 bg-violet-50 px-4 py-3 text-xs font-bold text-violet-800 disabled:opacity-45"
                >
                  <CreditCard size={15} />
                  {relationshipCustomer.creditReviewPending
                    ? "Crédito em análise"
                    : "Solicitar crédito"}
                </button>
                <button
                  type="button"
                  disabled={!variants.length}
                  onClick={() => {
                    setCustomerId(relationshipCustomer.id);
                    setShowOrder(true);
                    setShowVisit(false);
                    setShowCredit(false);
                  }}
                  className="inline-flex items-center justify-center gap-2 rounded-xl border border-emerald-800 px-4 py-3 text-xs font-bold text-emerald-900 disabled:cursor-not-allowed disabled:opacity-45"
                >
                  <ShoppingCart size={15} /> Fazer pedido
                </button>
              </div>

              <div className="mt-3 flex flex-wrap gap-2 text-[10px] font-bold uppercase tracking-wider">
                <span className="rounded-full bg-stone-100 px-2.5 py-1 text-stone-600">
                  {relationshipCustomer.segment || "Sem segmento"}
                </span>
                <span className="rounded-full bg-violet-50 px-2.5 py-1 text-violet-700">
                  Crédito:{" "}
                  {creditStatusLabel(relationshipCustomer.creditStatus)}
                </span>
                {relationshipCustomer.creditStatus === "APPROVED" && (
                  <span className="rounded-full bg-emerald-50 px-2.5 py-1 text-emerald-700">
                    Limite{" "}
                    {money.format(
                      Number(relationshipCustomer.creditLimit || 0),
                    )}
                  </span>
                )}
              </div>
            </>
          )}

          {showVisit && relationshipCustomer && !isDistributor && (
            <form
              onSubmit={createVisit}
              className="mt-5 grid gap-3 rounded-2xl bg-[#f5f3ed] p-4 sm:grid-cols-2"
            >
              <PortalField label="Data e hora da visita">
                <input
                  name="visitAt"
                  type="datetime-local"
                  defaultValue={localDateTime()}
                  required
                />
              </PortalField>
              <PortalField label="Pessoa que recebeu o vendedor">
                <input name="contactName" placeholder="Nome do contato" />
              </PortalField>
              <PortalField label="Objetivo da visita">
                <select name="purpose" defaultValue="PROSPECCAO" required>
                  <option value="PROSPECCAO">Prospecção</option>
                  <option value="APRESENTACAO">Apresentação de produtos</option>
                  <option value="NEGOCIACAO">Negociação</option>
                  <option value="POS_VENDA">Pós-venda</option>
                  <option value="COBRANCA">Cobrança</option>
                  <option value="OUTRO">Outro</option>
                </select>
              </PortalField>
              <PortalField label="Resultado">
                <select name="outcome" defaultValue="ACOMPANHAR" required>
                  <option value="ACOMPANHAR">Acompanhar</option>
                  <option value="INTERESSADO">Cliente interessado</option>
                  <option value="COTACAO">Solicitou cotação</option>
                  <option value="PEDIDO">Pedido encaminhado</option>
                  <option value="SEM_INTERESSE">Sem interesse agora</option>
                  <option value="NAO_LOCALIZADO">Contato não localizado</option>
                </select>
              </PortalField>
              <div className="sm:col-span-2">
                <PortalField label="Fatos registrados na visita">
                  <textarea
                    name="facts"
                    rows={4}
                    placeholder="O que foi conversado, necessidades, objeções, produtos de interesse e decisões tomadas."
                    required
                  />
                </PortalField>
              </div>
              <PortalField label="Próxima ação">
                <textarea
                  name="nextAction"
                  rows={2}
                  placeholder="Ex.: enviar amostras e retornar com proposta."
                />
              </PortalField>
              <PortalField label="Data da próxima ação">
                <input name="nextActionAt" type="datetime-local" />
              </PortalField>
              <div className="flex justify-end gap-2 sm:col-span-2">
                <button
                  type="button"
                  onClick={() => setShowVisit(false)}
                  className="rounded-xl border px-4 py-2.5 text-xs font-bold"
                >
                  Cancelar
                </button>
                <button
                  disabled={busy}
                  className="inline-flex items-center gap-2 rounded-xl bg-[#14201d] px-4 py-2.5 text-xs font-bold text-white disabled:opacity-50"
                >
                  <ClipboardCheck size={14} /> Salvar visita
                </button>
              </div>
            </form>
          )}

          {showCredit && relationshipCustomer && (
            <form
              onSubmit={requestCredit}
              className="mt-5 grid gap-3 rounded-2xl bg-violet-50 p-4 sm:grid-cols-2"
            >
              <PortalField label="Limite solicitado (R$)">
                <input
                  name="requestedLimit"
                  type="number"
                  min="0.01"
                  step="0.01"
                  required
                />
              </PortalField>
              <PortalField label="Condição solicitada">
                <select name="requestedTerms" defaultValue="28 dias" required>
                  <option value="7 dias">7 dias</option>
                  <option value="14 dias">14 dias</option>
                  <option value="21 dias">21 dias</option>
                  <option value="28 dias">28 dias</option>
                  <option value="30 dias">30 dias</option>
                  <option value="45 dias">45 dias</option>
                  <option value="60 dias">60 dias</option>
                </select>
              </PortalField>
              <PortalField label="Volume mensal estimado (R$)">
                <input name="monthlyVolume" type="number" min="0" step="0.01" />
              </PortalField>
              <PortalField label="Justificativa comercial">
                <textarea
                  name="rationale"
                  rows={3}
                  placeholder="Relacionamento, potencial, frequência de compra e demais informações relevantes."
                  required
                />
              </PortalField>
              <div className="flex justify-end gap-2 sm:col-span-2">
                <button
                  type="button"
                  onClick={() => setShowCredit(false)}
                  className="rounded-xl border px-4 py-2.5 text-xs font-bold"
                >
                  Cancelar
                </button>
                <button
                  disabled={busy}
                  className="rounded-xl bg-violet-800 px-4 py-2.5 text-xs font-bold text-white disabled:opacity-50"
                >
                  Enviar para análise
                </button>
              </div>
            </form>
          )}

          {relationshipCustomer && !isDistributor && (
            <div className="mt-6 border-t border-stone-100 pt-5">
              <div className="flex items-center justify-between gap-3">
                <h4 className="text-sm font-bold">Histórico de visitas</h4>
                <button
                  type="button"
                  disabled={visitsLoading}
                  onClick={() => void loadVisits(relationshipCustomer.id)}
                  className="inline-flex items-center gap-1 text-xs font-bold text-emerald-800 disabled:opacity-50"
                >
                  <RefreshCw size={13} /> Atualizar
                </button>
              </div>
              {visitsLoading ? (
                <p className="mt-3 text-xs text-stone-500">
                  Carregando histórico…
                </p>
              ) : visits.length ? (
                <div className="mt-3 space-y-3">
                  {visits.map((visit) => (
                    <article
                      key={visit.id}
                      className="rounded-2xl border border-stone-200 p-4"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div>
                          <p className="text-xs font-bold text-[#14201d]">
                            {purposeLabel(visit.purpose)} ·{" "}
                            {outcomeLabel(visit.outcome)}
                          </p>
                          <p className="mt-1 text-[11px] text-stone-500">
                            {new Date(visit.visitAt).toLocaleString("pt-BR")} ·{" "}
                            {visit.recordedByName}
                            {visit.contactName
                              ? ` · contato: ${visit.contactName}`
                              : ""}
                          </p>
                        </div>
                      </div>
                      <p className="mt-3 whitespace-pre-wrap text-sm leading-6 text-stone-700">
                        {visit.facts}
                      </p>
                      {visit.nextAction && (
                        <p className="mt-3 rounded-xl bg-emerald-50 p-3 text-xs text-emerald-900">
                          <strong>Próxima ação:</strong> {visit.nextAction}
                          {visit.nextActionAt
                            ? ` · ${new Date(visit.nextActionAt).toLocaleString("pt-BR")}`
                            : ""}
                        </p>
                      )}
                    </article>
                  ))}
                </div>
              ) : (
                <p className="mt-3 rounded-xl border border-dashed p-4 text-center text-xs text-stone-500">
                  Nenhuma visita registrada para este cliente.
                </p>
              )}
            </div>
          )}
        </section>
      )}

      {showOrder && (
        <>
          {isDistributor && (
            <button
              type="button"
              aria-label="Fechar novo pedido"
              onClick={() => closeOrder()}
              className="fixed inset-0 z-40 cursor-default bg-stone-950/45 backdrop-blur-[2px]"
            />
          )}
          <form
            onSubmit={createOrder}
            role={isDistributor ? "dialog" : undefined}
            aria-modal={isDistributor ? true : undefined}
            aria-labelledby={isDistributor ? "novo-pedido-title" : undefined}
            className={
              isDistributor
                ? "fixed inset-x-2 bottom-2 top-2 z-50 mx-auto max-w-6xl overflow-y-auto rounded-[24px] bg-[#f4f6f3] shadow-2xl sm:inset-x-5"
                : "mt-6 space-y-4 rounded-2xl bg-white p-4 sm:p-5"
            }
          >
            {isDistributor && (
              <header className="relative text-white">
                <div aria-hidden className="absolute inset-0 bg-[#2a3a2f] bg-cover" style={{ backgroundImage: "url(/brand/story/parana-dia-amanhecer.webp)", backgroundPosition: "center 60%" }}>
                  <div className="absolute inset-0 bg-gradient-to-r from-black/80 via-black/60 to-black/50" />
                </div>
                <div className="relative flex flex-wrap items-end justify-between gap-4 px-4 pb-4 pt-5 sm:px-7 sm:pb-5 sm:pt-6">
                  <div className="min-w-0 pr-10">
                    <p className="text-[12px] font-extrabold uppercase tracking-[.1em] text-white/75">Signa Coffee</p>
                    <h3 id="novo-pedido-title" className="text-[25px] font-bold leading-tight tracking-tight">Novo pedido</h3>
                    <p role="status" className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[12.5px] text-white/80">
                      <Cloud size={13} aria-hidden />
                      <span>{draftStatus || "Rascunho salvo neste aparelho."}</span>
                      <button type="button" onClick={restoreOrderDraft} disabled={!draftKey || !variants.length || busy} className="font-semibold underline underline-offset-2 disabled:opacity-40">Continuar rascunho</button>
                      <button type="button" onClick={clearOrderDraft} disabled={busy} className="font-semibold text-white/70 underline underline-offset-2 disabled:opacity-40">Descartar</button>
                      <button type="button" onClick={saveOrderDraft} disabled={!draftKey || !variants.length || busy} className="sr-only focus:not-sr-only focus:font-semibold">Salvar rascunho agora</button>
                    </p>
                  </div>
                  <ol aria-label="Etapas" className="flex max-w-full gap-1 overflow-x-auto rounded-[14px] bg-white/15 p-1 backdrop-blur">
                    {["Produtos", "Entrega e faturamento", "Conferir e enviar"].map((label, index) => {
                      const current = stepDone.findIndex((done) => !done) === index;
                      return (
                        <li key={label}>
                          <button type="button" onClick={() => goToStep(index + 1)} aria-current={current ? "step" : undefined} className={`flex items-center gap-1.5 whitespace-nowrap rounded-[10px] px-3 py-1.5 text-[13px] font-bold ${current ? "bg-white text-stone-900" : "text-white/85 hover:text-white"}`}>
                            {stepDone[index] ? <Check size={14} strokeWidth={3} aria-label="concluída" /> : <span className="tabular-nums">{index + 1}</span>}
                            {label}
                          </button>
                        </li>
                      );
                    })}
                  </ol>
                  <button
                    type="button"
                    aria-label="Cancelar e fechar"
                    onClick={() => closeOrder()}
                    className="absolute right-3 top-3 grid size-9 place-items-center rounded-full bg-white/15 text-white hover:bg-white/25 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
                  >
                    <X size={18} />
                  </button>
                </div>
              </header>
            )}
            <div className={isDistributor ? "grid gap-5 p-3 sm:p-6 lg:grid-cols-[minmax(0,1fr)_340px]" : "space-y-4"}>
            <div className={isDistributor ? "min-w-0 space-y-5" : "space-y-4"}>
            {isDistributor && draftScope && (
              <details className="group rounded-[16px] border border-stone-200 bg-white px-4 py-3">
                <summary className="cursor-pointer list-none text-xs font-semibold text-[#0A0A0A] marker:hidden">Rascunhos da conta ({serverDrafts.length}) <span className="font-normal text-[#6b6b66]">· continue em outro dispositivo</span></summary>
                <p className="mt-2 text-xs text-[#6b6b66]">Não criam pedido, reserva, NF-e ou cobrança. Para alterar um rascunho, recupere-o antes de salvar.</p>
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  <button type="button" disabled={busy || serverDraftBusy} onClick={() => void saveServerDraft()} className="rounded-lg bg-[#0E191D] px-3 py-2 text-xs font-semibold text-white disabled:opacity-40">Salvar na conta</button>
                  <select aria-label="Selecionar rascunho da conta" value={serverDraftId} disabled={busy || serverDraftBusy} onChange={event => { serverDraftRecoveryEpoch.current += 1; setServerDraftId(event.target.value); setRecoveredServerDraftId(""); }} className="min-w-36 rounded-lg border border-slate-300 px-2 py-2 text-xs">
                    <option value="">Selecionar rascunho</option>
                    {serverDrafts.map(draft => (
                      <option key={draft.id} value={draft.id}>{new Date(draft.updatedAt).toLocaleString("pt-BR")} · {draft.payload.items.length} item(ns)</option>
                    ))}
                  </select>
                  <button type="button" disabled={!serverDraftId || busy || serverDraftBusy} onClick={() => void restoreServerDraft()} className="rounded-lg border border-slate-300 px-3 py-2 text-xs font-semibold disabled:opacity-40">Recuperar da conta</button>
                  <button type="button" disabled={!serverDraftId || busy || serverDraftBusy} onClick={() => void duplicateServerDraft()} className="rounded-lg border border-slate-300 px-3 py-2 text-xs font-semibold disabled:opacity-40">Duplicar na conta</button>
                   <button type="button" disabled={!serverDraftId || busy || serverDraftBusy} onClick={() => void discardServerDraft()} className="px-2 py-2 text-xs font-semibold text-red-700 underline disabled:opacity-40">Excluir da conta</button>
                </div>
              </details>
            )}
            {isDistributor && catalogBlock}
            <section id="signa-step-2" className={isDistributor ? "scroll-mt-4 space-y-5 rounded-[20px] border border-stone-200 bg-white p-4 sm:p-5" : "space-y-4"}>
            {isDistributor && (
              <div className="flex items-center gap-2.5">
                <span className={`grid size-7 place-items-center rounded-full text-[13px] font-bold text-white ${stepDone[1] ? "bg-[#1f6b4f]" : "bg-stone-900"}`}>{stepDone[1] ? <Check size={15} strokeWidth={3} /> : 2}</span>
                <h4 className="text-[17px] font-bold tracking-tight text-stone-900">Entrega e faturamento</h4>
              </div>
            )}
            {isDistributor && (
              <div>
                <label htmlFor="signa-end-customer" className="block text-sm font-semibold text-slate-900">Cliente final{endCustomerOption ? " (pode receber a NF: escolha em “Faturar para”)" : " (registro comercial, não consta na NF-e)"}</label>
                <input type="search" aria-label="Pesquisar cliente atendido" placeholder="Pesquisar pelo nome, CNPJ, cidade ou UF" value={endCustomerSearch} onChange={event=>{ setEndCustomerSearch(event.target.value); setPartnerEndCustomerId(""); setEditingEndCustomerId(""); }} className="mt-1.5 w-full rounded-md border border-[#B7C5C3] bg-white px-3 py-2 text-sm text-[#0E191D] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#0E3A31]" />
                <select id="signa-end-customer" value={partnerEndCustomerId} onChange={event=>{ setPartnerEndCustomerId(event.target.value); setEditingEndCustomerId(""); if (!event.target.value && billingRecipientId === endCustomerOption) setBillingRecipientId(""); }} className="mt-1.5 w-full rounded-md border border-[#B7C5C3] bg-white px-3 py-2 text-sm text-[#0E191D] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#0E3A31]">
                  <option value="">Não indicar cliente final</option>
                  {searchSignaEndCustomers(endCustomers, endCustomerSearch).map(customer=><option key={customer.id} value={customer.id}>{customer.name}{customer.city ? ` — ${customer.city}` : ""}</option>)}
                </select>
                {partnerEndCustomerId && (
                  <button type="button" className="mt-2 text-sm font-semibold text-[#0E191D] underline" onClick={()=>{
                    const chosen = endCustomers.find(customer => customer.id === partnerEndCustomerId);
                    if (!chosen) return;
                    endCustomerLoadedCep.current = (chosen.postalCode ?? "").replace(/\D/g, "");
                    setEditingEndCustomerId(chosen.id);
                    setNewEndCustomerName(chosen.name);
                     setNewEndCustomerTaxId(chosen.taxId ?? "");setNewEndCustomerCep(chosen.postalCode ?? "");setNewEndCustomerStreet(chosen.street ?? "");setNewEndCustomerNumber(chosen.number ?? "");setNewEndCustomerDistrict(chosen.district ?? "");setNewEndCustomerComplement(chosen.complement ?? "");
                    setNewEndCustomerCity(chosen.city ?? "");
                    setNewEndCustomerState(chosen.state ?? "");
                    const ie = chosen.stateRegistration ?? "";
                    setNewEndCustomerIeKind(ie === "ISENTO" || ie === "NAO CONTRIBUINTE" ? ie : ie ? "NUMBER" : "");
                    setNewEndCustomerStateRegistration(ie === "ISENTO" || ie === "NAO CONTRIBUINTE" ? "" : ie);
                    setNewEndCustomerEmail(chosen.email ?? ""); setNewEndCustomerPhone(chosen.phone ?? "");
                  }}>Editar cliente selecionado</button>
                )}
                <details key={editingEndCustomerId ? "edit" : "new"} open={Boolean(editingEndCustomerId)} className="mt-3">
                  <summary className="cursor-pointer text-sm font-semibold text-[#0E191D]">{editingEndCustomerId ? "Editar cliente" : "Cadastrar novo cliente final"}{endCustomerOption ? <span className="font-normal text-slate-600"> · com os dados que a NF exige</span> : null}</summary>
                  {/* Nested inside the order form: Enter must never submit the order. */}
                  <div className="mt-2 grid gap-2 sm:grid-cols-6" onKeyDown={event => { if (event.key === "Enter") event.preventDefault(); }}>
<label className="grid gap-1 text-xs font-semibold text-stone-700 sm:col-span-6">CNPJ ou CPF *<span className="flex gap-2"><input aria-label="CNPJ ou CPF do cliente final" aria-required="true" autoCapitalize="characters" autoComplete="off" spellCheck={false} placeholder="00.000.000/0000-00 ou 000.000.000-00" value={formatTaxId(newEndCustomerTaxId)} onChange={event=>setNewEndCustomerTaxId(normalizeCnpj(event.target.value).slice(0,14))} className="min-w-0 flex-1 rounded-md border border-[#B7C5C3] bg-white px-3 py-2 text-sm text-[#0E191D] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#0E3A31]" />{!looksLikeCpf(newEndCustomerTaxId) && <CnpjSearchButton onClick={endCustomerCnpjLookup.search} busy={endCustomerCnpjLookup.busy}/>}</span></label>
<label className="grid gap-1 text-xs font-semibold text-stone-700 sm:col-span-6">{looksLikeCpf(newEndCustomerTaxId) ? "Nome completo *" : "Razão social *"}<input aria-label="Nome / Razão social do cliente final" aria-required="true" autoComplete="organization" value={newEndCustomerName} onChange={event=>setNewEndCustomerName(event.target.value)} className="rounded-md border border-[#B7C5C3] bg-white px-3 py-2 text-sm text-[#0E191D] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#0E3A31]" /></label>
<label className="grid gap-1 text-xs font-semibold text-stone-700 sm:col-span-3">CEP *<input aria-label="CEP do cliente final" aria-required="true" inputMode="numeric" placeholder="00000-000" value={formatBrazilianCep(newEndCustomerCep)} onChange={event=>setNewEndCustomerCep(brazilianCepDigits(event.target.value))} className="rounded-md border border-[#B7C5C3] bg-white px-3 py-2 text-sm text-[#0E191D] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#0E3A31]" /></label>
{endCustomerCnpjLookup.statusText && <p role="status" className={`text-xs sm:col-span-6 ${endCustomerCnpjLookup.warning ? "font-semibold text-amber-800" : "text-stone-600"}`}>{endCustomerCnpjLookup.statusText}</p>}
{endCustomerCnpjLookup.record && <div className="sm:col-span-6"><CnpjRegistryPanel record={endCustomerCnpjLookup.record} /></div>}
{endCustomerCepLookup.statusText && <p role="status" className="text-xs text-stone-600 sm:col-span-6">{endCustomerCepLookup.statusText}</p>}
<label className="grid gap-1 text-xs font-semibold text-stone-700 sm:col-span-4">Rua / Logradouro *<input aria-label="Rua / Logradouro do cliente final" aria-required="true" value={newEndCustomerStreet} onChange={event=>setNewEndCustomerStreet(event.target.value)} className="rounded-md border border-[#B7C5C3] bg-white px-3 py-2 text-sm text-[#0E191D] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#0E3A31]" /></label>
<label className="grid gap-1 text-xs font-semibold text-stone-700 sm:col-span-2">Número *<input aria-label="Número do cliente final" ref={endCustomerNumberInput} aria-required="true" placeholder="S/N" value={newEndCustomerNumber} onChange={event=>setNewEndCustomerNumber(event.target.value)} className="rounded-md border border-[#B7C5C3] bg-white px-3 py-2 text-sm text-[#0E191D] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#0E3A31]" /></label>
<label className="grid gap-1 text-xs font-semibold text-stone-700 sm:col-span-3">Bairro *<input aria-label="Bairro do cliente final" aria-required="true" value={newEndCustomerDistrict} onChange={event=>setNewEndCustomerDistrict(event.target.value)} className="rounded-md border border-[#B7C5C3] bg-white px-3 py-2 text-sm text-[#0E191D] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#0E3A31]" /></label>
<label className="grid gap-1 text-xs font-semibold text-stone-700 sm:col-span-3">Complemento<input aria-label="Complemento do cliente final" value={newEndCustomerComplement} onChange={event=>setNewEndCustomerComplement(event.target.value)} className="rounded-md border border-[#B7C5C3] bg-white px-3 py-2 text-sm text-[#0E191D] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#0E3A31]" /></label>
<label className="grid gap-1 text-xs font-semibold text-stone-700 sm:col-span-2">UF *<StateSelect ariaLabel="UF do cliente final" placeholder="UF" value={newEndCustomerState} onChange={uf=>{setNewEndCustomerState(uf);setNewEndCustomerCity("");}} className="rounded-md border border-[#B7C5C3] bg-white px-3 py-2 text-sm text-[#0E191D] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#0E3A31]" /></label>
<label className="grid gap-1 text-xs font-semibold text-stone-700 sm:col-span-4">Cidade *<CitySelect ariaLabel="Cidade do cliente final" state={newEndCustomerState} value={newEndCustomerCity} onChange={c=>setNewEndCustomerCity(c)} className="rounded-md border border-[#B7C5C3] bg-white px-3 py-2 text-sm text-[#0E191D] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#0E3A31]" /></label>
{!looksLikeCpf(newEndCustomerTaxId) && <label className="grid gap-1 text-xs font-semibold text-stone-700 sm:col-span-3">Inscrição estadual *<select aria-label="Situação da inscrição estadual" value={newEndCustomerIeKind} onChange={event=>setNewEndCustomerIeKind(event.target.value as typeof newEndCustomerIeKind)} className="rounded-md border border-[#B7C5C3] bg-white px-3 py-2 text-sm text-[#0E191D] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#0E3A31]"><option value="">Selecione</option><option value="NUMBER">Tem inscrição estadual</option><option value="ISENTO">Isento</option><option value="NAO CONTRIBUINTE">Não contribuinte do ICMS</option></select></label>}
{!looksLikeCpf(newEndCustomerTaxId) && newEndCustomerIeKind === "NUMBER" && <label className="grid gap-1 text-xs font-semibold text-stone-700 sm:col-span-3">Número da inscrição *<input aria-label="Inscrição estadual do cliente final" inputMode="numeric" placeholder="Só números" maxLength={20} value={newEndCustomerStateRegistration} onChange={event=>setNewEndCustomerStateRegistration(event.target.value.toUpperCase())} className="rounded-md border border-[#B7C5C3] bg-white px-3 py-2 text-sm text-[#0E191D] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#0E3A31]" /><span className="font-normal text-stone-500">Sugerida pelo cadastro público quando houver; confira.</span></label>}
<label className="grid gap-1 text-xs font-semibold text-stone-700 sm:col-span-4">E-mail para receber a NF<input aria-label="E-mail do cliente final" type="email" autoComplete="email" placeholder="financeiro@cliente.com.br" value={newEndCustomerEmail} onChange={event=>setNewEndCustomerEmail(event.target.value)} className="rounded-md border border-[#B7C5C3] bg-white px-3 py-2 text-sm text-[#0E191D] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#0E3A31]" /></label>
<label className="grid gap-1 text-xs font-semibold text-stone-700 sm:col-span-2">Telefone<input aria-label="Telefone do cliente final" type="tel" autoComplete="tel" placeholder="(43) 99999-9999" value={newEndCustomerPhone} onChange={event=>setNewEndCustomerPhone(event.target.value)} className="rounded-md border border-[#B7C5C3] bg-white px-3 py-2 text-sm text-[#0E191D] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#0E3A31]" /></label>
{endCustomerOption && (() => {
  const checklist = signaClientNfChecklist({ name: newEndCustomerName, taxId: newEndCustomerTaxId, postalCode: newEndCustomerCep, street: newEndCustomerStreet, number: newEndCustomerNumber, district: newEndCustomerDistrict, complement: newEndCustomerComplement, city: newEndCustomerCity, state: newEndCustomerState, stateRegistration: endCustomerIeValue(), email: newEndCustomerEmail });
  const ready = checklist.every(item => item.ok || item.optional);
  return (
    <div className="rounded-md border border-[#d5dedc] bg-white px-3 py-2.5 sm:col-span-6" aria-live="polite">
      <p className={`text-xs font-bold ${ready ? "text-[#1f6b4f]" : "text-[#0E191D]"}`}>{ready ? "Pronto para a NF sair no nome deste cliente" : "Para a NF sair no nome deste cliente"}</p>
      <ul className="mt-1.5 grid gap-1 sm:grid-cols-2">
        {checklist.map(item => (
          <li key={item.label} className={`flex items-center gap-1.5 text-xs ${item.ok ? "text-[#1f6b4f]" : item.optional ? "text-slate-500" : "text-amber-800"}`}>
            <span aria-hidden className={`grid size-4 place-items-center rounded-full text-[10px] font-bold ${item.ok ? "bg-[#1f6b4f] text-white" : "border border-current"}`}>{item.ok ? "✓" : ""}</span>
            {item.label}{item.optional && !item.ok ? " (recomendado)" : ""}
          </li>
        ))}
      </ul>
    </div>
  );
})()}
</div>
<button type="button" disabled={savingEndCustomer || !newEndCustomerName.trim()} onClick={()=>void saveEndCustomer()} className="mt-3 rounded-md bg-[#0E191D] px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">{savingEndCustomer ? "Salvando..." : editingEndCustomerId ? "Salvar alterações" : "Salvar cliente"}</button>
                  {editingEndCustomerId && <button type="button" className="ml-3 text-sm underline" onClick={resetEndCustomerForm}>Cancelar edição</button>}
                </details>
              </div>
            )}
            {isDistributor && (billingEnabled || billingLoading) && (
              <div>
                <fieldset>
                  <legend className="text-sm font-semibold text-[#0E191D]">Faturar para <span className="text-red-700">*</span></legend>
                  <p className="text-xs text-slate-600">Destinatário da nota fiscal</p>
                  <div className="mt-2 grid gap-2 sm:grid-cols-2">
                    {billingRecipients.map((recipient) => (
                      <label key={recipient.id}
                        className={`flex min-h-11 cursor-pointer items-center gap-2 rounded-md border px-3 py-2 transition-colors focus-within:outline focus-within:outline-2 focus-within:outline-offset-1 focus-within:outline-[#0E3A31] ${billingRecipientId === recipient.id ? "border-[#0E191D] bg-[#E0EAE9]" : "border-[#d5dedc] bg-white hover:bg-[#F3F6F5]"}`}>
                        <input type="radio" name="signa-billing-recipient" required
                          disabled={billingLoading} value={recipient.id} checked={billingRecipientId === recipient.id}
                          onChange={() => setBillingRecipientId(recipient.id)}
                          className="size-4 accent-[#0E191D]" />
                        <span className="text-sm font-semibold text-[#0E191D]">{recipient.name}
                          <span className="block text-xs font-normal text-slate-600">{recipient.documentType}</span>
                        </span>
                      </label>
                    ))}
                    {endCustomerOption && (() => {
                      const chosen = endCustomers.find(customer => customer.id === partnerEndCustomerId);
                      const missing = chosen?.fiscalIssues ?? [];
                      const selected = billingRecipientId === endCustomerOption;
                      return (
                        <label className={`flex min-h-11 items-center gap-2 rounded-md border px-3 py-2 transition-colors focus-within:outline focus-within:outline-2 focus-within:outline-offset-1 focus-within:outline-[#0E3A31] sm:col-span-2 ${!chosen || missing.length ? "cursor-not-allowed border-dashed border-[#d5dedc] bg-white opacity-70" : selected ? "cursor-pointer border-[#0E191D] bg-[#E0EAE9]" : "cursor-pointer border-[#d5dedc] bg-white hover:bg-[#F3F6F5]"}`}>
                          <input type="radio" name="signa-billing-recipient" required
                            disabled={billingLoading || !chosen || missing.length > 0} value={endCustomerOption} checked={selected}
                            onChange={() => setBillingRecipientId(endCustomerOption)}
                            className="size-4 accent-[#0E191D]" />
                          <span className="text-sm font-semibold text-[#0E191D]">
                            {chosen ? chosen.name : "Cliente da Signa"}
                            <span className="block text-xs font-normal text-slate-600">
                              {chosen && missing.length
                                ? `Para a NF sair no nome dele, complete o cadastro (Editar cliente selecionado): ${missing.join(", ")}`
                                : chosen
                                ? `NF no nome do cliente${chosen.taxId ? ` · ${String(chosen.taxId).replace(/\D/g, "").length === 11 ? "CPF" : "CNPJ"}` : ""} · a cobrança continua com a Signa`
                                : "Escolha o cliente final acima para a NF sair no nome dele"}
                            </span>
                          </span>
                        </label>
                      );
                    })()}
                  </div>
                  {!billingRecipientId && <p className="mt-2 text-xs font-medium text-amber-800">Selecione o destinatário fiscal antes de enviar o pedido.</p>}
                  {!billingLoading && billingRecipients.length === 0 && <p className="mt-2 text-xs font-medium text-red-700">Nenhum destinatário fiscal disponível. Contacte a Bispo.</p>}
                </fieldset>
                <p className="mt-2 text-xs text-slate-600">
                  O preço permanece o da tabela exclusiva Signa, para qualquer destinatário da NF.
                  {endCustomerOption ? " Quando a NF sai no nome do cliente, o título e o boleto continuam com a Signa." : " O cliente final acima é apenas um registro comercial."}
                </p>
                {billingRecipients.some((recipient) => recipient.id === billingRecipientId && (
                  recipient.taxIdVerificationStatus !== "VERIFIED" || !recipient.fiscalReady
                )) && (
                  <p className="mt-1 text-xs font-medium text-amber-800">
                    Os dados fiscais deste destinatário precisam ser validados pela Bispo antes da emissão da NF-e.
                  </p>
                )}
              </div>
            )}
            {!isDistributor && (
              <PortalField label="Cliente liberado">
                <select
                  value={customerId}
                  onChange={(event) => {
                    setCustomerId(event.target.value);
                    invalidateQuote();
                  }}
                  required
                >
                  <option value="">Selecione</option>
                  {customers.map((customer) => (
                    <option
                      key={customer.id}
                      value={customer.id}
                      disabled={customer.fiscalReadiness?.ready === false}
                    >
                      {customer.tradeName || customer.name}
                      {customer.city
                        ? ` · ${customer.city}/${customer.state || ""}`
                        : ""}
                      {customer.fiscalReadiness?.ready === false
                        ? " · cadastro fiscal pendente"
                        : ""}
                    </option>
                  ))}
                </select>
              </PortalField>
            )}
            {!isDistributor && productsBlock}

            <div className="grid gap-2 sm:grid-cols-2">
              {isDistributor && (
                <PortalField label="Condição de pagamento">
                  <div role="radiogroup" aria-label="Condição de pagamento" className="grid grid-cols-2 gap-2">
                    {([[false, "À vista na NF-e"], [true, "Em uma data"]] as const).map(([value, label]) => (
                      <button key={label} type="button" role="radio" aria-checked={payOnDate === value} onClick={() => { setPayOnDate(value); setDraftDirty(true); }} className={`flex min-h-11 items-center justify-center gap-2 rounded-[12px] border px-2 text-[14px] font-semibold ${payOnDate === value ? "border-stone-900 bg-stone-900 text-white" : "border-stone-200 bg-white text-stone-700"}`}>
                        {value && <CalendarDays size={15} aria-hidden />} {label}
                      </button>
                    ))}
                  </div>
                  {payOnDate && (
                    <>
                      <input
                        type="date"
                        aria-label="Data de pagamento"
                        className="mt-2"
                        min={new Date(Date.now() + 86_400_000).toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" })}
                        value={paymentDate}
                        onChange={(event) => {
                          setPaymentDate(event.target.value);
                          setDraftDirty(true);
                        }}
                        required
                      />
                      <span className="mt-1 block text-[10px] leading-4 text-stone-500">
                        A cobrança vence nesta data. A Bispo confere a condição na aprovação do pedido.
                      </span>
                    </>
                  )}
                </PortalField>
              )}
              {isDistributor ? (
                <PortalField label="Entrega">
                  <div role="radiogroup" aria-label="Entrega" className="grid grid-cols-2 gap-2">
                    {([["PICKUP", "Retirada na Bispo", Store], ["CUSTOMER_CARRIER", "Transportadora", Truck]] as const).map(([value, label, Icon]) => (
                      <button key={value} type="button" role="radio" aria-checked={deliveryMode === value} onClick={() => { setDeliveryMode(value); setDraftDirty(true); }} className={`flex min-h-11 items-center justify-center gap-2 rounded-[12px] border px-2 text-[14px] font-semibold ${deliveryMode === value ? "border-stone-900 bg-stone-900 text-white" : "border-stone-200 bg-white text-stone-700"}`}>
                        <Icon size={15} aria-hidden /> {label}
                      </button>
                    ))}
                  </div>
                </PortalField>
              ) : (
              <PortalField label="Entrega">
                <select
                  value={deliveryMode}
                  onChange={(event) => {
                    setDeliveryMode(event.target.value as "PICKUP" | "CUSTOMER_CARRIER");
                    setDraftDirty(true);
                  }}
                >
                  <option value="PICKUP">Retirada na Bispo</option>
                  <option value="CUSTOMER_CARRIER">
                    Transportadora do cliente
                  </option>
                </select>
              </PortalField>
              )}
              {deliveryMode === "CUSTOMER_CARRIER" && (
                <PortalField label="Transportadora">
                  <input
                    value={carrierName}
                    onChange={(event) => setCarrierName(event.target.value)}
                    required
                  />
                </PortalField>
              )}
              <PortalField
                label={
                  isDistributor
                    ? "Data desejada para o produto pronto"
                    : "Entrega desejada"
                }
              >
                <input
                  type="date"
                  value={expectedDeliveryDate}
                  onChange={(event) => {
                    setExpectedDeliveryDate(event.target.value);
                    setDraftDirty(true);
                  }}
                />
                {isDistributor && (
                  <span className="mt-1 block text-[10px] leading-4 text-stone-500">
                    Esta é a data solicitada pela Signa, não um prazo confirmado. A Bispo poderá aceitá-la ou definir outra data na aprovação.
                  </span>
                )}
              </PortalField>
              <PortalField label="Referência do cliente">
                <input
                  value={customerReference}
                  onChange={(event) => setCustomerReference(event.target.value)}
                />
              </PortalField>
            </div>
            <PortalField label="Observações">
              <textarea
                rows={2}
                value={notes}
                onChange={(event) => setNotes(event.target.value)}
              />
            </PortalField>
            </section>

            {quote && !isDistributor && (
              <div className="rounded-2xl bg-stone-950 p-4 text-white">
                {quote.items.map((item) => {
                  const variant = variants.find(
                    (candidate) =>
                      candidate.productVariantId === item.productVariantId,
                  );
                  return (
                    <div
                      key={item.productVariantId}
                      className="flex justify-between gap-3 py-1 text-xs text-stone-300"
                    >
                      <span>
                        {variant?.product || item.productVariantId} ·{" "}
                        {item.quantity} × {money.format(item.unitPrice)}
                      </span>
                      <strong>{money.format(item.totalAmount)}</strong>
                    </div>
                  );
                })}
                <div className="mt-3 flex justify-between border-t border-white/20 pt-3">
                  <span className="text-xs font-bold uppercase tracking-wider">
                    Total
                  </span>
                  <strong className="text-xl">
                    {money.format(quote.totalAmount)}
                  </strong>
                </div>
              </div>
            )}

            </div>
            {isDistributor ? (
              <aside id="signa-step-3" className="scroll-mt-4 lg:sticky lg:top-6 lg:self-start">
                <div className="rounded-[20px] border border-stone-200 bg-white p-5">
                  <p className="text-[12px] font-extrabold uppercase tracking-[.07em] text-stone-500">Resumo</p>
                  {summaryItems.length ? (
                    <ul className="mt-3 space-y-2.5">
                      {summaryItems.map((item) => (
                        <li key={item.key} className="flex justify-between gap-3 text-[14px] text-stone-900">
                          <span><b className="tabular-nums">{item.quantity}×</b> {item.label}<span className="block text-[12px] text-stone-500">{money.format(item.unit)} cada</span></span>
                          <span className="font-bold tabular-nums">{money.format(item.total)}</span>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="mt-3 text-[14px] text-stone-500">Escolha produtos e quantidades no catálogo.</p>
                  )}
                  <div className="mt-4 border-t border-stone-100 pt-3">
                    <div className="flex flex-wrap justify-between gap-x-3 text-[13px] text-stone-500">
                      <span>{summaryUnits} {summaryUnits === 1 ? "unidade" : "unidades"}</span>
                      <span>{payOnDate && paymentDate ? `Pagamento em ${paymentDate.split("-").reverse().join("/")}` : "À vista na NF-e"}</span>
                    </div>
                    <div className="mt-1 flex items-baseline justify-between gap-3">
                      <span className="text-[14px] font-semibold text-stone-900">Total</span>
                      <b className="text-[26px] tracking-tight tabular-nums text-stone-900">{money.format(summaryTotal)}</b>
                    </div>
                    <p className={`text-[12px] ${quote ? "font-semibold text-[#1f6b4f]" : "text-stone-500"}`}>{quote ? "Valor conferido pela Bispo. Agora você pode enviar." : "Valor final confirmado ao conferir."}</p>
                  </div>
                  {error && (
                    <p role="alert" className="mt-3 flex items-start justify-between gap-2 rounded-[12px] bg-red-50 px-3 py-2 text-[13px] font-semibold text-red-800">
                      <span>{error}</span>
                      <button type="button" onClick={() => setError("")} aria-label="Fechar aviso"><X size={14} /></button>
                    </p>
                  )}
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void calculateQuote()}
                    className={`mt-4 flex h-12 w-full items-center justify-center gap-2 rounded-[14px] text-[15px] font-extrabold disabled:opacity-50 ${quote ? "border border-stone-200 bg-white text-stone-900" : "bg-stone-900 text-white hover:bg-stone-800"}`}
                  >
                    {quote ? <RefreshCw size={16} /> : <ClipboardCheck size={17} />}
                    {quote ? "Conferir novamente" : "Conferir pedido"}
                  </button>
                  <button
                    disabled={busy || !quote}
                    title={quote ? "Enviar pedido para aprovação da Bispo" : "Confira o pedido para liberar o envio"}
                    className="mt-2 flex h-12 w-full items-center justify-center gap-2 rounded-[14px] bg-stone-900 text-[15px] font-extrabold text-white hover:bg-stone-800 disabled:cursor-not-allowed disabled:border disabled:border-stone-200 disabled:bg-white disabled:text-stone-400"
                  >
                    <Send size={15} /> Enviar para aprovação
                  </button>
                  <p className="mt-3 text-center text-[12px] text-stone-500">{quote ? "A Bispo aprova, confirma a data e libera a produção." : "Depois de conferir, o botão Enviar é liberado."}</p>
                  <button type="button" onClick={() => closeOrder()} className="mt-2 w-full text-center text-[13px] font-semibold text-stone-500 underline underline-offset-2">Fechar (o rascunho fica salvo)</button>
                </div>
              </aside>
            ) : (
            <div
              className={`flex flex-wrap items-center justify-end gap-2 ${
                isDistributor
                  ? "sticky -bottom-3 z-10 -mx-3 -mb-3 border-t border-stone-100 bg-white/95 px-3 py-2 backdrop-blur sm:-bottom-4 sm:-mx-4 sm:-mb-4 sm:px-4"
                  : ""
              }`}
            >
              {/* O aviso do topo da página fica escondido atrás da janela no celular. */}
              {error && (
                <p role="alert" className="flex w-full items-start justify-between gap-2 rounded-lg bg-red-50 px-3 py-2 text-xs font-semibold text-red-800">
                  <span>{error}</span>
                  <button type="button" onClick={() => setError("")} aria-label="Fechar aviso"><X size={14} /></button>
                </p>
              )}
              {isDistributor && (
                <p
                  className={`w-full text-xs font-semibold sm:mr-auto sm:w-auto ${
                    quote ? "text-[#1d5c3a]" : "text-[#55554f]"
                  }`}
                >
                  {quote
                    ? "Pedido conferido. Agora você pode enviar."
                    : estimatedTotal > 0
                      ? <>Estimativa: <span className="tabular-nums text-[#0A0A0A]">{money.format(estimatedTotal)}</span> · {cleanItems.reduce((sum, item) => sum + item.quantity, 0)} un. — confira para ver o valor final.</>
                      : "Escolha produtos e quantidades para começar."}
                </p>
              )}
              <button
                type="button"
                onClick={() => closeOrder()}
                className="rounded-xl border px-4 py-2.5 text-xs font-bold"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => void calculateQuote()}
                className={`inline-flex items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-xs font-bold transition disabled:opacity-50 ${
                  quote
                    ? "border border-[#cfcfca] bg-white text-[#0A0A0A]"
                    : "bg-[#0A0A0A] text-white shadow-sm hover:bg-[#262626]"
                }`}
              >
                {quote ? <RefreshCw size={14} /> : <ClipboardCheck size={14} />}
                {quote ? "Conferir novamente" : "1. Conferir pedido"}
              </button>
              <button
                disabled={busy || !quote}
                title={
                  quote
                    ? "Enviar pedido para aprovação da Bispo"
                    : "Confira o pedido para liberar o envio"
                }
                className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#0A0A0A] px-4 py-2.5 text-xs font-bold text-white transition disabled:cursor-not-allowed disabled:bg-stone-200 disabled:text-stone-500"
              >
                <Send size={13} /> 2. Enviar pedido
              </button>
            </div>
            )}
            </div>
          </form>
        </>
      )}

      {!isDistributor && (
        <div className="mt-7">
          <div className="flex flex-wrap items-end justify-between gap-2">
            <div>
              <h3 className="text-base font-bold">Meus pedidos</h3>
              <p className="mt-0.5 text-xs text-stone-500">
                Acompanhe aprovação, produção, pagamento e NF-e em um só lugar.
              </p>
            </div>
            <span className="rounded-full bg-white px-3 py-1 text-[10px] font-bold text-stone-500">
              {orders.length} {orders.length === 1 ? "pedido" : "pedidos"}
            </span>
          </div>
          {orders.length ? (
            <>
              <div className="mt-3 overflow-x-auto rounded-2xl bg-white">
                <table className="w-full min-w-[620px] text-left text-xs">
                  <thead className="border-b bg-stone-50 text-[10px] uppercase tracking-wider text-stone-500">
                    <tr>
                      <th className="px-4 py-3">Pedido</th>
                      <th className="px-4 py-3">Cliente</th>
                      <th className="px-4 py-3">Data</th>
                      <th className="px-4 py-3">Total</th>
                      <th className="px-4 py-3">Situação</th>
                      <th className="px-4 py-3">Pagamento</th>
                      <th className="px-4 py-3">Documento</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-stone-100">
                    {orders.map((order) => (
                      <tr key={order.id} className={orderStatusTone(order).row}>
                        <td className="px-4 py-3 font-bold">{order.code}</td>
                        <td className="px-4 py-3">{order.customerName}</td>
                        <td className="px-4 py-3 text-stone-500">
                          {new Date(order.orderedAt).toLocaleDateString(
                            "pt-BR",
                          )}
                        </td>
                        <td className="px-4 py-3 font-bold">
                          {money.format(Number(order.totalAmount))}
                        </td>
                        <td className="px-4 py-3">
                          <span
                            className={`rounded-full px-2.5 py-1 text-[10px] font-bold ${orderStatusTone(order).badge}`}
                          >
                            {statusLabel[order.status] || order.status}
                          </span>
                        </td>
                        <td className="px-4 py-3">
                          <p
                            className={`font-bold ${order.receivableStatus === "OVERDUE" ? "text-red-700" : "text-stone-700"}`}
                          >
                            {receivableStatusLabels[
                              order.receivableStatus || ""
                            ] ||
                              (order.paymentType === "TERM"
                                ? "Aguardando faturamento"
                                : "À vista")}
                          </p>
                          {order.paymentDate ? (
                            <p className="mt-1 text-[10px] text-emerald-700">
                              Pago em{" "}
                              {new Date(order.paymentDate).toLocaleDateString(
                                "pt-BR",
                              )}
                            </p>
                          ) : order.dueDate ? (
                            <p className="mt-1 text-[10px] text-stone-500">
                              Vence em{" "}
                              {new Date(order.dueDate).toLocaleDateString(
                                "pt-BR",
                              )}{" "}
                              · saldo{" "}
                              {money.format(Number(order.openAmount || 0))}
                            </p>
                          ) : order.paymentTermsSnapshot ? (
                            <p className="mt-1 text-[10px] text-stone-500">
                              {order.paymentTermsSnapshot}
                            </p>
                          ) : null}
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex flex-wrap gap-2">
                            {order.invoiceStatus === "AUTHORIZED" &&
                            order.invoicePdfAvailable ? (
                              <a
                                href={`/api/partner-portal/orders/${order.id}/invoice/pdf`}
                                target="_blank"
                                rel="noreferrer"
                                className="inline-flex rounded-lg bg-emerald-900 px-3 py-2 text-[10px] font-bold text-white"
                              >
                                Baixar NF {order.invoiceNumber || ""}
                              </a>
                            ) : order.invoiceNumber ? (
                              <span className="inline-flex rounded-lg bg-emerald-50 px-3 py-2 text-[10px] font-bold text-emerald-800">
                                NF {order.invoiceNumber} ·{" "}
                                {order.invoiceStatus === "AUTHORIZED"
                                  ? "Autorizada"
                                  : "Em processamento"}
                              </span>
                            ) : (
                              <span className="inline-flex rounded-lg bg-stone-100 px-3 py-2 text-[10px] font-bold text-stone-500">
                                NF aguardando emissão pela Bispo
                              </span>
                            )}
                            {order.billingAvailable ? (
                              <a
                                href={`/api/partner-portal/orders/${order.id}/billing/pdf`}
                                target="_blank"
                                rel="noreferrer"
                                className="inline-flex rounded-lg border border-emerald-800 px-3 py-2 text-[10px] font-bold text-emerald-900"
                              >
                                Baixar cobrança
                              </a>
                            ) : null}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          ) : (
            <p className="mt-3 rounded-2xl border border-dashed border-emerald-900/20 bg-white/50 p-5 text-center text-xs text-stone-500">
              Você ainda não tem pedidos. Quando fizer o primeiro, ele aparecerá
              aqui.
            </p>
          )}
        </div>
      )}
      {isDistributor && !showOrder && (
        <nav aria-label="Atalhos" className="fixed inset-x-3 bottom-3 z-30 mx-auto grid max-w-sm grid-cols-3 gap-1 rounded-2xl border border-[#e6e6e1] bg-[#ffffff]/95 p-1.5 shadow-xl backdrop-blur md:hidden">
          <a
            href="#catalogo-signa"
            className="flex min-h-12 flex-col items-center justify-center rounded-xl text-[11px] font-semibold text-[#3d3d39]"
          >
            <ClipboardCheck size={17} />
            Produtos
          </a>
          <button
            type="button"
            onClick={() => setShowOrder(true)}
            disabled={customers.length !== 1 || !variants.length}
            className="flex min-h-12 flex-col items-center justify-center rounded-xl bg-[#0A0A0A] text-[11px] font-semibold text-white disabled:opacity-45"
          >
            <Plus size={17} />
            Novo pedido
          </button>
          <a
            href="#pedidos-signa"
            className="flex min-h-12 flex-col items-center justify-center rounded-xl text-[11px] font-semibold text-[#3d3d39]"
          >
            <History size={17} />
            Pedidos
          </a>
        </nav>
      )}
    </section>
  );
}

function PortalField({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <label className="text-xs font-bold text-stone-700">
      {label}
      <div className="mt-1 [&_input]:w-full [&_input]:rounded-xl [&_input]:border [&_input]:border-stone-200 [&_input]:px-3 [&_input]:py-2.5 [&_select]:w-full [&_select]:rounded-xl [&_select]:border [&_select]:border-stone-200 [&_select]:bg-white [&_select]:px-3 [&_select]:py-2.5 [&_textarea]:w-full [&_textarea]:rounded-xl [&_textarea]:border [&_textarea]:border-stone-200 [&_textarea]:px-3 [&_textarea]:py-2.5">
        {children}
      </div>
    </label>
  );
}
