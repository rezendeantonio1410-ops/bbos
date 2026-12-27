"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { ReactNode } from "react";
import { createPortal } from "react-dom";
import {
  AlertTriangle,
  BadgeDollarSign,
  Check,
  ChevronRight,
  Clock3,
  Copy,
  CreditCard,
  Eye,
  PackageCheck,
  PackagePlus,
  Pencil,
  Plus,
  Printer,
  Search,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  Truck,
  Wallet,
  X,
} from "lucide-react";
import { Badge, Card } from "@bbos/ui";
import { calculateSalesLineDiscount, SELLER_DISCOUNT_AUTO_PERCENT, SELLER_DISCOUNT_MAX_PERCENT, sellerDiscountDecision } from "@bbos/shared";
import { getApiBaseUrl } from "@/lib/api-url";
import { WhatsIcon, useWhatsApp } from "@/components/whatsapp-sheet";
import { whatsNumber } from "@/lib/whatsapp";
import { LineProductPicker } from "@/components/line-product-picker";
import { OrderBillingPdfButton } from "@/components/order-billing-pdf-button";
import { OrderBillingSend } from "@/components/order-billing-send";
import { OrderDeliveryDateChange } from "@/components/order-delivery-date-change";
import { seaTermNotePt } from "@/lib/exports";
import { placeName } from "@/lib/export-contract-document";
import { OrderExportTracking } from "@/components/order-export-tracking";
import { OrderExportNotices } from "@/components/order-export-notices";
import { OrderDueDateChange } from "@/components/order-due-date-change";
import { OrderPdfLink } from "@/components/order-pdf-link";
import { OrderInvoiceEmail } from "@/components/order-invoice-email";
import {
  buildCustomerOrderInsights,
  cadenceText,
  searchOrderCustomers,
  type SalesHistoryEntry,
} from "@/lib/customer-order-insights";
import { OrderCustomerApprovalActions } from "@/components/order-customer-approval-actions";
import {
  filterCustomersByOrderPurpose,
  listOrderPurposes,
  orderPurposeKey,
} from "@/lib/order-purpose-filter";
import {
  hasInvalidSelectedOrderDraftLine,
  isCompleteOrderDraftLine,
} from "@/lib/order-draft-lines";
import { orderPaymentDue, type OrderPaymentDue } from "@/lib/order-payment-due";
import { AnalyticsHero, card, cardLabel } from "@/components/analytics-ui";
import { deliveryDaysLate, formatDeliveryDate } from "@/lib/delivery-date";
import { DirectShipmentCard } from "@/components/direct-shipment-card";
import { OrderTransportDetails, type OrderTransportDetailsData } from "@/components/order-transport-details";
import { OrderPackagingStep } from "@/components/order-packaging-step";
import { signaDisplayStatus, SIGNA_STATUS_LABELS } from "@/lib/signa-operational-status";
import { directShipmentStatus, type DirectShipmentSummary } from "@/lib/direct-shipment";

const salesOrdersApi = () => `${getApiBaseUrl()}/sales-orders`;
const money = new Intl.NumberFormat("pt-BR", {
  style: "currency",
  currency: "BRL",
});
const SAMPLE_FISCAL_PACKAGE_VALUE = 1;
const itemQuantityLabel = (quantity: number, sample: boolean) =>
  sample
    ? `${quantity} ${quantity === 1 ? "pacote" : "pacotes"}`
    : `${quantity} un.`;
const presentationLabel = (grams: number) =>
  grams >= 1000 ? `${grams / 1000} kg` : `${grams} g`;
const formatPostalCode = (value: string) =>
  value.replace(/\D/g, "").replace(/^(\d{5})(\d{3})$/, "$1-$2");
const formatPaymentDate = (value?: string | null) => {
  if (!value) return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return date.toLocaleDateString("pt-BR", {
    timeZone: "America/Sao_Paulo",
  });
};
const paymentOptions = [
  "7 dias",
  "14 dias",
  "21 dias",
  "28 dias",
  "30 dias",
  "45 dias",
  "60 dias",
];
// Modal da exportação e Incoterms válidos (Incoterms 2020).
// FAS, FOB, CFR e CIF são exclusivos do transporte marítimo/fluvial.
const EXPORT_MODES = [
  { value: "AIR", label: "Aéreo", origin: "Ex.: Aeroporto de Londrina (LDB), PR", destination: "Ex.: Aeroporto de Orlando (MCO), FL, EUA" },
  { value: "SEA", label: "Marítimo", origin: "Ex.: Porto de Paranaguá, PR", destination: "Ex.: Porto de Miami, FL, EUA" },
  { value: "ROAD", label: "Rodoviário", origin: "Ex.: Londrina, PR", destination: "Ex.: Assunção, Paraguai" },
] as const;
type ExportMode = (typeof EXPORT_MODES)[number]["value"];
const ANY_MODE_INCOTERMS = ["EXW", "FCA", "CPT", "CIP", "DAP", "DPU", "DDP"];
const SEA_ONLY_INCOTERMS = ["FAS", "FOB", "CFR", "CIF"];
const INCOTERM_HINT: Record<string, string> = {
  EXW: "Cliente retira na Bispo. Local nomeado: a origem.",
  FCA: "Bispo entrega ao transportador do cliente na origem.",
  FAS: "Bispo entrega ao lado do navio no porto de origem.",
  FOB: "Bispo entrega a bordo do navio no porto de origem.",
  CPT: "Bispo paga o transporte até o destino. Risco passa na origem.",
  CIP: "Bispo paga transporte e seguro até o destino. Risco passa na origem.",
  CFR: "Bispo paga o frete marítimo até o porto de destino.",
  CIF: "Bispo paga frete marítimo e seguro até o porto de destino.",
  DAP: "Bispo entrega no destino, sem descarregar e sem desembaraço de importação.",
  DPU: "Bispo entrega descarregado no destino.",
  DDP: "Bispo entrega no destino com impostos de importação pagos.",
};
/** E e F: o local nomeado é a origem. C e D: é o destino. */
const incotermNamesOrigin = (term: string) => /^(EXW|FCA|FAS|FOB)$/.test(term);
// Todos os termos ficam disponíveis (o contrato pode exigir CIF no aéreo);
// FAS/FOB/CFR/CIF fora do marítimo só geram aviso.
const incotermsForMode = (_mode: ExportMode | "") =>
  [...ANY_MODE_INCOTERMS.slice(0, 2), ...SEA_ONLY_INCOTERMS, ...ANY_MODE_INCOTERMS.slice(2)];
const SEA_EQUIVALENT: Record<string, string> = { FAS: "FCA", FOB: "FCA", CFR: "CPT", CIF: "CIP" };

const freightLabels: Record<string, string> = {
  BISPO: "Frete negociado pela Bispo",
  CUSTOMER: "Cotação pela plataforma Bispo",
  CUSTOMER_CARRIER: "Transportadora do distribuidor",
  PICKUP: "Retirada na Bispo Coffees",
};

type StockOption = {
  productVariantId: string;
  warehouseId: string;
  warehouse: string;
  line: string;
  lineCode: string;
  product: string;
  sku: string;
  presentationGrams: number;
  availableStock: number;
};

type Customer = {
  id: string;
  name: string;
  segment?: string | null;
  phone?: string | null;
  active?: boolean;
  paymentTerms?: string | null;
  creditStatus?: "NOT_ANALYZED" | "UNDER_REVIEW" | "APPROVED" | "REJECTED";
  creditLimit?: string | number;
  fiscalReadiness?: { ready: boolean; issues: string[] };
};

type Broker = { id: string; name: string; tradeName?: string | null };

type BusinessPartnerBroker = {
  name: string;
  tradeName?: string | null;
  active: boolean;
  isSalesBroker: boolean;
  brokerId?: string | null;
  brokerActive?: boolean | null;
};

type CustomerHealth = {
  creditStatus?: string;
  creditReviewPending?: boolean;
  creditLimit?: string | number;
  financialHealth: {
    openReceivables: number;
    availableCredit: number;
    overdueAmount: number;
    overdueCount: number;
    maxDaysOverdue: number;
  };
};

type Quote = {
  officialUnitPrice: number;
  channelUnitPrice: number;
  pricingSource: "CUSTOMER" | "CHANNEL";
  currency: string;
  salesChannelName: string;
  salesChannelType: string;
  totalAmount: number;
  discountPolicy: {
    maxRequestPercent: number;
    maxApprovalPercent: number;
    minimumPrice: number | null;
    minimumMarginPercent: number | null;
    minimumRoiPercent: number | null;
  };
};

type ShippingQuoteOption = {
  id: string;
  serviceName: string;
  carrierName: string;
  priceCents: number;
  deliveryDays: number;
  carrierLogoUrl?: string | null;
  postingType?: string;
  expiresAt: string;
};

type ShippingSummary = {
  originPostalCode: string;
  destinationPostalCode: string;
  weightGrams: number;
  widthCm: number;
  heightCm: number;
  lengthCm: number;
  packageCount?: number;
  weightPerPackageGrams?: number;
};

type DraftOrderLine = {
  id: string;
  /** Linha escolhida antes do produto (filtra a lista de produtos). */
  lineCode?: string;
  variantId: string;
  quantity: number;
  discountAmount?: string;
};

type PackageBox = {
  id: string;
  widthCm: string;
  heightCm: string;
  lengthCm: string;
  weightKg: string;
};

const randomId = () =>
  typeof crypto !== "undefined" && crypto.randomUUID
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random()}`;

const newDraftLine = (): DraftOrderLine => ({
  id: randomId(),
  variantId: "",
  quantity: 1,
  discountAmount: "",
});

const newPackageBox = (source?: Partial<PackageBox>): PackageBox => ({
  id: randomId(),
  widthCm: source?.widthCm ?? "35",
  heightCm: source?.heightCm ?? "22",
  lengthCm: source?.lengthCm ?? "11",
  weightKg: source?.weightKg ?? "",
});

type OrderItem = {
  id: string;
  productVariantId: string;
  productName: string;
  sku: string;
  quantity: number;
  unitPrice?: string;
  totalAmount: string;
  reservations?: Array<{ id: string; status: string; quantity: number }>;
};

type Order = {
  signaOperationalStage?: string | null;
  id: string;
  code: string;
  orderNumber?: string;
  orderType?: "COMMERCIAL" | "SAMPLE";
  status: string;
  totalAmount: string;
  freight?: string | number;
  orderedAt: string;
  expectedDeliveryDate?: string | null;
  paymentType?: string | null;
  paymentTermsSnapshot?: string | null;
  freightResponsibility?: string | null;
  carrierName?: string | null;
  shippingProvider?: string | null;
  shippingQuoteId?: string | null;
  shippingServiceId?: string | null;
  shippingServiceName?: string | null;
  estimatedDeliveryDays?: number | null;
  customerReference?: string | null;
  incoterm?: string | null;
  incotermLocation?: string | null;
  channelPayload?: {
    exportShipment?: {
      mode?: string;
      modeLabel?: string;
      origin?: string;
      destination?: string;
      trackingCode?: string | null;
    };
  } | null;
  currency?: string | null;
  customsDeclaredValue?: string | number | null;
  notes?: string | null;
  brokerId?: string | null;
  brokerCommissionMode?: string | null;
  brokerCommissionPercent?: string | number | null;
  brokerCommissionPerPackage?: string | number | null;
  brokerCommissionAmount?: string | number | null;
  fiscalStatus?: string | null;
  fiscalExternalId?: string | null;
  fiscalNumber?: string | null;
  invoiceEmail?: InvoiceEmail | null;
  salesChannel?: {
    id: string;
    code: string;
    name: string;
    type: string;
    platformCode?: string | null;
  } | null;
  createdByStorefrontPartner?: {
    id: string;
    name: string;
    tradeName?: string | null;
    portalAccessLevel: string;
  } | null;
  broker?: Broker | null;
  customer: Customer;
  items: OrderItem[];
  reservations: Array<{ id: string; status: string; quantity: number }>;
  shipment?: {
    status: string;
    carrierName?: string | null;
    serviceName?: string | null;
    trackingCode?: string | null;
    authorizationCode?: string | null;
    reexpeditionId?: string | null;
    latestEventTitle?: string | null;
    latestEventDetail?: string | null;
    latestEventAt?: string | null;
    updatedAt: string;
  } | null;
  payment?: {
    status: string;
    method?: string | null;
    amountCents: number;
    expiresAt?: string | null;
    paidAt?: string | null;
    dueDate?: string | null;
    openCents?: number | null;
  } | null;
};

type ManualPixInfo = {
  eligible: boolean;
  paid: boolean;
  orderStatus: string;
  amount: number;
  accounts: Array<{
    id: string;
    name: string;
    type: string;
    currency: string;
    financialInstitution?: { name: string } | null;
  }>;
  approval?: {
    source: string;
    method: string;
    amount: number;
    paidAt: string;
    reference?: string | null;
    recordedByName?: string | null;
    recordedByRole?: string | null;
    financialAccountName?: string | null;
    manual: boolean;
  } | null;
};

const localDateTimeValue = () => {
  const now = new Date();
  return new Date(now.getTime() - now.getTimezoneOffset() * 60_000)
    .toISOString()
    .slice(0, 16);
};

const shipmentStatusLabel: Record<string, string> = {
  PENDING: "Frete em preparação",
  LABEL_READY: "Etiqueta pronta",
  PURCHASED: "Etiqueta comprada",
  IN_TRANSIT: "Em trânsito",
  OUT_FOR_DELIVERY: "Saiu para entrega",
  DELIVERED: "Entregue",
  EXCEPTION: "Atenção ao frete",
  CANCELLED: "Frete cancelado",
};

/** Pacote já entregue à transportadora? Então a entrega só é concluída pelo rastreio. */
const carrierLabelPosted = (shipment: { status?: string | null; postedAt?: string | null; metadata?: unknown } | null | undefined) => {
  if (!shipment) return false;
  if (shipment.postedAt) return true;
  const meta = shipment.metadata as { posted_at?: unknown } | null | undefined;
  if (typeof meta?.posted_at === "string" && meta.posted_at.trim()) return true;
  return ["POSTED", "SHIPPED", "IN_TRANSIT", "OUT_FOR_DELIVERY", "DELIVERED"].includes(String(shipment.status ?? "").toUpperCase());
};

type ShipmentInfo = {
  providerPriceCents?: number | null;
  metadata?: {
    cartPriceCents?: number | null;
    priceChanged?: { expectedCents?: number | null; remoteCents?: number | null } | null;
    freightAdjusted?: { quotedCents?: number | null; actualCents?: number | null; decision?: string } | null;
  } | null;
  transportDetails?: OrderTransportDetailsData | null;
  postedAt?: string | null;
  id?: string | null;
  status?: string | null;
  labelUrl?: string | null;
  printableLabelUrl?: string | null;
  trackingCode?: string | null;
  authorizationCode?: string | null;
  trackingUrl?: string | null;
  externalId?: string | null;
  fiscalStatus?: string | null;
  fiscalExternalId?: string | null;
  fiscalNumber?: string | null;
  fiscalPdfUrl?: string | null;
  fiscalDanfeUrl?: string | null;
  fiscalXmlUrl?: string | null;
  sefazStatusCode?: string | null;
  sefazMessage?: string | null;
  invoiceQueueStatus?: string | null;
  invoiceQueueError?: string | null;
  invoiceQueueUpdatedAt?: string | null;
  hasUnresolvedDeliveryException?: boolean;
  reexpeditionId?: string | null;
  reexpeditionStatus?: string | null;
  reexpeditionAttemptNumber?: number | null;
  reexpeditionPreparedAt?: string | null;
  reexpeditionPreparedByName?: string | null;
  reexpeditionReason?: string | null;
  reexpeditionLastError?: string | null;
  reexpeditionCompletedAt?: string | null;
  reexpeditionOriginalFiscalNumber?: string | null;
  reexpeditionOriginalFiscalPdfUrl?: string | null;
  reexpeditionOriginalFiscalDanfeUrl?: string | null;
  reexpeditionReturnFiscalNumber?: string | null;
  reexpeditionReturnFiscalPdfUrl?: string | null;
  reexpeditionReturnFiscalDanfeUrl?: string | null;
  reexpeditionReplacementFiscalNumber?: string | null;
  reexpeditionReplacementFiscalPdfUrl?: string | null;
  reexpeditionReplacementFiscalDanfeUrl?: string | null;
  reexpeditionAddressSnapshot?: {
    address?: string;
    number?: string;
    complement?: string;
    district?: string;
    city?: string;
    state_abbr?: string;
    postal_code?: string;
  } | null;
  trackingEvents?: Array<{
    eventType: string;
    title: string;
    detail: string;
    source: string;
    metadata?: Record<string, unknown> | null;
    occurredAt: string;
  }>;
};

function shipmentTrackingUrl(shipment?: ShipmentInfo | null) {
  if (!shipment) return null;
  const code = shipment.authorizationCode || shipment.trackingCode;
  const provided = shipment.trackingUrl?.trim();
  if (provided && !/\/rastreio\/?$/i.test(provided)) return provided;
  if (!code) return provided || null;
  return `https://www.melhorrastreio.com.br/rastreio/${encodeURIComponent(code)}`;
}

const shipmentProgressSteps = [
  { label: "Etiqueta", detail: "Preparada", icon: PackagePlus },
  { label: "Postagem", detail: "Recebida", icon: PackageCheck },
  { label: "Trânsito", detail: "A caminho", icon: Truck },
  { label: "Entrega", detail: "Em rota", icon: Clock3 },
  { label: "Destino", detail: "Entregue", icon: Check },
] as const;

function shipmentProgressIndex(
  shipment?: ShipmentInfo | null,
  orderStatus?: string,
) {
  const statusIndex: Record<string, number> = {
    PENDING: 0,
    PURCHASED: 0,
    LABEL_READY: 0,
    POSTED: 1,
    IN_TRANSIT: 2,
    OUT_FOR_DELIVERY: 3,
    DELIVERED: 4,
  };
  const eventIndex: Record<string, number> = {
    LABEL_CREATED: 0,
    LABEL_PENDING: 0,
    LABEL_RELEASED: 0,
    LABEL_GENERATED: 0,
    SHIPMENT_CREATED: 0,
    RECEIVED: 1,
    SHIPPED: 2,
    OUT_FOR_DELIVERY: 3,
    DELIVERED: 4,
  };
  // A remessa mais recente é a fonte da verdade quando existe. Isso evita que
  // uma reexpedição recém-etiquetada herde o status comercial DELIVERED da
  // remessa anterior do mesmo pedido.
  const commercialIndex = shipment?.status
    ? 0
    : orderStatus === "DELIVERED"
      ? 4
      : orderStatus === "SHIPPED"
        ? 2
        : 0;
  return Math.max(
    shipment?.postedAt ? 1 : 0,
    statusIndex[String(shipment?.status ?? "")] ?? 0,
    statusIndex[String(shipment?.transportDetails?.progressStatus ?? "")] ?? 0,
    commercialIndex,
    ...(shipment?.trackingEvents ?? []).map(
      (event) => eventIndex[event.eventType] ?? 0,
    ),
  );
}

type PostingAgency = {
  id: string;
  name: string;
  companyName?: string;
  address?: string;
  district?: string;
  city?: string;
  state?: string;
  postalCode?: string;
  locationLine?: string;
  phone?: string;
  mapsUrl?: string | null;
};

type PostingAgencyResponse = {
  carrierName: string;
  serviceName: string;
  origin: { city: string; state: string | null; postalCode: string };
  agencies: PostingAgency[];
};

type DiscountRequest = {
  /** Só Suzi e José decidem (vem do servidor). */
  canDecide?: boolean;
  id: string;
  salesOrderItemId: string;
  officialUnitPrice: string | number;
  requestedUnitPrice: string | number;
  discountPercent: string | number;
  rationale: string;
  status: "PENDING" | "APPROVED" | "REJECTED";
  requestedByName: string;
};

type TermCreditApproval = {
  requiresApproval: boolean;
  status: "NOT_REQUIRED" | "PENDING" | "APPROVED" | "REJECTED";
  approvalId?: string | null;
  orderAmount: number;
  overdueAmount: number;
  overdueCount: number;
  maxDaysOverdue: number;
  requestedByName?: string | null;
  requestedAt?: string | null;
  decidedByName?: string | null;
  decidedAt?: string | null;
  decisionNote?: string | null;
  canDecide: boolean;
  approverLabel: string;
};

const statusLabel: Record<string, string> = {
  ...SIGNA_STATUS_LABELS,
  DRAFT: "Rascunho",
  DISTRIBUTOR_APPROVAL: "Aguardando aprovação",
  AWAITING_PAYMENT: "Aguardando Pix",
  CONFIRMED: "Confirmado",
  RESERVED: "Reservado",
  IN_PRODUCTION: "Aguardando embalagem",
  PICKING: "Separação",
  READY_TO_SHIP: "Pronto para emitir NF-e",
  INVOICED: "Faturado",
  INVOICE_AUTHORIZED: "NF-e autorizada · expedir",
  INVOICE_REQUESTED: "Faturamento solicitado",
  INVOICE_ERROR: "Erro na NF-e",
  REEXPEDITION_READY: "Reenvio pronto",
  SHIPPED: "Expedido",
  DELIVERED: "Entregue",
  CANCELLED: "Cancelado",
};

const statusTone: Record<string, "neutral" | "success" | "warning" | "danger"> =
  {
    DRAFT: "neutral",
    DISTRIBUTOR_APPROVAL: "warning",
    AWAITING_PAYMENT: "warning",
    CONFIRMED: "warning",
    RESERVED: "warning",
    IN_PRODUCTION: "warning",
    PICKING: "warning",
    READY_TO_SHIP: "success",
    INVOICE_AUTHORIZED: "success",
    INVOICED: "success",
    INVOICE_REQUESTED: "warning",
    INVOICE_ERROR: "danger",
    REEXPEDITION_READY: "success",
    SHIPPED: "success",
    DELIVERED: "success",
    CANCELLED: "danger",
  };

type OrderException = { label: string; tone: "danger" | "warning" };

const orderException = (order: Order, now = Date.now()): OrderException | null => {
  if (hasOpenDeliveryException(order)) return { label: "Problema na entrega", tone: "danger" };
  if (order.status === "INVOICE_ERROR") return { label: "Erro na NF-e", tone: "danger" };
  if (isOverdueOrder(order, now)) {
    const days = overdueDays(order, now);
    // Billed but no shipment/delivery recorded: the step is missing, not the customer.
    return ["INVOICED", "REEXPEDITION_READY"].includes(order.status)
      ? { label: `Entrega não registrada · ${days} d`, tone: "warning" }
      : { label: `Atrasado ${days} d`, tone: "danger" };
  }
  const shown = displayStatus(order);
  if (shown === "AWAITING_PAYMENT") return { label: "Aguardando Pix", tone: "warning" };
  if (shown === "DISTRIBUTOR_APPROVAL") return { label: "Aprovar distribuidor", tone: "warning" };
  return null;
};

type OrderSortKey = "code" | "orderedAt" | "customer" | "totalAmount";

// Recebimento em aberto do pedido (não pago e não cancelado), com a cor do vencimento.
const openPayment = (order: Order, now = new Date()): OrderPaymentDue | null =>
  order.status === "CANCELLED" || order.payment?.status === "PAID" ? null : orderPaymentDue(order.payment?.dueDate, now);

// Quanto falta receber: o saldo do título (pagamento parcial) ou o total do pedido.
const amountDue = (order: Order) =>
  order.payment?.openCents != null ? order.payment.openCents / 100 : Number(order.totalAmount);
const partialPaid = (order: Order) =>
  order.payment?.openCents != null && order.payment.openCents > 0 && order.payment.openCents < order.payment.amountCents
    ? (order.payment.amountCents - order.payment.openCents) / 100
    : 0;

// Visões da lista: as abas e os 4 cartões do topo filtram por uma delas.
type OrderView = "OPEN" | "ACTION" | "DELIVERED" | "ALL" | "DUE7" | "OVERDUE";
const orderViews: Record<OrderView, (order: Order) => boolean> = {
  OPEN: (order) => !["DELIVERED", "CANCELLED"].includes(order.status),
  ACTION: (order) => Boolean(orderException(order)) || openPayment(order)?.tone === "overdue",
  DELIVERED: (order) => order.status === "DELIVERED",
  ALL: () => true,
  DUE7: (order) => ["today", "soon"].includes(openPayment(order)?.tone ?? ""),
  OVERDUE: (order) => openPayment(order)?.tone === "overdue",
};
const orderTabs: Array<{ key: OrderView; label: string }> = [
  { key: "OPEN", label: "Em andamento" },
  { key: "ACTION", label: "Precisam de ação" },
  { key: "DELIVERED", label: "Entregues" },
  { key: "ALL", label: "Todos" },
];

// Data curta: "hoje", "ontem" ou dd/mm (com o ano só se for outro ano).
const shortOrderDate = (value: string, now = new Date()) => {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  const day = (d: Date) => Date.UTC(d.getFullYear(), d.getMonth(), d.getDate());
  const diff = Math.round((day(now) - day(date)) / 86_400_000);
  if (diff === 0) return "hoje";
  if (diff === 1) return "ontem";
  return date.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit", ...(date.getFullYear() === now.getFullYear() ? {} : { year: "numeric" }) });
};

// Dia do vencimento (AAAA-MM-DD). É gravado como data (meia-noite UTC), então lê em UTC.
const dueDay = (value?: string | null) => {
  const date = value ? new Date(value) : null;
  return date && !Number.isNaN(date.getTime()) ? date.toISOString().slice(0, 10) : null;
};

/** Botão verde do lembrete: abre a janela com o 1º e o 2º lembrete prontos (sugere o 2º após 7 dias). */
function RemindButton({ order, days }: { order: Order; days: number }) {
  const open = useWhatsApp();
  const phone = order.customer?.phone ?? null;
  const ok = Boolean(whatsNumber(phone));
  const second = days >= 7;
  return (
    <button
      type="button"
      disabled={!ok}
      title={ok ? `Lembrar ${order.customer.name} pelo WhatsApp` : "Cliente sem celular cadastrado"}
      aria-label={`Lembrar ${order.customer.name} pelo WhatsApp`}
      onClick={(event) => {
        event.stopPropagation();
        open({
          customerId: order.customer.id,
          customerName: order.customer.name,
          phone,
          kinds: second ? ["DUE_OVERDUE_2", "DUE_OVERDUE"] : ["DUE_OVERDUE", "DUE_OVERDUE_2"],
          orderNumber: order.orderNumber ?? order.code,
          amount: amountDue(order),
          date: dueDay(order.payment?.dueDate),
        });
      }}
      className="inline-flex items-center gap-1 whitespace-nowrap rounded-full bg-[#25d366] px-2.5 py-0.5 text-[12px] font-bold text-white hover:bg-[#1ebe5a] disabled:bg-stone-100 disabled:text-stone-400"
    >
      <WhatsIcon size={12} /> Lembrar
    </button>
  );
}

function PaymentCell({ order }: { order: Order }) {
  const paidAt = formatPaymentDate(order.payment?.paidAt);
  if (order.payment?.status === "PAID" && paidAt) {
    return <span className="inline-flex items-center gap-1 whitespace-nowrap text-[#1f6b4f]"><Check size={13} strokeWidth={3} /> Pago {paidAt}</span>;
  }
  const due = openPayment(order);
  if (!due) return <span className="text-stone-400">—</span>;
  const paidPart = partialPaid(order);
  const partial = paidPart > 0 ? <span className="mt-0.5 block whitespace-nowrap text-xs text-stone-500">pago {money.format(paidPart)} · falta <b className="text-stone-800">{money.format(amountDue(order))}</b></span> : null;
  if (due.tone === "overdue") {
    return <span><span className="inline-flex flex-wrap items-center gap-1.5"><span title="Conta a receber vencida" className="inline-flex items-center gap-1 whitespace-nowrap rounded-full bg-red-50 px-2 py-0.5 font-bold text-red-700"><AlertTriangle size={12} /> {due.label}</span><RemindButton order={order} days={-due.days} /></span>{partial}</span>;
  }
  if (partial) return <span><span title="Conta a receber em aberto" className="inline-flex items-center gap-1 whitespace-nowrap rounded-full bg-amber-50 px-2 py-0.5 font-semibold text-amber-800"><Clock3 size={12} /> {due.label}</span>{partial}</span>;
  if (due.tone === "later") return <span title="Conta a receber em aberto" className="whitespace-nowrap text-stone-500">{due.label}</span>;
  return <span title="Conta a receber em aberto" className="inline-flex items-center gap-1 whitespace-nowrap rounded-full bg-amber-50 px-2 py-0.5 font-semibold text-amber-800"><Clock3 size={12} /> {due.label}</span>;
}

// Faixa à esquerda da linha: vermelho = vencido ou problema; amarelo = atenção.
const rowMarker = (order: Order) => {
  const exception = orderException(order);
  if (openPayment(order)?.tone === "overdue" || exception?.tone === "danger") return "inset 4px 0 0 #dc2626";
  if (exception) return "inset 4px 0 0 #d97706";
  return undefined;
};

function OrderKpi({ icon, label, value, note, tone, active, onClick }: { icon: ReactNode; label: string; value: string; note: string; tone?: "red" | "amber"; active: boolean; onClick: () => void }) {
  return (
    <button type="button" aria-pressed={active} onClick={onClick} className={`${card} min-w-0 p-4 text-left transition hover:border-stone-300 hover:shadow-sm ${active ? "ring-2 ring-stone-900" : ""}`}>
      <span className={`${cardLabel} flex items-center gap-1.5`}>{icon}{label}</span>
      <span className={`mt-1 block truncate text-[22px] font-extrabold leading-tight tracking-tight tabular-nums sm:text-[27px] ${tone === "red" ? "text-red-700" : ""}`}>{value}</span>
      <span className={`mt-0.5 block text-[12.5px] ${tone === "red" ? "text-red-700" : tone === "amber" ? "text-amber-700" : "text-stone-500"}`}>{note}</span>
    </button>
  );
}

const overdueTerminalStatuses = new Set(["SHIPPED", "DELIVERED", "CANCELLED"]);

const hasOpenDeliveryException = (order: Order) =>
  order.shipment?.status === "EXCEPTION" &&
  !overdueTerminalStatuses.has(order.status);

const isOverdueOrder = (order: Order, now = Date.now()) => {
  if (
    !order.expectedDeliveryDate ||
    overdueTerminalStatuses.has(order.status)
  ) {
    return false;
  }
  // Dia do calendário: só atrasa depois que o dia da entrega termina (Brasília).
  return deliveryDaysLate(order.expectedDeliveryDate, now) > 0;
};

const overdueDays = (order: Order, now = Date.now()) => {
  if (!order.expectedDeliveryDate) return 0;
  return Math.max(1, deliveryDaysLate(order.expectedDeliveryDate, now));
};

const displayStatus = (order: Order) => {
  if (order.signaOperationalStage && order.signaOperationalStage !== "READY_INVOICE" && !["INVOICED","SHIPPED","DELIVERED","CANCELLED"].includes(order.status)) return signaDisplayStatus(order);
  if (
    order.status === "DRAFT" &&
    order.createdByStorefrontPartner?.portalAccessLevel === "DISTRIBUTOR"
  ) {
    return "DISTRIBUTOR_APPROVAL";
  }
  if (
    (order.shipment?.reexpeditionId || order.status === "DELIVERED") &&
    ["PENDING", "PURCHASED", "LABEL_READY"].includes(
      order.shipment?.status ?? "",
    )
  ) {
    return "REEXPEDITION_READY";
  }
  if (
    order.paymentType !== "TERM" &&
    ["CREATING", "AWAITING_PAYMENT", "PROCESSING", "ERROR"].includes(
      order.payment?.status ?? "",
    )
  ) {
    return "AWAITING_PAYMENT";
  }
  if (
    ["READY_TO_SHIP", "INVOICED"].includes(order.status) &&
    ["PENDING", "READY", "SENT"].includes(order.fiscalStatus ?? "")
  ) {
    return "INVOICE_REQUESTED";
  }
  if (
    ["READY_TO_SHIP", "INVOICED"].includes(order.status) &&
    (order.fiscalStatus === "REJECTED" ||
      (order.fiscalStatus === "ERROR" && Boolean(order.fiscalExternalId)))
  ) {
    return "INVOICE_ERROR";
  }
  // A NF-e já saiu, mas o pedido só muda de etapa na expedição.
  if (order.status === "READY_TO_SHIP" && order.fiscalStatus === "AUTHORIZED") {
    return "INVOICE_AUTHORIZED";
  }
  return order.status;
};

export default function OrdersPage() {
  const [orders, setOrders] = useState<Order[]>([]);
  const [directShipments, setDirectShipments] = useState<Map<string, DirectShipmentSummary>>(new Map());
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [variants, setVariants] = useState<StockOption[]>([]);
  const [brokers, setBrokers] = useState<Broker[]>([]);
  // Cliente já escolhido ao abrir "Novo pedido" pela carteira do vendedor (?cliente=).
  const [newOrderCustomerId, setNewOrderCustomerId] = useState("");
  const [newOrderReference, setNewOrderReference] = useState("");
  const [creating, setCreating] = useState<"COMMERCIAL" | "SAMPLE" | null>(
    null,
  );
  const [editing, setEditing] = useState<Order | null>(null);
  const [userRole, setUserRole] = useState("");
  const [canEditOrders, setCanEditOrders] = useState(false);
  const [canOperateOrders, setCanOperateOrders] = useState(false);
  const [canCompleteDelivery, setCanCompleteDelivery] = useState(false);
  const [canPrepareReexpedition, setCanPrepareReexpedition] = useState(false);
  const [selected, setSelected] = useState<Order | null>(null);
  const openOrderId = useRef<string | null>(null);
  const [stage, setStage] = useState<OrderView>("OPEN");
  const [onlySamples, setOnlySamples] = useState(false);
  // Central "Emitir NF-e": show orders ready for NF-e and open the order when only one waits.
  const [onlyReadyToInvoice, setOnlyReadyToInvoice] = useState(false);
  const openReadyToInvoice = useRef(false);
  const [search, setSearch] = useState("");
  const [sort, setSort] = useState<{ key: OrderSortKey; dir: "asc" | "desc" }>({ key: "orderedAt", dir: "desc" });
  const [busy, setBusy] = useState("");
  const [message, setMessage] = useState("");

  const refreshOptions = async () => {
    const [response, partnersResponse] = await Promise.all([
      fetch(`${salesOrdersApi()}/options`, {
        credentials: "include",
        cache: "no-store",
      }),
      fetch(`${getApiBaseUrl()}/storefront/partners`, {
        credentials: "include",
        cache: "no-store",
      }),
    ]);
    if (!response.ok) return;
    const options = await response.json();
    const partnerBrokers: Broker[] = partnersResponse.ok
      ? ((await partnersResponse.json()) as BusinessPartnerBroker[])
          .filter(
            (partner) =>
              partner.active &&
              partner.isSalesBroker &&
              partner.brokerActive &&
              partner.brokerId,
          )
          .map((partner) => ({
            id: partner.brokerId!,
            name: partner.name,
            tradeName: partner.tradeName,
          }))
      : [];
    setCustomers(options.customers);
    setVariants(options.variants);
    setBrokers(
      partnerBrokers.length ? partnerBrokers : (options.brokers ?? []),
    );
  };

  const refresh = async () => {
    const API = salesOrdersApi();
    const [ordersResponse] = await Promise.all([
      fetch(API, { credentials: "include", cache: "no-store" }),
      refreshOptions(),
    ]);

    if (ordersResponse.ok) setOrders(await ordersResponse.json());
    void loadDirectShipments();
  };

  const loadDirectShipments = async () => {
    try {
      const response = await fetch("/api/direct-shipments", { credentials: "include", cache: "no-store" });
      if (!response.ok) return;
      const rows = (await response.json()) as DirectShipmentSummary[];
      setDirectShipments(new Map(rows.map((row) => [row.salesOrderId, row])));
    } catch {
      /* o selo é complementar; a lista funciona sem ele */
    }
  };

  const openNewOrder = (type: "COMMERCIAL" | "SAMPLE") => {
    setCreating(type);
    void refreshOptions();
  };

  const closeNewOrder = () => {
    setCreating(null);
    setNewOrderCustomerId("");
    setNewOrderReference("");
    const url = new URL(window.location.href);
    if (!url.searchParams.has("novo")) return;
    url.searchParams.delete("novo");
    url.searchParams.delete("cliente");
    url.searchParams.delete("referencia");
    window.history.replaceState(
      {},
      "",
      `${url.pathname}${url.search}${url.hash}`,
    );
  };

  useEffect(() => {
    void refresh();
    const searchParams = new URLSearchParams(window.location.search);
    if (searchParams.get("novo") === "1") {
      setNewOrderCustomerId(searchParams.get("cliente") ?? "");
      // Vindo de um contrato de exportação: o código do contrato vira a referência do pedido.
      setNewOrderReference(searchParams.get("referencia") ?? "");
      setCreating("COMMERCIAL");
    }
    if (searchParams.get("filtro") === "atrasados") {
      setStage("ACTION");
    }
    if (searchParams.get("filtro") === "emitir-nf") {
      setStage("ALL");
      setOnlyReadyToInvoice(true);
      openReadyToInvoice.current = true;
    }
    // Vindo da Central: /pedidos?pedido=<id> abre o pedido direto.
    openOrderId.current = searchParams.get("pedido");
    void fetch(`${getApiBaseUrl()}/auth/me`, {
      credentials: "include",
      cache: "no-store",
    })
      .then(async (response) => (response.ok ? response.json() : null))
      .then((payload) => {
        setUserRole(String(payload?.user?.role ?? ""));
        setCanEditOrders(
          ["ADMIN", "EXECUTIVE", "SALES"].includes(payload?.user?.role),
        );
        setCanOperateOrders(
          ["ADMIN", "EXECUTIVE", "INDUSTRIAL", "FINANCE"].includes(
            payload?.user?.role,
          ),
        );
        setCanCompleteDelivery(
          ["ADMIN", "EXECUTIVE", "INDUSTRIAL", "FINANCE", "SALES"].includes(
            payload?.user?.role,
          ),
        );
        setCanPrepareReexpedition(
          ["ADMIN", "EXECUTIVE"].includes(payload?.user?.role),
        );
      })
      .catch(() => {
        setUserRole("");
        setCanEditOrders(false);
        setCanOperateOrders(false);
        setCanCompleteDelivery(false);
        setCanPrepareReexpedition(false);
      });
    const timer = window.setInterval(() => {
      void fetch(salesOrdersApi(), {
        credentials: "include",
        cache: "no-store",
      })
        .then(async (response) => {
          if (response.ok) setOrders(await response.json());
        })
        .catch(() => undefined);
    }, 60000);
    return () => window.clearInterval(timer);
  }, []);

  const visible = useMemo(() => {
    const term = search.trim().toLocaleLowerCase("pt-BR");
    const inView = orderViews[stage];
    const list = orders.filter((item) => {
      if (!inView(item)) return false;
      if (onlyReadyToInvoice && item.status !== "READY_TO_SHIP") return false;
      if (onlySamples && item.orderType !== "SAMPLE") return false;
      if (!term) return true;
      return [item.orderNumber ?? item.code, item.customer.name, statusLabel[displayStatus(item)] ?? ""]
        .join(" ")
        .toLocaleLowerCase("pt-BR")
        .includes(term);
    });
    const value = (item: Order) =>
      sort.key === "totalAmount"
        ? Number(item.totalAmount)
        : sort.key === "customer"
          ? item.customer.name
          : sort.key === "code"
            ? (item.orderNumber ?? item.code)
            : item.orderedAt;
    return [...list].sort((left, right) => {
      const x = value(left);
      const y = value(right);
      const result =
        typeof x === "number" && typeof y === "number"
          ? x - y
          : String(x).localeCompare(String(y), "pt-BR");
      return sort.dir === "asc" ? result : -result;
    });
  }, [orders, stage, onlyReadyToInvoice, onlySamples, search, sort]);

  useEffect(() => {
    if (!openOrderId.current || !orders.length) return;
    const found = orders.find((item) => item.id === openOrderId.current);
    openOrderId.current = null;
    if (found) setSelected(found);
  }, [orders]);

  useEffect(() => {
    if (!openReadyToInvoice.current || !orders.length) return;
    openReadyToInvoice.current = false;
    const ready = orders.filter((item) => item.status === "READY_TO_SHIP");
    if (ready.length !== 1) return;
    setSelected(ready[0]!);
    // Bring the "Solicitar faturamento" action into view once the panel has loaded.
    for (const delay of [400, 1200]) {
      window.setTimeout(() => {
        document.getElementById("proxima-acao")?.scrollIntoView({ behavior: "smooth", block: "center" });
      }, delay);
    }
  }, [orders]);
  const sortBy = (key: OrderSortKey) =>
    setSort((current) =>
      current.key === key
        ? { key, dir: current.dir === "asc" ? "desc" : "asc" }
        : { key, dir: key === "orderedAt" || key === "totalAmount" ? "desc" : "asc" },
    );
  const sum = (list: Order[]) => list.reduce((total, item) => total + Number(item.totalAmount), 0);
  const sumDue = (list: Order[]) => list.reduce((total, item) => total + amountDue(item), 0);
  const inProgress = orders.filter(orderViews.OPEN);
  const needAction = orders.filter(orderViews.ACTION);
  const dueSoon = orders.filter(orderViews.DUE7);
  const overdue = orders.filter(orderViews.OVERDUE);
  const noDeliveryRecord = needAction.filter((item) => orderException(item)?.label.startsWith("Entrega não registrada")).length;
  const actionNote = [
    noDeliveryRecord ? `${noDeliveryRecord} entrega${noDeliveryRecord > 1 ? "s" : ""} sem registro` : "",
    overdue.length ? `${overdue.length} vencido${overdue.length > 1 ? "s" : ""}` : "",
    needAction.length - noDeliveryRecord - overdue.length > 0 ? `${needAction.length - noDeliveryRecord - overdue.length} outro${needAction.length - noDeliveryRecord - overdue.length > 1 ? "s" : ""}` : "",
  ].filter(Boolean).join(" · ") || "nada pendente";
  const pick = (view: OrderView) => setStage((current) => (current === view && view !== "OPEN" ? "OPEN" : view));
  const deliveryIssues = orders.filter(hasOpenDeliveryException);
  const firstDeliveryIssue = deliveryIssues[0];
  const action = async (order: Order, endpoint: string) => {
    setBusy(order.id + endpoint);
    setMessage("");
    const response = await fetch(
      `${salesOrdersApi()}/${order.id}/${endpoint}`,
      {
        method: "POST",
        credentials: "include",
        headers: { "content-type": "application/json" },
        body: "{}",
      },
    );
    const result = await response.json().catch(() => ({}));
    setMessage(
      response.ok
        ? `${order.orderNumber ?? order.code} atualizado com sucesso.`
        : (result.message ?? "Não foi possível atualizar o pedido."),
    );
    setBusy("");
    await refresh();
  };

  const refreshSelected = async (id: string) => {
    await refresh();
    const response = await fetch(`${salesOrdersApi()}/${id}`, {
      credentials: "include",
      cache: "no-store",
    });
    if (response.ok) setSelected(await response.json());
  };

  return (
    <div className="mx-auto max-w-[1600px] pb-24">
      <AnalyticsHero eyebrow="Vendas" title="Pedidos" question="Algum pedido precisa de mim?" photo="/brand/story/parana-solo-basalto.webp" position="center 55%">
        <button
          data-bbos-write-action
          onClick={() => openNewOrder("SAMPLE")}
          className="inline-flex min-h-10 items-center gap-1.5 rounded-[12px] bg-white/15 px-3 text-[13px] font-bold text-white backdrop-blur hover:bg-white/25"
        >
          <PackagePlus size={15} /> Amostra
        </button>
        <button
          data-bbos-write-action
          onClick={() => openNewOrder("COMMERCIAL")}
          className="inline-flex min-h-10 items-center gap-1.5 rounded-[12px] bg-white px-3.5 text-[13px] font-extrabold text-stone-900 hover:bg-stone-100"
        >
          <Plus size={15} /> Novo pedido
        </button>
      </AnalyticsHero>

      {message && (
        <div role="status" className="mt-4 rounded-lg border border-forest-100 bg-forest-50 px-3 py-2 text-xs font-semibold text-forest-800">
          {message}
        </div>
      )}

      {firstDeliveryIssue && (
        <button
          type="button"
          onClick={() => setSelected(firstDeliveryIssue)}
          className="mt-4 flex w-full items-center gap-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2.5 text-left text-xs text-red-900"
        >
          <ShieldAlert size={16} className="shrink-0 text-red-600" />
          <span className="min-w-0 flex-1">
            <strong>
              {deliveryIssues.length === 1
                ? "1 entrega exige ação"
                : `${deliveryIssues.length} entregas exigem ação`}
            </strong>{" "}
            · {firstDeliveryIssue.orderNumber ?? firstDeliveryIssue.code} ·{" "}
            {firstDeliveryIssue.customer.name}:{" "}
            {firstDeliveryIssue.shipment?.latestEventTitle ??
              "problema informado pela transportadora"}
          </span>
          <ChevronRight size={14} />
        </button>
      )}

      <div className="mt-4 grid grid-cols-2 gap-3 xl:grid-cols-4">
        <OrderKpi icon={<Truck size={13} />} label="Em andamento" value={String(inProgress.length)} note={`${money.format(sum(inProgress))} a entregar`} active={stage === "OPEN"} onClick={() => pick("OPEN")} />
        <OrderKpi icon={<AlertTriangle size={13} />} label="Precisam de ação" value={String(needAction.length)} note={actionNote} tone={needAction.length ? "amber" : undefined} active={stage === "ACTION"} onClick={() => pick("ACTION")} />
        <OrderKpi icon={<Clock3 size={13} />} label="A receber em 7 dias" value={money.format(sumDue(dueSoon))} note={`${dueSoon.length} pedido${dueSoon.length === 1 ? "" : "s"}`} active={stage === "DUE7"} onClick={() => pick("DUE7")} />
        <OrderKpi icon={<Wallet size={13} />} label="Vencidos" value={money.format(sumDue(overdue))} note={overdue.length ? `${overdue.length} pedido${overdue.length === 1 ? "" : "s"} · cobrar` : "nenhum"} tone={overdue.length ? "red" : undefined} active={stage === "OVERDUE"} onClick={() => pick("OVERDUE")} />
      </div>

      <section className={`${card} mt-4 overflow-hidden`} aria-label="Lista de pedidos">
        <div className="flex flex-wrap items-center gap-2 border-b border-stone-100 p-3">
          <div role="group" aria-label="Visão da lista" className="flex gap-1 overflow-x-auto">
            {orderTabs.map((item) => {
              const active = stage === item.key;
              return (
                <button
                  key={item.key}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setStage(item.key)}
                  className={`inline-flex min-h-10 shrink-0 items-center gap-1.5 rounded-[12px] px-3 text-[13.5px] font-bold ${active ? "bg-stone-900 text-white" : "text-stone-600 hover:bg-stone-50"}`}
                >
                  {item.label}
                  <span className={`rounded-full px-1.5 text-[11.5px] tabular-nums ${active ? "bg-white/20" : "bg-stone-100 text-stone-500"}`}>{orders.filter(orderViews[item.key]).length}</span>
                </button>
              );
            })}
            {(stage === "DUE7" || stage === "OVERDUE") && (
              <button type="button" aria-pressed="true" onClick={() => setStage("OPEN")} className={`inline-flex min-h-10 shrink-0 items-center gap-1.5 rounded-[12px] px-3 text-[13.5px] font-bold ${stage === "OVERDUE" ? "bg-red-700 text-white" : "bg-amber-600 text-white"}`}>
                {stage === "OVERDUE" ? "Vencidos" : "A receber em 7 dias"} ✕
              </button>
            )}
          </div>
          <div className="ml-auto flex w-full flex-wrap items-center gap-2 sm:w-auto">
            {onlyReadyToInvoice && (
              <button
                type="button"
                aria-pressed="true"
                onClick={() => setOnlyReadyToInvoice(false)}
                className="min-h-9 rounded-lg border border-forest-200 bg-forest-50 px-3 text-xs font-semibold text-forest-900"
              >
                Prontos para NF-e ✕
              </button>
            )}
            <button
              type="button"
              aria-pressed={onlySamples}
              onClick={() => setOnlySamples((value) => !value)}
              className={`min-h-10 rounded-[12px] border px-3 text-[13px] font-semibold ${onlySamples ? "border-forest-200 bg-forest-50 text-forest-900" : "border-stone-200 text-stone-600"}`}
            >
              Amostras
            </button>
            <label className="flex min-h-10 flex-1 items-center gap-2 rounded-[12px] border border-stone-200 px-3 sm:w-64 sm:flex-none">
              <Search size={14} className="text-stone-400" aria-hidden />
              <span className="sr-only">Buscar pedido ou cliente</span>
              <input
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Buscar pedido ou cliente"
                className="w-full bg-transparent text-[13px] outline-none"
              />
            </label>
          </div>
        </div>

        <ul className="divide-y divide-stone-100 md:hidden">
          {visible.map((order) => {
            const exception = orderException(order);
            return (
              <li key={order.id}>
                <button type="button" onClick={() => setSelected(order)} style={{ boxShadow: rowMarker(order) }} className="grid w-full grid-cols-[1fr_auto] gap-x-3 gap-y-1 px-4 py-3 text-left">
                  <span className="font-bold text-[#1f5f8b]">{order.orderNumber ?? order.code}</span>
                  <span className="font-bold tabular-nums">{money.format(Number(order.totalAmount))}</span>
                  <span className="truncate text-[13px] text-stone-600">{order.customer.name} · {shortOrderDate(order.orderedAt)}</span>
                  <span className="text-right"><Status status={displayStatus(order)} /></span>
                  {exception && <span className={`col-span-2 flex items-center gap-1 text-[12px] font-semibold ${exception.tone === "danger" ? "text-red-700" : "text-amber-800"}`}><AlertTriangle size={12} />{exception.label}</span>}
                  <span className="col-span-2 text-[12.5px]"><PaymentCell order={order} /></span>
                </button>
              </li>
            );
          })}
        </ul>

        <div className="hidden max-h-[calc(100vh-17rem)] overflow-auto md:block">
          <table className="w-full min-w-[860px] text-left text-sm">
            <thead className="sticky top-0 z-10 bg-stone-50 text-[11px] font-extrabold uppercase tracking-[.06em] text-stone-500 shadow-[0_1px_0_#ece9e4]">
              <tr>
                {([["Pedido", "code"], ["Cliente", "customer"], ["Data", "orderedAt"], ["Valor", "totalAmount"]] as Array<[string, OrderSortKey]>).map(([label, key]) => (
                  <th key={key} scope="col" aria-sort={sort.key === key ? (sort.dir === "asc" ? "ascending" : "descending") : "none"} className={`py-2.5 ${key === "code" ? "pl-5 pr-3" : "px-3"} ${key === "totalAmount" ? "text-right" : ""}`}>
                    <button type="button" onClick={() => sortBy(key)} className="inline-flex items-center gap-1 uppercase tracking-[.06em] hover:text-stone-900">
                      {label}
                      <span aria-hidden className="text-[9px]">{sort.key === key ? (sort.dir === "asc" ? "▲" : "▼") : "↕"}</span>
                    </button>
                  </th>
                ))}
                <th scope="col" className="px-3 py-2.5 pl-6">Situação</th>
                <th scope="col" className="px-3 py-2.5">Pagamento</th>
                <th scope="col" className="px-3 py-2.5"><span className="sr-only">Ações</span></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-100">
              {visible.map((order) => {
                const compactShipmentException = hasOpenDeliveryException(order);
                const exception = orderException(order);
                const showException = exception && exception.label !== (statusLabel[displayStatus(order)] ?? "");
                return (
                  <tr
                    key={order.id}
                    onClick={() => setSelected(order)}
                    className={`cursor-pointer hover:bg-stone-50 ${compactShipmentException ? "bg-red-50/40" : ""}`}
                  >
                    <td className="whitespace-nowrap py-3 pl-5 pr-3" style={{ boxShadow: rowMarker(order) }}>
                      <button
                        type="button"
                        onClick={(event) => {
                          event.stopPropagation();
                          setSelected(order);
                        }}
                        className="font-bold text-[#1f5f8b] hover:underline hover:underline-offset-4"
                      >
                        {order.orderNumber ?? order.code}
                      </button>
                      {order.orderType === "SAMPLE" && <span className="ml-1.5 rounded bg-amber-50 px-1.5 py-0.5 text-[9px] font-bold uppercase text-amber-900">Amostra</span>}
                      {order.createdByStorefrontPartner?.portalAccessLevel === "DISTRIBUTOR" && <span className="ml-1.5 rounded bg-violet-50 px-1.5 py-0.5 text-[9px] font-bold uppercase text-violet-800">Encomenda</span>}
                      {directShipments.get(order.id) && (() => {
                        const direct = directShipments.get(order.id)!;
                        const state = directShipmentStatus(direct);
                        return <span title={`Envio direto ${direct.partnerName} para ${direct.city}/${direct.state} · ${state.label}`} className={`ml-1.5 rounded px-1.5 py-0.5 text-[9px] font-bold uppercase ${state.tone === "done" ? "bg-emerald-50 text-emerald-800" : state.tone === "ready" ? "bg-sky-50 text-sky-800" : "bg-amber-50 text-amber-900"}`}>Envio direto · {direct.state}</span>;
                      })()}
                    </td>
                    <td className="max-w-[16rem] px-3 py-3" title={order.customer.name}>
                      <span className="block truncate font-semibold text-stone-900">{order.customer.name}</span>
                      {order.salesChannel?.name && <span className="block truncate text-[12px] text-stone-500">{order.salesChannel.name}</span>}
                    </td>
                    <td className="whitespace-nowrap px-3 py-3 tabular-nums text-stone-600" title={new Date(order.orderedAt).toLocaleDateString("pt-BR")}>{shortOrderDate(order.orderedAt)}</td>
                    <td className="whitespace-nowrap px-3 py-3 text-right font-bold tabular-nums">{money.format(Number(order.totalAmount))}</td>
                    <td className="whitespace-nowrap px-3 py-3 pl-6">
                      <Status status={displayStatus(order)} />
                      <InvoiceEmailLine order={order} />
                      {order.shipment && !showException && (
                        <span className="mt-0.5 block text-[11px] text-stone-500">
                          {shipmentStatusLabel[order.shipment.status] ?? "Frete em acompanhamento"}
                        </span>
                      )}
                      {showException && (
                        <button
                          type="button"
                          title="Abrir e resolver"
                          aria-label={`Abrir e resolver ${order.orderNumber ?? order.code}: ${exception.label}`}
                          onClick={(event) => {
                            event.stopPropagation();
                            setSelected(order);
                          }}
                          className={`mt-1 flex items-center gap-1 text-[12px] font-semibold hover:underline ${exception.tone === "danger" ? "text-red-700" : "text-amber-800"}`}
                        >
                          {exception.tone === "danger" ? <ShieldAlert size={12} /> : <AlertTriangle size={12} />}
                          {exception.label}
                        </button>
                      )}
                    </td>
                    <td className="px-3 py-3 text-[13px]">
                      <PaymentCell order={order} />
                    </td>
                    <td className="px-3 py-3 pr-4" onClick={(event) => event.stopPropagation()}>
                      <span className="flex items-center justify-end gap-1.5 whitespace-nowrap">
                        {order.status === "DRAFT" && canEditOrders && (
                          <button type="button" onClick={() => setEditing(order)} aria-label={`Editar ${order.orderNumber ?? order.code}`} className="rounded-md p-1.5 text-stone-500 hover:bg-stone-100 hover:text-stone-900">
                            <Pencil size={14} />
                          </button>
                        )}
                        {canOperateOrders && ["DRAFT", "CONFIRMED", "RESERVED", "PICKING"].includes(order.status) && (
                          <button
                            type="button"
                            disabled={!!busy}
                            onClick={() => void action(order, "cancel")}
                            className="rounded-md px-2 py-1 text-[11px] text-stone-500 hover:bg-red-50 hover:text-red-700"
                          >
                            Cancelar
                          </button>
                        )}
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        {!visible.length && (
          <div className="py-12 text-center">
            <PackageCheck className="mx-auto text-stone-300" />
            <p className="mt-2 text-sm font-semibold">Nenhum pedido com esses filtros</p>
            <button
              type="button"
              onClick={() => {
                setStage("ALL");
                setOnlySamples(false);
                setOnlyReadyToInvoice(false);
                setSearch("");
              }}
              className="mt-2 text-xs font-semibold underline"
            >
              Ver todos
            </button>
          </div>
        )}
        <div className="flex flex-wrap justify-between gap-x-4 gap-y-1 border-t border-stone-100 bg-stone-50/70 px-5 py-2.5 text-[13px] text-stone-600">
          <span><b>{visible.length} {visible.length === 1 ? "pedido" : "pedidos"}</b> nesta visão</span>
          <span>
            Total <b className="tabular-nums text-stone-900">{money.format(sum(visible))}</b> · a receber{" "}
            <b className="tabular-nums text-stone-900">{money.format(sumDue(visible.filter((item) => openPayment(item))))}</b>
          </span>
        </div>
      </section>

      {creating && (
        <NewOrder
          orderType={creating}
          actorRole={userRole}
          customers={customers}
          variants={variants}
          brokers={brokers}
          initialCustomerId={newOrderCustomerId}
          initialCustomerReference={newOrderReference}
          onClose={closeNewOrder}
          onCreated={async () => {
            closeNewOrder();
            await refresh();
          }}
        />
      )}

      {editing && (
        <EditDraftOrder
          order={editing}
          customers={customers}
          variants={variants}
          onClose={() => setEditing(null)}
          onSaved={async () => {
            setEditing(null);
            setMessage("Pedido corrigido e registrado na auditoria.");
            await refresh();
          }}
        />
      )}

      {selected && (
        <OrderDrawer
          order={selected}
          onClose={() => setSelected(null)}
          onChanged={() => refreshSelected(selected.id)}
          canEdit={canEditOrders && selected.status === "DRAFT"}
          canOperate={canOperateOrders}
          actorRole={userRole}
          canCompleteDelivery={canCompleteDelivery}
          canPrepareReexpedition={canPrepareReexpedition}
          onEdit={() => {
            setEditing(selected);
            setSelected(null);
          }}
        />
      )}
    </div>
  );
}

function EditDraftOrder({
  order,
  customers,
  variants,
  onClose,
  onSaved,
}: {
  order: Order;
  customers: Customer[];
  variants: StockOption[];
  onClose: () => void;
  onSaved: () => Promise<void>;
}) {
  const isSample = order.orderType === "SAMPLE";
  const [customerId, setCustomerId] = useState(order.customer.id);
  const [paymentType, setPaymentType] = useState<"CASH" | "TERM">(
    order.paymentType === "TERM" ? "TERM" : "CASH",
  );
  const [paymentTerms, setPaymentTerms] = useState(
    order.paymentTermsSnapshot && order.paymentTermsSnapshot !== "À vista"
      ? order.paymentTermsSnapshot
      : "14 dias",
  );
  const [expectedDeliveryDate, setExpectedDeliveryDate] = useState(
    order.expectedDeliveryDate
      ? new Date(order.expectedDeliveryDate).toISOString().slice(0, 10)
      : "",
  );
  const [notes, setNotes] = useState(order.notes ?? "");
  const [reason, setReason] = useState("");
  const [lines, setLines] = useState<DraftOrderLine[]>(() =>
    order.items.map((item) => ({
      id: item.id,
      variantId: item.productVariantId,
      quantity: item.quantity,
    })),
  );
  const [quotes, setQuotes] = useState<Record<string, Quote>>({});
  const [quoteBusy, setQuoteBusy] = useState(false);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previous;
    };
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    const validLines = lines.filter(isCompleteOrderDraftLine);
    if (!customerId || !validLines.length) {
      setQuotes({});
      return () => controller.abort();
    }
    if (isSample) {
      setQuotes(
        Object.fromEntries(
          validLines.map((line) => [
            line.id,
            {
              officialUnitPrice: SAMPLE_FISCAL_PACKAGE_VALUE,
              channelUnitPrice: SAMPLE_FISCAL_PACKAGE_VALUE,
              pricingSource: "CHANNEL" as const,
              currency: "BRL",
              salesChannelName: "Amostra",
              salesChannelType: "SAMPLE",
              totalAmount: line.quantity * SAMPLE_FISCAL_PACKAGE_VALUE,
              discountPolicy: {
                maxRequestPercent: 0,
                maxApprovalPercent: 0,
                minimumPrice: null,
                minimumMarginPercent: null,
                minimumRoiPercent: null,
              },
            },
          ]),
        ),
      );
      return () => controller.abort();
    }
    setQuoteBusy(true);
    void Promise.all(
      validLines.map(async (line) => {
        const params = new URLSearchParams({
          customerId,
          productVariantId: line.variantId,
          quantity: String(line.quantity),
        });
        const response = await fetch(
          `${salesOrdersApi()}/quote?${params.toString()}`,
          {
            credentials: "include",
            cache: "no-store",
            signal: controller.signal,
          },
        );
        if (!response.ok)
          throw new Error("Produto sem preço válido para o cliente.");
        return [line.id, (await response.json()) as Quote] as const;
      }),
    )
      .then((entries) => setQuotes(Object.fromEntries(entries)))
      .catch((cause) => {
        if (cause instanceof DOMException && cause.name === "AbortError")
          return;
        setQuotes({});
        setError(
          cause instanceof Error
            ? cause.message
            : "Não foi possível recalcular os preços.",
        );
      })
      .finally(() => setQuoteBusy(false));
    return () => controller.abort();
  }, [customerId, lines, isSample]);

  const validLines = lines.filter(isCompleteOrderDraftLine);
  const subtotal = validLines.reduce(
    (sum, line) => sum + Number(quotes[line.id]?.totalAmount ?? 0),
    0,
  );
  const canSave =
    Boolean(customerId) &&
    validLines.length === lines.length &&
    validLines.length > 0 &&
    validLines.every((line) => quotes[line.id]) &&
    reason.trim().length >= 5 &&
    !quoteBusy &&
    !saving;

  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!canSave) return;
    setSaving(true);
    setError("");
    try {
      const response = await fetch(`${salesOrdersApi()}/${order.id}/draft`, {
        method: "PATCH",
        credentials: "include",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          customerId,
          paymentType: isSample ? undefined : paymentType,
          paymentTerms:
            !isSample && paymentType === "TERM" ? paymentTerms : undefined,
          expectedDeliveryDate: expectedDeliveryDate || undefined,
          notes,
          reason,
          items: validLines.map((line) => ({
            productVariantId: line.variantId,
            quantity: line.quantity,
          })),
        }),
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok)
        throw new Error(
          payload.message ?? "Não foi possível corrigir o pedido.",
        );
      await onSaved();
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "Não foi possível corrigir o pedido.",
      );
    } finally {
      setSaving(false);
    }
  };

  return createPortal(
    <div data-bbos-theme className="fixed inset-0 z-[70] flex justify-end bg-black/25">
      <button
        className="absolute inset-0"
        aria-label="Fechar"
        onClick={onClose}
      />
      <aside className="relative flex h-dvh w-full max-w-3xl flex-col overflow-hidden border-l bg-white shadow-2xl">
        <header className="flex items-start justify-between border-b px-5 py-4">
          <div>
            <p className="text-[10px] font-bold uppercase tracking-wider text-forest-700">
              Correção controlada
            </p>
            <h2 className="mt-1 text-xl font-bold">
              Editar {order.orderNumber ?? order.code}
            </h2>
            <p className="mt-1 text-xs text-stone-500">
              Permitido somente no rascunho. Preços serão recalculados e a
              alteração ficará auditada.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-2 hover:bg-stone-100"
          >
            <X size={18} />
          </button>
        </header>
        <form onSubmit={save} className="flex min-h-0 flex-1 flex-col">
          <div className="min-h-0 flex-1 space-y-5 overflow-y-auto p-5">
            <Field label="Cliente">
              <select
                value={customerId}
                onChange={(event) => setCustomerId(event.target.value)}
              >
                {customers.map((customer) => (
                  <option
                    key={customer.id}
                    value={customer.id}
                    disabled={customer.fiscalReadiness?.ready === false}
                  >
                    {customer.name}
                  </option>
                ))}
              </select>
            </Field>

            {!isSample && (
              <section className="rounded-2xl border p-4">
                <p className="text-xs font-bold">Pagamento</p>
                <div className="mt-3 grid grid-cols-2 gap-2">
                  {(["CASH", "TERM"] as const).map((value) => (
                    <button
                      key={value}
                      type="button"
                      onClick={() => setPaymentType(value)}
                      className={`rounded-xl border px-4 py-3 text-sm font-semibold ${paymentType === value ? "border-forest-300 bg-forest-50 text-forest-900" : "text-stone-600"}`}
                    >
                      {value === "CASH" ? "À vista" : "A prazo"}
                    </button>
                  ))}
                </div>
                {paymentType === "TERM" && (
                  <Field label="Condição de pagamento">
                    <select
                      value={paymentTerms}
                      onChange={(event) => setPaymentTerms(event.target.value)}
                    >
                      {paymentOptions.map((option) => (
                        <option key={option}>{option}</option>
                      ))}
                    </select>
                  </Field>
                )}
              </section>
            )}

            <section className="rounded-2xl border p-4">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-xs font-bold">Produtos e quantidades</p>
                  <p className="mt-1 text-[10px] text-stone-500">
                    O BBOS usa novamente a tabela vigente do cliente.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    setLines((current) => [...current, newDraftLine()])
                  }
                  className="inline-flex items-center gap-1 rounded-lg bg-forest-900 px-3 py-2 text-[10px] font-bold text-white"
                >
                  <Plus size={12} /> Produto
                </button>
              </div>
              <div className="mt-3 space-y-2">
                {lines.map((line) => (
                  <div
                    key={line.id}
                    className="grid gap-2 rounded-xl bg-stone-50 p-3 sm:grid-cols-[1fr_90px_110px_36px] sm:items-end"
                  >
                    <Field label="Linha · produto">
                      <LineProductPicker
                        variants={variants}
                        lineCode={line.lineCode}
                        variantId={line.variantId}
                        takenIds={lines.filter((item) => item.id !== line.id).map((item) => item.variantId)}
                        onChange={(next) =>
                          setLines((current) =>
                            current.map((item) =>
                              item.id === line.id ? { ...item, ...next } : item,
                            ),
                          )
                        }
                      />
                    </Field>
                    <Field label="Quantidade">
                      <input
                        type="number"
                        min="1"
                        step="1"
                        value={line.quantity}
                        onChange={(event) =>
                          setLines((current) =>
                            current.map((item) =>
                              item.id === line.id
                                ? {
                                    ...item,
                                    quantity: Number(event.target.value),
                                  }
                                : item,
                            ),
                          )
                        }
                      />
                    </Field>
                    <div className="pb-2 text-right text-xs font-bold">
                      {quotes[line.id]
                        ? money.format(quotes[line.id]!.totalAmount)
                        : quoteBusy
                          ? "Calculando…"
                          : "—"}
                    </div>
                    <button
                      type="button"
                      disabled={lines.length === 1}
                      onClick={() =>
                        setLines((current) =>
                          current.filter((item) => item.id !== line.id),
                        )
                      }
                      className="grid size-9 place-items-center rounded-lg text-red-600 hover:bg-red-50 disabled:opacity-30"
                      aria-label="Remover produto"
                    >
                      <Trash2 size={15} />
                    </button>
                  </div>
                ))}
              </div>
              <div className="mt-4 flex justify-between border-t pt-3 text-sm">
                <span className="text-stone-500">Subtotal recalculado</span>
                <strong>{money.format(subtotal)}</strong>
              </div>
            </section>

            <Field label="Observações do pedido">
              <textarea
                rows={3}
                value={notes}
                onChange={(event) => setNotes(event.target.value)}
              />
            </Field>
            <Field label="Data de entrega confirmada pela Bispo">
              <input
                type="date"
                value={expectedDeliveryDate}
                onChange={(event) =>
                  setExpectedDeliveryDate(event.target.value)
                }
              />
            </Field>
            <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4">
              <Field label="Motivo da correção (obrigatório)">
                <textarea
                  required
                  minLength={5}
                  rows={2}
                  value={reason}
                  onChange={(event) => setReason(event.target.value)}
                  placeholder="Ex.: quantidade informada incorretamente pelo comercial"
                />
              </Field>
              <p className="mt-2 text-[10px] text-amber-900/75">
                O sistema registra usuário, data, motivo e os dados
                antes/depois. Links de aceite anteriores serão revogados.
              </p>
            </div>
            {error && (
              <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-800">
                {error}
              </div>
            )}
          </div>
          <footer className="flex justify-end gap-2 border-t bg-white p-4">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border px-5 py-3 text-xs font-bold"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={!canSave}
              className="rounded-xl bg-forest-900 px-5 py-3 text-xs font-bold text-white disabled:opacity-40"
            >
              {saving ? "Salvando correção…" : "Salvar correção"}
            </button>
          </footer>
        </form>
      </aside>
    </div>,
    document.body,
  );
}

function NewOrder({
  orderType,
  actorRole,
  customers,
  variants,
  brokers,
  initialCustomerId,
  initialCustomerReference,
  onClose,
  onCreated,
}: {
  orderType: "COMMERCIAL" | "SAMPLE";
  actorRole: string;
  customers: Customer[];
  variants: StockOption[];
  brokers: Broker[];
  initialCustomerId?: string;
  initialCustomerReference?: string;
  onClose: () => void;
  onCreated: () => Promise<void>;
}) {
  const [orderNumber, setOrderNumber] = useState("Gerando…");
  const [orderPurpose, setOrderPurpose] = useState("");
  const [customerId, setCustomerId] = useState("");
  const [paymentType, setPaymentType] = useState<"CASH" | "TERM">("CASH");
  const [paymentTerms, setPaymentTerms] = useState("14 dias");
  const [lines, setLines] = useState<DraftOrderLine[]>(() => [newDraftLine()]);
  const [quotes, setQuotes] = useState<Record<string, Quote>>({});
  const [lineQuoteErrors, setLineQuoteErrors] = useState<
    Record<string, string>
  >({});
  const [quoteBusy, setQuoteBusy] = useState(false);
  const [quoteError, setQuoteError] = useState("");
  const [shippingQuotes, setShippingQuotes] = useState<ShippingQuoteOption[]>(
    [],
  );
  const [shippingQuoteId, setShippingQuoteId] = useState("");
  const [shippingPostalCode, setShippingPostalCode] = useState("");
  const [shippingSummary, setShippingSummary] =
    useState<ShippingSummary | null>(null);
  const [shippingSort, setShippingSort] = useState<"PRICE" | "TIME">("PRICE");
  const [customPackage, setCustomPackage] = useState(false);
  const [packageBoxes, setPackageBoxes] = useState<PackageBox[]>(() => [
    newPackageBox(),
  ]);
  const [shippingBusy, setShippingBusy] = useState(false);
  const [shippingError, setShippingError] = useState("");
  const [freightResponsibility, setFreightResponsibility] = useState<
    "" | "BISPO" | "CUSTOMER" | "CUSTOMER_CARRIER" | "PICKUP"
  >("");
  const [carrierName, setCarrierName] = useState("");
  const [manualFreight, setManualFreight] = useState("");
  const [expectedDeliveryDate, setExpectedDeliveryDate] = useState("");
  const [customerReference, setCustomerReference] = useState(initialCustomerReference ?? "");
  const [notes, setNotes] = useState("");
  const [incoterm, setIncoterm] = useState("");
  const [exportMode, setExportMode] = useState<ExportMode | "">("");
  const [exportOrigin, setExportOrigin] = useState("");
  const [exportDestination, setExportDestination] = useState("");
  const [exportTrackingCode, setExportTrackingCode] = useState("");
  const incotermLocation = incoterm
    ? (incotermNamesOrigin(incoterm) ? exportOrigin : exportDestination).trim()
    : "";
  const exportModeLabel = EXPORT_MODES.find((mode) => mode.value === exportMode)?.label ?? "";
  const [exchangeRateToBrl, setExchangeRateToBrl] = useState("");
  const [exchangeRateDate, setExchangeRateDate] = useState("");
  const [customsDeclaredValue, setCustomsDeclaredValue] = useState("");
  const [brokerId, setBrokerId] = useState("");
  const [brokerCommissionMode, setBrokerCommissionMode] = useState<
    "PERCENTAGE" | "PER_PACKAGE"
  >("PERCENTAGE");
  const [brokerCommissionPercent, setBrokerCommissionPercent] = useState("");
  const [brokerCommissionPerPackage, setBrokerCommissionPerPackage] =
    useState("");
  const [showTerms, setShowTerms] = useState(false);
  const [mobileStep, setMobileStep] = useState<1 | 2 | 3 | 4>(1);
  const [isMobileFlow, setIsMobileFlow] = useState(false);
  const [error, setError] = useState("");
  const [discardConfirmationOpen, setDiscardConfirmationOpen] = useState(false);
  const [health, setHealth] = useState<CustomerHealth | null>(null);
  const [healthBusy, setHealthBusy] = useState(false);
  const [customerQuery, setCustomerQuery] = useState("");
  const [customerPickerOpen, setCustomerPickerOpen] = useState(false);
  const [customerHistory, setCustomerHistory] = useState<SalesHistoryEntry[] | null>(null);
  const [recentCustomerIds, setRecentCustomerIds] = useState<string[]>([]);
  const formScrollRef = useRef<HTMLDivElement>(null);
  const isSample = orderType === "SAMPLE";

  const hasMeaningfulDraft = Boolean(
    orderPurpose ||
    customerId ||
    lines.some(
      (line) =>
        line.variantId ||
        line.quantity !== 1 ||
        Boolean(line.discountAmount?.trim()),
    ) ||
    freightResponsibility ||
    carrierName.trim() ||
    manualFreight ||
    expectedDeliveryDate ||
    customerReference.trim() ||
    notes.trim() ||
    brokerId ||
    incoterm.trim() ||
    exportOrigin.trim() ||
    exportDestination.trim() ||
    customsDeclaredValue,
  );

  const requestClose = () => {
    if (hasMeaningfulDraft) {
      setDiscardConfirmationOpen(true);
      return;
    }
    onClose();
  };

  useEffect(() => {
    const previousBodyOverflow = document.body.style.overflow;
    const previousRootOverflow = document.documentElement.style.overflow;

    document.body.style.overflow = "hidden";
    document.documentElement.style.overflow = "hidden";

    return () => {
      document.body.style.overflow = previousBodyOverflow;
      document.documentElement.style.overflow = previousRootOverflow;
    };
  }, []);

  useEffect(() => {
    // Passo a passo só no celular; tablet e computador usam a ficha em seções com resumo ao lado.
    const media = window.matchMedia("(max-width: 767px)");
    const sync = () => setIsMobileFlow(media.matches);
    sync();
    media.addEventListener("change", sync);
    return () => media.removeEventListener("change", sync);
  }, []);

  const orderPurposes = useMemo(
    () =>
      listOrderPurposes(customers).filter((purpose) => {
        if (actorRole !== "SALES") return true;
        const key = orderPurposeKey(purpose);
        return !key.includes("e-commerce") && !key.includes("export");
      }),
    [actorRole, customers],
  );
  const filteredCustomers = useMemo(
    () => filterCustomersByOrderPurpose(customers, orderPurpose),
    [customers, orderPurpose],
  );
  const customer = filteredCustomers.find(
    (candidate) => candidate.id === customerId,
  );
  // Customer first: the purpose (segment) comes from the customer's record.
  const allowedPurposeKeys = useMemo(
    () => new Set(orderPurposes.map((purpose) => orderPurposeKey(purpose))),
    [orderPurposes],
  );
  const pickableCustomers = useMemo(
    () =>
      customers.filter(
        (candidate) =>
          candidate.active !== false &&
          allowedPurposeKeys.has(orderPurposeKey(candidate.segment)),
      ),
    [customers, allowedPurposeKeys],
  );
  // Cliente ativo sem segmento aparece na busca, mas só para completar o cadastro.
  const customerMatches = useMemo(
    () =>
      searchOrderCustomers(
        [
          ...pickableCustomers,
          ...customers.filter((candidate) => candidate.active !== false && !candidate.segment?.trim()),
        ],
        customerQuery,
        recentCustomerIds,
      ),
    [pickableCustomers, customers, customerQuery, recentCustomerIds],
  );
  const canPickCustomer = (item: (typeof customers)[number]) =>
    Boolean(item.segment?.trim()) && item.fiscalReadiness?.ready !== false;
  const orderInsights = useMemo(
    () => (customerHistory ? buildCustomerOrderInsights(customerHistory, variants) : null),
    [customerHistory, variants],
  );
  const chooseCustomer = (chosen: Customer) => {
    setOrderPurpose(String(chosen.segment ?? ""));
    setCustomerId(chosen.id);
    setCustomerQuery("");
    setCustomerPickerOpen(false);
    setError("");
    setRecentCustomerIds((current) => {
      const next = [chosen.id, ...current.filter((id) => id !== chosen.id)].slice(0, 6);
      try {
        window.localStorage.setItem("bbos:recent-order-customers", JSON.stringify(next));
      } catch {
        // Recents are a convenience; private mode simply has none.
      }
      return next;
    });
  };
  const applySuggestedLines = (suggested: Array<{ variantId: string; quantity: number }>, replace: boolean) => {
    if (!suggested.length) return;
    setLines((current) => {
      const kept = replace ? [] : current.filter((line) => line.variantId);
      const merged = [...kept];
      for (const item of suggested) {
        const existing = merged.find((line) => line.variantId === item.variantId);
        if (existing) continue;
        merged.push({ ...newDraftLine(), variantId: item.variantId, quantity: item.quantity });
      }
      return merged.length ? merged : [newDraftLine()];
    });
  };
  const completeLines = useMemo(
    () => lines.filter(isCompleteOrderDraftLine),
    [lines],
  );
  const hasInvalidSelectedLine = hasInvalidSelectedOrderDraftLine(lines);
  const firstQuote = completeLines.length
    ? quotes[completeLines[0]!.id]
    : undefined;
  const customerSegment = String(customer?.segment ?? "").toLowerCase();
  const preferredChannelType = customerSegment.includes("distrib") ? "DISTRIBUIDOR" : customerSegment.includes("cafeter") ? "CAFETERIA" : customerSegment.includes("escrit") ? "ESCRITORIO" : "B2B";
  const commercialQuote = completeLines.map(line => quotes[line.id]).find(quote => quote?.salesChannelType === preferredChannelType) ?? firstQuote;
  const canApproveNegotiatedPrice = ["ADMIN", "EXECUTIVE"].includes(actorRole);
  const pricedLines = completeLines.map((line) => {
    const quote = quotes[line.id];
    return {
      line,
      pricing: quote
        ? calculateSalesLineDiscount({
            officialUnitPrice: isSample
              ? SAMPLE_FISCAL_PACKAGE_VALUE
              : quote.officialUnitPrice,
            discountAmount: isSample ? 0 : line.discountAmount,
            maxDiscountPercent: canApproveNegotiatedPrice
              ? null
              : quote.discountPolicy.maxRequestPercent,
            minimumPrice: quote.discountPolicy.minimumPrice,
          })
        : null,
    };
  });
  const invalidNegotiatedLine = pricedLines.find(
    ({ pricing }) => pricing && !pricing.valid,
  );
  const isDistributor = commercialQuote?.salesChannelType === "DISTRIBUIDOR";
  const isExport = commercialQuote?.salesChannelType === "EXPORTACAO";
  const usesPlatformShipping =
    (isSample && !isExport && freightResponsibility === "BISPO") ||
    (!isSample && isDistributor && freightResponsibility === "CUSTOMER");
  const selectedShippingQuote = shippingQuotes.find(
    (option) => option.id === shippingQuoteId,
  );
  const sortedShippingQuotes = useMemo(
    () =>
      [...shippingQuotes].sort((a, b) =>
        shippingSort === "PRICE"
          ? a.priceCents - b.priceCents
          : a.deliveryDays - b.deliveryDays,
      ),
    [shippingQuotes, shippingSort],
  );
  // Frete com valor já combinado fora da plataforma (ex.: exportação CIF).
  const allowsManualFreight =
    !isSample &&
    !isDistributor &&
    !usesPlatformShipping &&
    (freightResponsibility === "BISPO" || freightResponsibility === "CUSTOMER");
  const manualFreightValue = Number(manualFreight.replace(",", "."));
  const manualFreightInvalid =
    allowsManualFreight &&
    manualFreight.trim() !== "" &&
    (!Number.isFinite(manualFreightValue) || manualFreightValue < 0);
  const freightAmount =
    usesPlatformShipping && !isSample
      ? Number(selectedShippingQuote?.priceCents ?? 0) / 100
      : allowsManualFreight && !manualFreightInvalid && manualFreight.trim()
        ? Math.round(manualFreightValue * 100) / 100
        : 0;
  const productsTotal = completeLines.reduce((sum, line) => {
    const pricing = pricedLines.find(
      (item) => item.line.id === line.id,
    )?.pricing;
    return sum + line.quantity * Number(pricing?.finalUnitPrice ?? 0);
  }, 0);
  const totalWeightGrams = completeLines.reduce((sum, line) => {
    const variant = variants.find(
      (candidate) => candidate.productVariantId === line.variantId,
    );
    return sum + Number(variant?.presentationGrams ?? 0) * line.quantity;
  }, 0);
  const orderTotal = productsTotal + freightAmount;
  const totalPackages = completeLines.reduce(
    (sum, line) => sum + line.quantity,
    0,
  );
  const brokerCommission = brokerId
    ? brokerCommissionMode === "PER_PACKAGE"
      ? totalPackages * Number(brokerCommissionPerPackage || 0)
      : (productsTotal * Number(brokerCommissionPercent || 0)) / 100
    : 0;
  const isTerm = !isSample && paymentType === "TERM";
  const orderCurrency = firstQuote?.currency?.toUpperCase() || "BRL";
  const used = Number(health?.financialHealth?.openReceivables ?? 0);
  const limit = Number(health?.creditLimit ?? customer?.creditLimit ?? 0);
  const available = Number(
    health?.financialHealth?.availableCredit ?? Math.max(0, limit - used),
  );
  const utilization = limit > 0 ? Math.min(100, (used / limit) * 100) : 0;
  const after = Math.max(0, available - orderTotal);
  const exceeds = isTerm && orderTotal > available;
  const overdueCount = Number(health?.financialHealth?.overdueCount ?? 0);
  const overdueAmount = Number(health?.financialHealth?.overdueAmount ?? 0);
  const maxDaysOverdue = Number(health?.financialHealth?.maxDaysOverdue ?? 0);
  const isDelinquent = isTerm && (overdueCount > 0 || overdueAmount > 0.005);
  const usesPixFallback =
    isTerm && health && (health.creditStatus !== "APPROVED" || exceeds);
  const saveBlockedReason = !completeLines.length
    ? "Adicione ao menos um produto ao pedido."
    : hasInvalidSelectedLine
      ? "Revise a quantidade dos produtos selecionados."
      : quoteBusy
        ? "Aguarde a consulta dos preços."
        : completeLines.some((line) => !quotes[line.id])
          ? "Há produto sem preço vigente. Revise os itens destacados."
          : invalidNegotiatedLine?.pricing?.message
            ? invalidNegotiatedLine.pricing.message
            : isTerm && !paymentTerms
              ? "Informe a condição da venda a prazo."
              : !freightResponsibility
                ? "Selecione quem será responsável pelo frete."
                : usesPlatformShipping && !selectedShippingQuote
                  ? isSample
                    ? "Pesquise e selecione o envio da amostra."
                    : "Calcule e selecione uma opção de frete."
                  : manualFreightInvalid
                    ? "Revise o valor do frete."
                  : isDistributor &&
                      freightResponsibility === "CUSTOMER_CARRIER" &&
                      !carrierName.trim()
                    ? "Informe a transportadora indicada pelo distribuidor."
                    : isExport && (!exportMode || !exportOrigin.trim() || !exportDestination.trim() || !incoterm)
                      ? "Informe o transporte, a origem, o destino e o Incoterm da exportação."
                      : isSample &&
                          isExport &&
                          (!customsDeclaredValue ||
                            Number(customsDeclaredValue) <= 0)
                        ? "Informe o valor aduaneiro declarado da amostra."
                        : isExport &&
                            orderCurrency !== "BRL" &&
                            (!exchangeRateToBrl ||
                              Number(exchangeRateToBrl) <= 0 ||
                              !exchangeRateDate)
                          ? "Informe a cotação da moeda para BRL e a data da cotação."
                          : "";

  const mobileSteps = [
    { id: 1 as const, label: "Cliente", tone: "bg-teal-600" },
    { id: 2 as const, label: "Produtos", tone: "bg-violet-600" },
    { id: 3 as const, label: "Entrega", tone: "bg-sky-600" },
    { id: 4 as const, label: "Revisão", tone: "bg-amber-600" },
  ];

  const goToMobileStep = (step: 1 | 2 | 3 | 4) => {
    setMobileStep(step);
    setError("");
    window.requestAnimationFrame(() =>
      formScrollRef.current?.scrollTo({ top: 0, behavior: "smooth" }),
    );
  };

  const advanceMobileStep = () => {
    setError("");
    if (mobileStep === 1) {
      if (!customerId) return setError("Escolha o cliente para continuar.");
      if (!orderPurpose)
        return setError("Este cliente não tem segmento no cadastro. Complete em Clientes.");
      if (customer?.fiscalReadiness?.ready === false)
        return setError(
          "Complete o cadastro fiscal do cliente antes de avançar.",
        );
      if (isTerm && !paymentTerms)
        return setError("Informe a condição da venda a prazo.");
      return goToMobileStep(2);
    }
    if (mobileStep === 2) {
      if (!completeLines.length)
        return setError("Adicione ao menos um produto ao pedido.");
      if (
        hasInvalidSelectedLine ||
        completeLines.some((line) => !quotes[line.id])
      )
        return setError("Revise quantidade e preço dos produtos.");
      if (invalidNegotiatedLine?.pricing?.message)
        return setError(invalidNegotiatedLine.pricing.message);
      return goToMobileStep(3);
    }
    if (mobileStep === 3) {
      if (!freightResponsibility)
        return setError("Selecione como o pedido será entregue.");
      if (usesPlatformShipping && !selectedShippingQuote)
        return setError("Calcule e selecione uma opção de envio.");
      if (
        isDistributor &&
        freightResponsibility === "CUSTOMER_CARRIER" &&
        !carrierName.trim()
      )
        return setError("Informe a transportadora do distribuidor.");
      if (manualFreightInvalid) return setError("Revise o valor do frete.");
      if (isExport && (!exportMode || !exportOrigin.trim() || !exportDestination.trim() || !incoterm))
        return setError("Informe o transporte, a origem, o destino e o Incoterm.");
      return goToMobileStep(4);
    }
  };

  useEffect(() => {
    try {
      const stored = JSON.parse(window.localStorage.getItem("bbos:recent-order-customers") ?? "[]");
      if (Array.isArray(stored)) setRecentCustomerIds(stored.filter((id): id is string => typeof id === "string"));
    } catch {
      setRecentCustomerIds([]);
    }
  }, []);

  useEffect(() => {
    if (!customerId) {
      setCustomerHistory(null);
      return;
    }
    const controller = new AbortController();
    setCustomerHistory(null);
    void fetch(`/api/customers/${encodeURIComponent(customerId)}/sales-history`, {
      credentials: "include",
      cache: "no-store",
      signal: controller.signal,
    })
      .then(async (response) => (response.ok ? ((await response.json()) as SalesHistoryEntry[]) : []))
      .then((history) => {
        if (!controller.signal.aborted) setCustomerHistory(Array.isArray(history) ? history : []);
      })
      .catch(() => {
        if (!controller.signal.aborted) setCustomerHistory([]);
      });
    return () => controller.abort();
  }, [customerId]);

  useEffect(() => {
    void fetch(`${salesOrdersApi()}/next-number`, {
      credentials: "include",
      cache: "no-store",
    })
      .then(async (response) => {
        if (!response.ok) throw new Error();
        const data = await response.json();
        setOrderNumber(data.number ?? "—");
      })
      .catch(() => setOrderNumber("—"));
  }, []);

  // Vindo da carteira do vendedor: escolhe o cliente uma vez, quando a lista chega.
  const appliedInitialCustomer = useRef(false);
  useEffect(() => {
    if (appliedInitialCustomer.current || !initialCustomerId || customerId) return;
    const chosen = customers.find((candidate) => candidate.id === initialCustomerId);
    if (!chosen) return;
    appliedInitialCustomer.current = true;
    chooseCustomer(chosen);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialCustomerId, customers, customerId]);

  useEffect(() => {
    if (
      customerId &&
      !filteredCustomers.some((candidate) => candidate.id === customerId)
    ) {
      setCustomerId("");
    }
  }, [customerId, filteredCustomers]);

  useEffect(() => {
    if (!customerId || !isTerm) {
      setHealth(null);
      return;
    }
    const selectedCustomer = customers.find(
      (candidate) => candidate.id === customerId,
    );
    if (
      selectedCustomer?.paymentTerms &&
      selectedCustomer.paymentTerms !== "À vista"
    )
      setPaymentTerms(selectedCustomer.paymentTerms);
    setHealthBusy(true);
    void fetch(`/api/customers/${customerId}/health`, {
      credentials: "include",
      cache: "no-store",
    })
      .then(async (response) => {
        if (!response.ok) throw new Error();
        setHealth(await response.json());
      })
      .catch(() => setHealth(null))
      .finally(() => setHealthBusy(false));
  }, [customerId, isTerm, customers]);

  useEffect(() => {
    if (!customerId || !completeLines.length) {
      setQuotes({});
      setLineQuoteErrors({});
      setQuoteError("");
      return;
    }
    let cancelled = false;
    setQuoteBusy(true);
    setQuoteError("");
    void Promise.all(
      completeLines.map(async (line) => {
        try {
          const params = new URLSearchParams({
            customerId,
            productVariantId: line.variantId,
            quantity: String(line.quantity),
          });
          const response = await fetch(
            `${salesOrdersApi()}/quote?${params.toString()}`,
            { credentials: "include", cache: "no-store" },
          );
          const payload = await response.json().catch(() => ({}));
          if (!response.ok)
            throw new Error(payload.message ?? "Preço interno não encontrado.");
          return { id: line.id, quote: payload as Quote, error: "" };
        } catch (cause) {
          return {
            id: line.id,
            quote: null,
            error:
              cause instanceof Error
                ? cause.message
                : "Preço interno não encontrado.",
          };
        }
      }),
    )
      .then((results) => {
        if (!cancelled) {
          setQuotes(
            results.reduce<Record<string, Quote>>((acc, result) => {
              if (result.quote) acc[result.id] = result.quote;
              return acc;
            }, {}),
          );
          setLineQuoteErrors(
            Object.fromEntries(
              results
                .filter((result) => result.error)
                .map((result) => [result.id, result.error]),
            ),
          );
          setQuoteError(
            results.some((result) => result.error)
              ? "Existem produtos sem preço vigente. Verifique os itens destacados."
              : "",
          );
        }
      })
      .finally(() => {
        if (!cancelled) setQuoteBusy(false);
      });
    return () => {
      cancelled = true;
    };
  }, [customerId, completeLines]);

  useEffect(() => {
    if (!customPackage) {
      const suggested = Math.max(1, Math.ceil(totalWeightGrams / 2500));
      setPackageBoxes((current) =>
        Array.from({ length: suggested }, (_, index) =>
          current[index]
            ? {
                ...current[index]!,
                widthCm: "35",
                heightCm: "22",
                lengthCm: "11",
                weightKg: "",
              }
            : newPackageBox(),
        ),
      );
    }
  }, [customPackage, totalWeightGrams]);

  useEffect(() => {
    setShippingQuotes([]);
    setShippingQuoteId("");
    setShippingPostalCode("");
    setShippingSummary(null);
    setShippingError("");
  }, [customerId, lines, customPackage, packageBoxes]);

  useEffect(() => {
    setFreightResponsibility(isSample ? "BISPO" : "");
    setCarrierName("");
    setManualFreight("");
    setShippingQuotes([]);
    setShippingQuoteId("");
    setShippingPostalCode("");
    setShippingSummary(null);
    setShippingError("");
  }, [customerId, firstQuote?.salesChannelType, isSample]);

  useEffect(() => {
    if (usesPlatformShipping) return;
    setShippingQuotes([]);
    setShippingQuoteId("");
    setShippingPostalCode("");
    setShippingSummary(null);
    setShippingError("");
  }, [usesPlatformShipping]);

  const shippingPackages = () => {
    const explicitWeightGrams = packageBoxes.map((box) => {
      const kg = Number(box.weightKg);
      return Number.isFinite(kg) && kg > 0 ? Math.round(kg * 1000) : 0;
    });
    const explicitTotal = explicitWeightGrams.reduce(
      (sum, value) => sum + value,
      0,
    );
    const missing = explicitWeightGrams.filter((value) => value <= 0).length;
    const automaticWeight =
      missing > 0
        ? Math.max(
            1,
            Math.ceil(Math.max(0, totalWeightGrams - explicitTotal) / missing),
          )
        : 0;

    return packageBoxes.map((box, index) => ({
      widthCm: Number(box.widthCm),
      heightCm: Number(box.heightCm),
      lengthCm: Number(box.lengthCm),
      weightGrams:
        (explicitWeightGrams[index] ?? 0) > 0
          ? (explicitWeightGrams[index] ?? 0)
          : automaticWeight,
    }));
  };

  const calculateShipping = async () => {
    if (
      !customerId ||
      !completeLines.length ||
      completeLines.some((line) => !quotes[line.id]) ||
      invalidNegotiatedLine
    )
      return;
    setShippingBusy(true);
    setShippingError("");
    setShippingQuotes([]);
    setShippingQuoteId("");
    try {
      const response = await fetch(`${salesOrdersApi()}/shipping-quotes`, {
        method: "POST",
        credentials: "include",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          orderType,
          customerId,
          items: completeLines.map((line) => ({
            productVariantId: line.variantId,
            quantity: line.quantity,
            negotiatedUnitPrice:
              line.discountAmount?.trim() === ""
                ? undefined
                : pricedLines.find((item) => item.line.id === line.id)?.pricing
                    ?.finalUnitPrice,
          })),
          packages: isSample ? undefined : shippingPackages(),
        }),
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok)
        throw new Error(payload.message ?? "Não foi possível cotar o frete.");
      setShippingQuotes(payload.options ?? []);
      setShippingPostalCode(payload.postalCode ?? "");
      setShippingSummary(payload.summary ?? null);
      if (payload.options?.length === 1)
        setShippingQuoteId(payload.options[0].id);
    } catch (cause) {
      setShippingError(
        cause instanceof Error
          ? cause.message
          : "Não foi possível cotar o frete.",
      );
    } finally {
      setShippingBusy(false);
    }
  };

  const submit = async () => {
    setError("");
    if (!customerId) return setError("Escolha o cliente do pedido.");
    if (!orderPurpose)
      return setError("Este cliente não tem segmento no cadastro. Complete em Clientes.");
    if (!customerId || !completeLines.length)
      return setError("Selecione o cliente e ao menos um produto.");
    if (
      hasInvalidSelectedLine ||
      completeLines.some((line) => !quotes[line.id])
    )
      return setError(
        "Todos os itens precisam de produto, quantidade e preço vigente.",
      );
    if (invalidNegotiatedLine?.pricing?.message)
      return setError(invalidNegotiatedLine.pricing.message);
    if (isTerm && !paymentTerms)
      return setError("Informe a condição da venda a prazo.");
    if (!freightResponsibility)
      return setError("Selecione quem será responsável pelo frete.");
    if (manualFreightInvalid) return setError("Revise o valor do frete.");
    if (usesPlatformShipping && !selectedShippingQuote) {
      return setError(
        isSample
          ? "Pesquise e selecione o envio da amostra pelo Melhor Envio."
          : "Calcule e selecione uma opção de frete para o distribuidor.",
      );
    }
    if (
      isDistributor &&
      freightResponsibility === "CUSTOMER_CARRIER" &&
      !carrierName.trim()
    ) {
      return setError("Informe a transportadora indicada pelo distribuidor.");
    }
    if (isExport && (!exportMode || !exportOrigin.trim() || !exportDestination.trim() || !incoterm)) {
      return setError("Informe o transporte, a origem, o destino e o Incoterm da exportação.");
    }
    if (
      isSample &&
      isExport &&
      (!customsDeclaredValue || Number(customsDeclaredValue) <= 0)
    ) {
      return setError(
        "Informe um valor aduaneiro declarado positivo para a amostra.",
      );
    }
    if (
      isExport &&
      orderCurrency !== "BRL" &&
      (!exchangeRateToBrl ||
        Number(exchangeRateToBrl) <= 0 ||
        !exchangeRateDate)
    ) {
      return setError(
        "Informe a cotação da moeda para BRL e a data da cotação.",
      );
    }

    // Desconto sempre pede confirmação, em qualquer venda.
    const discounted = pricedLines.filter(
      ({ pricing }) => pricing && pricing.valid && pricing.discountAmount > 0.004,
    );
    if (!isSample && discounted.length) {
      const pct = (value: number) =>
        value.toLocaleString("pt-BR", { maximumFractionDigits: 2 });
      const totalDiscount = discounted.reduce(
        (sum, { line, pricing }) => sum + line.quantity * pricing!.discountAmount,
        0,
      );
      const needsApproval =
        !canApproveNegotiatedPrice &&
        discounted.some(
          ({ pricing }) => sellerDiscountDecision(pricing!.discountPercent) === "APPROVAL",
        );
      const ok = window.confirm(
        [
          "Tem certeza do desconto?",
          "",
          ...discounted.map(({ line, pricing }) => {
            const name =
              variants.find((v) => v.productVariantId === line.variantId)?.product ?? "Item";
            return `• ${name}: ${pct(pricing!.discountPercent)}% (${money.format(pricing!.finalUnitPrice)} por unidade)`;
          }),
          "",
          `Desconto total: ${money.format(totalDiscount)}`,
          needsApproval
            ? `Acima de ${SELLER_DISCOUNT_AUTO_PERCENT}%: o pedido fica esperando a aprovação da Suzi ou do José. Eles recebem um aviso agora.`
            : "",
        ]
          .filter((row, index, rows) => row !== "" || rows[index - 1] !== "")
          .join("\n"),
      );
      if (!ok) return;
    }

    const response = await fetch(salesOrdersApi(), {
      method: "POST",
      credentials: "include",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        code: orderNumber,
        orderNumber,
        orderType,
        customerId,
        paymentType: isSample ? "SAMPLE" : paymentType,
        paymentTerms: isSample
          ? "Sem cobrança · amostra"
          : isTerm
            ? paymentTerms
            : "À vista",
        freightResponsibility,
        carrierName: usesPlatformShipping
          ? selectedShippingQuote?.carrierName
          : carrierName.trim() || undefined,
        freight: freightAmount,
        shippingQuoteId: usesPlatformShipping
          ? selectedShippingQuote?.id
          : undefined,
        destinationPostalCode: usesPlatformShipping
          ? shippingPostalCode || undefined
          : undefined,
        packages:
          usesPlatformShipping && !isSample ? shippingPackages() : undefined,
        expectedDeliveryDate: expectedDeliveryDate || undefined,
        customerReference,
        notes,
        incoterm: isExport ? incoterm : undefined,
        incotermLocation: isExport ? incotermLocation : undefined,
        exportMode: isExport ? exportMode : undefined,
        exportOrigin: isExport ? exportOrigin.trim() : undefined,
        exportDestination: isExport ? exportDestination.trim() : undefined,
        exportTrackingCode: isExport ? exportTrackingCode.trim() || undefined : undefined,
        currency: isExport ? orderCurrency : undefined,
        exchangeRateToBrl:
          isExport && orderCurrency !== "BRL"
            ? Number(exchangeRateToBrl)
            : isExport
              ? 1
              : undefined,
        exchangeRateDate: isExport ? exchangeRateDate : undefined,
        customsDeclaredValue:
          isSample && isExport ? Number(customsDeclaredValue) : undefined,
        brokerId: !isSample && brokerId ? brokerId : undefined,
        brokerCommissionMode:
          !isSample && brokerId ? brokerCommissionMode : undefined,
        brokerCommissionPercent:
          !isSample && brokerId && brokerCommissionMode === "PERCENTAGE"
            ? Number(brokerCommissionPercent || 0)
            : undefined,
        brokerCommissionPerPackage:
          !isSample && brokerId && brokerCommissionMode === "PER_PACKAGE"
            ? Number(brokerCommissionPerPackage || 0)
            : undefined,
        items: completeLines.map((line) => {
          const variant = variants.find(
            (candidate) => candidate.productVariantId === line.variantId,
          )!;
          return {
            productVariantId: variant.productVariantId,
            warehouseId: variant.warehouseId,
            quantity: line.quantity,
            unitPrice: isSample
              ? SAMPLE_FISCAL_PACKAGE_VALUE
              : quotes[line.id]!.officialUnitPrice,
            negotiatedUnitPrice:
              isSample || line.discountAmount?.trim() === ""
                ? undefined
                : pricedLines.find((item) => item.line.id === line.id)?.pricing
                    ?.finalUnitPrice,
          };
        }),
      }),
    });

    const result = await response.json().catch(() => ({}));
    if (!response.ok)
      return setError(result.message ?? "Não foi possível criar o pedido.");
    await onCreated();
  };

  return createPortal(
    <div data-bbos-theme className="fixed inset-0 z-50 flex overflow-clip justify-end">
      <button
        aria-label="Fechar"
        onClick={requestClose}
        className="absolute inset-0 bg-black/25"
      />
      <aside
        role="dialog"
        aria-modal="true"
        aria-labelledby="new-order-title"
        className="relative flex h-dvh max-h-dvh min-h-0 w-full max-w-6xl flex-col overflow-clip overscroll-none border-l bg-white shadow-2xl"
      >
        <header className="flex shrink-0 items-center justify-between gap-4 border-b px-4 py-3 sm:px-5">
          <div className="flex min-w-0 flex-1 flex-wrap items-baseline gap-x-3 gap-y-1">
            <h2 id="new-order-title" className="shrink-0 text-lg font-bold">
              {isSample ? "Novo pedido de amostra" : "Novo pedido"}
            </h2>
            <span className="shrink-0 text-xs font-semibold text-stone-500">
              {orderNumber}
            </span>
            {customer && (
              <span className="min-w-0 truncate text-xs text-stone-500">
                {customer.name}
                {orderPurpose ? ` · ${orderPurpose}` : ""}
              </span>
            )}
          </div>
          <button
            type="button"
            data-mobile-exit-labeled
            aria-label="Fechar novo pedido"
            onClick={requestClose}
            className="inline-flex min-h-11 shrink-0 items-center justify-center gap-1.5 rounded-xl border border-stone-200 bg-white px-3 text-stone-600 hover:bg-stone-100"
          >
            <X size={19} />
            <span className="text-xs font-bold sm:hidden">Cancelar</span>
          </button>
        </header>

        {isMobileFlow && (
          <nav
            aria-label="Etapas do novo pedido"
            className="shrink-0 border-b border-stone-100 bg-[#fbfaf7] px-3 py-2"
          >
            <ol className="grid grid-cols-4 gap-1.5">
              {mobileSteps.map((step) => {
                const active = mobileStep === step.id;
                const complete = mobileStep > step.id;
                return (
                  <li key={step.id}>
                    <button
                      type="button"
                      disabled={step.id > mobileStep}
                      onClick={() => goToMobileStep(step.id)}
                      aria-current={active ? "step" : undefined}
                      className={`flex min-h-12 w-full flex-col items-center justify-center gap-1 rounded-xl border px-1 text-[10px] font-bold transition ${
                        active
                          ? "border-stone-900 bg-white text-stone-950 shadow-sm"
                          : complete
                            ? "border-transparent bg-white text-stone-700"
                            : "border-transparent text-stone-400"
                      }`}
                    >
                      <span
                        className={`grid size-5 place-items-center rounded-full text-[9px] text-white ${
                          complete || active ? step.tone : "bg-stone-300"
                        }`}
                      >
                        {complete ? <Check size={12} /> : step.id}
                      </span>
                      {step.label}
                    </button>
                  </li>
                );
              })}
            </ol>
          </nav>
        )}

        <div
          ref={formScrollRef}
          className={`min-h-0 flex-1 overflow-y-auto overscroll-contain p-3 sm:p-5 ${isMobileFlow ? "" : "md:grid md:grid-cols-[minmax(0,1fr)_250px] md:items-start md:gap-4 lg:grid-cols-[minmax(0,1fr)_290px] lg:gap-5"}`}
        >
          {/* Padrão SAP Fiori: seções numeradas à esquerda, resumo fixo à direita. */}
          <div className="min-w-0 space-y-3">
          <div
            className={
              isMobileFlow && mobileStep !== 1 ? "hidden" : "space-y-3"
            }
          >
            {isSample && (
              <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-amber-950">
                <p className="text-xs font-bold uppercase tracking-wider">
                  Amostra sem cobrança comercial
                </p>
                <p className="mt-1 text-[11px] leading-5">
                  {isExport ? (
                    <>
                      A amostra internacional não gera cobrança, comissão nem
                      receita. O valor aduaneiro informado abaixo será usado
                      somente na NF-e e nos documentos de exportação, convertido
                      para BRL pela cotação registrada.
                    </>
                  ) : (
                    <>
                      Cada pacote será registrado por{" "}
                      <b>{money.format(SAMPLE_FISCAL_PACKAGE_VALUE)}</b>, apenas
                      como valor fiscal simbólico. Esta regra vale para todos os
                      usuários. O pedido movimenta estoque, pode gerar NF-e e
                      expedição, mas não gera cobrança, comissão nem receita
                      comercial.
                    </>
                  )}
                </p>
                <p className="mt-1 text-[10px] leading-4 text-amber-800">
                  Antes da emissão, confirme no Bling a natureza da operação,
                  CFOP e tributação definidos pela contabilidade.
                </p>
              </div>
            )}

            <section aria-labelledby="new-order-customer-label" className="rounded-2xl border border-stone-200 bg-white p-3">
              <p id="new-order-customer-label" className="text-[11.5px] font-bold uppercase tracking-[.08em] text-stone-700">
                1 · Cliente
              </p>
              {customer ? (
                <div className="mt-2 space-y-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <strong className="min-w-0 truncate text-sm">{customer.name}</strong>
                    {orderPurpose && (
                      <span className="rounded-md bg-stone-100 px-2 py-0.5 text-[10px] font-semibold text-stone-600">
                        {orderPurpose}
                      </span>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setCustomerId("");
                        setOrderPurpose("");
                        setCustomerPickerOpen(true);
                      }}
                      className="ml-auto rounded-lg px-2 py-1 text-[11px] font-semibold text-stone-600 underline underline-offset-2 hover:bg-stone-50"
                    >
                      Trocar cliente
                    </button>
                  </div>
                  <dl className="grid grid-cols-2 gap-x-3 gap-y-1 rounded-xl bg-stone-50 px-3 py-2 text-[11px] sm:grid-cols-4">
                    <div>
                      <dt className="text-stone-500">Último pedido</dt>
                      <dd className="font-semibold text-stone-800">
                        {customerHistory === null
                          ? "Carregando…"
                          : orderInsights?.lastOrder
                            ? `${new Date(orderInsights.lastOrder.orderedAt).toLocaleDateString("pt-BR")} · ${money.format(orderInsights.lastOrder.totalAmount)}`
                            : "Primeiro pedido"}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-stone-500">Frequência</dt>
                      <dd className="font-semibold text-stone-800">
                        {orderInsights?.cadenceDays ? `a cada ~${orderInsights.cadenceDays} dias` : "—"}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-stone-500">Condição habitual</dt>
                      <dd className="font-semibold text-stone-800">{customer.paymentTerms || "À vista"}</dd>
                    </div>
                    <div>
                      <dt className="text-stone-500">Pedidos</dt>
                      <dd className="font-semibold text-stone-800">{orderInsights?.ordersCount ?? "—"}</dd>
                    </div>
                  </dl>
                  {orderInsights && cadenceText(orderInsights) && (
                    <p className="text-[10px] text-stone-500">{cadenceText(orderInsights)}</p>
                  )}
                </div>
              ) : (
                <div className="relative mt-2">
                  <label htmlFor="new-order-customer" className="sr-only">
                    Buscar cliente
                  </label>
                  <input
                    id="new-order-customer"
                    role="combobox"
                    aria-expanded={customerPickerOpen}
                    aria-controls="new-order-customer-results"
                    autoComplete="off"
                    value={customerQuery}
                    onFocus={() => setCustomerPickerOpen(true)}
                    onChange={(event) => {
                      setCustomerQuery(event.target.value);
                      setCustomerPickerOpen(true);
                    }}
                    onKeyDown={(event) => {
                      if (event.key === "Enter" && customerMatches[0]) {
                        event.preventDefault();
                        if (canPickCustomer(customerMatches[0])) chooseCustomer(customerMatches[0]);
                      }
                    }}
                    placeholder="Buscar cliente pelo nome ou segmento"
                    className="w-full rounded-xl border px-3 py-3 text-sm"
                  />
                  {customerPickerOpen && (
                    <ul
                      id="new-order-customer-results"
                      role="listbox"
                      className="mt-1 max-h-72 overflow-auto rounded-xl border border-stone-200 bg-white p-1 shadow-lg"
                    >
                      {!customerQuery && customerMatches.length > 0 && (
                        <li className="px-3 pb-1 pt-2 text-[10px] font-semibold uppercase tracking-wider text-stone-400">
                          Recentes
                        </li>
                      )}
                      {customerMatches.map((item) => {
                        if (!item.segment?.trim()) {
                          return (
                            <li key={item.id} role="option" aria-selected={false} aria-disabled>
                              <a
                                href={`/clientes?editar=${encodeURIComponent(item.id)}`}
                                className="flex min-h-11 w-full items-center justify-between gap-3 rounded-lg px-3 text-left text-sm hover:bg-stone-50"
                              >
                                <span className="min-w-0 truncate font-medium opacity-60">{item.name}</span>
                                <span className="shrink-0 text-[10px] font-semibold" style={{ color: "#b45309" }}>
                                  falta o segmento · completar cadastro
                                </span>
                              </a>
                            </li>
                          );
                        }
                        const blocked = item.fiscalReadiness?.ready === false;
                        return (
                          <li key={item.id} role="option" aria-selected={false} aria-disabled={blocked}>
                            <button
                              type="button"
                              disabled={blocked}
                              onClick={() => chooseCustomer(item)}
                              className="flex min-h-11 w-full items-center justify-between gap-3 rounded-lg px-3 text-left text-sm hover:bg-stone-50 disabled:cursor-not-allowed disabled:opacity-50"
                            >
                              <span className="min-w-0 truncate font-medium">{item.name}</span>
                              <span className="shrink-0 text-[10px] text-stone-500">
                                {blocked ? "cadastro fiscal pendente" : item.segment}
                              </span>
                            </button>
                          </li>
                        );
                      })}
                      {customerQuery && customerMatches.length === 0 && (
                        <li className="px-3 py-3 text-xs text-stone-500">Nenhum cliente encontrado.</li>
                      )}
                      {!customerQuery && customerMatches.length === 0 && (
                        <li className="px-3 py-3 text-xs text-stone-500">Digite o nome do cliente.</li>
                      )}
                    </ul>
                  )}
                </div>
              )}
            </section>

            {customer?.fiscalReadiness?.ready === false && (
              <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900">
                <b>Cliente ainda não está pronto para NF-e.</b>
                <p className="mt-1">
                  Complete em Clientes:{" "}
                  {customer.fiscalReadiness.issues.join(", ")}.
                </p>
              </div>
            )}

            {!isSample && (
              <div className="flex flex-wrap items-center gap-2">
                <p className="text-xs font-semibold">Pagamento</p>
                <div role="group" aria-label="Forma de pagamento" className="inline-flex rounded-lg border border-stone-200 bg-stone-50 p-0.5">
                  <button
                    type="button"
                    aria-pressed={paymentType === "CASH"}
                    onClick={() => setPaymentType("CASH")}
                    className={`min-h-9 rounded-md px-4 text-xs font-semibold ${paymentType === "CASH" ? "bg-white text-stone-900 shadow-sm" : "text-stone-500"}`}
                  >
                    À vista
                  </button>
                  <button
                    type="button"
                    aria-pressed={paymentType === "TERM"}
                    onClick={() => setPaymentType("TERM")}
                    className={`min-h-9 rounded-md px-4 text-xs font-semibold ${paymentType === "TERM" ? "bg-white text-stone-900 shadow-sm" : "text-stone-500"}`}
                  >
                    A prazo
                  </button>
                </div>
              </div>
            )}

            {isTerm && (
              <>
                <Field label="Condição de pagamento">
                  <select
                    value={paymentTerms}
                    onChange={(event) => setPaymentTerms(event.target.value)}
                  >
                    {paymentOptions.map((option) => (
                      <option key={option}>{option}</option>
                    ))}
                  </select>
                </Field>
                {customerId && (
                  <CreditContext
                    loading={healthBusy}
                    limit={limit}
                    used={used}
                    available={available}
                    utilization={utilization}
                    orderTotal={orderTotal}
                    after={after}
                    exceeds={exceeds}
                    status={health?.creditStatus ?? customer?.creditStatus}
                    reviewPending={health?.creditReviewPending}
                    overdueCount={overdueCount}
                    overdueAmount={overdueAmount}
                    maxDaysOverdue={maxDaysOverdue}
                  />
                )}
              </>
            )}
          </div>

          <section
            className={`rounded-2xl border bg-stone-50 p-2.5 ${
              isMobileFlow && mobileStep !== 2 ? "hidden" : ""
            }`}
          >
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="text-[11.5px] font-bold uppercase tracking-[.08em] text-stone-700">2 · Itens do pedido</p>
                <p className="mt-0.5 text-[10px] text-stone-400">
                  {!customerId
                    ? "Escolha o cliente para ver o histórico e as sugestões."
                    : isSample
                      ? "Selecione os produtos e quantidades enviados como amostra."
                      : "Preço da tabela do cliente. Desconto em reais, se houver."}
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                {orderInsights?.lastOrder && orderInsights.lastOrder.lines.length > 0 && (
                  <button
                    type="button"
                    onClick={() => applySuggestedLines(orderInsights.lastOrder!.lines, true)}
                    className="rounded-lg border border-forest-200 bg-forest-50 px-3 py-2 text-[11px] font-bold text-forest-900"
                  >
                    Repetir último pedido ({orderInsights.lastOrder.lines.length} {orderInsights.lastOrder.lines.length === 1 ? "item" : "itens"})
                  </button>
                )}
                <button
                  type="button"
                  disabled={!customerId}
                  onClick={() =>
                    setLines((current) => [...current, newDraftLine()])
                  }
                  className="rounded-lg bg-forest-900 px-3 py-2 text-[10px] font-bold text-white disabled:cursor-not-allowed disabled:opacity-40"
                >
                  <Plus size={12} className="mr-1 inline" /> Produto
                </button>
              </div>
            </div>

            {orderInsights && orderInsights.usualProducts.length > 0 && (
              <div className="mb-2 flex flex-wrap items-center gap-1.5">
                <span className="text-[10px] font-semibold text-stone-500">Costuma comprar:</span>
                {orderInsights.usualProducts.map((item) => {
                  const added = lines.some((line) => line.variantId === item.variantId);
                  return (
                    <button
                      key={item.variantId}
                      type="button"
                      disabled={added}
                      onClick={() => applySuggestedLines([item], false)}
                      className="min-h-8 rounded-full border border-stone-200 bg-white px-3 text-[11px] font-semibold text-stone-700 hover:border-forest-300 disabled:border-transparent disabled:bg-stone-100 disabled:text-stone-400"
                    >
                      {added ? "✓ " : "+ "}
                      {item.label} · {item.quantity}
                    </button>
                  );
                })}
              </div>
            )}
            <div className="space-y-1.5">
              {lines.map((line, index) => {
                const selectedVariant = variants.find(
                  (variant) => variant.productVariantId === line.variantId,
                );
                const lineQuote = quotes[line.id];
                const linePricing = lineQuote
                  ? calculateSalesLineDiscount({
                      officialUnitPrice: isSample
                        ? SAMPLE_FISCAL_PACKAGE_VALUE
                        : lineQuote.officialUnitPrice,
                      discountAmount: isSample ? 0 : line.discountAmount,
                      maxDiscountPercent: canApproveNegotiatedPrice
                        ? null
                        : lineQuote.discountPolicy.maxRequestPercent,
                      minimumPrice: lineQuote.discountPolicy.minimumPrice,
                    })
                  : null;
                return (
                  <div
                    key={line.id}
                    className="rounded-lg border bg-white px-2.5 py-2"
                  >
                    {/* Phone and tablet: product on its own row, figures in two columns. */}
                    <div className="grid grid-cols-2 items-end gap-1.5 sm:grid-cols-[minmax(0,1fr)_72px_100px_104px_122px_108px_30px]">
                      <div className="col-span-2 sm:col-span-1">
                        <p className="mb-1 text-[9px] font-bold uppercase tracking-wider text-stone-400">
                          Linha · produto
                        </p>
                        <LineProductPicker
                          variants={variants}
                          disabled={!customerId}
                          lineCode={line.lineCode}
                          variantId={line.variantId}
                          showSku
                          takenIds={lines.filter((item) => item.id !== line.id).map((item) => item.variantId)}
                          onChange={(next) =>
                            setLines((current) =>
                              current.map((item) =>
                                item.id === line.id
                                  ? {
                                      ...item,
                                      ...next,
                                      discountAmount:
                                        next.variantId === item.variantId ? item.discountAmount : "",
                                    }
                                  : item,
                              ),
                            )
                          }
                        />
                      </div>
                      <div>
                        <p className="mb-1 text-[9px] font-bold uppercase tracking-wider text-stone-400">
                          Qtd.
                        </p>
                        <input
                          type="number"
                          min="1"
                          inputMode="numeric"
                          value={line.quantity || ""}
                          onChange={(event) =>
                            setLines((current) =>
                              current.map((item) =>
                                item.id === line.id
                                  ? {
                                      ...item,
                                      // Empty while typing; back to 1 on leaving the field.
                                      quantity:
                                        event.target.value === ""
                                          ? 0
                                          : Math.max(1, Number(event.target.value)),
                                    }
                                  : item,
                              ),
                            )
                          }
                          onBlur={() =>
                            setLines((current) =>
                              current.map((item) =>
                                item.id === line.id && !item.quantity
                                  ? { ...item, quantity: 1 }
                                  : item,
                              ),
                            )
                          }
                          className="w-full rounded-lg border bg-white px-2.5 py-1.5 text-xs"
                        />
                      </div>
                      <div>
                        <p className="mb-1 text-[9px] font-bold uppercase tracking-wider text-stone-400">
                          {isSample ? "Preço / pacote" : "Preço tabela"}
                        </p>
                        <div className="rounded-lg border bg-stone-50 px-2.5 py-1.5 text-xs font-semibold">
                          {quoteBusy && line.variantId
                            ? "…"
                            : lineQuote
                              ? money.format(
                                  isSample
                                    ? SAMPLE_FISCAL_PACKAGE_VALUE
                                    : lineQuote.officialUnitPrice,
                                )
                              : "—"}
                        </div>
                      </div>
                      <div>
                        <p className="mb-1 text-[9px] font-bold uppercase tracking-wider text-stone-400">
                          Desconto (R$)
                        </p>
                        {isSample ? (
                          <div className="rounded-lg border bg-stone-50 px-2.5 py-1.5 text-xs font-semibold">
                            {money.format(0)}
                          </div>
                        ) : (
                          <input
                            type="number"
                            min="0"
                            step="0.01"
                            inputMode="decimal"
                            aria-label={`Desconto em reais do item ${index + 1}`}
                            value={line.discountAmount ?? ""}
                            placeholder="0,00"
                            onChange={(event) =>
                              setLines((current) =>
                                current.map((item) =>
                                  item.id === line.id
                                    ? {
                                        ...item,
                                        discountAmount: event.target.value,
                                      }
                                    : item,
                                ),
                              )
                            }
                            className={`w-full rounded-lg border bg-white px-2.5 py-1.5 text-xs font-semibold ${linePricing && !linePricing.valid ? "border-red-400 text-red-800" : ""}`}
                          />
                        )}
                      </div>
                      <div>
                        <p className="mb-1 text-[9px] font-bold uppercase tracking-wider text-stone-400">
                          Preço final
                        </p>
                        <div className="rounded-lg bg-violet-50 px-2 py-1.5 text-right text-[10px] font-bold text-violet-800">
                          {linePricing ? (
                            <>
                              {money.format(linePricing.finalUnitPrice)}
                              <span className="ml-1 font-medium">
                                ·{" "}
                                {linePricing.discountPercent.toLocaleString(
                                  "pt-BR",
                                  {
                                    minimumFractionDigits: 2,
                                    maximumFractionDigits: 2,
                                  },
                                )}
                                %
                              </span>
                            </>
                          ) : (
                            "—"
                          )}
                        </div>
                      </div>
                      <div>
                        <p className="mb-1 text-[9px] font-bold uppercase tracking-wider text-stone-400">
                          Subtotal
                        </p>
                        <div className="rounded-lg bg-stone-50 px-2.5 py-1.5 text-right text-xs font-bold">
                          {lineQuote
                            ? money.format(
                                line.quantity *
                                  Number(linePricing?.finalUnitPrice ?? 0),
                              )
                            : "—"}
                        </div>
                      </div>
                      <button
                        type="button"
                        aria-label={`Remover item ${index + 1}`}
                        disabled={lines.length === 1}
                        onClick={() =>
                          setLines((current) =>
                            current.filter((item) => item.id !== line.id),
                          )
                        }
                        className="mb-1 rounded-lg p-2 text-stone-400 hover:bg-red-50 hover:text-red-700 disabled:opacity-20"
                      >
                        <X size={15} />
                      </button>
                    </div>
                    {selectedVariant && (
                      <p className="mt-1 text-[9px] leading-tight text-stone-400">
                        {selectedVariant.line} · estoque disponível{" "}
                        {selectedVariant.availableStock} pacote(s)
                        {lineQuote
                          ? lineQuote.pricingSource === "CUSTOMER"
                            ? ` · preço negociado para este cliente`
                            : ` · tabela ${lineQuote.salesChannelName}`
                          : ""}
                        {linePricing && linePricing.discountAmount > 0
                          ? ` · desconto ${money.format(linePricing.discountAmount)} por unidade (${linePricing.discountPercent.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}%)`
                          : ""}
                      </p>
                    )}
                    {linePricing && !linePricing.valid && (
                      <p className="mt-1.5 rounded-lg bg-red-50 px-2.5 py-1.5 text-[10px] text-red-800">
                        {linePricing.message}
                      </p>
                    )}
                    {!isSample &&
                      !canApproveNegotiatedPrice &&
                      linePricing?.valid &&
                      linePricing.discountAmount > 0.004 &&
                      (sellerDiscountDecision(linePricing.discountPercent) === "AUTO" ? (
                        <p className="mt-1.5 rounded-lg bg-emerald-50 px-2.5 py-1.5 text-[10.5px] font-semibold text-emerald-800">
                          ✓ Desconto dentro de {SELLER_DISCOUNT_AUTO_PERCENT}%: vale na hora, sem aprovação.
                        </p>
                      ) : (
                        <p className="mt-1.5 rounded-lg bg-amber-50 px-2.5 py-1.5 text-[10.5px] font-semibold text-amber-900">
                          Acima de {SELLER_DISCOUNT_AUTO_PERCENT}% (máximo {SELLER_DISCOUNT_MAX_PERCENT}%): vai para aprovação da Suzi ou do José, que recebem um aviso no celular.
                        </p>
                      ))}
                    {lineQuoteErrors[line.id] && (
                      <p className="mt-1.5 rounded-lg bg-amber-50 px-2.5 py-1.5 text-[10px] text-amber-800">
                        {lineQuoteErrors[line.id]}
                      </p>
                    )}
                  </div>
                );
              })}
            </div>

            <div className="mt-2 flex items-center justify-between rounded-xl border border-stone-200 bg-white px-4 py-2 text-stone-900">
              <span className="text-[10px] font-semibold uppercase tracking-wider text-stone-500">
                Subtotal dos produtos
              </span>
              <b className="text-sm">
                {quoteBusy ? "Consultando…" : money.format(productsTotal)}
              </b>
            </div>
            {quoteError && (
              <p className="mt-2 rounded-lg bg-amber-50 px-3 py-2 text-[11px] text-amber-800">
                {quoteError}
              </p>
            )}
          </section>

          <section
            className={`rounded-2xl border border-stone-200 bg-white ${
              isMobileFlow && mobileStep !== 3 ? "hidden" : ""
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
              <div>
                <p className="text-[11.5px] font-bold uppercase tracking-[.08em] text-stone-700">3 · Frete e entrega</p>
                <p className="mt-0.5 text-xs text-stone-600">
                  Escolha como o pedido será recebido.
                </p>
              </div>
              <button type="button" aria-expanded={showTerms} onClick={() => setShowTerms(value => !value)} className="min-h-11 rounded-lg px-3 text-xs font-semibold text-violet-700 hover:bg-violet-50">
                {showTerms ? "Ocultar campos opcionais" : "Mais condições do pedido"}
              </button>
            </div>

              <div className="grid gap-3 border-t p-4 sm:grid-cols-2">
                {isDistributor && !isSample ? (
                  <div className="sm:col-span-2">
                    <p className="mb-2 text-[10px] font-semibold text-stone-600">
                      Como o distribuidor quer receber?
                    </p>
                    <div className="grid gap-2 sm:grid-cols-3">
                      {(
                        [
                          [
                            "CUSTOMER",
                            "Cotar pela Bispo",
                            "Comparamos as opções. O frete escolhido entra no pedido e no Pix.",
                          ],
                          [
                            "PICKUP",
                            "Retirar na Bispo",
                            "O distribuidor agenda a retirada em nossa empresa, sem frete no pedido.",
                          ],
                          [
                            "CUSTOMER_CARRIER",
                            "Transportadora própria",
                            "O distribuidor indica e contrata a transportadora por sua conta e risco.",
                          ],
                        ] as const
                      ).map(([value, title, detail]) => (
                        <button
                          key={value}
                          type="button"
                          aria-pressed={freightResponsibility === value}
                          onClick={() => setFreightResponsibility(value)}
                          className={`rounded-xl border p-3 text-left transition ${freightResponsibility === value ? "border-emerald-800 bg-emerald-50 ring-1 ring-emerald-800" : "border-stone-200 bg-white hover:border-stone-400"}`}
                        >
                          <span className="block text-xs font-bold text-stone-900">
                            {title}
                          </span>
                          <span className="mt-1 block text-[10px] leading-4 text-stone-500">
                            {detail}
                          </span>
                        </button>
                      ))}
                    </div>
                  </div>
                ) : (
                  <div className="sm:col-span-2">
                    <p className="mb-2 text-xs font-semibold text-stone-600">Condição do frete</p>
                    <div className="grid gap-2 sm:grid-cols-3">
                      {([
                        ["CUSTOMER", "Por conta do cliente", "O cliente assume o frete do pedido."],
                        ["BISPO", "Por conta da Bispo", "A Bispo assume o custo do transporte."],
                        ["PICKUP", "Retirar na Bispo", "Retirada na Bispo Coffees, sem frete no pedido."],
                      ] as const).filter(([value]) => value !== "CUSTOMER" || !isSample || isExport).map(([value, title, detail]) => (
                        <button key={value} type="button" aria-pressed={freightResponsibility === value} onClick={() => setFreightResponsibility(value)} className={`min-h-20 rounded-xl border p-3 text-left transition ${freightResponsibility === value ? "border-emerald-800 bg-emerald-50 ring-1 ring-emerald-800" : "border-stone-200 bg-white hover:border-stone-400"}`}>
                          <span className="block text-xs font-bold text-stone-900">{title}</span>
                          <span className="mt-1 block text-[10px] leading-4 text-stone-500">{detail}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                )}
                <Field label="Entrega prevista">
                  <input
                    type="date"
                    value={expectedDeliveryDate}
                    onChange={(event) =>
                      setExpectedDeliveryDate(event.target.value)
                    }
                  />
                </Field>
                {allowsManualFreight && (
                  <Field label="Valor do frete · opcional">
                    <input
                      type="number"
                      inputMode="decimal"
                      min="0"
                      step="0.01"
                      value={manualFreight}
                      onChange={(event) => setManualFreight(event.target.value)}
                      placeholder="Ex.: 850,00 · mesma moeda dos produtos, entra no total"
                      aria-invalid={manualFreightInvalid}
                    />
                  </Field>
                )}
                {freightResponsibility === "CUSTOMER_CARRIER" && (
                  <Field label="Transportadora indicada pelo distribuidor">
                    <input
                      value={carrierName}
                      onChange={(event) => setCarrierName(event.target.value)}
                      placeholder="Nome da transportadora · obrigatório"
                    />
                  </Field>
                )}
                {!isDistributor &&
                  !usesPlatformShipping &&
                  freightResponsibility &&
                  freightResponsibility !== "PICKUP" && (
                    <Field label="Transportadora">
                      <input
                        value={carrierName}
                        onChange={(event) => setCarrierName(event.target.value)}
                        placeholder="Opcional / a definir"
                      />
                    </Field>
                  )}
                {isDistributor &&
                  freightResponsibility === "CUSTOMER_CARRIER" && (
                    <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-[10px] leading-4 text-amber-900 sm:col-span-2">
                      A contratação, o pagamento, o seguro, a coleta e o risco
                      do transporte ficam sob responsabilidade do distribuidor.
                      A Bispo entregará a mercadoria à transportadora indicada
                      mediante identificação e agendamento.
                    </div>
                  )}
                {isDistributor && freightResponsibility === "PICKUP" && (
                  <div className="rounded-xl border border-stone-200 bg-stone-50 p-3 text-[10px] leading-4 text-stone-600 sm:col-span-2">
                    A retirada será agendada após a liberação financeira e
                    fiscal. O pedido não terá valor de frete.
                  </div>
                )}
                {showTerms && !isSample && (
                  <div className="rounded-xl border border-violet-100 bg-violet-50/30 p-3 sm:col-span-2">
                    <p className="text-[10px] font-bold uppercase tracking-wider text-violet-700">
                      Parceiro/corretor e comissão · opcional
                    </p>
                    <p className="mt-1 text-[10px] text-stone-500">
                      Selecione um parceiro habilitado como corretor comercial.
                      O frete nunca entra na comissão.
                    </p>
                    <div className="mt-3 grid gap-3 sm:grid-cols-[1fr_170px_150px_170px]">
                      <Field label="Parceiro/corretor">
                        <select
                          value={brokerId}
                          onChange={(event) => {
                            setBrokerId(event.target.value);
                            if (!event.target.value) {
                              setBrokerCommissionPercent("");
                              setBrokerCommissionPerPackage("");
                            }
                          }}
                        >
                          <option value="">Sem parceiro/corretor</option>
                          {brokers.map((broker) => (
                            <option key={broker.id} value={broker.id}>
                              {broker.tradeName || broker.name}
                            </option>
                          ))}
                        </select>
                      </Field>
                      <Field label="Forma da comissão">
                        <select
                          disabled={!brokerId}
                          value={brokerCommissionMode}
                          onChange={(event) =>
                            setBrokerCommissionMode(
                              event.target.value as
                                "PERCENTAGE" | "PER_PACKAGE",
                            )
                          }
                        >
                          <option value="PERCENTAGE">Percentual</option>
                          <option value="PER_PACKAGE">Valor por pacote</option>
                        </select>
                      </Field>
                      {brokerCommissionMode === "PERCENTAGE" ? (
                        <Field label="Comissão (%)">
                          <input
                            type="number"
                            min="0"
                            max="100"
                            step="0.01"
                            disabled={!brokerId}
                            value={brokerCommissionPercent}
                            onChange={(event) =>
                              setBrokerCommissionPercent(event.target.value)
                            }
                            placeholder="0,00"
                          />
                        </Field>
                      ) : (
                        <Field label="Valor por pacote">
                          <input
                            type="number"
                            min="0"
                            step="0.01"
                            disabled={!brokerId}
                            value={brokerCommissionPerPackage}
                            onChange={(event) =>
                              setBrokerCommissionPerPackage(event.target.value)
                            }
                            placeholder="R$ 0,00"
                          />
                        </Field>
                      )}
                      <div>
                        <p className="mb-1.5 text-[10px] font-semibold text-stone-600">
                          Valor a pagar
                        </p>
                        <div className="rounded-xl border bg-white px-3 py-3 text-sm font-bold">
                          {money.format(brokerCommission)}
                        </div>
                      </div>
                    </div>
                    {brokerId && brokerCommissionMode === "PER_PACKAGE" && (
                      <p className="mt-2 text-[10px] text-stone-500">
                        {totalPackages} pacote(s) ×{" "}
                        {money.format(Number(brokerCommissionPerPackage || 0))}{" "}
                        por pacote.
                      </p>
                    )}
                  </div>
                )}
                {usesPlatformShipping && (
                  <div className="sm:col-span-2 rounded-xl border border-emerald-100 bg-emerald-50/50 p-3">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <p className="text-xs font-bold text-emerald-950">
                          Cotação do frete · Melhor Envio
                        </p>
                        <p className="mt-1 text-[10px] text-emerald-800">
                          {isSample
                            ? "O BBOS usa automaticamente a Caixa P padrão e pesquisa as modalidades disponíveis para o CEP do destinatário. O custo fica com a Bispo."
                            : "Informe as medidas reais da caixa. O BBOS consulta todas as modalidades disponíveis para o CEP cadastrado."}
                        </p>
                      </div>
                      <button
                        type="button"
                        disabled={
                          shippingBusy ||
                          quoteBusy ||
                          !completeLines.length ||
                          completeLines.some((line) => !quotes[line.id]) ||
                          !packageBoxes.length ||
                          packageBoxes.some(
                            (box) =>
                              !Number.isFinite(Number(box.widthCm)) ||
                              Number(box.widthCm) <= 0 ||
                              !Number.isFinite(Number(box.heightCm)) ||
                              Number(box.heightCm) <= 0 ||
                              !Number.isFinite(Number(box.lengthCm)) ||
                              Number(box.lengthCm) <= 0,
                          )
                        }
                        onClick={() => void calculateShipping()}
                        className="rounded-lg bg-emerald-950 px-4 py-2.5 text-[11px] font-bold text-white disabled:opacity-40"
                      >
                        {shippingBusy
                          ? "Pesquisando envios…"
                          : shippingQuotes.length
                            ? "Pesquisar novamente"
                            : isSample
                              ? "Pesquisar envio"
                              : "Ver todas as cotações"}
                      </button>
                    </div>
                    <div className="mt-3 rounded-xl border border-emerald-100 bg-white p-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <p className="text-[10px] font-bold uppercase tracking-wider text-stone-500">
                            Volumes da cotação
                          </p>
                          <p className="mt-1 text-[10px] text-stone-500">
                            {isSample
                              ? "Caixa P Bispo padrão: 35 × 22 × 11 cm · até 2,5 kg. O BBOS calcula automaticamente a quantidade de caixas."
                              : "Caixa P Bispo: 35 × 22 × 11 cm · até 2,5 kg. Cada caixa pode ter medidas e peso diferentes."}
                          </p>
                        </div>
                        {!isSample && (
                          <div className="flex flex-wrap gap-2">
                            <button
                              type="button"
                              onClick={() => {
                                setCustomPackage(false);
                                const suggested = Math.max(
                                  1,
                                  Math.ceil(totalWeightGrams / 2500),
                                );
                                setPackageBoxes(
                                  Array.from({ length: suggested }, () =>
                                    newPackageBox(),
                                  ),
                                );
                              }}
                              className={`rounded-lg border px-3 py-2 text-[10px] font-bold ${!customPackage ? "border-emerald-700 bg-emerald-50 text-emerald-900" : "bg-white text-stone-600"}`}
                            >
                              Usar Caixa P
                            </button>
                            <button
                              type="button"
                              onClick={() => setCustomPackage(true)}
                              className={`rounded-lg border px-3 py-2 text-[10px] font-bold ${customPackage ? "border-emerald-700 bg-emerald-50 text-emerald-900" : "bg-white text-stone-600"}`}
                            >
                              Personalizar caixas
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setCustomPackage(true);
                                setPackageBoxes((current) => [
                                  ...current,
                                  newPackageBox(current[current.length - 1]),
                                ]);
                              }}
                              className="rounded-lg bg-emerald-950 px-3 py-2 text-[10px] font-bold text-white"
                            >
                              + Adicionar caixa
                            </button>
                          </div>
                        )}
                      </div>

                      <div className="mt-3 space-y-2">
                        {packageBoxes.map((box, index) => {
                          const automaticKg = packageBoxes.length
                            ? totalWeightGrams / packageBoxes.length / 1000
                            : 0;
                          return (
                            <div
                              key={box.id}
                              className="rounded-xl border border-stone-200 bg-stone-50 p-3"
                            >
                              <div className="mb-2 flex items-center justify-between">
                                <b className="text-[11px] text-stone-800">
                                  Caixa {index + 1}
                                </b>
                                {!isSample && (
                                  <button
                                    type="button"
                                    disabled={packageBoxes.length === 1}
                                    onClick={() => {
                                      setCustomPackage(true);
                                      setPackageBoxes((current) =>
                                        current.filter(
                                          (item) => item.id !== box.id,
                                        ),
                                      );
                                    }}
                                    className="rounded-lg px-2 py-1 text-[10px] font-semibold text-red-700 disabled:opacity-25"
                                  >
                                    Remover
                                  </button>
                                )}
                              </div>
                              <div className="grid gap-2 sm:grid-cols-4">
                                <Field label="Largura (cm)">
                                  <input
                                    type="number"
                                    min="1"
                                    step="1"
                                    value={box.widthCm}
                                    disabled={isSample || !customPackage}
                                    onChange={(event) =>
                                      setPackageBoxes((current) =>
                                        current.map((item) =>
                                          item.id === box.id
                                            ? {
                                                ...item,
                                                widthCm: event.target.value,
                                              }
                                            : item,
                                        ),
                                      )
                                    }
                                  />
                                </Field>
                                <Field label="Altura (cm)">
                                  <input
                                    type="number"
                                    min="1"
                                    step="1"
                                    value={box.heightCm}
                                    disabled={isSample || !customPackage}
                                    onChange={(event) =>
                                      setPackageBoxes((current) =>
                                        current.map((item) =>
                                          item.id === box.id
                                            ? {
                                                ...item,
                                                heightCm: event.target.value,
                                              }
                                            : item,
                                        ),
                                      )
                                    }
                                  />
                                </Field>
                                <Field label="Comprimento (cm)">
                                  <input
                                    type="number"
                                    min="1"
                                    step="1"
                                    value={box.lengthCm}
                                    disabled={isSample || !customPackage}
                                    onChange={(event) =>
                                      setPackageBoxes((current) =>
                                        current.map((item) =>
                                          item.id === box.id
                                            ? {
                                                ...item,
                                                lengthCm: event.target.value,
                                              }
                                            : item,
                                        ),
                                      )
                                    }
                                  />
                                </Field>
                                <Field label="Peso da caixa (kg)">
                                  <input
                                    type="number"
                                    min="0.1"
                                    step="0.1"
                                    value={box.weightKg}
                                    disabled={isSample}
                                    onChange={(event) => {
                                      setCustomPackage(true);
                                      setPackageBoxes((current) =>
                                        current.map((item) =>
                                          item.id === box.id
                                            ? {
                                                ...item,
                                                weightKg: event.target.value,
                                              }
                                            : item,
                                        ),
                                      );
                                    }}
                                    placeholder={
                                      automaticKg > 0
                                        ? `Auto: ${automaticKg.toLocaleString("pt-BR", { maximumFractionDigits: 2 })}`
                                        : "Automático"
                                    }
                                  />
                                </Field>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                      <p className="mt-2 text-[10px] text-stone-500">
                        {isSample
                          ? "A embalagem padrão e a distribuição do peso serão preservadas na cotação, na etiqueta e na expedição."
                          : "Se o peso de uma caixa ficar em branco, o BBOS distribui automaticamente o peso restante do pedido entre as caixas sem peso informado."}
                      </p>
                    </div>
                    {shippingError && (
                      <p className="mt-3 rounded-lg bg-white px-3 py-2 text-[11px] text-red-700">
                        {shippingError}
                      </p>
                    )}
                    {shippingSummary && (
                      <div className="mt-3 grid gap-2 rounded-xl bg-emerald-950 p-3 text-white sm:grid-cols-[1.4fr_.8fr_.8fr]">
                        <div className="flex items-center gap-3">
                          <div>
                            <small className="block text-[9px] uppercase tracking-wider text-emerald-200">
                              Origem
                            </small>
                            <b className="text-xs">
                              {formatPostalCode(
                                shippingSummary.originPostalCode,
                              )}
                            </b>
                          </div>
                          <span className="text-emerald-300">→</span>
                          <div>
                            <small className="block text-[9px] uppercase tracking-wider text-emerald-200">
                              Destino
                            </small>
                            <b className="text-xs">
                              {formatPostalCode(
                                shippingSummary.destinationPostalCode,
                              )}
                            </b>
                          </div>
                        </div>
                        <div>
                          <small className="block text-[9px] uppercase tracking-wider text-emerald-200">
                            Peso
                          </small>
                          <b className="text-xs">
                            {(
                              shippingSummary.weightGrams / 1000
                            ).toLocaleString("pt-BR", {
                              maximumFractionDigits: 3,
                            })}{" "}
                            kg
                          </b>
                        </div>
                        <div>
                          <small className="block text-[9px] uppercase tracking-wider text-emerald-200">
                            Embalagem cotada
                          </small>
                          <b className="text-xs">
                            {shippingSummary.widthCm} ×{" "}
                            {shippingSummary.heightCm} ×{" "}
                            {shippingSummary.lengthCm} cm
                          </b>
                        </div>
                      </div>
                    )}
                    {shippingQuotes.length > 0 && (
                      <div className="mt-3">
                        <div className="mb-2 flex items-center gap-2">
                          <span className="text-[9px] font-bold uppercase tracking-wider text-stone-500">
                            Ordenar por
                          </span>
                          <button
                            type="button"
                            onClick={() => setShippingSort("PRICE")}
                            className={`rounded-full px-3 py-1 text-[10px] font-semibold ${shippingSort === "PRICE" ? "bg-emerald-950 text-white" : "bg-white text-stone-600"}`}
                          >
                            Mais barato
                          </button>
                          <button
                            type="button"
                            onClick={() => setShippingSort("TIME")}
                            className={`rounded-full px-3 py-1 text-[10px] font-semibold ${shippingSort === "TIME" ? "bg-emerald-950 text-white" : "bg-white text-stone-600"}`}
                          >
                            Menor prazo
                          </button>
                        </div>
                        <div className="grid gap-2 lg:grid-cols-2">
                          {sortedShippingQuotes.map((option) => (
                            <label
                              key={option.id}
                              className={`cursor-pointer rounded-xl border p-3 ${shippingQuoteId === option.id ? "border-emerald-700 bg-white ring-1 ring-emerald-700" : "border-emerald-100 bg-white/70"}`}
                            >
                              <input
                                type="radio"
                                name="shipping-quote"
                                value={option.id}
                                checked={shippingQuoteId === option.id}
                                onChange={() => setShippingQuoteId(option.id)}
                                className="sr-only"
                              />
                              <span className="grid items-center gap-3 sm:grid-cols-[1.4fr_1fr_.7fr_.7fr]">
                                <span className="flex min-w-0 items-center gap-2">
                                  {option.carrierLogoUrl ? (
                                    <img
                                      src={option.carrierLogoUrl}
                                      alt=""
                                      className="h-6 w-10 object-contain"
                                    />
                                  ) : (
                                    <span className="flex h-7 w-7 items-center justify-center rounded-full bg-stone-100 text-[9px] font-bold">
                                      {option.carrierName
                                        .slice(0, 2)
                                        .toUpperCase()}
                                    </span>
                                  )}
                                  <span className="min-w-0">
                                    <b className="block truncate text-xs text-stone-900">
                                      {option.carrierName}
                                    </b>
                                    <small className="block truncate text-[10px] text-stone-500">
                                      {option.serviceName}
                                    </small>
                                  </span>
                                </span>
                                <small className="text-[10px] text-stone-500">
                                  {option.postingType}
                                </small>
                                <small className="text-[10px] font-semibold text-stone-700">
                                  Até {option.deliveryDays} dias úteis
                                </small>
                                <b className="whitespace-nowrap text-right text-xs text-stone-900">
                                  {money.format(option.priceCents / 100)}
                                </b>
                              </span>
                            </label>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                )}
                {showTerms && <Field label="Referência / PO do cliente">
                  <input
                    value={customerReference}
                    onChange={(event) =>
                      setCustomerReference(event.target.value)
                    }
                    placeholder="Opcional"
                  />
                </Field>}
                {isExport && (
                  <>
                    <div className="sm:col-span-2">
                      <p className="mb-2 text-xs font-semibold text-stone-600">Transporte internacional</p>
                      <div className="grid grid-cols-3 gap-2">
                        {EXPORT_MODES.map((mode) => (
                          <button
                            key={mode.value}
                            type="button"
                            aria-pressed={exportMode === mode.value}
                            onClick={() => {
                              setExportMode(mode.value);
                            }}
                            className={`rounded-xl border px-3 py-2.5 text-xs font-bold transition ${exportMode === mode.value ? "border-emerald-800 bg-emerald-50 text-stone-900 ring-1 ring-emerald-800" : "border-stone-200 bg-white text-stone-700 hover:border-stone-400"}`}
                          >
                            {mode.label}
                          </button>
                        ))}
                      </div>
                    </div>
                    <Field label="Origem">
                      <input
                        value={exportOrigin}
                        onChange={(event) => setExportOrigin(event.target.value)}
                        placeholder={EXPORT_MODES.find((mode) => mode.value === exportMode)?.origin ?? "Escolha o transporte"}
                      />
                    </Field>
                    <Field label="Destino">
                      <input
                        value={exportDestination}
                        onChange={(event) => setExportDestination(event.target.value)}
                        placeholder={EXPORT_MODES.find((mode) => mode.value === exportMode)?.destination ?? "Escolha o transporte"}
                      />
                    </Field>
                    <Field label="Código de rastreio · opcional">
                      <input
                        value={exportTrackingCode}
                        maxLength={60}
                        onChange={(event) => setExportTrackingCode(event.target.value)}
                        placeholder="AWB ou código da transportadora · pode informar depois"
                      />
                    </Field>
                    <Field label="Incoterm">
                      <select
                        value={incoterm}
                        disabled={!exportMode}
                        onChange={(event) => setIncoterm(event.target.value)}
                      >
                        <option value="">{exportMode ? "Selecione" : "Escolha o transporte"}</option>
                        {incotermsForMode(exportMode).map((term) => (
                          <option key={term} value={term}>{term}</option>
                        ))}
                      </select>
                      {incoterm && (
                        <small className="mt-1 block text-[9px] font-normal leading-4 text-stone-500">
                          {INCOTERM_HINT[incoterm]}
                          {incotermLocation ? ` Fica: ${incoterm} ${incotermLocation}.` : ""}
                        </small>
                      )}
                      {incoterm && exportMode && exportMode !== "SEA" && SEA_EQUIVALENT[incoterm] && (
                        <small className="mt-1 block text-[9px] font-semibold leading-4 text-amber-700">
                          {incoterm} é termo marítimo nas Incoterms 2020; no {exportModeLabel.toLowerCase()} o equivalente é {SEA_EQUIVALENT[incoterm]}. Pode usar {incoterm} se o contrato pede.
                        </small>
                      )}
                    </Field>
                    <Field label="Moeda da tabela">
                      <input value={orderCurrency} readOnly />
                    </Field>
                    {isSample && (
                      <Field
                        label={`Valor aduaneiro declarado (${orderCurrency})`}
                      >
                        <input
                          type="number"
                          min="0.01"
                          step="0.01"
                          value={customsDeclaredValue}
                          onChange={(event) =>
                            setCustomsDeclaredValue(event.target.value)
                          }
                          placeholder="Ex.: 10,00"
                        />
                        <small className="mt-1 block text-[9px] font-normal leading-4 text-stone-500">
                          Sem cobrança comercial. Usado somente para alfândega e
                          NF-e.
                        </small>
                      </Field>
                    )}
                    {orderCurrency !== "BRL" && (
                      <>
                        <Field label={`Cotação 1 ${orderCurrency} em BRL`}>
                          <input
                            type="number"
                            min="0.000001"
                            step="0.000001"
                            value={exchangeRateToBrl}
                            onChange={(event) =>
                              setExchangeRateToBrl(event.target.value)
                            }
                            placeholder="Ex.: 5,750000"
                          />
                        </Field>
                        <Field label="Data da cotação">
                          <input
                            type="date"
                            value={exchangeRateDate}
                            onChange={(event) =>
                              setExchangeRateDate(event.target.value)
                            }
                          />
                        </Field>
                      </>
                    )}
                  </>
                )}
                {showTerms && <label className="block text-xs font-semibold sm:col-span-2">
                  Observações comerciais
                  <textarea
                    rows={2}
                    value={notes}
                    onChange={(event) => setNotes(event.target.value)}
                    className="mt-2 w-full rounded-xl border px-3 py-3 text-sm"
                    placeholder="Somente o que precisa aparecer no pedido..."
                  />
                </label>}
              </div>
          </section>

          {isMobileFlow && mobileStep === 4 && (
            <section className="overflow-hidden rounded-2xl border border-stone-200 bg-white">
              <div className="bg-gradient-to-r from-[#123b35] via-[#155e55] to-[#0e7490] p-4 text-white">
                <p className="text-[10px] font-bold uppercase tracking-[.18em] text-white/65">
                  Pedido pronto para conferência
                </p>
                <div className="mt-2 flex items-end justify-between gap-3">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-bold">
                      {customer?.name}
                    </p>
                    <p className="mt-1 text-[11px] text-white/70">
                      {orderPurpose} · {totalPackages} pacote(s)
                    </p>
                  </div>
                  <strong className="shrink-0 text-xl">
                    {isSample ? "Amostra" : money.format(orderTotal)}
                  </strong>
                </div>
              </div>
              <div className="divide-y divide-stone-100 px-4">
                {completeLines.map((line) => {
                  const variant = variants.find(
                    (candidate) =>
                      candidate.productVariantId === line.variantId,
                  );
                  const pricing = pricedLines.find(
                    (item) => item.line.id === line.id,
                  )?.pricing;
                  return (
                    <div
                      key={line.id}
                      className="flex items-center justify-between gap-3 py-3 text-xs"
                    >
                      <span className="min-w-0">
                        <b className="block truncate">{variant?.product}</b>
                        <span className="text-stone-400">
                          {variant
                            ? presentationLabel(variant.presentationGrams)
                            : ""}{" "}
                          · {line.quantity} un.
                        </span>
                      </span>
                      <b className="shrink-0">
                        {isSample
                          ? "Sem cobrança"
                          : money.format(
                              line.quantity *
                                Number(pricing?.finalUnitPrice ?? 0),
                            )}
                      </b>
                    </div>
                  );
                })}
              </div>
              <div className="grid grid-cols-2 gap-2 bg-[#fbfaf7] p-3 text-[11px]">
                <div className="rounded-xl bg-white p-3">
                  <span className="text-stone-400">Pagamento</span>
                  <b className="mt-1 block">
                    {isSample
                      ? "Sem cobrança"
                      : isTerm
                        ? paymentTerms
                        : "À vista"}
                  </b>
                </div>
                <div className="rounded-xl bg-white p-3">
                  <span className="text-stone-400">Entrega</span>
                  <b className="mt-1 block">
                    {freightLabels[freightResponsibility] ?? "A combinar"}
                  </b>
                </div>
              </div>
            </section>
          )}

          {(!isMobileFlow || mobileStep === 4) && isTerm && health && (
            <p
              className={`rounded-xl px-3 py-2 text-xs ${isDelinquent ? "bg-red-50 text-red-800" : usesPixFallback ? "bg-amber-50 text-amber-800" : "bg-stone-50 text-stone-500"}`}
            >
              {isDelinquent
                ? `Cliente inadimplente: ${overdueCount} título(s) vencido(s), total de ${money.format(overdueAmount)}. O pedido será salvo aguardando autorização de José ou Suzi, que serão notificados.`
                : usesPixFallback
                  ? `Sem crédito suficiente para esta compra. Ao confirmar, o cliente receberá o Pix automaticamente; o pedido só avançará depois do pagamento.`
                  : `Após este pedido, restariam ${money.format(after)} de crédito disponível.`}
            </p>
          )}
          </div>
          {!isMobileFlow && (
            <aside aria-label="Resumo do pedido" className="mt-3 space-y-3 md:sticky md:top-0 md:mt-0">
              <section className="rounded-2xl border border-stone-200 bg-[#fcfcfb] p-4">
                <p className="text-[11px] font-bold uppercase tracking-[.08em] text-stone-500">Resumo</p>
                <dl className="mt-2 space-y-1.5 text-[12.5px]">
                  <div className="flex justify-between gap-2"><dt className="text-stone-500">{completeLines.length} item(ns) · {totalPackages} pacote(s){totalWeightGrams ? ` · ${(totalWeightGrams / 1000).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} kg` : ""}</dt><dd className="font-semibold">{isSample ? "Sem cobrança" : money.format(productsTotal)}</dd></div>
                  <div className="flex justify-between gap-2"><dt className="text-stone-500">Frete</dt><dd className="font-semibold">{freightAmount ? money.format(freightAmount) : freightLabels[freightResponsibility] ?? "A combinar"}</dd></div>
                  <div className="flex justify-between gap-2"><dt className="text-stone-500">Pagamento</dt><dd className="font-semibold">{isSample ? "Sem cobrança" : isTerm ? paymentTerms || "A prazo" : "À vista"}</dd></div>
                  <div className="mt-1 flex justify-between gap-2 border-t border-stone-200 pt-2 text-[16px] font-extrabold"><dt>Total</dt><dd>{isSample ? "Amostra" : money.format(orderTotal)}</dd></div>
                  {isTerm && health && <div className="flex justify-between gap-2"><dt className="text-stone-500">Crédito livre depois</dt><dd className={`font-semibold ${exceeds || isDelinquent ? "text-amber-700" : ""}`}>{money.format(after)}</dd></div>}
                </dl>
              </section>
              <section className="rounded-2xl border border-stone-200 bg-white p-4">
                <p className="text-[11px] font-bold uppercase tracking-[.08em] text-stone-500">Para criar</p>
                <ul className="mt-2 space-y-1.5 text-[12.5px]">
                  {[
                    { ok: Boolean(customerId), text: customer ? `Cliente: ${customer.name}` : "Escolher o cliente" },
                    { ok: completeLines.length > 0 && !hasInvalidSelectedLine, text: completeLines.length ? `${completeLines.length} produto(s) no pedido` : "Adicionar ao menos um produto" },
                    { ok: completeLines.length > 0 && !quoteBusy && !saveBlockedReason?.toLowerCase().includes("preço"), text: quoteBusy ? "Consultando preços…" : "Preços conferidos" },
                    { ok: !saveBlockedReason, text: saveBlockedReason && customerId && completeLines.length ? saveBlockedReason : "Entrega e pagamento definidos" },
                  ].map((item) => (
                    <li key={item.text} className="flex gap-2">
                      <span aria-hidden className={`font-extrabold ${item.ok ? "text-[#1f6b4f]" : "text-amber-600"}`}>{item.ok ? "✓" : "○"}</span>
                      <span className={item.ok ? "text-stone-700" : "text-stone-900"}>{item.text}</span>
                    </li>
                  ))}
                </ul>
                {isTerm && (isDelinquent || usesPixFallback) && (
                  <p className="mt-2 rounded-lg bg-amber-50 px-2.5 py-1.5 text-[11.5px] text-amber-800">{isDelinquent ? "Cliente com título vencido: vai para autorização de José ou Suzi." : "Sem crédito suficiente: o cliente recebe o Pix e o pedido avança após o pagamento."}</p>
                )}
              </section>
            </aside>
          )}
        </div>

        <footer className="shrink-0 space-y-2 border-t bg-white/95 px-3 pb-[max(.75rem,env(safe-area-inset-bottom))] pt-3 shadow-[0_-8px_24px_rgba(0,0,0,0.06)] backdrop-blur sm:px-5 sm:pb-3">
          {error && (
            <p
              role="alert"
              className="rounded-xl bg-red-50 p-3 text-xs text-red-700"
            >
              {error}
            </p>
          )}
          {(!isMobileFlow || mobileStep >= 3) &&
            usesPlatformShipping &&
            selectedShippingQuote && (
              <div className="flex items-center justify-between rounded-xl bg-stone-50 px-3 py-2 text-xs">
                <span className="text-stone-500">
                  {isSample
                    ? `Custo do envio assumido pela Bispo: ${money.format(selectedShippingQuote.priceCents / 100)}`
                    : "Produtos + frete escolhido na plataforma"}
                </span>
                <b>
                  {isSample
                    ? "Sem cobrança de frete"
                    : money.format(orderTotal)}
                </b>
              </div>
            )}
          {(!isMobileFlow || mobileStep === 4) && saveBlockedReason && (
            // Before the first product there is nothing wrong yet: a quiet hint, not an alert.
            <p
              className={
                !customerId || !completeLines.length
                  ? "px-1 text-[11px] text-stone-500"
                  : "rounded-xl bg-amber-50 px-3 py-2 text-[11px] text-amber-800"
              }
            >
              {!customerId ? "Escolha o cliente para começar." : saveBlockedReason}
            </p>
          )}
          <div className="flex gap-2">
            {(!isMobileFlow || mobileStep === 1) && (
              <button
                type="button"
                onClick={requestClose}
                className="min-h-12 shrink-0 rounded-xl border border-stone-300 bg-white px-4 text-xs font-bold text-stone-700"
              >
                Cancelar
              </button>
            )}
            {isMobileFlow && mobileStep > 1 && (
              <button
                type="button"
                onClick={() => goToMobileStep((mobileStep - 1) as 1 | 2 | 3)}
                className="min-h-12 shrink-0 rounded-xl border border-stone-200 bg-white px-4 text-xs font-bold text-stone-700"
              >
                Voltar
              </button>
            )}
            <button
              disabled={
                (!isMobileFlow || mobileStep === 4) &&
                Boolean(saveBlockedReason)
              }
              onClick={() =>
                void (isMobileFlow && mobileStep < 4
                  ? advanceMobileStep()
                  : submit())
              }
              className="min-h-12 flex-1 rounded-xl bg-forest-900 px-4 text-xs font-bold text-white shadow-[0_8px_24px_rgba(18,59,53,.18)] disabled:bg-stone-100 disabled:text-stone-500 disabled:shadow-none"
            >
              {isMobileFlow && mobileStep < 4
                ? mobileStep === 1
                  ? "Continuar para produtos"
                  : mobileStep === 2
                    ? "Continuar para entrega"
                    : "Revisar pedido"
                : isSample
                  ? "Criar pedido de amostra"
                  : "Criar pedido"}
            </button>
          </div>
        </footer>

        {discardConfirmationOpen && (
          <div className="absolute inset-0 z-20 flex items-end bg-black/35 p-3 sm:items-center sm:justify-center">
            <section
              role="alertdialog"
              aria-modal="true"
              aria-labelledby="discard-order-title"
              aria-describedby="discard-order-description"
              className="w-full rounded-3xl bg-white p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] shadow-2xl sm:max-w-md"
            >
              <h3 id="discard-order-title" className="text-lg font-bold">
                Descartar este lançamento?
              </h3>
              <p
                id="discard-order-description"
                className="mt-2 text-sm leading-6 text-stone-600"
              >
                As informações preenchidas neste pedido ainda não foram salvas.
              </p>
              <div className="mt-5 grid grid-cols-2 gap-2">
                <button
                  type="button"
                  autoFocus
                  onClick={() => setDiscardConfirmationOpen(false)}
                  className="min-h-12 rounded-xl border border-stone-300 bg-white px-4 text-sm font-bold text-stone-700"
                >
                  Continuar preenchendo
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  className="min-h-12 rounded-xl bg-red-700 px-4 text-sm font-bold text-white"
                >
                  Descartar e sair
                </button>
              </div>
            </section>
          </div>
        )}
      </aside>
    </div>,
    document.body,
  );
}

function CreditContext({
  loading,
  limit,
  used,
  available,
  utilization,
  orderTotal,
  after,
  exceeds,
  status,
  reviewPending,
  overdueCount,
  overdueAmount,
  maxDaysOverdue,
}: {
  loading: boolean;
  limit: number;
  used: number;
  available: number;
  utilization: number;
  orderTotal: number;
  after: number;
  exceeds: boolean;
  status?: string;
  reviewPending?: boolean;
  overdueCount: number;
  overdueAmount: number;
  maxDaysOverdue: number;
}) {
  if (loading) {
    return (
      <div className="rounded-2xl border bg-stone-50 p-4 text-xs text-stone-500">
        Consultando crédito do cliente…
      </div>
    );
  }

  return (
    <div
      className={`rounded-2xl border p-4 ${exceeds ? "border-red-200 bg-red-50" : "border-violet-100 bg-violet-50/60"}`}
    >
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-[10px] font-black uppercase tracking-[.14em] text-violet-700">
            Linha de crédito vigente
          </p>
          <p className="mt-1 text-xs text-stone-500">
            Status:{" "}
            {status === "APPROVED"
              ? "Aprovado"
              : status === "UNDER_REVIEW"
                ? "Em análise"
                : status === "REJECTED"
                  ? "Reprovado"
                  : "Não analisado"}
            {reviewPending ? " · revisão de limite pendente" : ""}
          </p>
        </div>
        <CreditCard size={18} className="text-violet-600" />
      </div>

      <div className="mt-4 grid grid-cols-3 gap-2">
        <MiniCredit label="Limite" value={money.format(limit)} />
        <MiniCredit label="Utilizado" value={money.format(used)} />
        <MiniCredit label="Disponível" value={money.format(available)} />
      </div>

      <div className="mt-3">
        <div className="mb-1 flex items-center justify-between text-[10px] text-stone-500">
          <span>Utilização</span>
          <strong>{Math.round(utilization)}%</strong>
        </div>
        <div className="h-2 overflow-hidden rounded-full bg-white">
          <div
            className="h-full rounded-full bg-violet-500"
            style={{ width: `${Math.min(100, utilization)}%` }}
          />
        </div>
      </div>

      {orderTotal > 0 && (
        <div
          className={`mt-3 rounded-xl px-3 py-2 text-xs ${exceeds ? "bg-red-100 text-red-800" : "bg-white text-stone-600"}`}
        >
          {exceeds
            ? `Pedido acima do disponível em ${money.format(orderTotal - available)}.`
            : `Impacto do pedido: crédito restante ${money.format(after)}.`}
        </div>
      )}
      {overdueCount > 0 && (
        <div className="mt-3 rounded-xl bg-red-100 px-3 py-2 text-xs font-semibold text-red-800">
          Inadimplência: {overdueCount} título(s), {money.format(overdueAmount)}
          {maxDaysOverdue > 0 ? ` · até ${maxDaysOverdue} dias em atraso` : ""}.
          Venda a prazo exige autorização de José ou Suzi.
        </div>
      )}
    </div>
  );
}

function MiniCredit({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl bg-white p-2.5">
      <p className="text-[9px] uppercase tracking-wider text-stone-400">
        {label}
      </p>
      <p className="mt-1 text-xs font-bold text-stone-800">{value}</p>
    </div>
  );
}

function OrderDrawer({
  order,
  onClose,
  onChanged,
  canEdit,
  canOperate,
  actorRole,
  canCompleteDelivery,
  canPrepareReexpedition,
  onEdit,
}: {
  order: Order;
  onClose: () => void;
  onChanged: () => Promise<void>;
  canEdit: boolean;
  canOperate: boolean;
  actorRole: string;
  canCompleteDelivery: boolean;
  canPrepareReexpedition: boolean;
  onEdit: () => void;
}) {
  const isSignaOrder = order.orderType !== "SAMPLE" && (order.customer.name.trim().toLowerCase() === "signa coffee" || (order.createdByStorefrontPartner?.portalAccessLevel === "DISTRIBUTOR" && order.createdByStorefrontPartner.name.trim().toLowerCase() === "signa coffee"));
  const [mode, setMode] = useState<"INTERNAL" | "CLIENT">("INTERNAL");
  const [requests, setRequests] = useState<DiscountRequest[]>([]);
  const [discountPercent, setDiscountPercent] = useState("");
  const [rationale, setRationale] = useState("");
  const [selectedItemId, setSelectedItemId] = useState(
    order.items[0]?.id ?? "",
  );
  const [quote, setQuote] = useState<Quote | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const [fulfillment, setFulfillment] = useState<ShipmentInfo | null>(() =>
    order.shipment
      ? {
          ...order.shipment,
          hasUnresolvedDeliveryException: hasOpenDeliveryException(order),
        }
      : null,
  );
  const [fulfillmentBusy, setFulfillmentBusy] = useState(false);
  const [posting, setPosting] = useState<PostingAgencyResponse | null>(null);
  const [postingBusy, setPostingBusy] = useState(false);
  const [manualPix, setManualPix] = useState<ManualPixInfo | null>(null);
  const [manualPixOpen, setManualPixOpen] = useState(false);
  const [manualPixBusy, setManualPixBusy] = useState(false);
  const [manualPixError, setManualPixError] = useState("");
  const [manualPixAccountId, setManualPixAccountId] = useState("");
  const [manualPixReference, setManualPixReference] = useState("");
  const [manualPixPaidAt, setManualPixPaidAt] = useState(localDateTimeValue);
  const [termApproval, setTermApproval] = useState<TermCreditApproval | null>(
    null,
  );
  const [termApprovalNote, setTermApprovalNote] = useState("");
  const [billingSummary, setBillingSummary] = useState<{
    paymentType: string;
    paymentTerms?: string | null;
    dueDate?: string | null;
    amount?: number | null;
    openAmount?: number | null;
    status?: string | null;
    payments?: Array<{ amount: number; paidAt: string; method?: string | null }>;
    billingPdfAvailable?: boolean;
  } | null>(null);
  const [termCorrectionBusy, setTermCorrectionBusy] = useState(false);
  const [termCorrectionError, setTermCorrectionError] = useState("");
  const [termCorrectionReason, setTermCorrectionReason] = useState("");
  const [termCorrectionOpen, setTermCorrectionOpen] = useState(false);
  const [qtyFixOpen, setQtyFixOpen] = useState(false);
  const [qtyFix, setQtyFix] = useState<Record<string, string>>({});
  const [qtyFixReason, setQtyFixReason] = useState("");
  const [qtyFixBusy, setQtyFixBusy] = useState(false);
  const [qtyFixError, setQtyFixError] = useState("");

  useEffect(() => {
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previousOverflow;
    };
  }, []);

  const shipmentStep = shipmentProgressIndex(fulfillment, order.status);
  const shipmentProgress = Math.round(
    (shipmentStep / (shipmentProgressSteps.length - 1)) * 100,
  );
  const shipmentHasException =
    !overdueTerminalStatuses.has(order.status) &&
    fulfillment?.reexpeditionStatus !== "LABEL_CREATED" &&
    (fulfillment?.status === "EXCEPTION" ||
      fulfillment?.hasUnresolvedDeliveryException === true);
  const shipmentIsCancelled = fulfillment?.status === "CANCELLED";
  const fiscalDocumentUrl =
    fulfillment?.fiscalPdfUrl || fulfillment?.fiscalDanfeUrl || null;
  const printableLabelUrl =
    fulfillment?.printableLabelUrl || fulfillment?.labelUrl || null;
  // Frete cobrado pela transportadora diferente do cotado: etiqueta parada.
  const freightChange =
    fulfillment?.status === "EXCEPTION" && !printableLabelUrl
      ? (() => {
          const quoted = Number(fulfillment.metadata?.priceChanged?.expectedCents ?? fulfillment.providerPriceCents ?? 0);
          const actual = Number(fulfillment.metadata?.priceChanged?.remoteCents ?? fulfillment.metadata?.cartPriceCents ?? 0);
          return quoted > 0 && actual > 0 && actual !== quoted ? { quoted, actual } : null;
        })()
      : null;
  const acceptFreight = async () => {
    if (!freightChange) return;
    setFulfillmentBusy(true);
    setError("");
    try {
      const response = await fetch(`${salesOrdersApi()}/${order.id}/shipment/accept-price`, {
        method: "POST",
        credentials: "include",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ acceptedCents: freightChange.actual }),
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(payload.message ?? "Não foi possível aceitar o novo frete.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Não foi possível aceitar o novo frete.");
      setFulfillmentBusy(false);
      return;
    }
    setFulfillmentBusy(false);
    await generateLabel();
  };
  const originalFiscalDocumentUrl =
    fulfillment?.reexpeditionOriginalFiscalPdfUrl ||
    fulfillment?.reexpeditionOriginalFiscalDanfeUrl ||
    null;
  const returnFiscalDocumentUrl =
    fulfillment?.reexpeditionReturnFiscalPdfUrl ||
    fulfillment?.reexpeditionReturnFiscalDanfeUrl ||
    null;
  const replacementFiscalDocumentUrl =
    fulfillment?.reexpeditionReplacementFiscalPdfUrl ||
    fulfillment?.reexpeditionReplacementFiscalDanfeUrl ||
    null;

  const selectedItem =
    order.items.find((item) => item.id === selectedItemId) ?? order.items[0];

  const loadRequests = async () => {
    const response = await fetch(
      `${salesOrdersApi()}/${order.id}/discount-requests`,
      {
        credentials: "include",
        cache: "no-store",
      },
    );
    if (response.ok) setRequests(await response.json());
  };

  useEffect(() => {
    void loadRequests();
  }, [order.id]);

  const correctQuantities = async () => {
    if (qtyFixBusy) return;
    setQtyFixBusy(true);
    setQtyFixError("");
    try {
      const items = order.items.map((item) => ({ itemId: item.id, quantity: Number(qtyFix[item.id] ?? item.quantity) }));
      const response = await fetch(`${salesOrdersApi()}/${order.id}/correct-quantities`, {
        method: "PATCH", credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ items, reason: qtyFixReason.trim() }),
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(payload.message ?? "Não foi possível corrigir as quantidades.");
      setQtyFixOpen(false);
      setQtyFixReason("");
      await loadBillingSummary();
      await onChanged();
    } catch (cause) {
      setQtyFixError(cause instanceof Error ? cause.message : "Falha ao corrigir as quantidades.");
    } finally {
      setQtyFixBusy(false);
    }
  };
  const loadBillingSummary = async () => {
    const response = await fetch(`${salesOrdersApi()}/${order.id}/billing/summary`, {
      credentials: "include", cache: "no-store",
    });
    if (response.ok) setBillingSummary(await response.json());
  };
  useEffect(() => {
    void loadBillingSummary();
  }, [order.id, order.paymentType]);
  const correctPaymentTerm = async () => {
    if (termCorrectionBusy || termCorrectionReason.trim().length < 10) return;
    setTermCorrectionBusy(true);
    setTermCorrectionError("");
    try {
      const response = await fetch(`${salesOrdersApi()}/${order.id}/correct-term`, {
        method: "PATCH", credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ days: 14, reason: termCorrectionReason.trim() }),
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(payload.message ?? "Não foi possível corrigir o prazo.");
      setBillingSummary({
        paymentType: "TERM",
        paymentTerms: "14 dias",
        dueDate: payload.dueDate,
        amount: payload.amount,
        openAmount: payload.amount,
        status: "OPEN",
      });
      setTermCorrectionOpen(false);
      await onChanged();
    } catch (cause) {
      setTermCorrectionError(cause instanceof Error ? cause.message : "Falha ao corrigir o vencimento.");
    } finally {
      setTermCorrectionBusy(false);
    }
  };
  const loadTermApproval = async () => {
    if (order.paymentType !== "TERM" || order.orderType === "SAMPLE") {
      setTermApproval(null);
      return;
    }
    const response = await fetch(
      `${salesOrdersApi()}/${order.id}/term-approval`,
      { credentials: "include", cache: "no-store" },
    );
    if (response.ok) setTermApproval(await response.json());
  };

  useEffect(() => {
    void loadTermApproval();
  }, [order.id, order.paymentType, order.orderType]);

  const loadFulfillment = async () => {
    const response = await fetch(
      `${salesOrdersApi()}/${order.id}/fulfillment`,
      {
        credentials: "include",
        cache: "no-store",
      },
    );
    if (response.ok) setFulfillment(await response.json());
  };

  useEffect(() => {
    void loadFulfillment();
    const reexpeditionProcessing =
      Boolean(fulfillment?.reexpeditionId) &&
      !["LABEL_CREATED", "CANCELLED"].includes(
        String(fulfillment?.reexpeditionStatus ?? ""),
      );
    if (
      !["INVOICED", "READY_TO_SHIP"].includes(order.status) &&
      !reexpeditionProcessing
    )
      return;

    const refreshTimer = window.setInterval(() => {
      void loadFulfillment();
    }, 5000);

    return () => window.clearInterval(refreshTimer);
  }, [
    order.id,
    order.status,
    fulfillment?.reexpeditionId,
    fulfillment?.reexpeditionStatus,
  ]);

  const loadPostingAgencies = async () => {
    if (order.shippingProvider !== "MELHOR_ENVIO" || shipmentStep > 0 || shipmentIsCancelled) {
      setPosting(null);
      return;
    }
    setPostingBusy(true);
    try {
      const response = await fetch(
        `${salesOrdersApi()}/${order.id}/posting-agencies`,
        {
          credentials: "include",
          cache: "no-store",
        },
      );
      if (response.ok) setPosting(await response.json());
    } finally {
      setPostingBusy(false);
    }
  };

  useEffect(() => {
    if (canOperate) void loadPostingAgencies();
  }, [canOperate, order.id, order.shippingProvider, shipmentStep, shipmentIsCancelled]);

  useEffect(() => {
    let active = true;
    void fetch(`${salesOrdersApi()}/${order.id}/manual-pix`, {
      credentials: "include",
      cache: "no-store",
    })
      .then(async (response) => {
        if (!active) return;
        if (!response.ok) {
          setManualPix(null);
          return;
        }
        const payload = (await response.json()) as ManualPixInfo;
        setManualPix(payload);
        setManualPixAccountId((current) => {
          if (current && payload.accounts.some((item) => item.id === current))
            return current;
          const preferred =
            payload.accounts.find((item) => /ita[uú]/i.test(item.name)) ??
            payload.accounts[0];
          return preferred?.id ?? "";
        });
      })
      .catch(() => {
        if (active) setManualPix(null);
      });
    return () => {
      active = false;
    };
  }, [order.id]);

  useEffect(() => {
    if (!selectedItem?.productVariantId) {
      setQuote(null);
      return;
    }
    const params = new URLSearchParams({
      customerId: order.customer.id,
      productVariantId: selectedItem.productVariantId,
      quantity: String(selectedItem.quantity),
    });
    void fetch(`${salesOrdersApi()}/quote?${params.toString()}`, {
      credentials: "include",
      cache: "no-store",
    })
      .then(async (response) =>
        response.ok ? setQuote(await response.json()) : setQuote(null),
      )
      .catch(() => setQuote(null));
  }, [
    selectedItem?.productVariantId,
    selectedItem?.quantity,
    order.customer.id,
  ]);

  const requestDiscount = async () => {
    if (!selectedItem) return;
    setBusy(true);
    setError("");
    const response = await fetch(
      `${salesOrdersApi()}/${order.id}/discount-request`,
      {
        method: "POST",
        credentials: "include",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          salesOrderItemId: selectedItem.id,
          discountPercent: Number(discountPercent),
          rationale,
        }),
      },
    );
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) {
      setError(payload.message ?? "Não foi possível solicitar desconto.");
    } else {
      setDiscountPercent("");
      setRationale("");
      await loadRequests();
    }
    setBusy(false);
  };

  const decide = async (requestId: string, decision: "APPROVE" | "REJECT") => {
    setBusy(true);
    setError("");
    const response = await fetch(
      `${salesOrdersApi()}/${order.id}/discount-request/${requestId}/decision`,
      {
        method: "POST",
        credentials: "include",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ decision }),
      },
    );
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) {
      setError(payload.message ?? "Não foi possível decidir a solicitação.");
    } else {
      await loadRequests();
      await onChanged();
    }
    setBusy(false);
  };

  const decideTermApproval = async (decision: "APPROVE" | "REJECT") => {
    setBusy(true);
    setError("");
    const response = await fetch(
      `${salesOrdersApi()}/${order.id}/term-approval/decision`,
      {
        method: "POST",
        credentials: "include",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ decision, note: termApprovalNote }),
      },
    );
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) {
      setError(
        payload.message ?? "Não foi possível registrar a decisão financeira.",
      );
    } else {
      setTermApproval(payload);
      setTermApprovalNote("");
      await onChanged();
    }
    setBusy(false);
  };

  const isTermPayment = billingSummary?.paymentType === "TERM" || order.paymentType === "TERM";
  const paymentDue = billingSummary?.dueDate
    ? new Date(billingSummary.dueDate).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" })
    : null;
  const paymentLabel =
    order.orderType === "SAMPLE"
      ? "Sem cobrança · amostra"
      : isTermPayment
        ? billingSummary?.paymentTerms || order.paymentTermsSnapshot || "A prazo"
        : "À vista";
  // Um quadro de Pagamento só (padrão SAP): Pix pendente e cobrança a prazo juntos.
  const pixPending = Boolean(manualPix && manualPix.eligible && !manualPix.paid);
  const showNextAction = ["CONFIRMED", "RESERVED", "IN_PRODUCTION", "PICKING", "READY_TO_SHIP", "INVOICED", "SHIPPED"].includes(order.status);
  const paymentSettled = Boolean(manualPix?.paid || order.payment?.paidAt || order.payment?.status === "PAID" || (billingSummary?.openAmount != null && billingSummary.openAmount <= 0 && isTermPayment));
  const termOpen = Boolean(isTermPayment && paymentDue && billingSummary?.openAmount != null && billingSummary.openAmount > 0);
  // À vista com saldo em aberto: o PDF de cobrança (com o Pix) também vale.
  const cashOpen = Boolean(!isTermPayment && billingSummary?.billingPdfAvailable && order.orderType !== "SAMPLE");
  // Pagamento parcial: já entrou parte, ainda falta saldo.
  const partialPayments = billingSummary?.openAmount != null && billingSummary.openAmount > 0 ? (billingSummary.payments ?? []) : [];
  const isPartial = partialPayments.length > 0;
  const deliveryLabel = order.expectedDeliveryDate
    ? formatDeliveryDate(order.expectedDeliveryDate)
    : order.estimatedDeliveryDays
      ? `Até ${order.estimatedDeliveryDays} dias úteis após a postagem`
      : "A combinar";
  const freightLabel =
    order.freightResponsibility === "PICKUP"
      ? (freightLabels.PICKUP ?? "Retirada na Bispo Coffees")
      : order.shippingServiceName
        ? [
            order.carrierName,
            order.shippingServiceName,
            Number(order.freight ?? 0) > 0
              ? money.format(Number(order.freight))
              : null,
          ]
            .filter(Boolean)
            .join(" · ")
        : (freightLabels[order.freightResponsibility ?? ""] ?? "A combinar");
  const isPickup = order.freightResponsibility === "PICKUP";
  const canReconcileDeliveredException =
    order.status === "DELIVERED" &&
    (fulfillment?.status === "EXCEPTION" ||
      fulfillment?.hasUnresolvedDeliveryException === true);
  // O vendedor não confirma expedição; num pedido faturado com entrega pela
  // Bispo (fora do Melhor Envio) ele marca "Entregue ao cliente" direto: a API
  // registra expedição e entrega juntas, com o nome dele no histórico.
  const sellerDirectDelivery =
    !canOperate &&
    !isPickup &&
    order.shippingProvider !== "MELHOR_ENVIO" &&
    ["INVOICED", "READY_TO_SHIP"].includes(order.status) &&
    fulfillment?.fiscalStatus === "AUTHORIZED";
  const canFinalizeDelivery =
    canCompleteDelivery &&
    !(order.shippingProvider === "MELHOR_ENVIO" && !isPickup && (fulfillment?.labelUrl || fulfillment?.trackingCode)) &&
    (canReconcileDeliveredException ||
      sellerDirectDelivery ||
      (isPickup
        ? ["INVOICED", "READY_TO_SHIP"].includes(order.status) &&
          fulfillment?.fiscalStatus === "AUTHORIZED"
        : order.status === "SHIPPED"));
  const requested = Number(discountPercent || 0);
  const simulatedPrice = quote
    ? quote.officialUnitPrice * (1 - requested / 100)
    : 0;

  const clientSummary = [
    `PEDIDO ${order.orderNumber ?? order.code}`,
    `Cliente: ${order.customer.name}`,
    "",
    ...order.items.map(
      (item) =>
        `${item.productName} · ${itemQuantityLabel(item.quantity, order.orderType === "SAMPLE")} · ${money.format(Number(item.unitPrice ?? 0))} · ${money.format(Number(item.totalAmount))}`,
    ),
    "",
    `Total: ${money.format(Number(order.totalAmount))}`,
    `Pagamento: ${paymentLabel}`,
    `Frete: ${freightLabel}`,
    `Entrega prevista: ${deliveryLabel}`,
    order.carrierName ? `Transportadora: ${order.carrierName}` : "",
    order.customerReference ? `Referência: ${order.customerReference}` : "",
    order.incoterm
      ? `Incoterm: ${order.incoterm}${order.incotermLocation ? ` · ${order.incotermLocation}` : ""}`
      : "",
    order.customsDeclaredValue
      ? `Valor aduaneiro declarado: ${order.currency || "USD"} ${Number(order.customsDeclaredValue).toFixed(2)} · sem cobrança comercial`
      : "",
    order.notes ? `Observações: ${order.notes}` : "",
  ]
    .filter(Boolean)
    .join("\n");

  const operationalAction = async (
    endpoint: string,
    body: Record<string, unknown> = {},
  ) => {
    setBusy(true);
    setError("");
    try {
      const response = await fetch(
        `${salesOrdersApi()}/${order.id}/${endpoint}`,
        {
          method: "POST",
          credentials: "include",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(body),
        },
      );
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(
          typeof payload.message === "string"
            ? payload.message
            : (payload.message?.message ??
                "Não foi possível avançar o pedido."),
        );
      }
      await onChanged();
      if (endpoint === "invoice") await loadFulfillment();
      return payload as Record<string, unknown>;
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "Não foi possível avançar o pedido.",
      );
      return null;
    } finally {
      setBusy(false);
    }
  };

  const completeDelivery = async (method: "PICKUP" | "MANUAL_DELIVERY") => {
    const pickup = method === "PICKUP";
    const confirmed = window.confirm(
      pickup
        ? "Confirma que este pedido foi retirado ou entregue em mãos? O BBOS registrará a data, o usuário responsável e concluirá o fluxo."
        : "Confirma que este pedido já foi entregue ao cliente? O BBOS registrará a data, o usuário responsável e concluirá o fluxo.",
    );
    if (!confirmed) return;
    await operationalAction("deliver", { method });
  };

  const confirmPicking = async () => {
    const pickedByItem = Object.fromEntries(
      order.items.map((item) => {
        const activeReservation = item.reservations?.find(
          (reservation) => reservation.status === "ACTIVE",
        );
        return [item.id, Number(activeReservation?.quantity ?? item.quantity)];
      }),
    );
    await operationalAction("picking/confirm", { pickedByItem });
  };

  const generateLabel = async () => {
    setFulfillmentBusy(true);
    setError("");
    try {
      const response = await fetch(`${salesOrdersApi()}/${order.id}/label`, {
        method: "POST",
        credentials: "include",
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(
          payload.message ?? "Não foi possível gerar a etiqueta.",
        );
      }
      setFulfillment(payload);
      await onChanged();
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "Não foi possível gerar a etiqueta.",
      );
    } finally {
      setFulfillmentBusy(false);
    }
  };

  const prepareReexpedition = async () => {
    const confirmed = window.confirm(
      "Confirma que o pacote devolvido já retornou fisicamente à Bispo? O BBOS preservará a remessa original e cuidará automaticamente da devolução fiscal, da nova saída, da etiqueta e do rastreio.",
    );
    if (!confirmed) return;

    setFulfillmentBusy(true);
    setError("");
    try {
      const response = await fetch(
        `${salesOrdersApi()}/${order.id}/reexpedition/prepare`,
        {
          method: "POST",
          credentials: "include",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ returnConfirmed: true }),
        },
      );
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(
          payload.message ?? "Não foi possível preparar a reexpedição.",
        );
      }
      await loadFulfillment();
      await onChanged();
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "Não foi possível preparar a reexpedição.",
      );
    } finally {
      setFulfillmentBusy(false);
    }
  };

  const resetCancelledInvoice = async () => {
    setBusy(true);
    setError("");
    try {
      const response = await fetch(
        `${getApiBaseUrl()}/integrations/bling/sales-orders/${order.id}/reset-cancelled-invoice`,
        {
          method: "POST",
          credentials: "include",
          headers: { "content-type": "application/json" },
        },
      );
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(
          typeof payload.message === "string"
            ? payload.message
            : "Não foi possível regularizar a NF-e cancelada.",
        );
      }
      await onChanged();
      await loadFulfillment();
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "Não foi possível regularizar a NF-e cancelada.",
      );
    } finally {
      setBusy(false);
    }
  };

  const retryRejectedInvoice = async () => {
    setBusy(true);
    setError("");
    try {
      const response = await fetch(
        `${getApiBaseUrl()}/integrations/bling/sales-orders/${order.id}/retry-invoice`,
        {
          method: "POST",
          credentials: "include",
          headers: { "content-type": "application/json" },
        },
      );
      const payload = await response.json().catch(() => ({}));
      if (!response.ok || payload?.processed === false) {
        throw new Error(
          typeof payload.message === "string"
            ? payload.message
            : typeof payload.error === "string"
              ? payload.error
              : "Não foi possível reprocessar a NF-e rejeitada.",
        );
      }
      await onChanged();
      await loadFulfillment();
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "Não foi possível reprocessar a NF-e rejeitada.",
      );
    } finally {
      setBusy(false);
    }
  };

  const resetMissingInvoice = async () => {
    setBusy(true);
    setError("");
    try {
      const response = await fetch(
        `${getApiBaseUrl()}/integrations/bling/sales-orders/${order.id}/reset-missing-invoice`,
        {
          method: "POST",
          credentials: "include",
          headers: { "content-type": "application/json" },
        },
      );
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(
          typeof payload.message === "string"
            ? payload.message
            : "Não foi possível reconciliar a NF-e excluída.",
        );
      }
      await onChanged();
      await loadFulfillment();
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "Não foi possível reconciliar a NF-e excluída.",
      );
    } finally {
      setBusy(false);
    }
  };

  const copySummary = async () => {
    try {
      await navigator.clipboard.writeText(clientSummary);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setError("Não foi possível copiar o resumo neste navegador.");
    }
  };

  const confirmManualPix = async () => {
    setManualPixBusy(true);
    setManualPixError("");
    try {
      const response = await fetch(
        `${salesOrdersApi()}/${order.id}/manual-pix/confirm`,
        {
          method: "POST",
          credentials: "include",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            financialAccountId: manualPixAccountId,
            reference: manualPixReference,
            paidAt: manualPixPaidAt
              ? new Date(manualPixPaidAt).toISOString()
              : undefined,
          }),
        },
      );
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(
          typeof payload.message === "string"
            ? payload.message
            : "Não foi possível confirmar o Pix.",
        );
      }
      setManualPix(payload as ManualPixInfo);
      setManualPixOpen(false);
      setManualPixReference("");
      await onChanged();
    } catch (cause) {
      setManualPixError(
        cause instanceof Error
          ? cause.message
          : "Não foi possível confirmar o Pix.",
      );
    } finally {
      setManualPixBusy(false);
    }
  };

  return createPortal(
    <div
      data-bbos-theme
      data-bbos-mobile-task
      className="fixed inset-0 z-[80] flex justify-end overflow-hidden"
    >
      <button
        aria-label="Fechar"
        onClick={onClose}
        className="absolute inset-0 bg-black/25"
      />
      <aside
        role="dialog"
        aria-modal="true"
        aria-label={`Pedido ${order.orderNumber ?? order.code}`}
        className="relative h-[100dvh] max-h-[100dvh] min-h-0 w-full max-w-4xl overflow-x-hidden overflow-y-auto overscroll-contain bg-white px-3 pb-[calc(1rem+env(safe-area-inset-bottom))] pt-[max(.75rem,env(safe-area-inset-top))] [scrollbar-gutter:stable] sm:p-6"
      >
        <div className="sticky top-[env(safe-area-inset-top)] z-20 -mx-3 flex flex-col items-start justify-between gap-3 border-b bg-white/95 px-3 pb-3 pt-1 backdrop-blur sm:static sm:mx-0 sm:flex-row sm:gap-4 sm:border-0 sm:bg-transparent sm:p-0">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-xl font-bold">
                {order.orderNumber ?? order.code}
              </h2>
              {order.orderType === "SAMPLE" && (
                <span className="rounded-full bg-amber-100 px-2.5 py-1 text-[9px] font-bold uppercase tracking-wider text-amber-900">
                  Pedido de amostra
                </span>
              )}
              {order.salesChannel?.name && (
                <span className="rounded-full bg-stone-100 px-2.5 py-1 text-[9px] font-bold uppercase tracking-wider text-stone-600">
                  Origem · {order.salesChannel.name}
                </span>
              )}
            </div>
            <p className="text-xs text-stone-500">{order.customer.name}</p>
          </div>
          <div className="grid w-full grid-cols-2 items-stretch gap-2 [&>*]:min-w-0 [&>*]:justify-center sm:flex sm:w-auto sm:flex-wrap sm:items-center sm:justify-end sm:[&>*]:justify-start">
            {fulfillment?.fiscalStatus === "AUTHORIZED" &&
              fiscalDocumentUrl && (
                <a
                  href={fiscalDocumentUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-2 rounded-xl bg-emerald-950 px-4 py-2.5 text-xs font-bold text-white"
                >
                  <Printer size={14} />
                  Imprimir NF-e
                  {fulfillment.fiscalNumber
                    ? ` ${fulfillment.fiscalNumber}`
                    : ""}
                </a>
              )}
            {(isTermPayment || billingSummary?.billingPdfAvailable) &&
              order.orderType !== "SAMPLE" &&
              fulfillment?.fiscalStatus === "AUTHORIZED" && (
                <>
                  <OrderBillingPdfButton
                    orderId={order.id}
                    orderNumber={order.orderNumber ?? order.code}
                  />
                  <OrderBillingSend orderId={order.id} />
                </>
              )}
            {canEdit && (
              <button
                type="button"
                onClick={onEdit}
                className="inline-flex items-center gap-2 rounded-xl border border-forest-200 bg-forest-50 px-4 py-2.5 text-xs font-bold text-forest-800"
              >
                <Pencil size={14} /> Editar pedido
              </button>
            )}
            <OrderPdfLink
              orderId={order.id}
              provisional={order.status === "DRAFT"}
            />
            <button onClick={onClose}>
              <X />
            </button>
          </div>
        </div>

        <div className="mt-5 grid grid-cols-2 rounded-xl bg-stone-100 p-1">
          <button
            onClick={() => setMode("INTERNAL")}
            className={`rounded-lg px-3 py-2 text-xs font-bold ${mode === "INTERNAL" ? "bg-white shadow-sm" : "text-stone-500"}`}
          >
            Interno
          </button>
          <button
            onClick={() => setMode("CLIENT")}
            className={`inline-flex items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-xs font-bold ${mode === "CLIENT" ? "bg-white shadow-sm" : "text-stone-500"}`}
          >
            <Eye size={13} /> Visualização do cliente
          </button>
        </div>

        {mode === "CLIENT" ? (
          <ClientOrderView
            order={order}
            paymentLabel={paymentLabel}
            freightLabel={freightLabel}
            deliveryLabel={deliveryLabel}
            copied={copied}
            onCopy={() => void copySummary()}
          />
        ) : (
          <>
            <OrderObjectHeader
              order={order}
              status={displayStatus(order)}
              fiscalStatus={fulfillment?.fiscalStatus ?? order.fiscalStatus ?? null}
              paymentLabel={paymentLabel}
              deliveryLabel={deliveryLabel}
              freightLabel={freightLabel}
              hasDiscounts={requests.length > 0}
            />

            {[
              "CONFIRMED",
              "RESERVED",
              "IN_PRODUCTION",
              "PICKING",
              "READY_TO_SHIP",
              "INVOICED",
              "SHIPPED",
            ].includes(order.status) && (
              <section id="proxima-acao" className="mt-3 scroll-mt-24 rounded-lg border border-[#f5c48a] bg-[#fff8ef] px-3 py-2">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <p className="text-[12.5px] text-stone-800">
                      <b className="text-[#e76500]">Próxima ação: </b>
                      {fulfillment?.invoiceQueueStatus === "FAILED" &&
                      fulfillment?.invoiceQueueError
                        ? `Falha no faturamento: ${fulfillment.invoiceQueueError}`
                        : fulfillment?.fiscalStatus === "REJECTED"
                          ? `NF-e rejeitada pela SEFAZ${fulfillment.sefazStatusCode ? ` (${fulfillment.sefazStatusCode})` : ""}. Corrija e reprocesse antes de expedir.`
                          : order.status === "SHIPPED"
                            ? "Pedido enviado. Confirme a entrega quando o cliente receber para concluir o fluxo."
                            : order.status === "INVOICED"
                              ? isPickup
                                ? "NF-e autorizada. Confirme a retirada ou entrega em mãos para concluir o fluxo."
                                : fulfillment?.labelUrl
                                  ? "NF-e autorizada e etiqueta disponível. O pedido pode ser expedido."
                                  : order.shippingProvider === "MELHOR_ENVIO" && !isPickup
                                    ? "NF-e autorizada. Confirme a entrega à transportadora; a entrega ao cliente será acompanhada pelo rastreamento."
                                    : "NF-e autorizada. Pedido faturado e pronto para envio ou confirmação de entrega."
                              : order.signaOperationalStage === "ACCEPTED"
                                ? "Pedido aceito com previsão confirmada. Registre o início da produção quando a equipe começar a preparação."
                                : order.signaOperationalStage === "PRODUCING"
                                  ? "Produção iniciada. Aproveite o café torrado disponível e confirme quando todos os itens estiverem fisicamente embalados."
                                  : order.signaOperationalStage === "PACKED"
                                    ? "Pedido embalado. Confira as quantidades e libere para emissão da NF-e."
                              : order.status === "CONFIRMED"
                                ? "Pedido confirmado. Reserve o estoque disponível para iniciar a preparação."
                                : order.status === "RESERVED"
                                  ? "O estoque está reservado. Inicie a separação física do pedido."
                                  : order.status === "IN_PRODUCTION"
                                    ? "Aguardando embalagem. Veja abaixo o que falta para cada café."
                                    : order.status === "PICKING"
                                      ? "Confirme que a quantidade separada corresponde à quantidade reservada."
                                      : order.status === "READY_TO_SHIP" &&
                                          fulfillment?.fiscalStatus ===
                                            "AUTHORIZED"
                                        ? fulfillment?.labelUrl
                                          ? "NF-e autorizada e etiqueta disponível. O pedido pode ser expedido."
                                          : "NF-e autorizada. Gere a etiqueta para preparar a expedição."
                                        : order.status === "READY_TO_SHIP"
                                          ? "Pedido pronto. Solicite o faturamento para o BBOS enviar ao Bling."
                                          : fulfillment?.labelUrl
                                            ? "NF-e processada e etiqueta disponível. O pedido pode ser expedido."
                                            : "Faturamento solicitado. Aguardando autorização da NF-e e geração da etiqueta."}
                    </p>
                  </div>
                  {canOperate && !isSignaOrder && order.status === "CONFIRMED" && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void operationalAction("reserve")}
                      className="rounded-xl bg-stone-950 px-4 py-2.5 text-[11px] font-bold text-white disabled:opacity-50"
                    >
                      {busy ? "Reservando…" : "Reservar estoque"}
                    </button>
                  )}
                  {canOperate && !isSignaOrder && order.status === "RESERVED" && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void operationalAction("picking")}
                      className="rounded-xl bg-stone-950 px-4 py-2.5 text-[11px] font-bold text-white disabled:opacity-50"
                    >
                      {busy ? "Processando…" : "Iniciar separação"}
                    </button>
                  )}
                  {canOperate && !isSignaOrder && order.status === "PICKING" && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void confirmPicking()}
                      className="rounded-xl bg-stone-950 px-4 py-2.5 text-[11px] font-bold text-white disabled:opacity-50"
                    >
                      {busy ? "Processando…" : "Confirmar separação"}
                    </button>
                  )}
                  {canOperate &&
                    order.status === "READY_TO_SHIP" &&
                    fulfillment?.fiscalStatus !== "AUTHORIZED" && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() =>
                          void (fulfillment?.fiscalStatus === "REJECTED"
                            ? retryRejectedInvoice()
                            : operationalAction("invoice"))
                        }
                        className="rounded-xl bg-stone-950 px-4 py-2.5 text-[11px] font-bold text-white disabled:opacity-50"
                      >
                        {busy
                          ? fulfillment?.fiscalStatus === "REJECTED"
                            ? "Reprocessando…"
                            : "Enviando ao Bling…"
                          : fulfillment?.invoiceQueueStatus === "FAILED"
                            ? "Tentar faturar novamente"
                            : fulfillment?.fiscalStatus === "REJECTED"
                              ? "Reprocessar NF-e"
                              : "Faturar no Bling"}
                      </button>
                    )}
                  {canOperate &&
                    fulfillment?.fiscalStatus === "AUTHORIZED" &&
                    (order.status === "INVOICED" ||
                      order.status === "READY_TO_SHIP") &&
                    !isPickup &&
                    (fulfillment?.labelUrl ||
                      order.shippingProvider !== "MELHOR_ENVIO") && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void operationalAction("ship")}
                        className="rounded-xl bg-emerald-950 px-4 py-2.5 text-[11px] font-bold text-white disabled:opacity-50"
                      >
                        {busy ? "Processando…" : order.shippingProvider === "MELHOR_ENVIO" ? "Confirmar entrega à transportadora" : "Confirmar expedição"}
                      </button>
                    )}
                  {/* Entrega própria da Bispo em Londrina: etiqueta 10 × 15 cm com logo e endereço. */}
                  {order.shippingServiceId === "BISPO_LONDRINA" && (
                    <a
                      href={`/api/sales-orders/${encodeURIComponent(order.id)}/local-label/pdf`}
                      target="_blank"
                      rel="noreferrer"
                      className="rounded-xl border border-stone-300 bg-white px-4 py-2.5 text-[11px] font-bold text-stone-800"
                    >
                      Etiqueta Bispo (Londrina)
                    </a>
                  )}
                  {/* Melhor Envio sem postagem: pedido entregue por outro meio (ex.: em mãos),
                      com ou sem etiqueta comprada. Depois de postado, só o rastreio conclui. */}
                  {fulfillment?.fiscalStatus === "AUTHORIZED" &&
                    (order.status === "INVOICED" || order.status === "READY_TO_SHIP") &&
                    !isPickup &&
                    order.shippingProvider === "MELHOR_ENVIO" &&
                    !carrierLabelPosted(fulfillment) && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={async () => {
                          const hasLabel = Boolean(fulfillment?.labelUrl || fulfillment?.trackingCode);
                          if (!window.confirm(hasLabel
                            ? "Este pedido foi entregue ao cliente em mãos ou por outro meio, sem postar a etiqueta? O BBOS registrará a entrega e marcará a etiqueta como não usada. Depois, cancele a etiqueta no Melhor Envio para receber o crédito de volta."
                            : "Este pedido foi entregue ao cliente por outro meio, sem etiqueta do Melhor Envio? O BBOS registrará a entrega e não comprará etiqueta. O frete previsto continua em Contas a pagar para você baixar.")) return;
                          const result = await operationalAction("deliver", { method: "MANUAL_DELIVERY" });
                          if (result?.carrierLabelUnused) window.alert("Entrega registrada. Agora cancele a etiqueta não usada no Melhor Envio (Minhas etiquetas → Cancelar) para receber o crédito de volta.");
                        }}
                        className="rounded-xl border border-stone-300 bg-white px-4 py-2.5 text-[11px] font-bold text-stone-800 disabled:opacity-50"
                      >
                        Entregue por outro meio
                      </button>
                    )}
                  {canFinalizeDelivery && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() =>
                        void completeDelivery(
                          isPickup ? "PICKUP" : "MANUAL_DELIVERY",
                        )
                      }
                      className="inline-flex min-h-12 shrink-0 items-center justify-center rounded-xl bg-emerald-700 px-5 text-xs font-bold text-white shadow-[0_8px_18px_rgba(4,120,87,.16)] disabled:opacity-50"
                    >
                      {busy
                        ? "Concluindo…"
                        : canReconcileDeliveredException
                          ? "Confirmar entrega e encerrar pendência"
                          : isPickup
                            ? "Confirmar retirada e concluir"
                            : sellerDirectDelivery
                              ? "Entregue ao cliente"
                              : "Confirmar entrega e concluir"}
                    </button>
                  )}
                </div>
                {order.shippingProvider === "MELHOR_ENVIO" && order.status === "SHIPPED" && (
                  <p className="mt-3 text-xs text-emerald-900">Entregue à transportadora. O rastreamento acompanha o trajeto e confirma a entrega ao cliente no destino.</p>
                )}
                {order.status === "IN_PRODUCTION" && (
                  <OrderPackagingStep
                    orderId={order.id}
                    canOperate={canOperate && !isSignaOrder}
                    onDone={onChanged}
                  />
                )}
                {canFinalizeDelivery && (
                  <p className="mt-3 text-[10px] text-stone-500">
                    A confirmação de retirada ou entrega grava data e usuário
                    responsável na auditoria do pedido.
                  </p>
                )}
                {error && (
                  <div
                    role="alert"
                    aria-live="assertive"
                    className="mt-3 rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-700"
                  >
                    <p className="font-bold">Não foi possível avançar.</p>
                    <p className="mt-1">{error}</p>
                  </div>
                )}
              </section>
            )}

            {order.orderType === "SAMPLE" && order.status === "DRAFT" && (
              <section className="mt-3 rounded-xl border border-amber-200 bg-amber-50 p-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <p className="text-xs font-bold text-amber-950">
                      Amostra pronta para confirmação interna
                    </p>
                    <p className="mt-1 text-[10px] leading-4 text-amber-800">
                      Confirme para reservar o estoque. Não haverá cobrança,
                      aprovação do cliente ou comissão comercial.
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void operationalAction("confirm")}
                    className="rounded-xl bg-amber-950 px-4 py-2.5 text-[11px] font-bold text-white disabled:opacity-50"
                  >
                    {busy ? "Confirmando…" : "Confirmar amostra"}
                  </button>
                </div>
              </section>
            )}

            {order.status === "DRAFT" &&
              order.createdByStorefrontPartner?.portalAccessLevel ===
                "DISTRIBUTOR" && (
                <section className="mt-3 rounded-xl border border-violet-200 bg-violet-50/70 p-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <p className="text-xs font-bold text-violet-950">
                        Pedido de distribuidor sob encomenda
                      </p>
                      <p className="mt-1 max-w-2xl text-[11px] leading-5 text-violet-800">
                        {order.createdByStorefrontPartner.tradeName ||
                          order.createdByStorefrontPartner.name}{" "}
                        pediu entrega em <strong>{deliveryLabel}</strong>. José
                        ou Suzi devem revisar a data e aprovar o pedido para
                        liberar a produção. O estoque atual não bloqueia esta
                        aprovação.
                      </p>
                    </div>
                    {canEdit && canOperate && (
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          onClick={onEdit}
                          className="rounded-xl border border-violet-300 bg-white px-4 py-2.5 text-[11px] font-bold text-violet-900"
                        >
                          Revisar data
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void operationalAction("confirm")}
                          className="rounded-xl bg-violet-950 px-4 py-2.5 text-[11px] font-bold text-white disabled:opacity-50"
                        >
                          {busy ? "Aceitando…" : "Aceitar pedido e confirmar previsão"}
                        </button>
                      </div>
                    )}
                  </div>
                </section>
              )}

            {displayStatus(order) === "AWAITING_PAYMENT" && !isTermPayment && (
              <section className="mt-3 rounded-xl border border-amber-200 bg-amber-50 p-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <p className="text-xs font-bold text-amber-950">
                      Pagamento pendente
                    </p>
                    <p className="mt-1 max-w-2xl text-[11px] leading-5 text-amber-800">
                      Produção, reserva e NF-e podem avançar sem baixa financeira.
                      José ou Suzi podem autorizar a expedição, mesmo à vista,
                      após a NF-e autorizada e as verificações de estoque e entrega.
                      O recebimento continuará pendente até a conciliação.
                    </p>
                  </div>
                  {order.status === "DRAFT" && canEdit && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void operationalAction("confirm")}
                      className="rounded-xl bg-amber-950 px-4 py-2.5 text-[11px] font-bold text-white disabled:opacity-50"
                    >
                      {busy ? "Liberando…" : "Liberar produção e NF-e"}
                    </button>
                  )}
                </div>
                {order.payment?.expiresAt && (
                  <p className="mt-2 text-[10px] text-amber-700">
                    Expira em{" "}
                    {new Date(order.payment.expiresAt).toLocaleString("pt-BR")}
                  </p>
                )}
              </section>
            )}


            {(pixPending || termOpen) && !showNextAction && (
              <div className="mt-3 flex flex-wrap items-center gap-2 rounded-lg border border-[#f5c48a] bg-[#fff8ef] px-3 py-2 text-[12.5px] text-stone-800">
                <span aria-hidden className="text-[#e76500]">⚠</span>
                <span className="min-w-0 flex-1"><b className="text-[#e76500]">Próxima ação: </b>{isPartial ? `receber o saldo pendente de ${money.format(billingSummary!.openAmount!)}${paymentDue ? ` (venceu ${paymentDue})` : ""}.` : pixPending ? `aguardando Pix de ${money.format(manualPix!.amount)}${paymentDue ? ` (vence ${paymentDue})` : ""}. O Pix pendente não trava o pedido.` : `receber ${billingSummary?.openAmount != null ? money.format(billingSummary.openAmount) : "o saldo"}${paymentDue ? ` até ${paymentDue}` : ""}. O PDF de cobrança traz QR Code Pix e copia e cola.`}</span>
              </div>
            )}

            <section id="pedido-resumo" className="mt-4 scroll-mt-28">
              <h3 className="mb-2 text-[14px] font-bold text-[#1d2d3e]">Resumo</h3>
              <div className="grid overflow-hidden rounded-lg border border-[#d9e1e8] md:grid-cols-3">
                <div id="pedido-pagamento" className="scroll-mt-28 border-b border-[#d9e1e8] px-3.5 py-2.5 md:border-b-0 md:border-r">
                  <SapGroupTitle color="#e76500" title="Pagamento">
                    <span className={`rounded-full px-2 py-px text-[10.5px] font-bold uppercase ${pixPending || termOpen ? "bg-[#fff4e5] text-[#e76500]" : paymentSettled ? "bg-[#e7f4ea] text-[#256f3a]" : "bg-stone-100 text-stone-600"}`}>
                      {isPartial ? "pago em parte" : pixPending ? "aguardando Pix" : termOpen ? "em aberto" : paymentSettled ? "recebido" : order.orderType === "SAMPLE" ? "amostra" : "sem cobrança"}
                    </span>
                  </SapGroupTitle>
                  <SapField label="Condição" value={paymentLabel} />
                  {paymentDue && (pixPending || termOpen) && <SapField label="Vencimento" value={paymentDue} />}
                  {isPartial && billingSummary?.amount != null && <SapField label="Total" value={money.format(billingSummary.amount)} />}
                  {partialPayments.map((p, i) => (
                    <SapField key={i} label={partialPayments.length > 1 ? `Pago ${i + 1}` : "Pago"} value={`${money.format(p.amount)} em ${new Date(p.paidAt).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" })}${p.method ? ` · ${p.method === "PIX" ? "Pix" : p.method === "BOLETO" ? "boleto" : p.method === "BANK_TRANSFER" ? "transferência" : p.method.toLowerCase()}` : ""}`} />
                  ))}
                  {(pixPending || termOpen || isPartial) && billingSummary?.openAmount != null && <SapField label={isPartial ? "Saldo pendente" : "Saldo"} value={money.format(billingSummary.openAmount)} />}
                  {pixPending && billingSummary?.openAmount == null && <SapField label="Valor" value={money.format(manualPix!.amount)} />}
                  {!(pixPending || termOpen) && <SapField label="Valor" value={money.format(Number(manualPix?.paid ? (manualPix.approval?.amount ?? manualPix.amount) : order.totalAmount))} />}
                  {manualPix?.paid && (
                    <SapField label="Recebido" value={[manualPix.approval?.method ? `via ${manualPix.approval.method}` : "Pix", manualPix.approval?.financialAccountName, manualPix.approval?.paidAt ? new Date(manualPix.approval.paidAt).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" }) : null, manualPix.approval?.manual ? `por ${manualPix.approval.recordedByName}` : null].filter(Boolean).join(" · ")} />
                  )}
                  {termOpen && canOperate && (
                    <div className="mt-1 pl-[104px]">
                      <OrderDueDateChange
                        variant="link"
                        orderId={order.id}
                        currentDueDate={billingSummary?.dueDate ?? null}
                        onDone={async () => {
                          await loadBillingSummary();
                          await onChanged();
                        }}
                      />
                    </div>
                  )}
                </div>
                <div id="pedido-condicoes" className="scroll-mt-28 border-b border-[#d9e1e8] px-3.5 py-2.5 md:border-b-0 md:border-r">
                  <SapGroupTitle color="#0a6ed1" title="Entrega" />
                  <SapField label="Frete" value={freightLabel} />
                  <SapField label="Data" value={deliveryLabel} />
                  {order.carrierName && <SapField label="Transportadora" value={order.carrierName} />}
                  {order.customerReference && <SapField label="Referência" value={order.customerReference} />}
                  {order.incoterm && <SapField label="Incoterm" value={`${order.incoterm}${order.incotermLocation ? ` · ${placeName(order.incotermLocation)}` : ""}`} />}
                  {seaTermNotePt(order.channelPayload?.exportShipment?.mode, order.incoterm) && (
                    <p className="mt-1 pl-[104px] text-[11px] leading-4 text-amber-800">
                      Nota explicativa: {seaTermNotePt(order.channelPayload?.exportShipment?.mode, order.incoterm)}
                    </p>
                  )}
                  {order.channelPayload?.exportShipment && (
                    <>
                      <SapField label="Transporte" value={order.channelPayload.exportShipment.modeLabel ?? "—"} />
                      <SapField label="Origem" value={placeName(order.channelPayload.exportShipment.origin) || "—"} />
                      <SapField label="Destino" value={placeName(order.channelPayload.exportShipment.destination) || "—"} />
                      <SapField label="Rastreio" value={order.channelPayload.exportShipment.trackingCode || "ainda não informado"} />
                      {canOperate && order.status !== "CANCELLED" && (
                        <div className="mt-1 pl-[104px]">
                          <OrderExportTracking orderId={order.id} current={order.channelPayload.exportShipment.trackingCode ?? null} onDone={onChanged} />
                        </div>
                      )}
                      {canOperate && order.status !== "CANCELLED" && (
                        <div className="mt-2">
                          <OrderExportNotices orderId={order.id} confirmed={order.status !== "DRAFT"} />
                        </div>
                      )}
                    </>
                  )}
                  {order.broker && (
                    <SapField
                      label="Corretor"
                      value={`${order.broker.tradeName || order.broker.name} · ${order.brokerCommissionMode === "PER_PACKAGE" ? `${money.format(Number(order.brokerCommissionPerPackage ?? 0))}/pacote` : `${Number(order.brokerCommissionPercent ?? 0).toLocaleString("pt-BR", { maximumFractionDigits: 2 })}%`} · ${money.format(Number(order.brokerCommissionAmount ?? 0))}`}
                    />
                  )}
                  {canOperate && ["DRAFT", "CONFIRMED", "RESERVED", "PICKING", "IN_PRODUCTION", "READY_TO_SHIP", "INVOICED"].includes(order.status) && (
                    <div className="mt-1 pl-[104px]">
                      <OrderDeliveryDateChange variant="link" orderId={order.id} currentDate={order.expectedDeliveryDate ?? null} onDone={onChanged} />
                    </div>
                  )}
                </div>
                <div className="px-3.5 py-2.5">
                  <SapGroupTitle color="#256f3a" title="Cliente e nota" />
                  <SapField label="Cliente" value={order.customer.name} />
                  <SapField label="Canal" value={order.salesChannel?.name ?? "Venda direta"} />
                  <SapField label="NF-e" value={(fulfillment?.fiscalStatus ?? order.fiscalStatus) === "AUTHORIZED" ? `nº ${fulfillment?.fiscalNumber ?? order.fiscalNumber ?? "—"} · autorizada` : "ainda não emitida"} />
                  <SapField label="Criado em" value={new Date(order.orderedAt).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" })} />
                </div>
              </div>
              <OrderInvoiceEmail orderId={order.id} canResend={order.status !== "CANCELLED"} />
{pixPending && manualPix && manualPixOpen && (
                <div className="mt-2 rounded-lg border border-[#d9e1e8] bg-[#f5f6f7] p-3">
                  <p className="text-xs font-bold text-stone-900">
                    Aprovar recebimento de {money.format(manualPix.amount)}
                  </p>
                  <p className="mt-1 text-[10px] leading-4 text-stone-500">
                    Esta ação dá baixa no financeiro, registra o aprovador e,
                    quando necessário, libera o pedido para reserva de
                    estoque.
                  </p>
                  <div className="mt-4 grid gap-3 sm:grid-cols-2">
                    <label className="text-[10px] font-bold uppercase tracking-wide text-stone-500">
                      Conta que recebeu
                      <select
                        value={manualPixAccountId}
                        onChange={(event) =>
                          setManualPixAccountId(event.target.value)
                        }
                        className="mt-1.5 w-full rounded-xl border bg-white px-3 py-2.5 text-xs font-semibold normal-case text-stone-800"
                      >
                        <option value="">Selecione</option>
                        {manualPix.accounts.map((account) => (
                          <option key={account.id} value={account.id}>
                            {account.name}
                            {account.financialInstitution?.name
                              ? ` · ${account.financialInstitution.name}`
                              : ""}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="text-[10px] font-bold uppercase tracking-wide text-stone-500">
                      Data do recebimento
                      <input
                        type="datetime-local"
                        value={manualPixPaidAt}
                        max={localDateTimeValue()}
                        onChange={(event) =>
                          setManualPixPaidAt(event.target.value)
                        }
                        className="mt-1.5 w-full rounded-xl border px-3 py-2.5 text-xs font-semibold normal-case text-stone-800"
                      />
                    </label>
                  </div>
                  <label className="mt-3 block text-[10px] font-bold uppercase tracking-wide text-stone-500">
                    Identificador ou referência do comprovante
                    <input
                      value={manualPixReference}
                      maxLength={180}
                      onChange={(event) =>
                        setManualPixReference(event.target.value)
                      }
                      placeholder="Ex.: E2E do Pix ou comprovante bancário"
                      className="mt-1.5 w-full rounded-xl border px-3 py-2.5 text-xs font-medium normal-case text-stone-800"
                    />
                  </label>
                  {manualPixError && (
                    <p
                      role="alert"
                      className="mt-3 rounded-xl bg-red-50 p-3 text-[11px] text-red-700"
                    >
                      {manualPixError}
                    </p>
                  )}
                  <div className="mt-4 flex flex-wrap justify-end gap-2">
                    <button
                      type="button"
                      disabled={manualPixBusy}
                      onClick={() => {
                        setManualPixOpen(false);
                        setManualPixError("");
                      }}
                      className="rounded-xl border px-4 py-2.5 text-[11px] font-bold text-stone-600"
                    >
                      Voltar
                    </button>
                    <button
                      type="button"
                      disabled={
                        manualPixBusy ||
                        !manualPixAccountId ||
                        !manualPixReference.trim()
                      }
                      onClick={() => void confirmManualPix()}
                      className="rounded-xl bg-violet-950 px-4 py-2.5 text-[11px] font-bold text-white disabled:opacity-40"
                    >
                      {manualPixBusy
                        ? "Confirmando…"
                        : `Aprovar ${money.format(manualPix.amount)}`}
                    </button>
                  </div>
                </div>
              )}
            </section>

            {order.paymentType === "CASH" && order.orderType !== "SAMPLE" &&
              ["Pix", "À vista", "A vista"].includes(order.paymentTermsSnapshot ?? "") &&
              ["DELIVERED", "SHIPPED", "INVOICED", "READY_TO_SHIP"].includes(order.status) &&
              canOperate && (
                <section className="mt-3 rounded-xl border border-amber-200 bg-amber-50 p-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <p className="text-xs font-bold text-amber-950">Corrigir condição de pagamento</p>
                      <p className="mt-1 text-xs text-amber-900">
                        Venda lançada como Pix à vista? José ou Suzi podem corrigir para 14 dias,
                        com vencimento e registro de auditoria, sem alterar NF-e ou entrega.
                      </p>
                    </div>
                    <button type="button" onClick={() => setTermCorrectionOpen(v => !v)}
                      className="min-h-10 rounded-xl border border-amber-400 bg-white px-4 text-xs font-bold text-amber-950">
                      {termCorrectionOpen ? "Cancelar" : "Corrigir para 14 dias"}
                    </button>
                  </div>
                  {termCorrectionOpen && (
                    <div className="mt-3 space-y-3">
                      <textarea value={termCorrectionReason}
                        onChange={event => setTermCorrectionReason(event.target.value)}
                        placeholder="Justificativa da correção, por exemplo: prazo de 14 dias negociado com o cliente."
                        maxLength={500}
                        className="min-h-20 w-full rounded-xl border border-amber-300 bg-white p-3 text-xs"
                      />
                      {termCorrectionError && <p className="text-xs text-red-700" role="alert">{termCorrectionError}</p>}
                      <button type="button" disabled={termCorrectionBusy || termCorrectionReason.trim().length < 10}
                        onClick={() => void correctPaymentTerm()}
                        className="min-h-10 rounded-xl bg-amber-950 px-4 text-xs font-bold text-white disabled:opacity-50">
                        {termCorrectionBusy ? "Atualizando…" : "Confirmar prazo de 14 dias"}
                      </button>
                    </div>
                  )}
                </section>
              )}
            <section id="pedido-itens" className="mt-4 scroll-mt-28">
              <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                <h3 className="flex items-center gap-2 text-[14px] font-bold text-[#1d2d3e]">Itens <span className="rounded-full bg-[#e8f1fb] px-2 py-px text-[11px] font-bold text-[#0a6ed1]">{order.items.length} {order.items.length === 1 ? "produto" : "produtos"}</span></h3>
                {canOperate && order.orderType !== "SAMPLE" && ["CONFIRMED", "RESERVED", "PICKING", "IN_PRODUCTION", "READY_TO_SHIP", "INVOICED"].includes(order.status) && !qtyFixOpen && (
                  <button type="button" onClick={() => { setQtyFix(Object.fromEntries(order.items.map((item) => [item.id, String(item.quantity)]))); setQtyFixError(""); setQtyFixOpen(true); }} className="text-[12px] font-bold text-[#0a6ed1] hover:underline">Corrigir quantidades (conforme NF-e)</button>
                )}
              </div>
              {qtyFixOpen && (
                <div className="mb-2 rounded-lg border border-[#f5c48a] bg-[#fff8ef] p-3 text-[12.5px]">
                  <p className="font-bold text-[#1d2d3e]">Corrigir quantidades para bater com a nota fiscal</p>
                  <p className="mt-0.5 text-[11.5px] text-[#556b82]">Use quando o pedido foi lançado errado e a NF-e está certa. Só reduz quantidades; ajusta o total, a cobrança em aberto e devolve o excedente ao estoque livre. A NF-e e o Bling não mudam. Só José ou Suzi.</p>
                  <div className="mt-2 grid gap-1.5">
                    {order.items.map((item) => {
                      const qty = Number(qtyFix[item.id] ?? item.quantity);
                      return (
                        <label key={item.id} className="grid grid-cols-[minmax(0,1fr)_88px_110px] items-center gap-2">
                          <span className="min-w-0 truncate"><b>{item.productName}</b> <span className="text-[#556b82]">· lançado {item.quantity}</span></span>
                          <input type="number" min={1} max={item.quantity} step={1} value={qtyFix[item.id] ?? String(item.quantity)} onChange={(event) => setQtyFix((current) => ({ ...current, [item.id]: event.target.value }))} className="rounded-md border border-[#d9e1e8] bg-white px-2 py-1 text-right" aria-label={`Quantidade correta de ${item.productName}`} />
                          <span className="text-right font-semibold">{money.format(Number(item.unitPrice ?? 0) * (Number.isFinite(qty) ? qty : 0))}</span>
                        </label>
                      );
                    })}
                  </div>
                  <p className="mt-2 text-right text-[12.5px]">Novo total: <b>{money.format(order.items.reduce((sum, item) => sum + Number(item.unitPrice ?? 0) * Number(qtyFix[item.id] ?? item.quantity), 0) + Number(order.totalAmount) - order.items.reduce((sum, item) => sum + Number(item.totalAmount), 0))}</b> <span className="text-[#556b82]">(antes {money.format(Number(order.totalAmount))})</span></p>
                  <textarea value={qtyFixReason} onChange={(event) => setQtyFixReason(event.target.value)} maxLength={500} placeholder="Motivo, por exemplo: lançamento errado; a NF-e 000130 saiu com 1 unidade de cada." className="mt-2 min-h-16 w-full rounded-md border border-[#d9e1e8] bg-white p-2" />
                  {qtyFixError && <p role="alert" className="mt-1 text-[12px] font-semibold text-[#aa0808]">{qtyFixError}</p>}
                  <div className="mt-2 flex justify-end gap-2">
                    <button type="button" onClick={() => setQtyFixOpen(false)} className="min-h-9 rounded-lg border border-[#d9e1e8] bg-white px-3 text-[12px] font-bold">Cancelar</button>
                    <button type="button" disabled={qtyFixBusy || qtyFixReason.trim().length < 10} onClick={() => { if (window.confirm("Confirma a correção das quantidades? O total e a cobrança serão ajustados e o excedente volta ao estoque livre.")) void correctQuantities(); }} className="min-h-9 rounded-lg bg-[#0e191d] px-3.5 text-[12px] font-bold text-white disabled:opacity-40">{qtyFixBusy ? "Corrigindo…" : "Confirmar correção"}</button>
                  </div>
                </div>
              )}
              <div className="overflow-x-auto rounded-lg border border-[#d9e1e8]">
                <table className="w-full min-w-[520px] text-[12.5px]">
                  <thead>
                    <tr className="bg-[#f5f6f7] text-left text-[10.5px] uppercase tracking-[.05em] text-[#556b82]">
                      <th className="px-3 py-2 font-bold">Produto</th>
                      <th className="px-3 py-2 font-bold">Código</th>
                      <th className="px-3 py-2 text-right font-bold">Qtd.</th>
                      <th className="px-3 py-2 text-right font-bold">Preço</th>
                      <th className="px-3 py-2 text-right font-bold">Total</th>
                    </tr>
                  </thead>
                  <tbody>
                    {order.items.map((item) => (
                      <tr key={item.id} className="border-t border-[#eef1f4]">
                        <td className="px-3 py-2 font-semibold">{item.productName}</td>
                        <td className="px-3 py-2 text-[#556b82]">{item.sku}</td>
                        <td className="px-3 py-2 text-right">{itemQuantityLabel(item.quantity, order.orderType === "SAMPLE")}</td>
                        <td className="px-3 py-2 text-right">{money.format(Number(item.unitPrice ?? 0))}</td>
                        <td className="px-3 py-2 text-right font-bold">{money.format(Number(item.totalAmount))}</td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr className="border-t border-[#d9e1e8] bg-[#f5f6f7] font-bold">
                      <td colSpan={4} className="px-3 py-2 text-right">Total do pedido</td>
                      <td className="px-3 py-2 text-right">{money.format(Number(order.totalAmount))}</td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            </section>

            {order.createdByStorefrontPartner && (
              <DirectShipmentCard orderId={order.id} canOperate={canOperate} />
            )}

            {isSignaOrder && ["CONFIRMED","RESERVED","IN_PRODUCTION","PICKING","READY_TO_SHIP"].includes(order.status) && (
              <section className="mt-3 rounded-xl border border-stone-200 bg-white p-4">
                <p className="text-xs font-bold">Andamento visível para a Signa</p>
                <p className="mt-1 text-sm font-semibold">{SIGNA_STATUS_LABELS[signaDisplayStatus(order)] ?? statusLabel[order.status]}</p>
                <p className="mt-1 text-xs text-stone-600">Previsão de retirada ou entrega: {deliveryLabel}. Cada confirmação registra responsável, data e hora no histórico da Signa.</p>
                {canOperate && ["ADMIN","EXECUTIVE","INDUSTRIAL"].includes(actorRole) && (
                  <div className="mt-3 flex flex-wrap gap-2">
                    {(!order.signaOperationalStage || order.signaOperationalStage === "ACCEPTED") && ["CONFIRMED","RESERVED","IN_PRODUCTION","PICKING"].includes(order.status) && (
                      <button type="button" disabled={busy} onClick={() => void operationalAction("signa-operation", { action: "START_PRODUCTION" })} className="rounded-xl bg-stone-950 px-4 py-2.5 text-xs font-bold text-white disabled:opacity-50">Iniciar produção</button>
                    )}
                    {order.signaOperationalStage === "PRODUCING" && (
                      <button type="button" disabled={busy} onClick={() => { if (window.confirm("Confirma que todos os itens e quantidades deste pedido foram fisicamente embalados? O BBOS verificará e movimentará os lotes e reservas.")) void operationalAction("signa-operation", { action: "CONFIRM_PACKED" }); }} className="rounded-xl bg-stone-950 px-4 py-2.5 text-xs font-bold text-white disabled:opacity-50">Confirmar embalado</button>
                    )}
                    {order.signaOperationalStage === "PACKED" && (
                      <button type="button" disabled={busy} onClick={() => void operationalAction("signa-operation", { action: "RELEASE_INVOICE" })} className="rounded-xl bg-stone-950 px-4 py-2.5 text-xs font-bold text-white disabled:opacity-50">Liberar para emissão da NF-e</button>
                    )}
                  </div>
                )}
              </section>
            )}



            {termApproval?.requiresApproval && (
              <section className="mt-3 rounded-xl border border-red-200 bg-red-50 p-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <p className="text-xs font-bold text-red-950">
                      Venda a prazo · cliente inadimplente
                    </p>
                    <p className="mt-1 text-[11px] leading-5 text-red-800">
                      {termApproval.overdueCount} título(s) vencido(s), total de{" "}
                      {money.format(termApproval.overdueAmount)}
                      {termApproval.maxDaysOverdue > 0
                        ? ` · atraso de até ${termApproval.maxDaysOverdue} dias`
                        : ""}
                      . O pedido só pode seguir com autorização de{" "}
                      {termApproval.approverLabel}.
                    </p>
                  </div>
                  <Badge
                    tone={
                      termApproval.status === "APPROVED"
                        ? "success"
                        : termApproval.status === "REJECTED"
                          ? "danger"
                          : "warning"
                    }
                  >
                    {termApproval.status === "APPROVED"
                      ? "Autorizado"
                      : termApproval.status === "REJECTED"
                        ? "Recusado"
                        : "Aguardando autorização"}
                  </Badge>
                </div>
                {termApproval.status === "PENDING" &&
                  termApproval.canDecide && (
                    <div className="mt-4">
                      <label className="block text-xs font-semibold text-red-950">
                        Observação da decisão
                        <textarea
                          rows={2}
                          value={termApprovalNote}
                          onChange={(event) =>
                            setTermApprovalNote(event.target.value)
                          }
                          className="mt-2 w-full rounded-xl border border-red-200 bg-white px-3 py-2 text-sm"
                          placeholder="Condição excepcional autorizada..."
                        />
                      </label>
                      <div className="mt-3 flex gap-2">
                        <button
                          disabled={busy}
                          onClick={() => void decideTermApproval("APPROVE")}
                          className="rounded-xl bg-emerald-700 px-4 py-2.5 text-xs font-bold text-white disabled:opacity-50"
                        >
                          Autorizar venda a prazo
                        </button>
                        <button
                          disabled={busy}
                          onClick={() => void decideTermApproval("REJECT")}
                          className="rounded-xl border border-red-200 bg-white px-4 py-2.5 text-xs font-bold text-red-800 disabled:opacity-50"
                        >
                          Recusar
                        </button>
                      </div>
                    </div>
                  )}
                {termApproval.status === "PENDING" &&
                  !termApproval.canDecide && (
                    <p className="mt-3 text-[11px] text-red-800">
                      José e Suzi foram notificados no BBOS e no aplicativo.
                    </p>
                  )}
                {termApproval.decidedByName && (
                  <p className="mt-3 border-t border-red-200 pt-3 text-[10px] text-red-800">
                    Decisão registrada por{" "}
                    <strong>{termApproval.decidedByName}</strong>
                    {termApproval.decidedAt
                      ? ` em ${new Date(termApproval.decidedAt).toLocaleString("pt-BR")}`
                      : ""}
                    {termApproval.decisionNote
                      ? ` · ${termApproval.decisionNote}`
                      : ""}
                    .
                  </p>
                )}
              </section>
            )}

            {order.orderType !== "SAMPLE" &&
              (order.status === "DRAFT" || order.status === "CONFIRMED") &&
              (order.paymentType !== "TERM" ||
                termApproval?.requiresApproval === false ||
                termApproval?.status === "APPROVED") && (
                <OrderCustomerApprovalActions
                  orderId={order.id}
                  onAccepted={onChanged}
                />
              )}

            {order.shippingProvider === "MELHOR_ENVIO" && (
              <section id="pedido-envio" className="mt-3 scroll-mt-28 rounded-xl border border-emerald-100 bg-emerald-50/40 p-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <p className="text-xs font-bold text-emerald-950">
                      Expedição · Melhor Envio
                    </p>
                    <p className="mt-1 text-[10px] text-emerald-800">
                      {fulfillment?.reexpeditionId
                        ? "Reexpedição em preparação. A etiqueta e a NF-e anteriores estão preservadas apenas para auditoria."
                        : fulfillment?.fiscalStatus === "REJECTED"
                          ? `NF-e rejeitada pela SEFAZ${fulfillment.sefazStatusCode ? ` (${fulfillment.sefazStatusCode})` : ""}: ${fulfillment.sefazMessage ?? "revise a configuração fiscal do produto."}`
                          : shipmentStep >= 4
                            ? "Entrega confirmada pela transportadora."
                            : shipmentStep >= 3
                              ? "O pedido saiu para entrega ao destinatário."
                              : shipmentStep >= 2
                                ? "Pedido em transporte. Acompanhe as movimentações abaixo."
                                : shipmentStep >= 1
                                  ? "Pedido entregue à transportadora. A entrega ao cliente ainda está em acompanhamento."
                          : fulfillment?.labelUrl
                            ? "Etiqueta pronta para impressão."
                            : fulfillment?.fiscalStatus === "AUTHORIZED"
                              ? "NF-e autorizada. A etiqueta já pode ser gerada."
                              : ["INVOICED", "READY_TO_SHIP"].includes(
                                    order.status,
                                  ) && fulfillment?.fiscalStatus === "SENT"
                                ? "Faturamento solicitado. Aguardando a autorização da NF-e para liberar a geração da etiqueta."
                                : "A etiqueta será liberada após a autorização da NF-e."}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {(fulfillment?.reexpeditionId
                      ? originalFiscalDocumentUrl
                      : fiscalDocumentUrl) && (
                      <a
                        href={
                          fulfillment?.reexpeditionId
                            ? (originalFiscalDocumentUrl ?? undefined)
                            : (fiscalDocumentUrl ?? undefined)
                        }
                        target="_blank"
                        rel="noreferrer"
                        className="rounded-xl border border-emerald-900 bg-white px-4 py-2 text-[11px] font-bold text-emerald-950"
                      >
                        {fulfillment?.reexpeditionId
                          ? "Ver NF-e original"
                          : "Ver NF-e"}
                        {(
                          fulfillment?.reexpeditionId
                            ? fulfillment.reexpeditionOriginalFiscalNumber
                            : fulfillment?.fiscalNumber
                        )
                          ? ` nº ${
                              fulfillment?.reexpeditionId
                                ? fulfillment.reexpeditionOriginalFiscalNumber
                                : fulfillment?.fiscalNumber
                            }`
                          : ""}
                      </a>
                    )}
                    {fulfillment?.reexpeditionId && returnFiscalDocumentUrl && (
                      <a
                        href={returnFiscalDocumentUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="rounded-xl border border-amber-300 bg-white px-4 py-2 text-[11px] font-bold text-amber-900"
                      >
                        Ver devolução
                        {fulfillment.reexpeditionReturnFiscalNumber
                          ? ` nº ${fulfillment.reexpeditionReturnFiscalNumber}`
                          : ""}
                      </a>
                    )}
                    {fulfillment?.reexpeditionId &&
                      replacementFiscalDocumentUrl && (
                        <a
                          href={replacementFiscalDocumentUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="rounded-xl border border-emerald-300 bg-white px-4 py-2 text-[11px] font-bold text-emerald-950"
                        >
                          Ver nova saída
                          {fulfillment.reexpeditionReplacementFiscalNumber
                            ? ` nº ${fulfillment.reexpeditionReplacementFiscalNumber}`
                            : ""}
                        </a>
                      )}
                    {canOperate &&
                      (fulfillment?.reexpeditionId ? (
                        printableLabelUrl ? (
                          <a
                            href={printableLabelUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="rounded-xl bg-emerald-950 px-4 py-2 text-[11px] font-bold text-white"
                          >
                            Imprimir nova etiqueta
                          </a>
                        ) : null
                      ) : fulfillment?.fiscalStatus === "REJECTED" ? (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void retryRejectedInvoice()}
                          className="rounded-xl bg-red-800 px-4 py-2 text-[11px] font-bold text-white disabled:opacity-50"
                        >
                          {busy ? "Reprocessando…" : "Reprocessar NF-e"}
                        </button>
                      ) : printableLabelUrl ? (
                        <a
                          href={printableLabelUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="rounded-xl bg-emerald-950 px-4 py-2 text-[11px] font-bold text-white"
                        >
                          Abrir etiqueta
                        </a>
                      ) : fulfillment?.fiscalStatus === "SENT" &&
                        fulfillment?.fiscalExternalId ? (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void resetMissingInvoice()}
                          className="rounded-xl border border-red-300 bg-white px-4 py-2 text-[11px] font-bold text-red-800 disabled:opacity-50"
                        >
                          {busy ? "Verificando…" : "NF-e excluída no Bling"}
                        </button>
                      ) : fulfillment?.fiscalStatus === "AUTHORIZED" ? (
                        <>
                          {order.orderType === "SAMPLE" && (
                            <button
                              type="button"
                              disabled={busy || fulfillmentBusy}
                              onClick={() => void resetCancelledInvoice()}
                              className="rounded-xl border border-red-300 bg-white px-4 py-2 text-[11px] font-bold text-red-800 disabled:opacity-50"
                            >
                              {busy
                                ? "Regularizando…"
                                : "NF-e cancelada no Bling"}
                            </button>
                          )}
                          {freightChange ? (
                            <div className="flex w-full flex-wrap items-center gap-3 rounded-xl border border-[#f5c99b] bg-[#fff6ec] px-3 py-2">
                              <p className="min-w-0 flex-1 text-[12px] text-[#1d2d3e]">
                                <strong className="text-[#e76500]">Frete mudou:</strong>{" "}
                                {money.format(freightChange.quoted / 100)} → {money.format(freightChange.actual / 100)}
                                <span className="text-[#556b82]"> · diferença de {money.format((freightChange.actual - freightChange.quoted) / 100)} fica com a Bispo, sem cobrar o cliente</span>
                              </p>
                              <button
                                type="button"
                                disabled={fulfillmentBusy || busy}
                                onClick={() => void acceptFreight()}
                                className="rounded-xl bg-[#e76500] px-4 py-2 text-[11px] font-bold text-white disabled:opacity-50"
                              >
                                {fulfillmentBusy ? "Gerando…" : "Aceitar novo valor e gerar etiqueta"}
                              </button>
                            </div>
                          ) : (
                          <button
                            type="button"
                            disabled={fulfillmentBusy || busy}
                            onClick={() => void generateLabel()}
                            className="rounded-xl bg-emerald-950 px-4 py-2 text-[11px] font-bold text-white disabled:opacity-50"
                          >
                            {fulfillmentBusy ? "Gerando…" : "Gerar etiqueta"}
                          </button>
                          )}
                        </>
                      ) : null)}
                  </div>
                </div>
                {(fulfillment?.authorizationCode ||
                  fulfillment?.trackingCode) && (
                  <div className="mt-3 flex flex-wrap items-center gap-2 text-[11px] text-emerald-900">
                    <span>
                      Rastreio:{" "}
                      <b>
                        {fulfillment.authorizationCode ??
                          fulfillment.trackingCode}
                        {fulfillment.authorizationCode &&
                        fulfillment.trackingCode &&
                        fulfillment.authorizationCode !==
                          fulfillment.trackingCode
                          ? ` · ${fulfillment.trackingCode}`
                          : ""}
                      </b>
                    </span>
                    {shipmentTrackingUrl(fulfillment) && (
                      <a
                        href={shipmentTrackingUrl(fulfillment) ?? undefined}
                        target="_blank"
                        rel="noreferrer"
                        className="rounded-lg border border-emerald-200 bg-white px-2.5 py-1.5 font-bold text-emerald-950"
                      >
                        Abrir site do Melhor Rastreio
                      </a>
                    )}
                  </div>
                )}

                {shipmentHasException && !fulfillment?.reexpeditionId && (
                  <div className="mt-4 rounded-2xl border-2 border-red-300 bg-red-50 p-4 shadow-[0_12px_30px_-24px_rgba(185,28,28,0.8)]">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="max-w-2xl">
                        <p className="text-[11px] font-black uppercase tracking-[0.14em] text-red-800">
                          Entrega com devolução
                        </p>
                        <p className="mt-1 text-xs font-bold text-red-950">
                          Confirme o retorno físico antes de preparar uma nova
                          expedição.
                        </p>
                        <p className="mt-1 text-[10px] leading-relaxed text-red-800">
                          O BBOS preservará a remessa antiga, validará o
                          endereço e não fará nova venda, cobrança ou baixa de
                          estoque. Documentos fiscais, etiqueta e rastreio serão
                          processados automaticamente.
                        </p>
                      </div>
                      {canPrepareReexpedition ? (
                        <button
                          type="button"
                          disabled={fulfillmentBusy || busy}
                          onClick={() => void prepareReexpedition()}
                          className="rounded-xl bg-red-800 px-4 py-3 text-[11px] font-black text-white disabled:opacity-50"
                        >
                          {fulfillmentBusy
                            ? "Iniciando…"
                            : "Confirmar devolução e reexpedir"}
                        </button>
                      ) : (
                        <span className="rounded-xl border border-red-200 bg-white px-4 py-3 text-[10px] font-bold text-red-800">
                          Aguardando confirmação da administração ou direção.
                        </span>
                      )}
                    </div>
                  </div>
                )}

                {fulfillment?.reexpeditionId && (
                  <div className="mt-4 rounded-2xl border-2 border-amber-300 bg-amber-50 p-4">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <p className="text-[10px] font-black uppercase tracking-[0.14em] text-amber-800">
                          Reexpedição automática · tentativa{" "}
                          {fulfillment.reexpeditionAttemptNumber ?? 1}
                        </p>
                        <p className="mt-1 text-sm font-black text-amber-950">
                          {{
                            QUEUED: "Na fila de processamento",
                            CONFIGURATION_REQUIRED:
                              "Configuração fiscal necessária",
                            RETURN_FISCAL_PENDING: "Emitindo devolução fiscal",
                            RETURN_FISCAL_AUTHORIZED: "Devolução autorizada",
                            OUTBOUND_FISCAL_PENDING: "Emitindo a nova saída",
                            OUTBOUND_FISCAL_AUTHORIZED: "Nova saída autorizada",
                            LABEL_PENDING: "Gerando a nova etiqueta",
                            LABEL_CREATED: "Reenvio pronto para postagem",
                            FAILED: "Processamento interrompido",
                            CANCELLED: "Reexpedição cancelada",
                          }[
                            String(fulfillment.reexpeditionStatus ?? "QUEUED")
                          ] ?? "Processando a reexpedição"}
                        </p>
                        <p className="mt-1 text-[10px] leading-relaxed text-amber-900">
                          A etiqueta e a remessa anteriores estão preservadas e
                          não podem ser reutilizadas. O BBOS avança sozinho e só
                          interrompe o fluxo diante de uma rejeição real.
                        </p>
                        {fulfillment.reexpeditionLastError && (
                          <p className="mt-2 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-[10px] font-bold text-red-800">
                            {fulfillment.reexpeditionLastError}
                          </p>
                        )}
                      </div>
                      {fulfillment.reexpeditionPreparedAt && (
                        <span className="rounded-full bg-white px-3 py-1.5 text-[9px] font-bold text-amber-900">
                          {fulfillment.reexpeditionPreparedByName
                            ? `${fulfillment.reexpeditionPreparedByName} · `
                            : ""}
                          {new Date(
                            fulfillment.reexpeditionPreparedAt,
                          ).toLocaleString("pt-BR")}
                        </span>
                      )}
                    </div>
                    {fulfillment.reexpeditionAddressSnapshot && (
                      <div className="mt-3 rounded-xl border border-amber-200 bg-white p-3 text-[10px] text-stone-700">
                        <p className="font-black uppercase tracking-wider text-stone-500">
                          Endereço conferido para o reenvio
                        </p>
                        <p className="mt-1 font-bold text-stone-950">
                          {fulfillment.reexpeditionAddressSnapshot.address},{" "}
                          {fulfillment.reexpeditionAddressSnapshot.number}
                          {fulfillment.reexpeditionAddressSnapshot.complement
                            ? ` · ${fulfillment.reexpeditionAddressSnapshot.complement}`
                            : ""}
                        </p>
                        <p className="mt-0.5">
                          {fulfillment.reexpeditionAddressSnapshot.district} ·{" "}
                          {fulfillment.reexpeditionAddressSnapshot.city}/
                          {fulfillment.reexpeditionAddressSnapshot.state_abbr} ·
                          CEP{" "}
                          {fulfillment.reexpeditionAddressSnapshot.postal_code}
                        </p>
                      </div>
                    )}
                  </div>
                )}

                {fulfillment && (
                  <div className="mt-4 overflow-hidden rounded-2xl border border-emerald-100 bg-white p-4 shadow-[0_14px_35px_-28px_rgba(6,78,59,0.7)]">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <p className="text-[10px] font-black uppercase tracking-[0.16em] text-emerald-950">
                          Evolução do envio
                        </p>
                        <p className="mt-1 text-[10px] text-stone-500">
                          Acompanhe cada etapa até a entrega no destino.
                        </p>
                      </div>
                      <span
                        className={`rounded-full px-3 py-1 text-[9px] font-black uppercase tracking-wider ${
                          shipmentIsCancelled
                            ? "bg-red-100 text-red-700"
                            : shipmentHasException
                              ? "bg-amber-100 text-amber-800"
                              : shipmentStep ===
                                  shipmentProgressSteps.length - 1
                                ? "bg-emerald-700 text-white"
                                : "bg-emerald-50 text-emerald-800"
                        }`}
                      >
                        {shipmentIsCancelled
                          ? "Envio cancelado"
                          : shipmentHasException
                            ? "Atenção necessária"
                            : (shipmentProgressSteps[shipmentStep]?.detail ??
                              "Em preparação")}
                      </span>
                    </div>

                    <div
                      className="relative mt-5"
                      aria-label={`Progresso do envio: ${shipmentProgress}%`}
                    >
                      <div className="absolute left-[10%] right-[10%] top-[17px] h-1 overflow-hidden rounded-full bg-stone-100">
                        <div
                          className={`h-full rounded-full transition-[width] duration-700 ${
                            shipmentIsCancelled
                              ? "bg-red-500"
                              : shipmentHasException
                                ? "bg-amber-500"
                                : "bg-gradient-to-r from-teal-500 via-emerald-500 to-green-500"
                          }`}
                          style={{ width: `${shipmentProgress}%` }}
                        />
                      </div>

                      <div className="relative grid grid-cols-5 gap-1">
                        {shipmentProgressSteps.map((step, index) => {
                          const Icon = step.icon;
                          const reached = index <= shipmentStep;
                          const active = index === shipmentStep;
                          return (
                            <div
                              key={step.label}
                              className="flex min-w-0 flex-col items-center text-center"
                            >
                              <span
                                className={`relative z-10 flex size-9 items-center justify-center rounded-full border-2 transition-colors ${
                                  reached
                                    ? shipmentIsCancelled
                                      ? "border-red-500 bg-red-500 text-white"
                                      : shipmentHasException
                                        ? "border-amber-500 bg-amber-500 text-white"
                                        : "border-emerald-600 bg-emerald-600 text-white"
                                    : "border-stone-200 bg-white text-stone-300"
                                } ${
                                  active
                                    ? shipmentIsCancelled
                                      ? "ring-4 ring-red-100"
                                      : shipmentHasException
                                        ? "ring-4 ring-amber-100"
                                        : "ring-4 ring-emerald-100"
                                    : ""
                                }`}
                              >
                                <Icon size={15} strokeWidth={2.5} />
                              </span>
                              <span
                                className={`mt-2 hidden truncate text-[9px] font-bold uppercase tracking-wide sm:block ${
                                  reached
                                    ? "text-emerald-950"
                                    : "text-stone-400"
                                }`}
                              >
                                {step.label}
                              </span>
                              <span className="mt-0.5 hidden text-[8px] text-stone-400 sm:block">
                                {step.detail}
                              </span>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                )}

                <OrderTransportDetails
                  key={fulfillment?.id ?? order.id}
                  data={fulfillment?.transportDetails}
                  onRefresh={async () => {
                    const response = await fetch(`${salesOrdersApi()}/${order.id}/transport-details/refresh`, { method: "POST", credentials: "include", cache: "no-store" });
                    const payload = await response.json().catch(() => null);
                    if (!response.ok) throw new Error(typeof payload?.message === "string" ? payload.message : "Não foi possível consultar o Melhor Envio agora.");
                    setFulfillment(payload);
                  }}
                />

                {shipmentStep === 0 && !shipmentIsCancelled && (
                <div className="mt-4 border-t border-emerald-100 pt-4">
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <p className="text-[10px] font-bold uppercase tracking-wider text-emerald-900">
                        Onde postar
                      </p>
                      <p className="mt-1 text-[10px] text-emerald-700">
                        {postingBusy
                          ? "Consultando unidades disponíveis no Melhor Envio…"
                          : posting?.agencies?.length
                            ? `Unidades disponíveis para ${posting.carrierName} · ${posting.serviceName} na região de ${posting.origin.city}.`
                            : "Nenhuma unidade de postagem retornada para a região configurada da Bispo."}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => void loadPostingAgencies()}
                      className="rounded-lg border border-emerald-200 bg-white px-3 py-2 text-[10px] font-bold text-emerald-900"
                    >
                      Atualizar
                    </button>
                  </div>

                  {posting?.agencies?.length ? (
                    <div className="mt-3 grid gap-2">
                      {posting.agencies.slice(0, 4).map((agency, index) => (
                        <div
                          key={agency.id}
                          className="rounded-xl border border-emerald-100 bg-white p-3"
                        >
                          <div className="flex flex-wrap items-start justify-between gap-3">
                            <div>
                              <div className="flex items-center gap-2">
                                {index === 0 && (
                                  <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[9px] font-bold text-emerald-800">
                                    Opção de postagem
                                  </span>
                                )}
                                <p className="text-[11px] font-bold text-stone-900">
                                  {agency.name}
                                </p>
                              </div>
                              {agency.address && (
                                <p className="mt-1 text-[10px] text-stone-700">
                                  {agency.address}
                                </p>
                              )}
                              <p className="mt-1 text-[10px] text-stone-500">
                                {[agency.district, agency.city, agency.state]
                                  .filter(Boolean)
                                  .join(" · ")}
                                {agency.postalCode
                                  ? ` · CEP ${agency.postalCode}`
                                  : ""}
                              </p>
                            </div>
                            {agency.mapsUrl && (
                              <a
                                href={agency.mapsUrl}
                                target="_blank"
                                rel="noreferrer"
                                className="rounded-lg bg-emerald-950 px-3 py-2 text-[10px] font-bold text-white"
                              >
                                Abrir rota
                              </a>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : null}
                </div>
                )}
              </section>
            )}

            {order.orderType !== "SAMPLE" &&
              order.status === "DRAFT" &&
              order.items.length > 0 && (
                <section className="mt-6 rounded-2xl border border-violet-100 bg-violet-50/50 p-4">
                  <div className="flex items-center gap-2">
                    <BadgeDollarSign size={17} className="text-violet-700" />
                    <div>
                      <p className="text-xs font-bold text-violet-900">
                        Solicitar desconto
                      </p>
                      <p className="text-[10px] text-violet-700">
                        Controle interno. Nada desta aprovação aparece para o
                        cliente.
                      </p>
                    </div>
                  </div>
                  <div className="mt-4 grid gap-3 sm:grid-cols-2">
                    <Field label="Item">
                      <select
                        value={selectedItemId}
                        onChange={(event) =>
                          setSelectedItemId(event.target.value)
                        }
                      >
                        {order.items.map((item) => (
                          <option key={item.id} value={item.id}>
                            {item.productName} · {item.sku}
                          </option>
                        ))}
                      </select>
                    </Field>
                    <Field label="Desconto solicitado (%)">
                      <input
                        type="number"
                        min="0"
                        step="0.01"
                        value={discountPercent}
                        onChange={(event) =>
                          setDiscountPercent(event.target.value)
                        }
                      />
                    </Field>
                  </div>
                  {quote && (
                    <div className="mt-3 grid grid-cols-3 gap-2 text-xs">
                      <MiniValue
                        label="Preço oficial"
                        value={money.format(quote.officialUnitPrice)}
                      />
                      <MiniValue
                        label="Preço proposto"
                        value={money.format(simulatedPrice)}
                      />
                      <MiniValue
                        label="Máx. solicitável"
                        value={`${quote.discountPolicy.maxRequestPercent.toFixed(2)}%`}
                      />
                    </div>
                  )}
                  <label className="mt-3 block text-xs font-semibold">
                    Justificativa
                    <textarea
                      rows={3}
                      value={rationale}
                      onChange={(event) => setRationale(event.target.value)}
                      className="mt-2 w-full rounded-xl border bg-white px-3 py-3 text-sm"
                      placeholder="Motivo comercial da exceção..."
                    />
                  </label>
                  <button
                    disabled={
                      busy || !quote || requested <= 0 || !rationale.trim()
                    }
                    onClick={() => void requestDiscount()}
                    className="mt-3 w-full rounded-xl bg-stone-950 py-3 text-xs font-bold text-white disabled:opacity-40"
                  >
                    Enviar para aprovação
                  </button>
                </section>
              )}

            {requests.length > 0 && (
              <section id="pedido-descontos" className="mt-4 scroll-mt-28">
                <h3 className="mb-2 flex items-center gap-2 text-[14px] font-bold text-[#1d2d3e]">
                  Descontos
                  {requests.some((r) => r.status === "PENDING") && <span className="rounded-full bg-[#fff4e5] px-2 py-px text-[11px] font-bold text-[#e76500]">{requests.filter((r) => r.status === "PENDING").length} pendente(s)</span>}
                </h3>
                <div className="overflow-x-auto rounded-lg border border-[#d9e1e8]">
                  <table className="w-full min-w-[560px] text-[12.5px]">
                    <thead>
                      <tr className="bg-[#f5f6f7] text-left text-[10.5px] uppercase tracking-[.05em] text-[#556b82]">
                        <th className="px-3 py-2 font-bold">Pedido de desconto</th>
                        <th className="px-3 py-2 font-bold">Motivo</th>
                        <th className="px-3 py-2 font-bold">Solicitado por</th>
                        <th className="px-3 py-2 font-bold">Situação</th>
                        <th className="px-3 py-2" />
                      </tr>
                    </thead>
                    <tbody>
                      {requests.map((request) => (
                        <tr key={request.id} className="border-t border-[#eef1f4] align-top">
                          <td className="px-3 py-2"><b>{Number(request.discountPercent).toFixed(2)}%</b> · {money.format(Number(request.officialUnitPrice))} → {money.format(Number(request.requestedUnitPrice))}</td>
                          <td className="px-3 py-2 text-[#556b82]">{request.rationale}</td>
                          <td className="px-3 py-2">{request.requestedByName}</td>
                          <td className="px-3 py-2">
                            <span className={`rounded-full px-2 py-px text-[11px] font-bold ${request.status === "APPROVED" ? "bg-[#e7f4ea] text-[#256f3a]" : request.status === "REJECTED" ? "bg-[#fde8e8] text-[#aa0808]" : "bg-[#fff4e5] text-[#e76500]"}`}>
                              {request.status === "APPROVED" ? "aprovado" : request.status === "REJECTED" ? "recusado" : "pendente"}
                            </span>
                          </td>
                          <td className="whitespace-nowrap px-3 py-2 text-right">
                            {request.status === "PENDING" && request.canDecide === false && (
                              <span className="text-[12px] font-semibold text-[#e76500]">aguardando Suzi ou José</span>
                            )}
                            {request.status === "PENDING" && request.canDecide !== false && (
                              <>
                                <button type="button" disabled={busy} onClick={() => void decide(request.id, "APPROVE")} className="inline-flex items-center gap-1 text-[12px] font-bold text-[#0a6ed1] hover:underline disabled:opacity-50"><Check size={13} /> Aprovar</button>
                                <span className="mx-1.5 text-stone-300">·</span>
                                <button type="button" disabled={busy} onClick={() => void decide(request.id, "REJECT")} className="text-[12px] font-bold text-[#556b82] hover:underline disabled:opacity-50">Recusar</button>
                              </>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
            )}

            {((pixPending && !manualPixOpen) || termOpen || cashOpen) && (
              <div className="sticky bottom-[calc(-1rem-env(safe-area-inset-bottom))] z-10 -mx-3 mt-4 flex flex-wrap justify-end gap-2 border-t border-[#d9e1e8] bg-white px-3 py-2.5 shadow-[0_-4px_10px_rgba(29,45,62,.06)] sm:-mx-6 sm:bottom-[-1.5rem] sm:px-6">
                {(termOpen || cashOpen) && <OrderBillingPdfButton orderId={order.id} orderNumber={order.orderNumber ?? order.code} />}
                {pixPending && !manualPixOpen && (
                  <button
                    type="button"
                    onClick={() => {
                      setManualPixError("");
                      setManualPixOpen(true);
                      document.getElementById("pedido-pagamento")?.scrollIntoView({ behavior: "smooth", block: "start" });
                    }}
                    className="min-h-10 rounded-lg bg-[#0e191d] px-4 text-[12px] font-bold text-white"
                  >
                    Confirmar Pix recebido
                  </button>
                )}
              </div>
            )}
          </>
        )}
      </aside>
    </div>,
    document.body,
  );
}

/**
 * Cabeçalho da ficha do pedido no padrão SAP Fiori (Object Page): os 5 fatos
 * do pedido, o fluxo (Pedido → Separado → NF-e → Pagamento → Entregue) e a
 * barra de âncoras que leva a cada parte da ficha.
 */
function OrderObjectHeader({
  order,
  status,
  fiscalStatus,
  paymentLabel,
  deliveryLabel,
  freightLabel,
  hasDiscounts = false,
}: {
  order: Order;
  status: string;
  fiscalStatus: string | null;
  paymentLabel: string;
  deliveryLabel: string;
  freightLabel: string;
  hasDiscounts?: boolean;
}) {
  const s = order.status;
  const after = (list: string[]) => list.includes(s);
  const kg = order.items.reduce((sum, item) => sum + Number((item as { quantity?: number | string }).quantity ?? 0) * Number((item as { productVariant?: { netWeightGrams?: number } }).productVariant?.netWeightGrams ?? 0), 0) / 1000;
  const units = order.items.reduce((sum, item) => sum + Number((item as { quantity?: number | string }).quantity ?? 0), 0);
  const paid = Boolean(order.payment?.paidAt) || order.payment?.status === "PAID";
  const awaitingPix = s === "AWAITING_PAYMENT" || (order.payment && !paid && ["PENDING", "WAITING"].includes(order.payment.status));
  const invoiced = fiscalStatus === "AUTHORIZED" || after(["INVOICED", "SHIPPED", "DELIVERED"]);
  const steps = [
    { label: "Pedido", done: s !== "DRAFT" && s !== "CANCELLED" },
    { label: "Separado", done: after(["PICKING", "READY_TO_SHIP", "INVOICE_REQUESTED", "INVOICED", "SHIPPED", "DELIVERED"]) },
    { label: "NF-e", done: invoiced },
    { label: "Pagamento", done: order.orderType === "SAMPLE" || paid },
    { label: "Entregue", done: s === "DELIVERED" },
  ];
  const current = steps.findIndex((step) => !step.done);
  const fiscalText = fiscalStatus === "AUTHORIZED" ? `Autorizada${order.fiscalNumber ? ` nº ${order.fiscalNumber}` : ""}` : fiscalStatus === "ERROR" || s === "INVOICE_ERROR" ? "Erro na NF-e" : s === "READY_TO_SHIP" ? "Pronta para emitir" : s === "INVOICE_REQUESTED" ? "Solicitada" : "Ainda não";
  const go = (id: string) => document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" });
  const anchors: Array<[string, string]> = [["pedido-resumo", "Resumo"], ["pedido-itens", "Itens"], ...(hasDiscounts ? [["pedido-descontos", "Descontos"] as [string, string]] : []), ...(order.shippingProvider === "MELHOR_ENVIO" ? [["pedido-envio", "Envio"] as [string, string]] : [])];
  const [activeAnchor, setActiveAnchor] = useState("pedido-resumo");
  return (
    <div className="mt-4 overflow-hidden rounded-2xl border border-stone-200">
      <div className="flex flex-wrap items-center gap-2 border-b border-stone-200 bg-white px-4 py-2.5">
        <Status status={status === "READY_TO_SHIP" && fiscalStatus === "AUTHORIZED" ? "INVOICE_AUTHORIZED" : status} />
        <span className="text-[11.5px] text-stone-500">criado em {new Date(order.orderedAt).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" })}</span>
      </div>
      <dl className="grid grid-cols-2 border-b border-stone-200 bg-white sm:grid-cols-5">
        {[
          { label: "Total", value: money.format(Number(order.totalAmount)), note: `${units} un.${kg ? ` · ${kg.toLocaleString("pt-BR", { maximumFractionDigits: 1 })} kg` : ""}` },
          { label: "Pagamento", value: paymentLabel, note: order.orderType === "SAMPLE" ? "amostra" : paid ? "pago" : awaitingPix ? "aguardando pagamento" : "a receber", tone: paid ? "ok" : awaitingPix ? "warn" : undefined },
          { label: "Entrega", value: deliveryLabel, note: freightLabel },
          { label: "Nota fiscal", value: fiscalText, tone: fiscalStatus === "AUTHORIZED" ? "ok" : fiscalText === "Erro na NF-e" ? "bad" : undefined },
          { label: "Canal", value: order.salesChannel?.name ?? "Venda direta", note: order.createdByStorefrontPartner ? `parceiro ${order.createdByStorefrontPartner.tradeName ?? order.createdByStorefrontPartner.name}` : undefined },
        ].map((fact, i) => (
          <div key={fact.label} className={`min-w-0 px-4 py-2.5 ${i % 2 === 1 ? "border-l" : ""} border-stone-200 sm:border-l sm:first:border-l-0`}>
            <dt className="text-[10.5px] font-bold uppercase tracking-[.06em] text-stone-500">{fact.label}</dt>
            <dd className="mt-0.5 text-[14px] font-bold leading-snug">{fact.value}</dd>
            {fact.note && <dd className={`text-[11.5px] leading-snug ${fact.tone === "ok" ? "font-semibold text-[#1f6b4f]" : fact.tone === "warn" ? "font-semibold text-amber-700" : fact.tone === "bad" ? "font-semibold text-red-700" : "text-stone-500"}`}>{fact.note}</dd>}
          </div>
        ))}
      </dl>
      <ol aria-label="Fluxo do pedido" className="flex items-center gap-1 overflow-x-auto bg-[#fafaf9] px-4 py-2.5">
        {steps.map((step, i) => (
          <li key={step.label} className={`flex min-w-0 flex-1 items-center gap-1.5 text-[12px] ${i === current ? "font-extrabold text-stone-900" : step.done ? "text-stone-700" : "text-stone-400"}`} aria-current={i === current ? "step" : undefined}>
            <span className={`grid size-5 shrink-0 place-items-center rounded-full text-[10px] font-extrabold ${step.done ? "bg-[#1f6b4f] text-white" : i === current ? "border-2 border-[#1f6b4f] bg-white text-[#1f6b4f]" : "bg-stone-200 text-stone-500"}`}>{step.done ? "✓" : i + 1}</span>
            <span className="whitespace-nowrap">{step.label}</span>
            {i < steps.length - 1 && <span aria-hidden className={`mx-1 h-0.5 min-w-3 flex-1 rounded ${step.done ? "bg-[#1f6b4f]" : "bg-stone-200"}`} />}
          </li>
        ))}
      </ol>
      <nav aria-label="Partes da ficha" className="flex gap-1 overflow-x-auto border-t border-stone-200 bg-white px-2">
        {anchors.map(([id, label]) => (
          <button key={id} type="button" onClick={() => { setActiveAnchor(id); go(id); }} aria-current={activeAnchor === id ? "true" : undefined} className={`whitespace-nowrap border-b-[3px] px-3 py-2 text-[12.5px] font-semibold ${activeAnchor === id ? "border-[#0a6ed1] text-[#0a6ed1]" : "border-transparent text-[#556b82] hover:text-[#1d2d3e]"}`}>{label}</button>
        ))}
      </nav>
    </div>
  );
}

function ClientOrderView({
  order,
  paymentLabel,
  freightLabel,
  deliveryLabel,
  copied,
  onCopy,
}: {
  order: Order;
  paymentLabel: string;
  freightLabel: string;
  deliveryLabel: string;
  copied: boolean;
  onCopy: () => void;
}) {
  return (
    <section className="mt-6 rounded-3xl border bg-stone-50 p-5 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="text-[10px] font-bold uppercase tracking-[.16em] text-violet-700">
            Bispo Coffees · Pedido
          </p>
          <h3 className="mt-1 text-2xl font-bold">
            {order.orderNumber ?? order.code}
          </h3>
          <p className="mt-1 text-sm text-stone-500">
            Preparado para {order.customer.name}
          </p>
        </div>
        <Status status={displayStatus(order)} />
      </div>

      <div className="mt-6 overflow-hidden rounded-2xl border bg-white">
        <div className="hidden grid-cols-[minmax(0,1fr)_58px_100px_108px] gap-2 border-b bg-stone-50 px-3 py-2 text-[9px] font-bold uppercase tracking-wider text-stone-400 sm:grid">
          <span>Produto</span>
          <span>{order.orderType === "SAMPLE" ? "Pacotes" : "Qtd."}</span>
          <span>{order.orderType === "SAMPLE" ? "Preço/pacote" : "Preço"}</span>
          <span className="text-right">Total</span>
        </div>
        {order.items.map((item) => (
          <div
            key={item.id}
            className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-2 border-b px-3 py-3 text-xs last:border-b-0 sm:grid-cols-[minmax(0,1fr)_58px_100px_108px] sm:gap-2"
          >
            <strong className="min-w-0 break-words">{item.productName}</strong>
            <span>
              {order.orderType === "SAMPLE"
                ? itemQuantityLabel(item.quantity, true)
                : item.quantity}
            </span>
            <span>{money.format(Number(item.unitPrice ?? 0))}</span>
            <strong className="text-right">
              {money.format(Number(item.totalAmount))}
            </strong>
          </div>
        ))}
      </div>

      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        <ClientTerm label="Pagamento" value={paymentLabel} />
        <ClientTerm label="Frete" value={freightLabel} />
        <ClientTerm label="Entrega prevista" value={deliveryLabel} />
        {order.carrierName && (
          <ClientTerm label="Transportadora" value={order.carrierName} />
        )}
        {order.customerReference && (
          <ClientTerm label="Referência" value={order.customerReference} />
        )}
        {order.incoterm && (
          <ClientTerm
            label="Incoterm"
            value={`${order.incoterm}${order.incotermLocation ? ` · ${order.incotermLocation}` : ""}`}
          />
        )}
      </div>

      {order.notes && (
        <div className="mt-4 rounded-2xl bg-white p-4">
          <p className="text-[9px] font-bold uppercase tracking-wider text-stone-400">
            Observações
          </p>
          <p className="mt-1 text-xs leading-5 text-stone-700">{order.notes}</p>
        </div>
      )}

      <div className="mt-5 flex items-end justify-between rounded-2xl bg-stone-950 px-5 py-4 text-white">
        <div>
          <p className="text-[10px] uppercase tracking-wider text-stone-400">
            Total do pedido
          </p>
          <p className="mt-1 text-xs text-stone-300">
            Condições resumidas para aprovação
          </p>
        </div>
        <strong className="text-2xl">
          {money.format(Number(order.totalAmount))}
        </strong>
      </div>

      <button
        onClick={onCopy}
        className="mt-4 inline-flex w-full items-center justify-center gap-2 rounded-xl border bg-white px-4 py-3 text-xs font-bold"
      >
        <Copy size={14} />{" "}
        {copied ? "Resumo copiado" : "Copiar resumo para enviar"}
      </button>
    </section>
  );
}

function ClientTerm({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-2xl bg-white p-4">
      <p className="text-[9px] font-bold uppercase tracking-wider text-stone-400">
        {label}
      </p>
      <p className="mt-1 text-sm font-semibold text-stone-900">{value}</p>
    </div>
  );
}

function SapGroupTitle({ color, title, children }: { color: string; title: string; children?: ReactNode }) {
  return (
    <h4 className="mb-1.5 flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-[.07em] text-[#1d2d3e]">
      <i aria-hidden className="inline-block size-2 rounded-sm" style={{ background: color }} />
      {title}
      {children}
    </h4>
  );
}

function SapField({ label, value }: { label: string; value: string }) {
  return (
    <div className="grid grid-cols-[96px_minmax(0,1fr)] gap-2 py-[3px] text-[12.5px]">
      <span className="text-[#556b82]">{label}</span>
      <b className="break-words font-semibold text-[#1d2d3e]">{value}</b>
    </div>
  );
}

function MiniValue({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl bg-white p-3">
      <p className="text-[9px] uppercase tracking-wider text-stone-400">
        {label}
      </p>
      <p className="mt-1 font-bold text-stone-800">{value}</p>
    </div>
  );
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="block text-xs font-semibold">
      {label}
      <div className="mt-2 [&>*]:w-full [&>*]:rounded-xl [&>*]:border [&>*]:px-3 [&>*]:py-3">
        {children}
      </div>
    </label>
  );
}

function Kpi({ label, value }: { label: string; value: string }) {
  return (
    <Card className="min-w-[10.5rem] flex-1 snap-start p-4 md:min-w-0">
      <p className="text-[11px] text-stone-500">{label}</p>
      <p className="mt-2 text-xl font-bold">{value}</p>
    </Card>
  );
}

function Status({ status }: { status: string }) {
  return (
    <Badge tone={statusTone[status] ?? "neutral"}>
      {statusLabel[status] ?? status}
    </Badge>
  );
}

type InvoiceEmail = { status: string; sentAt: string | null; to: string | null };

const brTime = (iso: string) =>
  new Date(iso).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }).replace(",", "");

/** Registro do envio da NF ao cliente (e-mail com PDF e XML): quando saiu, ou que ainda não saiu. */
function InvoiceEmailLine({ order }: { order: { status: string; fiscalStatus?: string | null; fiscalNumber?: string | null; invoiceEmail?: InvoiceEmail | null } }) {
  if (order.fiscalStatus !== "AUTHORIZED") return null;
  const email = order.invoiceEmail;
  // Pedidos antigos (antes do e-mail da NF) não têm registro: só avisa nos que ainda estão faturados.
  if (!email && order.status !== "INVOICED") return null;
  const nf = order.fiscalNumber ? `NF ${order.fiscalNumber}` : "NF";
  if (email?.status === "SENT" && email.sentAt)
    return (
      <span className="mt-0.5 block text-[11px] text-stone-500" title={email.to ? `Enviada para ${email.to}` : undefined}>
        {nf} enviada ao cliente {brTime(email.sentAt)}
      </span>
    );
  const pending = email?.status === "PENDING" || email?.status === "PROCESSING";
  return (
    <span className="mt-0.5 block text-[11px] font-semibold" style={{ color: pending ? "#57534e" : "#b45309" }}>
      {pending ? `${nf} aguardando envio ao cliente` : `${nf} não enviada ao cliente`}
    </span>
  );
}
