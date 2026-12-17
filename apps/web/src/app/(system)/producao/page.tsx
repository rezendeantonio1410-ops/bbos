"use client";

import Link from "next/link";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import {
  AlertTriangle,
  Boxes,
  Check,
  ChevronDown,
  ChevronRight,
  CircleDollarSign,
  Clock3,
  Factory,
  Flame,
  Info,
  PackageCheck,
  PackageOpen,
  Play,
  Scale,
  Target,
  X,
} from "lucide-react";
import { Badge, Button, Card } from "@bbos/ui";
import {
  calculateProductionCost,
  ROASTER_OPERATIONAL_GREEN_LOAD_KG,
  type ProductionAlert,
  type ProductionOrderStatus,
  type ProductionOrderView,
} from "@bbos/shared";
import {
  PRODUCT_LINE_LABELS,
  ROASTED_PRODUCT_LINES,
  type CatalogProduct,
  type ProductLine,
} from "@bbos/shared/product-presentation";
import { loadProductCatalog } from "@/lib/product-catalog-api";
import { getApiBaseUrl } from "@/lib/api-url";
import { buildProductionCostInput } from "@/lib/production-cost-input";
import { LAB, LabButton, LabCard, LabColumns, LabDonut, LabHeader, LabLegend, LabPill, LabTable, LabTabs, LabTile, labRow, labTh } from "@/components/lab-kit";
import { roastWeeks } from "@/lib/stock-lines";

const brl = new Intl.NumberFormat("pt-BR", {
  style: "currency",
  currency: "BRL",
  maximumFractionDigits: 2,
});
const number = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 1 });
const preciseNumber = new Intl.NumberFormat("pt-BR", {
  maximumFractionDigits: 4,
});
const decimalCurrency = new Intl.NumberFormat("pt-BR", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});
const parseBrlInput = (value: string) => {
  const sanitized = value.replace(/[^\d,.-]/g, "");
  const normalized = sanitized.includes(",")
    ? sanitized.replace(/\./g, "").replace(",", ".")
    : sanitized;
  const parsed = Number(normalized);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : 0;
};
const status: Record<
  ProductionOrderStatus,
  { label: string; tone: "neutral" | "success" | "warning" | "danger" }
> = {
  planned: { label: "Planejada", tone: "neutral" },
  reserved: { label: "Reservada", tone: "neutral" },
  "in-production": { label: "Em produção", tone: "warning" },
  roasted: { label: "Torrada", tone: "warning" },
  packaging: { label: "Em embalagem", tone: "warning" },
  completed: { label: "Concluída", tone: "success" },
  blocked: { label: "Bloqueada", tone: "danger" },
  cancelled: { label: "Cancelada", tone: "danger" },
};
/**
 * Desde o empacotamento direto pelo pedido de venda, o café sai do granel da
 * OP sem passar pela "conclusão" da OP. Para a lista não mostrar "Empacotado:
 * 0 kg" e "Torrada" para sempre, o que já saiu do granel conta como empacotado.
 */
const bulkProgress = (order: ProductionOrderView) => {
  const roasted = order.costs.roastedOutputKg;
  const hasWip = (order.wipProducedKg ?? 0) > 0.001;
  const packedKg = Math.max(order.costs.finishedOutputKg, hasWip ? order.wipConsumedKg ?? 0 : 0);
  const bulkKg = hasWip ? order.wipPhysicalKg ?? 0 : Math.max(0, roasted - order.costs.finishedOutputKg);
  let badge: { label: string; tone: "neutral" | "success" | "warning" | "danger" } | null = null;
  if (order.status === "roasted" || order.status === "packaging") {
    if (hasWip && bulkKg <= 0.01) badge = { label: "Toda empacotada", tone: "success" };
    else if (packedKg > 0.01) badge = { label: "Em uso pelos pedidos", tone: "warning" };
    else badge = { label: "Torrada · aguardando embalagem", tone: "warning" };
  }
  return { packedKg, bulkKg, badge };
};

const field =
  "mt-2 w-full rounded-xl border border-stone-200 bg-white px-3 py-2.5 text-sm outline-none focus:border-forest-700";

/** Linhas em que a torra é para Espresso ou para Filtro (Superior não tem). */
const PURPOSE_LINES: readonly string[] = ["GOURMET", "CLASSICOS", "EPICOS", "RAROS"];
const PURPOSE_LABEL: Record<string, string> = { ESPRESSO: "Espresso", FILTRO: "Filtro" };
/** "Clássicos · Caramelo · Espresso": linha e produto na frente. */
const roastTitle = (order: { productLine?: string | null; product: string; roastPurpose?: string | null }) =>
  [
    order.productLine ? PRODUCT_LINE_LABELS[order.productLine as ProductLine] : null,
    // Superior é um só café: torra pela linha, sem nome de pacote.
    order.productLine === "SUPERIOR" ? "café a granel" : order.product,
    order.roastPurpose ? PURPOSE_LABEL[order.roastPurpose] : null,
  ]
    .filter(Boolean)
    .join(" · ");

const isProductionProfile = (item: CatalogProduct) => {
  const normalizedName = item.name
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLocaleLowerCase("pt-BR");
  // Só o café que vai a granel para o estoque: pacotes ligados a um café-base
  // (marca branca ou outra moagem/tamanho do mesmo café) saem dele na venda.
  return (
    item.active &&
    !item.baseCoffeeProductId &&
    (ROASTED_PRODUCT_LINES as readonly ProductLine[]).includes(item.line) &&
    !normalizedName.includes("white label") &&
    !normalizedName.includes("private label") &&
    !normalizedName.includes("marca branca")
  );
};

type ProductionOptions = {
  warehouses: Array<{ id: string; code: string; name: string }>;
  resources: Array<{ id: string; code: string; name: string }>;
  users: Array<{ id: string; name: string }>;
};

type PackagingDemand = {
  salesOrderItemId: string;
  salesOrderId: string;
  orderNumber: string;
  customerName: string;
  productVariantId: string;
  sku: string;
  productName: string;
  netWeightGrams: number;
  quantity: number;
  requiredPackages: number;
  requiredKg: string | number;
};

type UtilityCostEstimate = {
  configured: boolean;
  resource?: { id: string; code: string; name: string };
  batchCount?: number;
  operationalLoadKg?: number;
  roastMinutesPerBatch?: number;
  coolingMinutesPerBatch?: number;
  cycleMinutesPerBatch?: number;
  energyCostPerBatch?: number;
  gasCostPerBatch?: number;
  totalCostPerBatch?: number;
  energyKwh?: number;
  gasKg?: number;
  energyCost?: number;
  gasCost?: number;
  totalCost?: number;
};

const statusFromApi = (value: unknown): ProductionOrderStatus => {
  const normalized = String(value ?? "PLANNED").toUpperCase();
  const values: Record<string, ProductionOrderStatus> = {
    PLANNED: "planned",
    RESERVED: "reserved",
    IN_PROGRESS: "in-production",
    ROASTED: "roasted",
    PACKAGING: "packaging",
    COMPLETED: "completed",
    BLOCKED: "blocked",
    CANCELLED: "cancelled",
  };
  return values[normalized] ?? "planned";
};

const traceabilityForStatus = (current: ProductionOrderStatus) => {
  const stage =
    current === "completed"
      ? 3
      : current === "roasted" || current === "packaging"
        ? 2
        : current === "in-production"
          ? 1
          : 0;
  return ["Ordem gerada", "Torra", "Empacotamento", "Produto acabado"].map(
    (label, index) => ({
      id: `${label}-${index}`,
      label,
      detail:
        index < stage
          ? "Concluído"
          : index === stage
            ? current === "completed"
              ? "Concluído"
              : "Etapa atual"
            : "Próxima etapa",
      status:
        index < stage || current === "completed"
          ? ("complete" as const)
          : index === stage
            ? ("current" as const)
            : ("future" as const),
    }),
  );
};

const mapProductionOrder = (
  row: Record<string, unknown>,
): ProductionOrderView => {
  const consumptions = Array.isArray(row.consumptions)
    ? (row.consumptions as Array<Record<string, unknown>>)
    : [];
  const batches = Array.isArray(row.batches)
    ? (row.batches as Array<Record<string, unknown>>)
    : [];
  const packagingConsumptions = Array.isArray(row.packagingConsumptions)
    ? (row.packagingConsumptions as Array<Record<string, unknown>>)
    : [];
  const costEvents = Array.isArray(row.costEvents)
    ? (row.costEvents as Array<Record<string, unknown>>)
    : [];
  const resourceUsages = Array.isArray(row.resourceUsages)
    ? (row.resourceUsages as Array<Record<string, unknown>>)
    : [];
  const finishedMovements = Array.isArray(row.finishedGoodsMovements)
    ? (row.finishedGoodsMovements as Array<Record<string, unknown>>)
    : [];
  const variant = row.productVariant as
    | {
        id?: string;
        netWeightGrams?: number;
        sku?: string;
        product?: {
          id?: string;
          productLine?: { code?: ProductLine };
        };
      }
    | undefined;
  const plannedQuantity = Number(row.plannedWeightKg ?? 0);
  const packageWeightG = Number(variant?.netWeightGrams ?? 500);
  const producedPackages = finishedMovements.reduce(
    (sum, item) => sum + Number(item.packageQuantity ?? 0),
    0,
  );
  const finishedOutputKg = finishedMovements.reduce(
    (sum, item) => sum + Number(item.totalWeightKg ?? 0),
    0,
  );
  const currentStatus = statusFromApi(row.status);
  const roastedOutputKg = batches.reduce(
    (sum, batch) => sum + Number(batch.roastedOutputKg ?? 0),
    0,
  );
  const costs = buildProductionCostInput({
    consumptions,
    batches,
    packagingConsumptions,
    costEvents,
    roastedOutputKg,
    finishedOutputKg,
    producedPackages,
    sku: String(row.sku ?? "—"),
  });
  return {
    id: String(row.id),
    code: String(row.code),
    productId: variant?.product?.id,
    productVariantId:
      String(variant?.id ?? row.productVariantId ?? "") || undefined,
    productLine:
      variant?.product?.productLine?.code === "GREEN_COFFEE"
        ? undefined
        : variant?.product?.productLine?.code,
    product: String(row.productName ?? "Produto não definido"),
    sku: String(row.sku ?? variant?.sku ?? "—"),
    plannedQuantity,
    producedQuantity: Math.max(finishedOutputKg, roastedOutputKg, Number(row.actualOutputKg ?? 0)),
    unit: String(row.unit ?? "kg"),
    plannedAt: String(row.plannedAt ?? ""),
    startedAt: row.startedAt ? String(row.startedAt) : undefined,
    completedAt: row.completedAt ? String(row.completedAt) : undefined,
    responsible: String(row.responsible ?? "—"),
    priority: String(
      row.priority ?? "normal",
    ).toLowerCase() as ProductionOrderView["priority"],
    status: currentStatus,
    blendName: String(
      (row.blend as { name?: string } | undefined)?.name ?? "Café único",
    ),
    allocations: consumptions.map((item) => {
      const lot = item.coffeeLot as
        { id?: string; code?: string; origin?: string } | undefined;
      return {
        lotId: String(lot?.id ?? item.coffeeLotId),
        lotCode: String(lot?.code ?? item.coffeeLotId),
        origin: String(lot?.origin ?? "—"),
        reservedKg: Number(item.reservedKg ?? 0),
        consumedKg: Number(item.consumedKg ?? 0),
        percentage: Number(item.percentage ?? 0),
        realCostPerKg: Number(item.realCostPerKg ?? 0),
      };
    }),
    batches: batches.map((batch) => ({
      id: String(batch.id),
      code: String(batch.code),
      machine: String(batch.machine),
      operator: String(batch.operator),
      lotCode: "—",
      greenInputKg: Number(batch.greenInputKg),
      roastedOutputKg: Number(batch.roastedOutputKg),
      lossKg: Number(batch.lossKg),
      lossPercent: Number(batch.lossPercent),
      startedAt: String(batch.startedAt),
      completedAt: String(batch.completedAt),
      notes: batch.notes ? String(batch.notes) : undefined,
    })),
    packaging: {
      packageWeightG,
      plannedPackages: Math.floor((plannedQuantity * 1000) / packageWeightG),
      producedPackages,
      lossPackages: Math.max(
        0,
        Math.floor((plannedQuantity * 1000) / packageWeightG) -
          producedPackages,
      ),
      packagingName: String(
        packagingConsumptions[0]?.materialName ?? `Embalagem ${row.sku ?? ""}`,
      ),
      packagingUnitCost: Number(packagingConsumptions[0]?.unitCost ?? 0),
      labelsCost: 0,
      boxesCost: 0,
      otherSuppliesCost: 0,
    },
    costs,
    wipAvailableKg: Number(row.wipAvailableKg ?? 0),
    wipAvailableCost: Number(row.wipAvailableCost ?? 0),
    wipPhysicalKg: Number(row.wipPhysicalKg ?? 0),
    wipConsumedKg: Number(row.wipConsumedKg ?? 0),
    wipProducedKg: Number(row.wipProducedKg ?? 0),
    resourceUsages: resourceUsages.map((item) => {
      const resource = item.resource as Record<string, unknown> | undefined;
      return {
        resourceCode: String(resource?.code ?? "—"),
        resourceName: String(resource?.name ?? "Recurso produtivo"),
        machineHours: Number(item.machineHours ?? 0),
        measuredEnergyKwh: Number(item.measuredEnergy ?? 0),
        measuredGasKg: Number(item.measuredGas ?? 0),
        energyRatePerKwh: Number(resource?.energyRatePerKwh ?? 0),
        gasRatePerKg: Number(resource?.gasRatePerUnit ?? 0),
        notes: item.notes ? String(item.notes) : undefined,
      };
    }),
    traceability: traceabilityForStatus(currentStatus),
    roastPurpose:
      row.roastPurpose === "ESPRESSO" || row.roastPurpose === "FILTRO"
        ? row.roastPurpose
        : null,
  };
};

const fetchProductionOrders = async () => {
  const response = await fetch(`${getApiBaseUrl()}/production/orders`, {
    credentials: "include",
    cache: "no-store",
  });
  if (!response.ok)
    throw new Error("Não foi possível atualizar as ordens de produção.");
  const rows = (await response.json()) as Array<Record<string, unknown>>;
  return rows.map(mapProductionOrder);
};

const readApiError = async (response: Response, fallback: string) => {
  const payload = (await response.json().catch(() => ({}))) as {
    message?: string | string[];
  };
  return Array.isArray(payload.message)
    ? payload.message.join(" ")
    : (payload.message ?? fallback);
};

// Planned dates arrive as ISO timestamps; show their calendar day, not the time suffix.
const productionDay = (value: string) => {
  const isoDay = value.slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(isoDay)) return "—";
  const [year, month, day] = isoDay.split("-");
  return `${day}/${month}/${year}`;
};

const localDateTimeValue = (date: Date) => {
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60_000);
  return local.toISOString().slice(0, 16);
};

function SummaryCard({
  label,
  value,
  icon: Icon,
  tone = "normal",
}: {
  label: string;
  value: string;
  icon: typeof Factory;
  tone?: "normal" | "warning" | "danger";
}) {
  const color =
    tone === "danger"
      ? "bg-red-50 text-red-700"
      : tone === "warning"
        ? "bg-amber-50 text-amber-700"
        : "bg-forest-50 text-forest-700";
  return (
    <Card className="p-5">
      <div className="flex items-center justify-between">
        <p className="text-xs font-medium text-stone-500">{label}</p>
        <span className={`grid size-8 place-items-center rounded-lg ${color}`}>
          <Icon size={16} />
        </span>
      </div>
      <p className="mt-4 text-xl font-bold tracking-tight">{value}</p>
    </Card>
  );
}

type AvailableLot = {
  id: string;
  code: string;
  origin: string;
  variety?: string | null;
  qualityScore?: number | null;
  intendedLines?: string[];
  availableQuantityKg: number;
  realCostPerKg: number;
  supplier: string;
  warehouse: string;
};

/** Perda média da torra na Bispo: 13%. Usada na previsão do torrado e na ordem de torra. */
const ROAST_LOSS_PERCENT = 13;
const ROAST_YIELD = 1 - ROAST_LOSS_PERCENT / 100;
/** Do torrado ao embalado ainda se perde um pouco (resfriamento, pesagem e sobras do envase). */
const PACK_YIELD = 0.98;
const localIsoDate = (value: Date) => {
  const shifted = new Date(value.getTime() - value.getTimezoneOffset() * 60_000);
  return shifted.toISOString().slice(0, 10);
};
const addDays = (days: number) => {
  const value = new Date();
  value.setDate(value.getDate() + days);
  return value;
};
const nextMonday = () => {
  const value = new Date();
  value.setDate(value.getDate() + (((8 - value.getDay()) % 7) || 7));
  return value;
};
const weekdayDate = (iso: string) => {
  const [year, month, day] = iso.split("-").map(Number);
  if (!year || !month || !day) return "—";
  return new Date(year, month - 1, day).toLocaleDateString("pt-BR", { weekday: "short", day: "2-digit", month: "2-digit" }).replace(".", "");
};
const VARIETY_LABEL = (value?: string | null) =>
  value ? value.replace(/_/g, " ").toLocaleLowerCase("pt-BR").replace(/(^|\s)\S/g, (char) => char.toLocaleUpperCase("pt-BR")) : "";

const opInput = "h-10 w-full rounded-lg border border-[#8396a8] bg-white px-3 text-[14px] font-medium text-[#1d2d3e] outline-none focus:border-[#0a6ed1] focus:ring-2 focus:ring-[#0a6ed1]/25 disabled:border-[#d9e1e8] disabled:bg-[#f7f9fb]";
const opChip = (on: boolean) =>
  `rounded-md border px-2.5 py-1 text-[12px] font-medium ${on ? "border-[#0a6ed1] bg-[#e8f1fb] text-[#0a6ed1]" : "border-[#d9e1e8] text-[#556b82] hover:border-[#8396a8]"}`;

function OpSelect({ label, help, value, onChange, children, disabled }: { label: string; help?: string; value: string; onChange: (value: string) => void; children: ReactNode; disabled?: boolean }) {
  return (
    <label className="block text-[12.5px] font-semibold text-[#1d2d3e]">
      {label} <span className="text-[#aa0808]">*</span>
      <span className="relative mt-1.5 block">
        <select value={value} onChange={(event) => onChange(event.target.value)} disabled={disabled} className={`${opInput} appearance-none pr-9`}>
          {children}
        </select>
        <ChevronDown size={16} className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-[#556b82]" />
      </span>
      {help && <span className="mt-1.5 block text-[12px] font-normal text-[#556b82]">{help}</span>}
    </label>
  );
}

function OpSection({ index, done, title, sub, children }: { index: number; done: boolean; title: string; sub: string; children: ReactNode }) {
  return (
    <section className="rounded-xl border border-[#d9e1e8] bg-white">
      <header className="flex items-center gap-3 border-b border-[#d9e1e8] px-4 py-3.5 sm:px-5">
        <span aria-hidden className={`grid size-[26px] shrink-0 place-items-center rounded-full text-[12px] font-semibold text-white ${done ? "bg-[#256f3a]" : "bg-[#1d2d3e]"}`}>
          {done ? <Check size={14} strokeWidth={3} /> : index}
        </span>
        <div>
          <h3 className="text-[16px] font-semibold">{title}</h3>
          <p className="text-[12.5px] text-[#556b82]">{sub}</p>
        </div>
      </header>
      <div className="p-4 sm:p-5">{children}</div>
    </section>
  );
}

/**
 * Nova ordem de torra numa página só, de cima para baixo: o que torrar,
 * quanto e quando, e o café verde usado. O resumo ao lado mostra o que falta.
 */
function NewOrderWizard({
  onClose,
  onCreate,
}: {
  onClose: () => void;
  onCreate: (order: ProductionOrderView) => Promise<void>;
}) {
  const [catalog, setCatalog] = useState<CatalogProduct[]>([]);
  const [line, setLine] = useState<ProductLine>("RAROS");
  const [productId, setProductId] = useState("");
  const [purpose, setPurpose] = useState<"" | "ESPRESSO" | "FILTRO">("");
  const needsPurpose = PURPOSE_LINES.includes(line);
  const productionProfiles = catalog.filter(isProductionProfile);
  const productsForLine = productionProfiles.filter(
    (item) => item.line === line,
  );
  const catalogProduct =
    productsForLine.find((item) => item.id === productId) ?? productsForLine[0];
  const product = catalogProduct?.name ?? "";
  const variantsForProduct =
    catalogProduct?.skus.filter((item) => item.active) ?? [];
  const selectedVariant = [...variantsForProduct].sort(
    (left, right) => right.packageWeightG - left.packageWeightG,
  )[0];
  const sku = selectedVariant?.sku ?? "";
  const [quantity, setQuantity] = useState(15);
  const [date, setDate] = useState(() => localIsoDate(new Date()));
  const [responsible, setResponsible] = useState("");
  const [users, setUsers] = useState<Array<{ id: string; name: string }>>([]);
  const [mode, setMode] = useState<"single" | "blend">("single");
  const [selected, setSelected] = useState<Record<string, number>>({});
  const [onlyLine, setOnlyLine] = useState(true);
  const [error, setError] = useState("");
  const [creating, setCreating] = useState(false);
  const [available, setAvailable] = useState<AvailableLot[]>([]);
  useEffect(() => {
    void loadProductCatalog().then(({ products }) => {
      const eligible = products.filter(isProductionProfile);
      if (!eligible.length) return;
      // Vindo de um pedido: /producao?nova=1&produto=<café>&kg=<verde>
      const params = new URLSearchParams(window.location.search);
      const wanted = eligible.find((item) => item.id === params.get("produto"));
      const first = wanted ?? eligible[0]!;
      setCatalog(products);
      setLine(first.line);
      setProductId(first.id);
      const wantedKg = Number(params.get("kg"));
      if (wanted && Number.isFinite(wantedKg) && wantedKg > 0)
        setQuantity(Math.ceil(wantedKg));
    });
    const api = getApiBaseUrl();
    void fetch(`${api}/production/available-lots`, {
      credentials: "include",
      cache: "no-store",
    })
      .then((response) =>
        response.ok ? (response.json() as Promise<AvailableLot[]>) : [],
      )
      .then(setAvailable)
      .catch(() => setAvailable([]));
    void fetch(`${api}/production/options`, { credentials: "include", cache: "no-store" })
      .then((response) => (response.ok ? (response.json() as Promise<ProductionOptions>) : null))
      .then((options) => setUsers(options?.users ?? []))
      .catch(() => setUsers([]));
  }, []);
  useEffect(() => {
    const close = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !creating) onClose();
    };
    window.addEventListener("keydown", close);
    return () => window.removeEventListener("keydown", close);
  }, [creating, onClose]);

  const lineLots = available.filter((lot) => lot.intendedLines?.includes(line));
  const filterOn = onlyLine && lineLots.length > 0;
  const shownLots = filterOn ? lineLots : available;
  // Lote já escolhido nunca some da lista.
  const extraSelected = filterOn
    ? available.filter((lot) => selected[lot.id] && !lineLots.includes(lot))
    : [];
  const lots = [...shownLots, ...extraSelected];
  const hiddenCount = filterOn ? available.length - lineLots.length : 0;
  const pickedLots = available.filter((lot) => (selected[lot.id] ?? 0) > 0);
  const singleLot = mode === "single" ? pickedLots[0] : undefined;
  const allocated = Object.values(selected).reduce(
    (sum, value) => sum + value,
    0,
  );
  const reservationClosed = quantity > 0 && Math.abs(allocated - quantity) < 0.001;
  const overdrawn = pickedLots.find((lot) => (selected[lot.id] ?? 0) > lot.availableQuantityKg + 0.0005);
  const greenCost = pickedLots.reduce((sum, lot) => sum + (selected[lot.id] ?? 0) * lot.realCostPerKg, 0);
  const lotWithoutCost = pickedLots.find((lot) => lot.realCostPerKg <= 0);
  const productReady = Boolean(catalogProduct && selectedVariant) && (!needsPurpose || Boolean(purpose));
  const planReady = quantity > 0 && Boolean(date) && Boolean(responsible.trim());
  const lotsReady = reservationClosed && !overdrawn;

  const changeQuantity = (value: number) => {
    const next = Number.isFinite(value) && value > 0 ? Math.round(value * 1000) / 1000 : 0;
    setQuantity(next);
    // Café único: a reserva acompanha a quantidade.
    if (mode === "single" && singleLot) setSelected({ [singleLot.id]: next });
    setError("");
  };
  const pickSingle = (lot: AvailableLot) => {
    setSelected({ [lot.id]: quantity });
    setError("");
  };
  const updateLot = (lot: AvailableLot, value: number) => {
    const next = Number.isFinite(value) && value > 0 ? value : 0;
    setSelected((current) => {
      const copy = { ...current };
      if (next) copy[lot.id] = next;
      else delete copy[lot.id];
      return copy;
    });
    setError("");
  };
  const changeMode = (next: "single" | "blend") => {
    setMode(next);
    if (next === "single") {
      const keep = pickedLots[0];
      setSelected(keep ? { [keep.id]: quantity } : {});
    }
  };

  const confirm = async () => {
    if (creating) return;
    setError("");
    if (!catalogProduct || !selectedVariant)
      return setError("Selecione uma linha e um café válidos.");
    if (needsPurpose && !purpose)
      return setError("Escolha se a torra é para Espresso ou para Filtro.");
    if (quantity <= 0)
      return setError("Informe a quantidade de café verde, maior que zero.");
    if (!responsible.trim())
      return setError("Escolha o responsável pela torra.");
    if (overdrawn)
      return setError(`O lote ${overdrawn.code} tem só ${number.format(overdrawn.availableQuantityKg)} kg disponíveis.`);
    if (Math.abs(allocated - quantity) > 0.001)
      return setError(
        "A soma das reservas deve ser igual à quantidade planejada.",
      );
    const allocations = available
      .filter((lot) => selected[lot.id])
      .map((lot) => ({
        lotId: lot.id,
        lotCode: lot.code,
        origin: lot.origin,
        reservedKg: selected[lot.id]!,
        consumedKg: 0,
        percentage: (selected[lot.id]! / quantity) * 100,
        realCostPerKg: lot.realCostPerKg,
      }));
    if (
      Math.abs(
        allocations.reduce((sum, item) => sum + item.percentage, 0) - 100,
      ) > 0.01
    )
      return setError("A participação dos lotes deve somar 100%.");
    setCreating(true);
    try {
      await onCreate({
        id: `op-${Date.now()}`,
        code: "OP-NOVA",
        productId: catalogProduct?.id,
        productVariantId: selectedVariant?.id,
        productLine: line === "GREEN_COFFEE" ? undefined : line,
        roastPurpose: needsPurpose ? purpose || null : null,
        product,
        sku,
        plannedQuantity: quantity,
        producedQuantity: 0,
        unit: "kg",
        plannedAt: date,
        responsible: responsible.trim(),
        priority: "normal",
        status: "reserved",
        blendName:
          mode === "single"
            ? `Café único — ${allocations[0]?.origin}`
            : "Blend operacional",
        allocations,
        batches: [],
        costs: {
          greenCoffeeConsumedCost: allocations.reduce(
            (sum, item) => sum + item.reservedKg * item.realCostPerKg,
            0,
          ),
          roastLossCost: 0,
          packagingCost: 0,
          suppliesCost: 0,
          laborCost: 0,
          energyCost: 0,
          gasCost: 0,
          otherIndustrialCosts: 0,
          roastedOutputKg: quantity * ROAST_YIELD,
          finishedOutputKg: quantity * ROAST_YIELD * PACK_YIELD,
          producedPackages: Math.max(1, Math.round(quantity * 2 * ROAST_YIELD * PACK_YIELD)),
          standardCostPerKg: 58,
          sku,
          sourceCostEventIds: [],
        },
        traceability: [
          "Fornecedor",
          "Recebimento",
          "Lote verde",
          "OP",
          "Torra",
          "Blend",
          "Embalagem",
          "Produto acabado",
        ].map((label, index) => ({
          id: `${Date.now()}-${index}`,
          label,
          detail:
            index < 3
              ? "Concluído"
              : index === 3
                ? "Etapa atual"
                : "Próxima etapa",
          status: index < 3 ? "complete" : index === 3 ? "current" : "future",
        })),
      });
    } catch (caught) {
      setError(
        caught instanceof Error
          ? caught.message
          : "Não foi possível criar e reservar a ordem de produção.",
      );
    } finally {
      setCreating(false);
    }
  };

  const today = localIsoDate(new Date());
  const tomorrow = localIsoDate(addDays(1));
  const monday = localIsoDate(nextMonday());
  const responsibleInList = users.some((user) => user.name === responsible);
  const checklist = [
    { ok: productReady, label: "Café e finalidade" },
    { ok: planReady, label: "Quantidade, data e responsável" },
    {
      ok: lotsReady,
      label: overdrawn
        ? `Lote ${overdrawn.code} sem saldo suficiente`
        : reservationClosed
          ? `Reserva de ${number.format(quantity)} kg fechada`
          : `Reserva: ${number.format(allocated)} de ${number.format(quantity)} kg`,
    },
  ];

  return createPortal(
    <div data-bbos-theme role="dialog" aria-modal="true" aria-labelledby="new-roast-order-title" className="fixed inset-0 z-[200] overflow-y-auto overscroll-contain bg-[#fff] text-[#1d2d3e]">
      <div className="border-b border-[#d9e1e8]">
        <div className="mx-auto flex max-w-[1360px] items-start justify-between gap-4 px-4 py-4 sm:px-8">
          <div className="min-w-0">
            <p className="text-[12px] text-[#556b82]"><span className="font-medium text-[#0a6ed1]">Produção</span> › <span className="font-medium text-[#0a6ed1]">Torra</span> › Nova ordem</p>
            <h2 id="new-roast-order-title" className="mt-1 text-[22px] font-semibold tracking-[-.01em] sm:text-[24px]">Nova ordem de torra</h2>
            <p className="text-[13px] text-[#556b82]">Preencha de cima para baixo. O resumo mostra o que falta.</p>
          </div>
          <button type="button" aria-label="Fechar nova ordem de torra" onClick={onClose} className="rounded-lg border border-[#d9e1e8] p-2 text-[#556b82] hover:border-[#8396a8]">
            <X size={18} />
          </button>
        </div>
      </div>

      <div className="mx-auto grid max-w-[1360px] gap-6 px-4 pb-28 pt-5 sm:px-8 lg:grid-cols-[minmax(0,1fr)_340px] lg:pb-10">
        <div className="min-w-0 space-y-5">
          <OpSection index={1} done={productReady} title="O que vamos torrar" sub="Linha, café e a finalidade da torra">
            <div className="grid gap-4 sm:grid-cols-2">
              <OpSelect
                label="Linha"
                value={line}
                help="Superior · Gourmet · Clássicos · Épicos · Raros"
                onChange={(value) => {
                  const nextLine = value as ProductLine;
                  const nextProduct = productionProfiles.find((item) => item.line === nextLine);
                  setLine(nextLine);
                  setProductId(nextProduct?.id ?? "");
                  if (!PURPOSE_LINES.includes(nextLine)) setPurpose("");
                  setError("");
                }}
              >
                {ROASTED_PRODUCT_LINES.map((item) => (
                  <option key={item} value={item}>{PRODUCT_LINE_LABELS[item]}</option>
                ))}
              </OpSelect>
              <OpSelect
                label="Café"
                value={catalogProduct?.id ?? ""}
                disabled={productsForLine.length <= 1}
                help={
                  productsForLine.length === 1
                    ? "Um só café na linha · o pacote (moído, grãos, 500 g ou 1 kg) é escolhido na venda"
                    : `Só os cafés cadastrados na linha ${PRODUCT_LINE_LABELS[line]}`
                }
                onChange={(value) => {
                  setProductId(value);
                  setError("");
                }}
              >
                {!productsForLine.length && <option value="">Nenhum café cadastrado nesta linha</option>}
                {productsForLine.map((item) => (
                  <option key={item.id} value={item.id}>
                    {line === "SUPERIOR" && productsForLine.length === 1 ? "Superior · café a granel" : item.name}
                  </option>
                ))}
              </OpSelect>
            </div>
            {needsPurpose && (
              <div className="mt-4">
                <p className="text-[12.5px] font-semibold">Torra para <span className="text-[#aa0808]">*</span></p>
                <div className="mt-1.5 grid overflow-hidden rounded-lg border border-[#8396a8] sm:grid-cols-2" role="radiogroup" aria-label="Torra para">
                  {(
                    [
                      { key: "ESPRESSO", text: "Para máquina de espresso e bebidas com leite" },
                      { key: "FILTRO", text: "Para coado, V60, prensa e métodos manuais" },
                    ] as const
                  ).map((item, index) => {
                    const on = purpose === item.key;
                    return (
                      <button
                        key={item.key}
                        type="button"
                        role="radio"
                        aria-checked={on}
                        onClick={() => {
                          setPurpose(item.key);
                          setError("");
                        }}
                        className={`px-4 py-2.5 text-left ${index ? "border-t border-[#8396a8] sm:border-l sm:border-t-0" : ""} ${on ? "bg-[#e8f1fb] shadow-[inset_0_0_0_2px_#0a6ed1]" : "bg-white hover:bg-[#f7f9fb]"}`}
                      >
                        <span className="flex items-center gap-2 text-[14px] font-semibold">
                          <span aria-hidden className={`inline-block size-4 rounded-full ${on ? "border-[5px] border-[#0a6ed1]" : "border-[1.5px] border-[#8396a8]"}`} />
                          {PURPOSE_LABEL[item.key]}
                        </span>
                        <span className="mt-0.5 block text-[12px] text-[#556b82]">{item.text}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
            <p className="mt-4 flex items-start gap-2.5 rounded-lg bg-[#e8f1fb] px-3.5 py-2.5 text-[12.5px]">
              <Info size={16} className="mt-px shrink-0 text-[#0a6ed1]" />
              <span>A torra ficará no estoque a granel, em kg. A embalagem (250 g, 500 g ou 1 kg) é escolhida depois, no pedido.</span>
            </p>
          </OpSection>

          <OpSection index={2} done={planReady} title="Quanto e quando" sub="Quantidade de café verde, data e quem torra">
            <div className="grid gap-4 md:grid-cols-[1.1fr_1fr_1fr]">
              <div>
                <label className="block text-[12.5px] font-semibold">
                  Café verde a torrar <span className="text-[#aa0808]">*</span>
                  <span className="relative mt-1.5 block">
                    <input
                      type="number"
                      inputMode="decimal"
                      min="0.1"
                      step="0.1"
                      value={quantity || ""}
                      onChange={(event) => changeQuantity(Number(event.target.value))}
                      className={`${opInput} pr-12 tabular-nums`}
                    />
                    <span className="pointer-events-none absolute right-0 top-1/2 -translate-y-1/2 border-l border-[#d9e1e8] px-3 text-[14px] font-medium text-[#556b82]">kg</span>
                  </span>
                </label>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {singleLot && (
                    <button type="button" onClick={() => changeQuantity(singleLot.availableQuantityKg)} className={opChip(Math.abs(quantity - singleLot.availableQuantityKg) < 0.001)}>
                      Tudo do lote · {number.format(singleLot.availableQuantityKg)} kg
                    </button>
                  )}
                  {[15, 30, 60].map((kg) => (
                    <button key={kg} type="button" onClick={() => changeQuantity(kg)} className={opChip(quantity === kg)}>{kg}</button>
                  ))}
                </div>
                {quantity > 0 && (
                  <p className="mt-1.5 text-[12px] text-[#556b82]">
                    Rende cerca de <b className="text-[#1d2d3e]">{number.format(quantity * ROAST_YIELD)} kg torrado</b> (perda média de {String(ROAST_LOSS_PERCENT).replace(".", ",")}%)
                  </p>
                )}
              </div>
              <div>
                <label className="block text-[12.5px] font-semibold">
                  Data da torra <span className="text-[#aa0808]">*</span>
                  <input type="date" value={date} onChange={(event) => setDate(event.target.value)} className={`${opInput} mt-1.5`} />
                </label>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  <button type="button" onClick={() => setDate(today)} className={opChip(date === today)}>Hoje</button>
                  <button type="button" onClick={() => setDate(tomorrow)} className={opChip(date === tomorrow)}>Amanhã</button>
                  {monday !== tomorrow && (
                    <button type="button" onClick={() => setDate(monday)} className={opChip(date === monday)}>Seg {weekdayDate(monday).split(", ")[1] ?? ""}</button>
                  )}
                </div>
              </div>
              {users.length ? (
                <OpSelect label="Responsável" value={responsible} help="Usuários ativos da empresa" onChange={(value) => { setResponsible(value); setError(""); }}>
                  <option value="">Selecione…</option>
                  {!responsibleInList && responsible && <option value={responsible}>{responsible}</option>}
                  {users.map((user) => (
                    <option key={user.id} value={user.name}>{user.name}</option>
                  ))}
                </OpSelect>
              ) : (
                <label className="block text-[12.5px] font-semibold">
                  Responsável <span className="text-[#aa0808]">*</span>
                  <input value={responsible} onChange={(event) => setResponsible(event.target.value)} placeholder="Nome de quem torra" className={`${opInput} mt-1.5`} />
                </label>
              )}
            </div>
          </OpSection>

          <OpSection index={3} done={lotsReady} title="Café verde usado" sub="Escolha o lote (café único) ou vários lotes (blend). A soma tem que fechar a quantidade.">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
              <div className="inline-flex overflow-hidden rounded-lg border border-[#8396a8]" role="radiogroup" aria-label="Tipo de torra">
                {(
                  [
                    { key: "single", label: "Café único" },
                    { key: "blend", label: "Blend" },
                  ] as const
                ).map((item, index) => (
                  <button
                    key={item.key}
                    type="button"
                    role="radio"
                    aria-checked={mode === item.key}
                    onClick={() => changeMode(item.key)}
                    className={`px-4 py-1.5 text-[13px] font-semibold ${index ? "border-l border-[#8396a8]" : ""} ${mode === item.key ? "bg-[#1d2d3e] text-white" : "bg-white hover:bg-[#f7f9fb]"}`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
              {lineLots.length > 0 && (
                <button type="button" role="switch" aria-checked={onlyLine} onClick={() => setOnlyLine(!onlyLine)} className="flex items-center gap-2 text-[12.5px]">
                  <span aria-hidden className={`relative h-[18px] w-8 rounded-full transition-colors ${onlyLine ? "bg-[#0a6ed1]" : "bg-[#c5cfd8]"}`}>
                    <span className={`absolute top-[2px] size-[14px] rounded-full bg-white transition-all ${onlyLine ? "right-[2px]" : "left-[2px]"}`} />
                  </span>
                  Só lotes indicados para <b>{PRODUCT_LINE_LABELS[line]}</b>
                </button>
              )}
            </div>
            {!available.length ? (
              <p className="rounded-lg bg-[#f7f9fb] p-4 text-[12.5px] text-[#556b82]">Nenhum lote aprovado com saldo disponível.</p>
            ) : (
              <>
              <ul className="space-y-2 md:hidden">
                {lots.map((lot) => {
                  const used = selected[lot.id] ?? 0;
                  const on = used > 0;
                  const short = used > lot.availableQuantityKg + 0.0005;
                  return (
                    <li key={lot.id} className={`rounded-lg border p-3 ${on ? "border-[#0a6ed1] bg-[#f5f9fe]" : "border-[#d9e1e8]"}`}>
                      <label className="flex items-start gap-3">
                        {mode === "single" ? (
                          <input type="radio" name="op-lot-m" aria-label={`Usar o lote ${lot.code}`} checked={on} onChange={() => pickSingle(lot)} className="mt-0.5 size-5 accent-[#0a6ed1]" />
                        ) : (
                          <input
                            type="checkbox"
                            aria-label={`Usar o lote ${lot.code}`}
                            checked={on}
                            onChange={(event) => updateLot(lot, event.target.checked ? Math.min(lot.availableQuantityKg, Math.max(0, quantity - allocated)) || lot.availableQuantityKg : 0)}
                            className="mt-0.5 size-5 accent-[#0a6ed1]"
                          />
                        )}
                        <span className="min-w-0 flex-1">
                          <span className="block break-all text-[13px] font-semibold">{lot.code}</span>
                          <span className="block text-[12.5px]">{lot.origin.trim()}{lot.variety ? ` · ${VARIETY_LABEL(lot.variety)}` : ""}{lot.qualityScore ? ` · nota ${number.format(lot.qualityScore)}` : ""}</span>
                          <span className="mt-0.5 block text-[12px] text-[#556b82]">
                            {number.format(lot.availableQuantityKg)} kg disponíveis ·{" "}
                            {lot.realCostPerKg > 0 ? `${brl.format(lot.realCostPerKg)}/kg` : <b className="text-[#e76500]">sem custo</b>}
                          </span>
                        </span>
                      </label>
                      {mode === "blend" && on && (
                        <label className="mt-2 flex items-center justify-end gap-2 text-[12.5px]">
                          Usar
                          <input
                            type="number"
                            inputMode="decimal"
                            min="0"
                            step="0.1"
                            value={used || ""}
                            onChange={(event) => updateLot(lot, Number(event.target.value))}
                            className={`h-9 w-24 rounded-md border px-2 text-right font-semibold tabular-nums ${short ? "border-[#aa0808] text-[#aa0808]" : "border-[#8396a8]"}`}
                          />
                          kg · {quantity > 0 ? `${number.format((used / quantity) * 100)}%` : "—"}
                        </label>
                      )}
                    </li>
                  );
                })}
              </ul>
              <div className="hidden overflow-x-auto md:block">
                <table className="w-full min-w-[720px] border-collapse text-[13px]">
                  <thead>
                    <tr className="bg-[#f7f9fb] text-left text-[11.5px] font-semibold text-[#556b82]">
                      <th className="w-8 px-2 py-2"><span className="sr-only">Usar</span></th>
                      <th className="px-2 py-2">Lote</th>
                      <th className="px-2 py-2">Origem · variedade</th>
                      <th className="px-2 py-2 text-right">Nota</th>
                      <th className="px-2 py-2">Indicado para</th>
                      <th className="px-2 py-2 text-right">Disponível</th>
                      <th className="px-2 py-2 text-right">Custo/kg</th>
                      <th className="px-2 py-2 text-right">Usar (kg)</th>
                      <th className="px-2 py-2 text-right">Part.</th>
                    </tr>
                  </thead>
                  <tbody>
                    {lots.map((lot) => {
                      const used = selected[lot.id] ?? 0;
                      const on = used > 0;
                      const short = used > lot.availableQuantityKg + 0.0005;
                      return (
                        <tr
                          key={lot.id}
                          onClick={mode === "single" ? () => pickSingle(lot) : undefined}
                          className={`border-b border-[#d9e1e8] ${mode === "single" ? "cursor-pointer" : ""} ${on ? "bg-[#f5f9fe] shadow-[inset_3px_0_0_#0a6ed1]" : "hover:bg-[#f7f9fb]"}`}
                        >
                          <td className="px-2 py-2.5">
                            {mode === "single" ? (
                              <input type="radio" name="op-lot" aria-label={`Usar o lote ${lot.code}`} checked={on} onChange={() => pickSingle(lot)} className="size-4 accent-[#0a6ed1]" />
                            ) : (
                              <input
                                type="checkbox"
                                aria-label={`Usar o lote ${lot.code}`}
                                checked={on}
                                onChange={(event) =>
                                  updateLot(lot, event.target.checked ? Math.min(lot.availableQuantityKg, Math.max(0, quantity - allocated)) || lot.availableQuantityKg : 0)
                                }
                                className="size-4 accent-[#0a6ed1]"
                              />
                            )}
                          </td>
                          <td className="whitespace-nowrap px-2 py-2.5 font-semibold tabular-nums">{lot.code}</td>
                          <td className="px-2 py-2.5">
                            {lot.origin.trim()}
                            <span className="block text-[12px] text-[#556b82]">{VARIETY_LABEL(lot.variety) || "—"}</span>
                          </td>
                          <td className="px-2 py-2.5 text-right tabular-nums">{lot.qualityScore ? number.format(lot.qualityScore) : "—"}</td>
                          <td className="max-w-[170px] px-2 py-2.5">
                            {(lot.intendedLines ?? []).length ? (
                              (lot.intendedLines ?? []).map((item) => (
                                <span key={item} className={`mb-0.5 mr-1 inline-block rounded px-1.5 py-px text-[11px] font-semibold ${item === line ? "bg-[#e8f1fb] text-[#0a6ed1]" : "bg-[#eef1f4] text-[#556b82]"}`}>
                                  {PRODUCT_LINE_LABELS[item as ProductLine] ?? item}
                                </span>
                              ))
                            ) : (
                              <span className="text-[12px] text-[#556b82]">sem indicação</span>
                            )}
                          </td>
                          <td className="whitespace-nowrap px-2 py-2.5 text-right tabular-nums">{number.format(lot.availableQuantityKg)} kg</td>
                          <td className={`whitespace-nowrap px-2 py-2.5 text-right tabular-nums ${lot.realCostPerKg > 0 ? "" : "font-semibold text-[#e76500]"}`}>
                            {lot.realCostPerKg > 0 ? brl.format(lot.realCostPerKg) : "sem custo"}
                          </td>
                          <td className="px-2 py-2.5 text-right" onClick={(event) => event.stopPropagation()}>
                            <input
                              type="number"
                              inputMode="decimal"
                              aria-label={`Quilos do lote ${lot.code}`}
                              min="0"
                              step="0.1"
                              max={lot.availableQuantityKg}
                              value={used || ""}
                              placeholder="0"
                              disabled={mode === "single"}
                              onChange={(event) => updateLot(lot, Number(event.target.value))}
                              className={`h-8 w-[88px] rounded-md border px-2 text-right font-semibold tabular-nums outline-none focus:border-[#0a6ed1] disabled:bg-transparent ${short ? "border-[#aa0808] text-[#aa0808]" : on ? "border-[#8396a8]" : "border-[#d9e1e8] text-[#8396a8]"}`}
                            />
                          </td>
                          <td className="whitespace-nowrap px-2 py-2.5 text-right font-semibold tabular-nums">
                            {on && quantity > 0 ? `${number.format((used / quantity) * 100)}%` : <span className="font-normal text-[#8396a8]">—</span>}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              </>
            )}
            {filterOn && hiddenCount > 0 && (
              <button type="button" onClick={() => setOnlyLine(false)} className="mt-2.5 text-[12px] font-medium text-[#0a6ed1] hover:underline">
                + {hiddenCount} lote(s) de outras linhas ocultos · mostrar todos
              </button>
            )}
            {available.length > 0 && (
              <div className={`mt-3 flex flex-wrap items-center justify-between gap-3 rounded-lg px-3.5 py-2.5 text-[13px] ${lotsReady ? "bg-[#eaf5ec]" : "bg-[#fff4e5]"}`}>
                <span>
                  <b className={lotsReady ? "text-[#256f3a]" : "text-[#e76500]"}>
                    {lotsReady ? "✓ Reserva fechada" : overdrawn ? `Lote ${overdrawn.code} tem só ${number.format(overdrawn.availableQuantityKg)} kg` : allocated > quantity ? "Reserva passou da quantidade" : pickedLots.length ? "Falta reservar" : "Escolha o lote"}
                  </b>
                  {pickedLots.length > 0 && <> · {pickedLots.length} lote(s)</>}
                </span>
                <span className="flex items-center gap-3">
                  <span className="inline-block h-1.5 w-40 overflow-hidden rounded-full bg-white/70 sm:w-56">
                    <span className={`block h-full ${lotsReady ? "bg-[#256f3a]" : "bg-[#e76500]"}`} style={{ width: `${quantity > 0 ? Math.min(100, (allocated / quantity) * 100) : 0}%` }} />
                  </span>
                  <b className="tabular-nums">{number.format(allocated)} de {number.format(quantity)} kg</b>
                </span>
              </div>
            )}
          </OpSection>
        </div>

        <aside className="lg:sticky lg:top-5 lg:self-start">
          <div className="overflow-hidden rounded-xl border border-[#d9e1e8]">
            <div className="border-b border-[#d9e1e8] px-5 py-4">
              <p className="text-[11.5px] font-semibold uppercase tracking-[.06em] text-[#556b82]">Resumo da ordem</p>
              <p className="mt-1.5 text-[19px] font-semibold leading-snug">{product ? (line === "SUPERIOR" ? "Superior · café a granel" : [product, needsPurpose && purpose ? PURPOSE_LABEL[purpose] : null].filter(Boolean).join(" · ")) : "—"}</p>
              <span className="mt-2 inline-block rounded border border-[#1d2d3e] px-2 py-px text-[11.5px] font-semibold uppercase">{PRODUCT_LINE_LABELS[line]}</span>
            </div>
            <dl className="px-5 py-1.5 text-[13px]">
              {[
                ["Café verde", quantity > 0 ? `${number.format(quantity)} kg` : "—"],
                ["Torrado previsto", quantity > 0 ? `≈ ${number.format(quantity * ROAST_YIELD)} kg` : "—"],
                ["Data", weekdayDate(date)],
                ["Responsável", responsible || "—"],
                [pickedLots.length > 1 ? "Lotes" : "Lote", pickedLots.length ? pickedLots.map((lot) => lot.code).join(", ") : "—"],
              ].map(([label, value]) => (
                <div key={label} className="flex justify-between gap-3 border-b border-[#eef1f4] py-2">
                  <dt className="text-[#556b82]">{label}</dt>
                  <dd className="min-w-0 break-words text-right font-semibold tabular-nums">{value}</dd>
                </div>
              ))}
              <div className="flex justify-between gap-3 py-2">
                <dt className="text-[#556b82]">Custo do café verde</dt>
                <dd className={`text-right font-semibold tabular-nums ${lotWithoutCost ? "text-[#e76500]" : ""}`}>
                  {!pickedLots.length ? "—" : lotWithoutCost ? "a definir" : brl.format(greenCost)}
                </dd>
              </div>
            </dl>
            {lotWithoutCost && (
              <p className="mx-5 mb-3 flex gap-2 rounded-lg bg-[#fff4e5] px-3 py-2.5 text-[12.5px]">
                <AlertTriangle size={15} className="mt-px shrink-0 text-[#e76500]" />
                <span>O lote {lotWithoutCost.code} não tem custo lançado. A OP pode ser criada, mas o custo por kg ficará incompleto.</span>
              </p>
            )}
            <div className="border-t border-[#d9e1e8] bg-[#f7f9fb] px-5 py-3.5">
              <p className="text-[11.5px] font-semibold uppercase tracking-[.06em] text-[#556b82]">Pronto para criar</p>
              <ul className="mt-2 space-y-1.5 text-[13px]">
                {checklist.map((item) => (
                  <li key={item.label} className="flex items-center gap-2">
                    {item.ok ? <Check size={15} className="shrink-0 text-[#256f3a]" /> : <span aria-hidden className="inline-block size-[15px] shrink-0 rounded-full border-[1.5px] border-[#8396a8]" />}
                    <span className={item.ok ? "" : "text-[#556b82]"}>{item.label}</span>
                  </li>
                ))}
              </ul>
            </div>
            {error && (
              <p role="alert" className="mx-5 mt-4 rounded-lg bg-[#fde8e8] px-3 py-2.5 text-[12.5px] font-semibold text-[#aa0808]">
                {error}
              </p>
            )}
            <div className="hidden gap-2 p-5 lg:grid">
              <button type="button" aria-busy={creating} disabled={creating} onClick={() => void confirm()} className="h-11 rounded-lg bg-[#0a6ed1] text-[14px] font-semibold text-white hover:bg-[#0860b8] disabled:opacity-60">
                {creating ? "Criando e reservando…" : "Criar OP e reservar o café"}
              </button>
              <button type="button" onClick={onClose} className="h-10 rounded-lg border border-[#d9e1e8] text-[13px] font-semibold text-[#0a6ed1] hover:border-[#8396a8]">
                Cancelar
              </button>
            </div>
          </div>
        </aside>
      </div>

      <div className="fixed inset-x-0 bottom-0 flex gap-2 border-t border-[#d9e1e8] bg-white px-4 py-3 lg:hidden">
        <button type="button" onClick={onClose} className="h-11 rounded-lg border border-[#d9e1e8] px-4 text-[13px] font-semibold text-[#0a6ed1]">
          Cancelar
        </button>
        <button type="button" aria-busy={creating} disabled={creating} onClick={() => void confirm()} className="h-11 flex-1 rounded-lg bg-[#0a6ed1] text-[14px] font-semibold text-white disabled:opacity-60">
          {creating ? "Criando e reservando…" : "Criar OP e reservar o café"}
        </button>
      </div>
    </div>,
    document.body,
  );
}


function RoastRegistration({
  order,
  onDone,
  onCancel,
}: {
  order: ProductionOrderView;
  onDone: (message: string) => Promise<void>;
  onCancel: () => void;
}) {
  const reservedKg = order.allocations.reduce(
    (sum, item) => sum + item.reservedKg,
    0,
  );
  const alreadyRoastedKg = order.batches.reduce(
    (sum, item) => sum + item.greenInputKg,
    0,
  );
  const remainingKg = Math.max(0, reservedKg - alreadyRoastedKg);
  const suggestedGreenInputKg = Math.min(
    remainingKg,
    ROASTER_OPERATIONAL_GREEN_LOAD_KG,
  );
  const now = new Date();
  const [code, setCode] = useState(
    `TOR-${order.code.replace(/^OP-/, "")}-${String(order.batches.length + 1).padStart(2, "0")}`,
  );
  const [machine, setMachine] = useState("Torrador 01");
  const [operator, setOperator] = useState(order.responsible);
  const [greenInputKg, setGreenInputKg] = useState(suggestedGreenInputKg);
  // Quebra real da Bispo fica perto de 13%: o peso torrado sugerido parte daí (pese e corrija).
  const [roastedOutputKg, setRoastedOutputKg] = useState(
    Number((suggestedGreenInputKg * ROAST_YIELD).toFixed(3)),
  );
  // Enquanto ninguém digitar o torrado, ele acompanha a carga (13% de quebra).
  const [roastedTouched, setRoastedTouched] = useState(false);
  const changeGreenLoad = (kg: number) => {
    setGreenInputKg(kg);
    if (!roastedTouched && Number.isFinite(kg) && kg > 0)
      setRoastedOutputKg(Number((kg * ROAST_YIELD).toFixed(3)));
  };
  const loadOptions = [14, 15, 16, 17].filter(
    (kg) => kg <= Math.min(remainingKg, ROASTER_OPERATIONAL_GREEN_LOAD_KG),
  );
  const [startedAt, setStartedAt] = useState(
    localDateTimeValue(new Date(now.getTime() - 60 * 60_000)),
  );
  const [completedAt, setCompletedAt] = useState(localDateTimeValue(now));
  const [notes, setNotes] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const lossPercent =
    greenInputKg > 0
      ? ((greenInputKg - roastedOutputKg) / greenInputKg) * 100
      : 0;
  const submit = async () => {
    setError("");
    if (!code.trim() || !machine.trim() || !operator.trim())
      return setError("Informe batch, torrador e operador.");
    if (
      greenInputKg <= 0 ||
      greenInputKg > ROASTER_OPERATIONAL_GREEN_LOAD_KG ||
      greenInputKg > remainingKg + 0.001 ||
      roastedOutputKg <= 0 ||
      roastedOutputKg > greenInputKg
    )
      return setError("Revise os pesos verde e torrado informados.");
    setBusy(true);
    try {
      const response = await fetch(
        `${getApiBaseUrl()}/production/orders/${order.id}/batches`,
        {
          method: "POST",
          credentials: "include",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            code: code.trim(),
            machine: machine.trim(),
            operator: operator.trim(),
            greenInputKg,
            roastedOutputKg,
            startedAt: new Date(startedAt).toISOString(),
            completedAt: new Date(completedAt).toISOString(),
            coffeeLotIds: order.allocations.map((item) => item.lotId),
            notes: notes.trim() || undefined,
          }),
        },
      );
      if (!response.ok)
        throw new Error(
          await readApiError(response, "Não foi possível registrar a torra."),
        );
      await onDone(
        `Torra registrada: ${number.format(greenInputKg)} kg verdes → ${number.format(roastedOutputKg)} kg torrados.`,
      );
    } catch (caught) {
      setError(
        caught instanceof Error
          ? caught.message
          : "Não foi possível registrar a torra.",
      );
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="rounded-2xl border border-amber-200 bg-amber-50/50 p-5">
      <div className="flex items-start justify-between gap-4">
        <div>
          <p className="text-xs font-bold uppercase tracking-[.14em] text-amber-800">
            Etapa 2 · Torra
          </p>
          <h3 className="mt-1 text-lg font-bold">
            Registrar resultado da torra
          </h3>
          <p className="mt-1 text-xs text-stone-500">
            Restam {number.format(remainingKg)} kg reservados nesta OP. Carga
            operacional: até {ROASTER_OPERATIONAL_GREEN_LOAD_KG} kg de café
            verde por batelada.
          </p>
        </div>
        <button onClick={onCancel} className="rounded-xl border bg-white p-2">
          <X size={16} />
        </button>
      </div>
      <div className="mt-5 grid gap-4 sm:grid-cols-2">
        <label className="text-xs font-semibold">
          Código do batch
          <input
            value={code}
            onChange={(e) => setCode(e.target.value)}
            className={field}
          />
        </label>
        <label className="text-xs font-semibold">
          Torrador
          <input
            value={machine}
            onChange={(e) => setMachine(e.target.value)}
            className={field}
          />
        </label>
        <label className="text-xs font-semibold">
          Operador
          <input
            value={operator}
            onChange={(e) => setOperator(e.target.value)}
            className={field}
          />
        </label>
        <label className="text-xs font-semibold">
          Café verde utilizado (kg)
          <input
            type="number"
            min="0.001"
            max={Math.min(remainingKg, ROASTER_OPERATIONAL_GREEN_LOAD_KG)}
            step="0.001"
            value={greenInputKg}
            onChange={(e) => changeGreenLoad(Number(e.target.value))}
            className={field}
          />
          {loadOptions.length > 0 && (
            <span className="mt-1.5 flex flex-wrap gap-1.5" role="group" aria-label="Carga rápida">
              {loadOptions.map((kg) => (
                <button
                  key={kg}
                  type="button"
                  onClick={() => changeGreenLoad(kg)}
                  aria-pressed={greenInputKg === kg}
                  className="min-h-9 rounded-lg border px-3 text-xs font-bold"
                  style={greenInputKg === kg ? { background: "#0e191d", color: "#ffffff", borderColor: "#0e191d" } : { background: "#ffffff", color: "#0e191d" }}
                >
                  {kg} kg
                </button>
              ))}
            </span>
          )}
        </label>
        <label className="text-xs font-semibold">
          Café torrado obtido (kg)
          <input
            type="number"
            min="0.001"
            max={greenInputKg}
            step="0.001"
            value={roastedOutputKg}
            onChange={(e) => {
              setRoastedTouched(true);
              setRoastedOutputKg(Number(e.target.value));
            }}
            className={field}
          />
        </label>
        <div className="rounded-xl bg-white p-4 text-xs">
          <span className="text-stone-500">Perda calculada</span>
          <strong className="mt-1 block text-lg text-amber-800">
            {number.format(Math.max(0, lossPercent))}%
          </strong>
        </div>
        <label className="text-xs font-semibold">
          Início
          <input
            type="datetime-local"
            value={startedAt}
            onChange={(e) => setStartedAt(e.target.value)}
            className={field}
          />
        </label>
        <label className="text-xs font-semibold">
          Término
          <input
            type="datetime-local"
            value={completedAt}
            onChange={(e) => setCompletedAt(e.target.value)}
            className={field}
          />
        </label>
        <label className="text-xs font-semibold sm:col-span-2">
          Observações
          <input
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Opcional"
            className={field}
          />
        </label>
      </div>
      {error && (
        <p className="mt-4 rounded-xl bg-red-50 p-3 text-xs font-semibold text-red-700">
          {error}
        </p>
      )}
      <div className="mt-5 flex justify-end gap-3">
        <button
          onClick={onCancel}
          className="px-4 py-2 text-sm font-semibold text-stone-500"
        >
          Cancelar
        </button>
        <Button disabled={busy} onClick={() => void submit()}>
          {busy ? "Registrando…" : "Confirmar torra"}
        </Button>
      </div>
    </div>
  );
}

function PackagingRegistration({
  order,
  onDone,
  onCancel,
}: {
  order: ProductionOrderView;
  onDone: (message: string) => Promise<void>;
  onCancel: () => void;
}) {
  const [packagingOptions, setPackagingOptions] = useState<
    Array<{ id: string; sku: string; packageWeightG: number }>
  >([
    {
      id: order.productVariantId ?? "",
      sku: order.sku,
      packageWeightG: order.packaging?.packageWeightG ?? 500,
    },
  ]);
  const [selectedVariantId, setSelectedVariantId] = useState(
    order.productVariantId ?? "",
  );
  const [demands, setDemands] = useState<PackagingDemand[]>([]);
  const [salesOrderItemId, setSalesOrderItemId] = useState("");
  const selectedDemand = demands.find(
    (item) => item.salesOrderItemId === salesOrderItemId,
  );
  const selectedVariant =
    packagingOptions.find((item) => item.id === selectedVariantId) ??
    packagingOptions[0]!;
  const packageWeightG = selectedVariant.packageWeightG;
  const roastedKg = order.batches.reduce(
    (sum, item) => sum + item.roastedOutputKg,
    0,
  );
  const suggestedPackages = selectedDemand?.requiredPackages ?? 0;
  const [options, setOptions] = useState<ProductionOptions>({
    warehouses: [],
    resources: [],
    users: [],
  });
  const [warehouseId, setWarehouseId] = useState("");
  const [producedPackages, setProducedPackages] = useState(suggestedPackages);
  const [materialName, setMaterialName] = useState(`Embalagem ${order.sku}`);
  const [packagingUnitCost, setPackagingUnitCost] = useState(2.8);
  const [packagingUnitCostInput, setPackagingUnitCostInput] = useState("2,80");
  const [laborCost, setLaborCost] = useState(0);
  const [energyCost, setEnergyCost] = useState(0);
  const [gasCost, setGasCost] = useState(0);
  const [suppliesCost, setSuppliesCost] = useState(0);
  const [otherIndustrialCosts, setOtherIndustrialCosts] = useState(0);
  const [standardCostPerKg, setStandardCostPerKg] = useState(0);
  const [busy, setBusy] = useState(false);
  const [ready, setReady] = useState(false);
  const [utilityEstimate, setUtilityEstimate] =
    useState<UtilityCostEstimate | null>(null);
  const [error, setError] = useState("");
  const finishedOutputKg = (producedPackages * packageWeightG) / 1000;
  useEffect(() => {
    let active = true;
    void loadProductCatalog()
      .then(({ products }) => {
        if (!active) return;
        const product = products.find((item) =>
          item.skus.some((sku) => sku.id === order.productVariantId),
        );
        const availableFormats =
          product?.skus
            .filter((sku) => sku.active)
            .map((sku) => ({
              id: sku.id,
              sku: sku.sku,
              packageWeightG: sku.packageWeightG,
            })) ?? [];
        if (availableFormats.length) {
          setPackagingOptions(availableFormats);
          setSelectedVariantId((current) =>
            availableFormats.some((item) => item.id === current)
              ? current
              : availableFormats[0]!.id,
          );
        }
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [order.productVariantId]);
  useEffect(() => {
    setProducedPackages(suggestedPackages);
    setMaterialName(`Embalagem ${selectedVariant.sku}`);
  }, [selectedVariant.sku, suggestedPackages]);
  useEffect(() => {
    const api = getApiBaseUrl();
    void Promise.all([
      fetch(`${api}/production/options`, {
        credentials: "include",
        cache: "no-store",
      }).then((response) =>
        response.ok
          ? (response.json() as Promise<ProductionOptions>)
          : { warehouses: [], resources: [], users: [] },
      ),
      fetch(`${api}/production/orders/${order.id}/packaging/start`, {
        method: "POST",
        credentials: "include",
      }),
      fetch(`${api}/production/orders/${order.id}/utility-costs`, {
        credentials: "include",
        cache: "no-store",
      }),
      fetch(`${api}/production/orders/${order.id}/packaging-demand`, {
        credentials: "include",
        cache: "no-store",
      }),
    ])
      .then(
        async ([
          loadedOptions,
          transition,
          utilityResponse,
          demandResponse,
        ]) => {
          if (!transition.ok)
            throw new Error(
              await readApiError(
                transition,
                "Não foi possível iniciar o empacotamento.",
              ),
            );
          setOptions(loadedOptions);
          setWarehouseId(loadedOptions.warehouses[0]?.id ?? "");
          const loadedDemands = demandResponse.ok
            ? ((await demandResponse.json()) as PackagingDemand[])
            : [];
          setDemands(loadedDemands);
          const firstDemand = loadedDemands[0];
          if (firstDemand) {
            setSalesOrderItemId(firstDemand.salesOrderItemId);
            setSelectedVariantId(firstDemand.productVariantId);
            setProducedPackages(firstDemand.requiredPackages);
          }
          if (utilityResponse.ok) {
            const estimate =
              (await utilityResponse.json()) as UtilityCostEstimate;
            setUtilityEstimate(estimate);
            if (estimate.configured) {
              setEnergyCost(
                Number(Number(estimate.energyCost ?? 0).toFixed(2)),
              );
              setGasCost(Number(Number(estimate.gasCost ?? 0).toFixed(2)));
            }
          }
          setReady(true);
        },
      )
      .catch((caught) =>
        setError(
          caught instanceof Error
            ? caught.message
            : "Não foi possível iniciar o empacotamento.",
        ),
      );
  }, [order.id]);
  const submit = async () => {
    setError("");
    if (!selectedDemand)
      return setError(
        "Selecione um pedido confirmado que esteja aguardando embalagem.",
      );
    if (!Number.isSafeInteger(producedPackages) || producedPackages <= 0)
      return setError("Informe uma quantidade inteira de pacotes.");
    if (finishedOutputKg > roastedKg + 0.001)
      return setError(
        "A quantidade de pacotes supera o café torrado disponível.",
      );
    setBusy(true);
    try {
      const response = await fetch(
        `${getApiBaseUrl()}/production/orders/${order.id}/complete`,
        {
          method: "POST",
          credentials: "include",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            warehouseId: warehouseId || undefined,
            productVariantId: selectedVariant.id,
            salesOrderItemId: selectedDemand.salesOrderItemId,
            finishedOutputKg,
            producedPackages,
            packaging: [
              {
                materialType: "PACKAGE",
                materialName:
                  materialName.trim() || `Embalagem ${selectedVariant.sku}`,
                sku: selectedVariant.sku,
                quantity: producedPackages,
                unit: "UN",
                unitCost: packagingUnitCost,
              },
            ],
            laborCost,
            energyCost,
            gasCost,
            suppliesCost,
            otherIndustrialCosts,
            standardCostPerKg,
          }),
        },
      );
      if (!response.ok)
        throw new Error(
          await readApiError(
            response,
            "Não foi possível concluir o empacotamento.",
          ),
        );
      await onDone(
        `Pedido ${selectedDemand.orderNumber}: ${producedPackages.toLocaleString("pt-BR")} pacotes de ${packageWeightG} g (${selectedVariant.sku}) produzidos e reservados. O saldo torrado permanece disponível em kg para os próximos pedidos.`,
      );
    } catch (caught) {
      setError(
        caught instanceof Error
          ? caught.message
          : "Não foi possível concluir o empacotamento.",
      );
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="rounded-2xl border border-forest-200 bg-forest-50/50 p-5">
      <div className="flex items-start justify-between gap-4">
        <div>
          <p className="text-xs font-bold uppercase tracking-[.14em] text-forest-700">
            Etapa 3 · Empacotamento
          </p>
          <h3 className="mt-1 text-lg font-bold">
            Transformar em produto acabado
          </h3>
          <p className="mt-1 text-xs text-stone-500">
            {number.format(roastedKg)} kg torrados disponíveis · pacotes de{" "}
            {packageWeightG} g
          </p>
        </div>
        <button onClick={onCancel} className="rounded-xl border bg-white p-2">
          <X size={16} />
        </button>
      </div>
      <div className="mt-5 grid gap-4 sm:grid-cols-2">
        <label className="text-xs font-semibold sm:col-span-2">
          Pedido que autorizou a embalagem
          <select
            value={salesOrderItemId}
            onChange={(event) => {
              const nextId = event.target.value;
              const demand = demands.find(
                (item) => item.salesOrderItemId === nextId,
              );
              setSalesOrderItemId(nextId);
              if (demand) {
                setSelectedVariantId(demand.productVariantId);
                setProducedPackages(demand.requiredPackages);
              }
            }}
            className={field}
          >
            <option value="">Selecione o pedido</option>
            {demands.map((item) => (
              <option key={item.salesOrderItemId} value={item.salesOrderItemId}>
                {item.orderNumber} · {item.customerName} ·{" "}
                {item.requiredPackages} pacote(s) · {item.sku}
              </option>
            ))}
          </select>
          {!demands.length && (
            <span className="mt-2 block rounded-xl bg-amber-50 p-3 font-normal text-amber-900">
              Não há pedido confirmado aguardando embalagem. Os{" "}
              {number.format(roastedKg)} kg continuam no estoque torrado.
            </span>
          )}
        </label>
        <label className="text-xs font-semibold">
          Formato do pacote
          <select
            value={selectedVariant.id}
            disabled={Boolean(selectedDemand)}
            onChange={(event) => setSelectedVariantId(event.target.value)}
            className={field}
          >
            {packagingOptions.map((item) => (
              <option key={item.id} value={item.id}>
                {item.packageWeightG === 1000
                  ? "1 kg"
                  : `${item.packageWeightG} g`}{" "}
                · {item.sku}
              </option>
            ))}
          </select>
        </label>
        <label className="text-xs font-semibold">
          Quantidade de pacotes
          <input
            type="number"
            min="1"
            step="1"
            value={producedPackages}
            readOnly={Boolean(selectedDemand)}
            onChange={(e) => setProducedPackages(Number(e.target.value))}
            className={field}
          />
        </label>
        <div className="rounded-xl bg-white p-4 text-xs">
          <span className="text-stone-500">Peso acabado</span>
          <strong className="mt-1 block text-lg">
            {number.format(finishedOutputKg)} kg
          </strong>
        </div>
        <label className="text-xs font-semibold">
          Destino
          <select
            value={warehouseId}
            onChange={(e) => setWarehouseId(e.target.value)}
            className={field}
          >
            {!options.warehouses.length && (
              <option value="">Produto Acabado · automático</option>
            )}
            {options.warehouses.map((item) => (
              <option key={item.id} value={item.id}>
                {item.name}
              </option>
            ))}
          </select>
        </label>
        <label className="text-xs font-semibold">
          Material de embalagem
          <input
            value={materialName}
            onChange={(e) => setMaterialName(e.target.value)}
            className={field}
          />
        </label>
        <label className="text-xs font-semibold">
          Custo unitário da embalagem
          <span className="relative block">
            <span className="pointer-events-none absolute left-3 top-1/2 mt-1 -translate-y-1/2 text-sm font-semibold text-stone-500">
              R$
            </span>
            <input
              type="text"
              inputMode="decimal"
              value={packagingUnitCostInput}
              onFocus={(event) => event.currentTarget.select()}
              onChange={(event) => {
                const value = event.target.value;
                setPackagingUnitCostInput(value);
                setPackagingUnitCost(parseBrlInput(value));
              }}
              onBlur={() =>
                setPackagingUnitCostInput(
                  decimalCurrency.format(packagingUnitCost),
                )
              }
              placeholder="0,00"
              aria-label="Custo unitário da embalagem em reais"
              className={`${field} pl-10`}
            />
          </span>
        </label>
        <label className="text-xs font-semibold">
          Mão de obra
          <input
            type="number"
            min="0"
            step="0.01"
            value={laborCost}
            onChange={(e) => setLaborCost(Number(e.target.value))}
            className={field}
          />
        </label>
        <details className="sm:col-span-2 rounded-xl border bg-white p-4">
          <summary className="cursor-pointer text-xs font-semibold">
            Outros custos da produção
          </summary>
          <div className="mt-4 grid gap-4 sm:grid-cols-3">
            <label className="text-xs font-semibold">
              Energia
              <input
                type="number"
                min="0"
                step="0.01"
                value={energyCost}
                onChange={(e) => setEnergyCost(Number(e.target.value))}
                readOnly={utilityEstimate?.configured}
                className={field}
              />
            </label>
            <label className="text-xs font-semibold">
              Gás GLP
              <input
                type="number"
                min="0"
                step="0.01"
                value={gasCost}
                onChange={(e) => setGasCost(Number(e.target.value))}
                readOnly={utilityEstimate?.configured}
                className={field}
              />
            </label>
            <label className="text-xs font-semibold">
              Insumos
              <input
                type="number"
                min="0"
                step="0.01"
                value={suppliesCost}
                onChange={(e) => setSuppliesCost(Number(e.target.value))}
                className={field}
              />
            </label>
            <label className="text-xs font-semibold">
              Outros
              <input
                type="number"
                min="0"
                step="0.01"
                value={otherIndustrialCosts}
                onChange={(e) =>
                  setOtherIndustrialCosts(Number(e.target.value))
                }
                className={field}
              />
            </label>
            <label className="text-xs font-semibold">
              Custo padrão/kg
              <input
                type="number"
                min="0"
                step="0.01"
                value={standardCostPerKg}
                onChange={(e) => setStandardCostPerKg(Number(e.target.value))}
                className={field}
              />
            </label>
            {utilityEstimate?.configured && (
              <div className="rounded-xl border border-forest-100 bg-forest-50 p-3 text-xs text-forest-900 sm:col-span-3">
                <strong>
                  Cálculo automático · {utilityEstimate.resource?.name}
                </strong>
                <p className="mt-1 text-forest-800">
                  Referência operacional: até{" "}
                  {utilityEstimate.operationalLoadKg ??
                    ROASTER_OPERATIONAL_GREEN_LOAD_KG}{" "}
                  kg de café verde por batelada ·{" "}
                  {utilityEstimate.roastMinutesPerBatch} min de torra +{" "}
                  {utilityEstimate.coolingMinutesPerBatch} min de resfriamento.
                </p>
                <p className="mt-1 text-forest-800">
                  Custo por batelada: energia{" "}
                  {brl.format(Number(utilityEstimate.energyCostPerBatch ?? 0))}{" "}
                  + gás{" "}
                  {brl.format(Number(utilityEstimate.gasCostPerBatch ?? 0))} ={" "}
                  {brl.format(Number(utilityEstimate.totalCostPerBatch ?? 0))}.
                </p>
                <p className="mt-1 text-forest-800">
                  Esta OP: {utilityEstimate.batchCount} batelada(s) · consumo
                  total de{" "}
                  {number.format(Number(utilityEstimate.energyKwh ?? 0))} kWh +{" "}
                  {number.format(Number(utilityEstimate.gasKg ?? 0))} kg de GLP
                  = {brl.format(Number(utilityEstimate.totalCost ?? 0))}.
                </p>
              </div>
            )}
          </div>
        </details>
      </div>
      {error && (
        <p className="mt-4 rounded-xl bg-red-50 p-3 text-xs font-semibold text-red-700">
          {error}
        </p>
      )}
      <p className="mt-4 rounded-xl bg-white p-3 text-xs text-stone-600">
        O café torrado será baixado somente pelo peso exigido pelo pedido
        selecionado. O restante continuará no estoque torrado em quilogramas,
        sem conversão automática para 250 g, 500 g ou 1 kg.
      </p>
      <div className="mt-5 flex justify-end gap-3">
        <button
          onClick={onCancel}
          className="px-4 py-2 text-sm font-semibold text-stone-500"
        >
          Cancelar
        </button>
        <Button
          disabled={busy || !ready || !selectedDemand}
          onClick={() => void submit()}
        >
          {busy ? "Concluindo…" : ready ? "Registrar entrada" : "Preparando…"}
        </Button>
      </div>
    </div>
  );
}

function RemainingWipPackaging({
  order,
  onDone,
  onCancel,
}: {
  order: ProductionOrderView;
  onDone: (message: string) => Promise<void>;
  onCancel: () => void;
}) {
  const [packagingOptions, setPackagingOptions] = useState<
    Array<{ id: string; sku: string; packageWeightG: number }>
  >([
    {
      id: order.productVariantId ?? "",
      sku: order.sku,
      packageWeightG: order.packaging?.packageWeightG ?? 500,
    },
  ]);
  const [selectedVariantId, setSelectedVariantId] = useState(
    order.productVariantId ?? "",
  );
  const [packageQuantityInput, setPackageQuantityInput] = useState("");
  const [idempotencyKey] = useState(() => crypto.randomUUID());
  const [loadingOptions, setLoadingOptions] = useState(true);
  useEffect(() => {
    let active = true;
    void loadProductCatalog()
      .then(({ products }) => {
        if (!active) return;
        const product = products.find((item) =>
          item.skus.some((sku) => sku.id === order.productVariantId),
        );
        const options =
          product?.skus
            .filter((sku) => sku.active)
            .map((sku) => ({
              id: sku.id,
              sku: sku.sku,
              packageWeightG: sku.packageWeightG,
            })) ?? [];
        if (options.length) {
          setPackagingOptions(options);
          setSelectedVariantId((current) =>
            options.some((item) => item.id === current)
              ? current
              : options[0]!.id,
          );
        }
      })
      .catch(() => undefined)
      .finally(() => {
        if (active) setLoadingOptions(false);
      });
    return () => {
      active = false;
    };
  }, [order.productVariantId]);
  const selectedVariant =
    packagingOptions.find((item) => item.id === selectedVariantId) ??
    packagingOptions[0]!;
  const packageWeightG = selectedVariant.packageWeightG;
  const remainingWipKg = Math.max(
    0,
    order.wipAvailableKg ??
      order.costs.roastedOutputKg - order.costs.finishedOutputKg,
  );
  const maxProducedPackages = Math.floor(
    (remainingWipKg * 1000 + 0.001) / packageWeightG,
  );
  const producedPackages = Number(packageQuantityInput);
  const finishedOutputKg =
    Number.isFinite(producedPackages) && producedPackages > 0
      ? (producedPackages * packageWeightG) / 1000
      : 0;
  const remainingAfterKg = Math.max(0, remainingWipKg - finishedOutputKg);
  const packagingUnitCost = order.packaging?.packagingUnitCost ?? 0;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const isPackable =
    Number.isSafeInteger(producedPackages) &&
    producedPackages > 0 &&
    producedPackages <= maxProducedPackages;

  useEffect(() => {
    setPackageQuantityInput(String(maxProducedPackages));
  }, [maxProducedPackages, selectedVariantId]);

  const submit = async () => {
    setError("");
    if (!isPackable)
      return setError(
        "Informe uma quantidade inteira de pacotes dentro do saldo WIP disponível.",
      );
    setBusy(true);
    try {
      const response = await fetch(
        `${getApiBaseUrl()}/production/orders/${order.id}/packaging/complete-wip`,
        {
          method: "POST",
          credentials: "include",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            productVariantId: selectedVariant.id,
            producedPackages,
            idempotencyKey,
          }),
        },
      );
      if (!response.ok)
        throw new Error(
          await readApiError(
            response,
            "Não foi possível empacotar o saldo WIP.",
          ),
        );
      const result = (await response.json()) as {
        producedPackages?: number;
        finishedOutputKg?: number;
        sku?: string;
        packageWeightG?: number;
      };
      await onDone(
        `Empacotamento registrado: ${Number(result.finishedOutputKg ?? finishedOutputKg).toLocaleString("pt-BR")} kg em ${Number(result.producedPackages ?? producedPackages).toLocaleString("pt-BR")} pacotes de ${Number(result.packageWeightG ?? packageWeightG).toLocaleString("pt-BR")} g (${result.sku ?? selectedVariant.sku}). O saldo WIP restante continua disponível para outro formato.`,
      );
    } catch (caught) {
      setError(
        caught instanceof Error
          ? caught.message
          : "Não foi possível empacotar o saldo WIP.",
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="rounded-2xl border border-emerald-200 bg-emerald-50/60 p-5">
      <div className="flex items-start justify-between gap-4">
        <div>
          <p className="text-xs font-bold uppercase tracking-[.14em] text-emerald-700">
            Continuação do empacotamento
          </p>
          <h3 className="mt-1 text-lg font-bold">Empacotar saldo WIP</h3>
          <p className="mt-1 text-xs text-stone-600">
            A torra já foi concluída. Confirme esta etapa somente depois de
            empacotar fisicamente o saldo abaixo.
          </p>
        </div>
        <button onClick={onCancel} className="rounded-xl border bg-white p-2">
          <X size={16} />
        </button>
      </div>
      <div className="mt-5 grid gap-4 sm:grid-cols-2">
        <label className="block text-xs font-semibold text-stone-700">
          Formato do pacote
          <select
            className={field}
            value={selectedVariant.id}
            disabled={busy || loadingOptions}
            onChange={(event) => setSelectedVariantId(event.target.value)}
          >
            {packagingOptions.map((item) => (
              <option key={item.id} value={item.id}>
                {item.packageWeightG === 1000
                  ? "1 kg"
                  : `${item.packageWeightG} g`}{" "}
                · {item.sku}
              </option>
            ))}
          </select>
        </label>
        <label className="block text-xs font-semibold text-stone-700">
          Quantidade de pacotes
          <input
            className={field}
            type="number"
            min="1"
            max={maxProducedPackages}
            step="1"
            value={packageQuantityInput}
            disabled={busy || loadingOptions}
            onChange={(event) => setPackageQuantityInput(event.target.value)}
          />
          <span className="mt-1 block font-normal text-stone-500">
            Máximo neste formato: {number.format(maxProducedPackages)} pacotes.
          </span>
        </label>
      </div>
      <div className="mt-5 grid gap-3 sm:grid-cols-4">
        <SummaryCard
          label="Saldo torrado"
          value={`${number.format(remainingWipKg)} kg`}
          icon={Flame}
        />
        <SummaryCard
          label="Entrada escolhida"
          value={`${number.format(finishedOutputKg)} kg`}
          icon={PackageOpen}
        />
        <SummaryCard
          label="Saldo após entrada"
          value={`${number.format(remainingAfterKg)} kg`}
          icon={Scale}
        />
        <SummaryCard
          label="Embalagem estimada"
          value={brl.format(
            (Number.isFinite(producedPackages) ? producedPackages : 0) *
              packagingUnitCost,
          )}
          icon={CircleDollarSign}
        />
      </div>
      <p className="mt-4 rounded-xl bg-white p-3 text-xs text-stone-600">
        Esta entrada gerará {number.format(producedPackages || 0)} pacotes no
        SKU {selectedVariant.sku}, totalizando {number.format(finishedOutputKg)}
        {" kg"}. O saldo não selecionado continuará no WIP para ser empacotado
        em outro formato. Energia, gás e café não serão lançados novamente.
      </p>
      {error && (
        <p className="mt-4 rounded-xl bg-red-50 p-3 text-xs font-semibold text-red-700">
          {error}
        </p>
      )}
      <div className="mt-5 flex justify-end gap-3">
        <button
          onClick={onCancel}
          className="px-4 py-2 text-sm font-semibold text-stone-500"
        >
          Cancelar
        </button>
        <Button disabled={busy || !isPackable} onClick={() => void submit()}>
          {busy
            ? "Confirmando…"
            : `Confirmar ${number.format(producedPackages || 0)} pacotes · ${number.format(finishedOutputKg)} kg`}
        </Button>
      </div>
    </div>
  );
}

function OrderDrawer({
  order,
  alert,
  onClose,
  onChanged,
}: {
  order: ProductionOrderView;
  alert?: ProductionAlert;
  onClose: () => void;
  onChanged: (message: string) => Promise<void>;
}) {
  const [alertOpen, setAlertOpen] = useState(false);
  const [action, setAction] = useState<"roast" | "pack" | "pack-wip" | null>(
    null,
  );
  const reservedKg = order.allocations.reduce(
    (sum, item) => sum + item.reservedKg,
    0,
  );
  const roastedInputKg = order.batches.reduce(
    (sum, item) => sum + item.greenInputKg,
    0,
  );
  const remainingRoastKg = Math.max(0, reservedKg - roastedInputKg);
  const remainingWipKg = Math.max(
    0,
    order.wipAvailableKg ??
      order.costs.roastedOutputKg - order.costs.finishedOutputKg,
  );
  const canRoast =
    ["reserved", "in-production", "roasted"].includes(order.status) &&
    remainingRoastKg > 0.001;
  const canPack =
    ["roasted", "packaging"].includes(order.status) &&
    order.batches.length > 0 &&
    remainingRoastKg <= 0.001;
  const canPackWip = order.status === "completed" && remainingWipKg > 0.001;
  const cost =
    order.costs.roastedOutputKg > 0 &&
    order.costs.finishedOutputKg > 0 &&
    order.costs.producedPackages > 0
      ? calculateProductionCost(order.costs)
      : null;
  const greenCoffeeInputKg = order.allocations.reduce(
    (sum, item) => sum + item.reservedKg,
    0,
  );
  const totalGreenCoffeeCost = order.allocations.reduce(
    (sum, item) => sum + item.reservedKg * item.realCostPerKg,
    0,
  );
  const greenCoffeeCost =
    order.costs.greenCoffeeConsumedCost + order.costs.roastLossCost;
  const averageGreenCoffeeCost =
    greenCoffeeInputKg > 0 ? totalGreenCoffeeCost / greenCoffeeInputKg : 0;
  const finishedShareRatio =
    order.costs.roastedOutputKg > 0
      ? order.costs.finishedOutputKg / order.costs.roastedOutputKg
      : 1;
  const finishedSharePercent = finishedShareRatio * 100;
  const allocatedRoastStageCost =
    greenCoffeeCost + order.costs.energyCost + order.costs.gasCost;
  const roastCostPerKg =
    order.costs.finishedOutputKg > 0
      ? allocatedRoastStageCost / order.costs.finishedOutputKg
      : 0;
  const remainingWipCost =
    order.wipAvailableCost ?? remainingWipKg * roastCostPerKg;
  const roastLossKg = order.batches.reduce(
    (sum, batch) => sum + batch.lossKg,
    0,
  );
  const energyUsage = (order.resourceUsages ?? []).reduce(
    (sum, item) => sum + item.measuredEnergyKwh,
    0,
  );
  const gasUsage = (order.resourceUsages ?? []).reduce(
    (sum, item) => sum + item.measuredGasKg,
    0,
  );
  const primaryResource = order.resourceUsages?.[0];
  const costComponents = cost
    ? [
        {
          label: "Café verde alocado ao produto acabado",
          detail: `${number.format(finishedSharePercent)}% do custo de ${number.format(greenCoffeeInputKg)} kg × ${brl.format(averageGreenCoffeeCost)}/kg`,
          source: "Lotes da OP",
          amount: greenCoffeeCost,
        },
        {
          label: "Embalagens",
          detail: `${order.packaging?.producedPackages ?? 0} un. × ${brl.format(order.packaging?.packagingUnitCost ?? 0)}`,
          source: "Empacotamento",
          amount: order.costs.packagingCost,
        },
        {
          label: "Mão de obra",
          detail: "Valor informado no fechamento da OP",
          source: "Empacotamento",
          amount: order.costs.laborCost,
        },
        {
          label: "Energia",
          detail:
            energyUsage > 0
              ? `${preciseNumber.format(energyUsage)} kWh × ${brl.format(primaryResource?.energyRatePerKwh ?? 0)}/kWh · ${number.format(finishedSharePercent)}% alocado`
              : "Consumo do recurso produtivo",
          source: primaryResource?.resourceName ?? "Custos industriais",
          amount: order.costs.energyCost,
        },
        {
          label: "Gás",
          detail:
            gasUsage > 0
              ? `${preciseNumber.format(gasUsage)} kg × ${brl.format(primaryResource?.gasRatePerKg ?? 0)}/kg · ${number.format(finishedSharePercent)}% alocado`
              : "Consumo do recurso produtivo",
          source: primaryResource?.resourceName ?? "Custos industriais",
          amount: order.costs.gasCost,
        },
        {
          label: "Insumos",
          detail: "Materiais adicionais da produção",
          source: "Empacotamento",
          amount: order.costs.suppliesCost,
        },
        {
          label: "Outros custos industriais",
          detail: "Custos complementares vinculados à OP",
          source: "Custos industriais",
          amount: order.costs.otherIndustrialCosts,
        },
      ]
    : [];
  const activeCostComponents = costComponents.filter(
    (component) => component.amount > 0.004,
  );
  const missingCostComponents = costComponents
    .filter((component) => component.amount <= 0.004)
    .map((component) => component.label.toLocaleLowerCase("pt-BR"));
  const sections = [
    "Resumo",
    "Produção",
    "Lotes",
    "Torra",
    "Embalagem",
    "Custos",
    "Rastreabilidade",
    "Alertas",
  ];
  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      <button
        aria-label="Fechar"
        className="absolute inset-0 bg-forest-950/30"
        onClick={onClose}
      />
      <aside className="relative h-full w-full max-w-2xl overflow-y-auto bg-white p-6 shadow-2xl">
        <div className="flex items-start justify-between">
          <div>
            <div className="flex items-center gap-2">
              <Badge tone={(bulkProgress(order).badge ?? status[order.status]).tone}>
                {(bulkProgress(order).badge ?? status[order.status]).label}
              </Badge>
              <span className="text-xs text-stone-400">{order.code}</span>
            </div>
            <h2 className="mt-3 text-xl font-bold">{roastTitle(order)}</h2>
            <p className="mt-1 text-xs text-stone-500">
              café torrado a granel • {order.responsible}
            </p>
          </div>
          <button onClick={onClose} className="rounded-xl border p-2">
            <X size={18} />
          </button>
        </div>
        <nav className="mt-6 flex gap-2 overflow-x-auto pb-2">
          {sections.map((item) => (
            <a
              key={item}
              href={`#op-${item}`}
              className="whitespace-nowrap rounded-full bg-stone-100 px-3 py-1.5 text-[11px] font-semibold"
            >
              {item}
            </a>
          ))}
        </nav>
        <section className="mt-5 rounded-2xl border bg-stone-50 p-4">
          <div className="grid gap-2 sm:grid-cols-3">
            {[
              {
                label: "1. Ordem gerada",
                detail: `${number.format(reservedKg)} kg reservados`,
                complete: true,
                current: order.status === "reserved",
                icon: Check,
              },
              {
                label: "2. Torra",
                detail:
                  remainingRoastKg > 0.001
                    ? `${number.format(remainingRoastKg)} kg pendentes`
                    : `${number.format(order.costs.roastedOutputKg)} kg torrados`,
                complete: order.batches.length > 0 && remainingRoastKg <= 0.001,
                current: canRoast,
                icon: Flame,
              },
              {
                label: "3. Empacotar",
                detail: canPackWip
                  ? `${order.packaging?.producedPackages ?? 0} pacotes concluídos · ${number.format(remainingWipKg)} kg WIP pendentes`
                  : order.status === "completed"
                    ? `${order.packaging?.producedPackages ?? 0} pacotes concluídos`
                    : "Entrada no produto acabado",
                complete:
                  order.status === "completed" && remainingWipKg <= 0.001,
                current: canPack || canPackWip || order.status === "packaging",
                icon: PackageOpen,
              },
            ].map((item) => {
              const Icon = item.icon;
              return (
                <div
                  key={item.label}
                  className={`rounded-xl border p-3 ${item.complete ? "border-emerald-200 bg-emerald-50" : item.current ? "border-amber-200 bg-amber-50" : "bg-white"}`}
                >
                  <div className="flex items-center gap-2">
                    <Icon
                      size={15}
                      className={
                        item.complete
                          ? "text-emerald-700"
                          : item.current
                            ? "text-amber-700"
                            : "text-stone-300"
                      }
                    />
                    <strong className="text-xs">{item.label}</strong>
                  </div>
                  <p className="mt-2 text-[10px] text-stone-500">
                    {item.detail}
                  </p>
                </div>
              );
            })}
          </div>
          {!action && (canRoast || canPack || canPackWip) && (
            <div className="mt-4 flex justify-end gap-2">
              {(canPack || canPackWip) && (
                <Link
                  href="/producao/controle"
                  className="inline-flex items-center gap-2 rounded-xl bg-forest-900 px-4 py-2 text-sm font-semibold text-white"
                >
                  <PackageOpen size={15} />
                  Ver reservas no café a granel
                </Link>
              )}
              {canRoast && (
                <Button
                  onClick={() => setAction("roast")}
                  className="flex items-center gap-2"
                >
                  <Flame size={15} />
                  Registrar torra
                </Button>
              )}
            </div>
          )}
        </section>
        {action === "roast" && (
          <div className="mt-5">
            <RoastRegistration
              order={order}
              onCancel={() => setAction(null)}
              onDone={async (successMessage) => {
                await onChanged(successMessage);
                setAction(null);
              }}
            />
          </div>
        )}
        <div className="mt-5 space-y-7">
          <section
            id="op-Resumo"
            className="grid grid-cols-2 gap-3 sm:grid-cols-4"
          >
            <SummaryCard
              label="Planejado"
              value={`${number.format(order.plannedQuantity)} kg`}
              icon={Target}
            />
            <SummaryCard
              label="Torrado"
              value={`${number.format(order.costs.roastedOutputKg)} kg`}
              icon={PackageCheck}
            />
            <SummaryCard
              label="Prioridade"
              value={order.priority}
              icon={Clock3}
            />
            <SummaryCard
              label="Data"
              value={productionDay(order.plannedAt)}
              icon={Clock3}
            />
          </section>
          <section id="op-Produção">
            <h3 className="text-xs font-bold uppercase tracking-wider text-stone-400">
              Produção
            </h3>
            <div className="mt-3 h-2 overflow-hidden rounded-full bg-stone-100">
              <div
                className="h-full bg-forest-800"
                style={{
                  width: `${Math.min((order.producedQuantity / order.plannedQuantity) * 100, 100)}%`,
                }}
              />
            </div>
            <p className="mt-2 text-xs text-stone-500">
              {number.format(
                (order.producedQuantity / order.plannedQuantity) * 100,
              )}
              % da OP realizada
            </p>
          </section>
          <section id="op-Lotes">
            <h3 className="text-xs font-bold uppercase tracking-wider text-stone-400">
              Lotes e blend
            </h3>
            <div className="mt-3 space-y-2">
              {order.allocations.map((item) => (
                <div
                  key={item.lotId}
                  className="flex justify-between rounded-xl border p-4 text-sm"
                >
                  <div>
                    <strong>{item.lotCode}</strong>
                    <p className="mt-1 text-xs text-stone-400">{item.origin}</p>
                  </div>
                  <div className="text-right">
                    <strong>{number.format(item.reservedKg)} kg</strong>
                    <p className="mt-1 text-xs text-forest-700">
                      {number.format(item.percentage)}%
                    </p>
                  </div>
                </div>
              ))}
            </div>
          </section>
          <section id="op-Torra">
            <h3 className="text-xs font-bold uppercase tracking-wider text-stone-400">
              Torra por batch
            </h3>
            {order.batches.length ? (
              <div className="mt-3 space-y-2">
                {order.batches.map((batch) => (
                  <div key={batch.id} className="rounded-xl border p-4">
                    <div className="flex justify-between">
                      <strong className="text-sm">
                        {batch.code} • {batch.machine}
                      </strong>
                      <Badge
                        tone={batch.lossPercent > 0 ? "warning" : "success"}
                      >
                        Perda {number.format(batch.lossPercent)}%
                      </Badge>
                    </div>
                    <p className="mt-2 text-xs text-stone-500">
                      {number.format(batch.greenInputKg)} kg verde →{" "}
                      {number.format(batch.roastedOutputKg)} kg torrado •{" "}
                      {batch.operator}
                    </p>
                  </div>
                ))}
              </div>
            ) : (
              <p className="mt-3 rounded-xl bg-stone-50 p-4 text-xs text-stone-500">
                Nenhum batch registrado. Estrutura de curva e temperatura
                preparada para integração.
              </p>
            )}
          </section>
          <section id="op-Embalagem">
            <h3 className="text-xs font-bold uppercase tracking-wider text-stone-400">
              Embalagem
            </h3>
            {order.packaging && (
              <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
                <SummaryCard
                  label="Formato"
                  value={`${order.packaging.packageWeightG} g`}
                  icon={Boxes}
                />
                <SummaryCard
                  label="Planejado"
                  value={`${order.packaging.plannedPackages} un.`}
                  icon={Target}
                />
                <SummaryCard
                  label="Produzido"
                  value={`${order.packaging.producedPackages} un.`}
                  icon={PackageCheck}
                />
                <SummaryCard
                  label="Diferença do plano"
                  value={`${order.packaging.lossPackages} un.`}
                  icon={AlertTriangle}
                  tone={order.packaging.lossPackages > 0 ? "warning" : "normal"}
                />
              </div>
            )}
            {order.packaging && order.packaging.lossPackages > 0 && (
              <p className="mt-3 rounded-xl bg-amber-50 px-4 py-3 text-xs text-amber-800">
                Esta diferença compara o planejado com o produzido. Não
                representa, por si só, embalagens descartadas.
              </p>
            )}
          </section>
          <section id="op-Custos">
            <h3 className="text-xs font-bold uppercase tracking-wider text-stone-400">
              Custo real da OP
            </h3>
            {cost ? (
              <div className="mt-3 overflow-hidden rounded-2xl border border-stone-200 bg-white">
                <div className="bg-forest-950 p-5 text-white">
                  <p className="text-xs text-white/60">
                    Custo do produto acabado
                  </p>
                  <p className="mt-1 text-3xl font-bold tracking-tight">
                    {brl.format(cost.totalCost)}
                  </p>
                  <div className="mt-5 grid gap-4 text-xs sm:grid-cols-3">
                    <span>
                      <span className="text-white/60">Custo/kg acabado</span>
                      <br />
                      <strong className="text-sm">
                        {brl.format(cost.costPerFinishedKg)}
                      </strong>
                    </span>
                    <span>
                      <span className="text-white/60">Custo/pacote</span>
                      <br />
                      <strong className="text-sm">
                        {brl.format(cost.costPerPackage)}
                      </strong>
                    </span>
                    <span>
                      <span className="text-white/60">
                        {order.costs.standardCostPerKg > 0
                          ? "Desvio do padrão"
                          : "Custo padrão"}
                      </span>
                      <br />
                      <strong className="text-sm">
                        {order.costs.standardCostPerKg > 0
                          ? `${number.format(cost.standardCostDeviationPercent)}%`
                          : "Não configurado"}
                      </strong>
                    </span>
                  </div>
                </div>
                <div className="p-5">
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <h4 className="text-sm font-bold text-stone-900">
                        Memória de cálculo
                      </h4>
                      <p className="mt-1 text-xs text-stone-500">
                        Valores incorporados aos pacotes concluídos nesta OP.
                      </p>
                    </div>
                    <Badge tone="success">
                      {activeCostComponents.length} componentes
                    </Badge>
                  </div>
                  <div className="mt-4 divide-y divide-stone-100">
                    {activeCostComponents.map((component) => (
                      <div
                        key={component.label}
                        className="flex items-start justify-between gap-4 py-3 first:pt-0"
                      >
                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-stone-800">
                            {component.label}
                          </p>
                          <p className="mt-0.5 text-xs text-stone-500">
                            {component.detail}
                          </p>
                          <p className="mt-1 text-[10px] font-semibold uppercase tracking-wide text-forest-700">
                            Origem: {component.source}
                          </p>
                        </div>
                        <strong className="shrink-0 text-sm text-stone-900">
                          {brl.format(component.amount)}
                        </strong>
                      </div>
                    ))}
                  </div>
                  {remainingWipKg > 0.001 && (
                    <div className="mt-3 flex items-start justify-between gap-4 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs text-emerald-950">
                      <div>
                        <strong>Café torrado em processo (WIP)</strong>
                        <p className="mt-1 text-emerald-800">
                          {number.format(remainingWipKg)} kg ×{" "}
                          {brl.format(roastCostPerKg)}/kg. Este saldo não está
                          incluído no custo do produto acabado acima.
                        </p>
                      </div>
                      <strong className="shrink-0 text-sm">
                        {brl.format(remainingWipCost)}
                      </strong>
                    </div>
                  )}
                  {roastLossKg > 0 && (
                    <div className="mt-3 rounded-xl bg-amber-50 px-4 py-3 text-xs text-amber-900">
                      <strong>Perda real de torra:</strong>{" "}
                      {number.format(roastLossKg)} kg. A parcela de{" "}
                      {brl.format(order.costs.roastLossCost)} atribuída aos
                      pacotes já está incluída em “Café verde alocado ao produto
                      acabado”.
                    </div>
                  )}
                  {missingCostComponents.length > 0 && (
                    <p className="mt-3 text-[11px] text-stone-500">
                      Sem valor lançado: {missingCostComponents.join(", ")}.
                    </p>
                  )}
                  <div className="mt-4 flex flex-wrap gap-4 border-t pt-4 text-xs font-semibold text-forest-700">
                    <Link
                      href="/custos/lancamentos"
                      className="inline-flex items-center gap-1"
                    >
                      Ver lançamentos <ChevronRight size={13} />
                    </Link>
                    <Link
                      href="/custos/maquinas"
                      className="inline-flex items-center gap-1"
                    >
                      Ver máquinas e tarifas <ChevronRight size={13} />
                    </Link>
                  </div>
                </div>
              </div>
            ) : (
              <p className="mt-3 rounded-xl bg-stone-50 p-4 text-xs text-stone-500">
                O custo real será consolidado após o empacotamento.
              </p>
            )}
          </section>
          <section id="op-Rastreabilidade">
            <h3 className="text-xs font-bold uppercase tracking-wider text-stone-400">
              Rastreabilidade
            </h3>
            <div className="mt-4 space-y-1">
              {order.traceability.map((item) => (
                <div key={item.id} className="flex items-center gap-3">
                  <span
                    className={`grid size-7 place-items-center rounded-full ${item.status === "complete" ? "bg-emerald-100 text-emerald-700" : item.status === "current" ? "bg-amber-100 text-amber-700" : "bg-stone-100 text-stone-400"}`}
                  >
                    {item.status === "complete" ? (
                      <Check size={13} />
                    ) : (
                      <span className="size-1.5 rounded-full bg-current" />
                    )}
                  </span>
                  <div>
                    <p className="text-sm font-semibold">{item.label}</p>
                    <p className="text-[10px] text-stone-400">{item.detail}</p>
                  </div>
                </div>
              ))}
            </div>
          </section>
          {alert && (
            <section
              id="op-Alertas"
              className="rounded-2xl border border-amber-200 bg-amber-50 p-5"
            >
              <p className="text-sm font-bold text-amber-900">{alert.alert}</p>
              <p className="mt-2 text-xs text-amber-800">
                {alert.datum} • impacto {brl.format(alert.financialImpact)}
              </p>
              <button
                onClick={() => setAlertOpen(!alertOpen)}
                className="mt-3 flex items-center gap-1 text-xs font-bold text-amber-900"
              >
                Ver causas e ações <ChevronRight size={13} />
              </button>
              {alertOpen && (
                <div className="mt-4 space-y-3 border-t border-amber-200 pt-4 text-xs text-stone-700">
                  <p>
                    <strong>Diagnóstico:</strong> {alert.diagnosis}
                  </p>
                  <p>
                    <strong>Impacto:</strong> +
                    {number.format(alert.differenceKg)} kg •{" "}
                    {brl.format(alert.financialImpact)}
                  </p>
                  <div>
                    <strong>Pontos de investigação:</strong>
                    <ul className="mt-2 list-disc space-y-1 pl-5">
                      {alert.investigationPoints.map((item) => (
                        <li key={item}>{item}</li>
                      ))}
                    </ul>
                  </div>
                  <p>
                    <strong>Ação:</strong> {alert.action}
                  </p>
                  <p>
                    <strong>Resultado:</strong> {alert.expectedResult}
                  </p>
                </div>
              )}
            </section>
          )}
        </div>
      </aside>
    </div>
  );
}

export default function ProductionPage() {
  const [orders, setOrders] = useState<ProductionOrderView[]>([]);
  const [wizard, setWizard] = useState(false);
  const [lineAsk, setLineAsk] = useState<{ mismatches: LineMismatchView[]; canOverride: boolean; resolve: (go: boolean) => void } | null>(null);
  const [selected, setSelected] = useState<ProductionOrderView | null>(null);
  const [message, setMessage] = useState("");
  const summary = useMemo(() => {
    const today = new Date().toISOString().slice(0, 10);
    const month = today.slice(0, 7);
    const plannedTodayKg = orders
      .filter((order) => order.plannedAt.slice(0, 10) === today)
      .reduce((sum, order) => sum + order.plannedQuantity, 0);
    const producedTodayKg = orders
      .filter((order) => order.completedAt?.slice(0, 10) === today)
      .reduce((sum, order) => sum + order.producedQuantity, 0);
    // OP cujo granel já saiu todo para os pedidos não está mais "aberta".
    const fullyPacked = (order: ProductionOrderView) => bulkProgress(order).badge?.label === "Toda empacotada";
    const openOrders = orders.filter(
      (order) => !["completed", "cancelled"].includes(order.status) && !fullyPacked(order),
    ).length;
    const inProgressOrders = orders.filter((order) =>
      ["in-production", "roasted", "packaging"].includes(order.status) && !fullyPacked(order),
    ).length;
    const monthOrders = orders.filter((order) =>
      order.plannedAt.startsWith(month),
    );
    const monthlyProducedKg = monthOrders.reduce(
      (sum, order) => sum + order.producedQuantity,
      0,
    );
    const losses = orders
      .flatMap((order) => order.batches)
      .map((batch) => batch.lossPercent);
    const averageRoastLossPercent = losses.length
      ? losses.reduce((sum, value) => sum + value, 0) / losses.length
      : null;
    return {
      plannedTodayKg,
      producedTodayKg,
      openOrders,
      inProgressOrders,
      delayedOrders: 0,
      efficiencyPercent: null,
      averageRoastLossPercent,
      averageRealCostPerKg: null,
      monthlyProducedKg,
      monthlyTargetKg: null,
    };
  }, [orders]);
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    void fetchProductionOrders()
      .then((loaded) => {
        setOrders(loaded);
        const opId = params.get("op");
        const found = opId ? loaded.find((item) => item.id === opId) : null;
        if (found) setSelected(found);
      })
      .catch(() => setOrders([]));
    if (params.get("nova") === "1") setWizard(true);
  }, []);
  const [flow, setFlow] = useState<{ wip?: { reservedKg?: number; availableKg?: number; lots?: number }; finishedGoods?: { units?: number; missingExpiry?: number } }>({});
  const [orderTab, setOrderTab] = useState<"open" | "planned" | "roasting" | "bulk" | "done" | "all">("open");
  useEffect(() => {
    void fetch(`${getApiBaseUrl()}/operations-flow/summary`, { credentials: "include", cache: "no-store" })
      .then((r) => (r.ok ? r.json() : {}))
      .then(setFlow)
      .catch(() => setFlow({}));
  }, [orders]);
  const todayIso = new Date().toISOString().slice(0, 10);
  const allBatches = orders.flatMap((order) => order.batches.map((batch) => ({ batch, order })));
  const monthBatches = allBatches.filter(({ batch }) => (batch.completedAt || batch.startedAt || "").startsWith(todayIso.slice(0, 7)));
  const monthOutKg = monthBatches.reduce((sum, { batch }) => sum + batch.roastedOutputKg, 0);
  const monthInKg = monthBatches.reduce((sum, { batch }) => sum + batch.greenInputKg, 0);
  const monthLoss = monthInKg > 0 ? (1 - monthOutKg / monthInKg) * 100 : null;
  const weeks = roastWeeks(
    allBatches.map(({ batch }) => ({ startedAt: batch.startedAt || batch.completedAt || null, inputKg: batch.greenInputKg, outputKg: batch.roastedOutputKg })),
    todayIso,
    7,
  );
  const suspicious = allBatches.filter(({ batch }) => batch.greenInputKg > 0 && (batch.roastedOutputKg > batch.greenInputKg || batch.lossPercent > 30));
  const weekLosses = weeks.map((week) => week.lossPercent).filter((value): value is number => value !== null && value >= 0 && value <= 30);
  const isFullyPacked = (order: ProductionOrderView) => bulkProgress(order).badge?.label === "Toda empacotada";
  const group = (order: ProductionOrderView): "planned" | "roasting" | "bulk" | "done" | "blocked" =>
    order.status === "planned" || order.status === "reserved" ? "planned"
      : order.status === "in-production" ? "roasting"
      : order.status === "blocked" ? "blocked"
      : order.status === "completed" || order.status === "cancelled" || isFullyPacked(order) ? "done"
      : "bulk";
  const counts = { planned: 0, roasting: 0, bulk: 0, done: 0, blocked: 0 };
  for (const order of orders) counts[group(order)] += 1;
  const ordersInTab = (tab: typeof orderTab) =>
    tab === "all" ? orders : tab === "open" ? orders.filter((order) => ["planned", "roasting", "bulk", "blocked"].includes(group(order))) : orders.filter((order) => group(order) === tab);
  const visibleOrders = ordersInTab(orderTab);
  const goToOrders = (tab: typeof orderTab) => {
    setOrderTab(tab);
    document.getElementById("ordens")?.scrollIntoView({ behavior: "smooth", block: "start" });
  };
  const missingExpiry = flow.finishedGoods?.missingExpiry ?? 0;
  const freeKg = Number(flow.wip?.availableKg ?? 0);
  const orderedKg = Number(flow.wip?.reservedKg ?? 0);
  const lossLine = (() => {
    const points = weeks.map((week, i) => ({ i, value: week.lossPercent, label: week.label }));
    const valid = points.filter((p): p is { i: number; value: number; label: string } => p.value !== null);
    if (!valid.length) return null;
    const values = valid.map((p) => p.value);
    const lo = Math.min(...values, 10);
    const hi = Math.max(...values, 20);
    const x = (i: number) => 14 + (i * 272) / Math.max(1, weeks.length - 1);
    const y = (v: number) => 10 + ((hi - v) / (hi - lo || 1)) * 88;
    return { valid, x, y, avg: monthLoss, lo, hi };
  })();
  const refreshOrders = async (successMessage?: string) => {
    try {
      const refreshed = await fetchProductionOrders();
      setOrders(refreshed);
      setSelected((current) =>
        current
          ? (refreshed.find((order) => order.id === current.id) ?? null)
          : null,
      );
      if (successMessage) setMessage(successMessage);
    } catch {
      if (successMessage)
        setMessage(
          `${successMessage} Atualize a página para recarregar os dados.`,
        );
    }
  };
  const create = async (order: ProductionOrderView) => {
    setMessage("");
    const send = (confirmLineOverride: boolean) => fetch(`${getApiBaseUrl()}/production/orders`, {
      method: "POST",
      credentials: "include",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        code: `OP-${Date.now()}`,
        productId: order.productId,
        productVariantId: order.productVariantId,
        productName: order.product,
        sku: order.sku,
        roastPurpose: order.roastPurpose ?? null,
        plannedWeightKg: order.plannedQuantity,
        plannedAt: order.plannedAt,
        responsible: order.responsible,
        blendId: undefined,
        confirmLineOverride,
        allocations: order.allocations.map((item) => ({
          coffeeLotId: item.lotId,
          reservedKg: item.reservedKg,
          percentage: item.percentage,
        })),
      }),
    });
    let response = await send(false);
    if (response.status === 409) {
      const payload = (await response.clone().json().catch(() => ({}))) as { code?: string; mismatches?: LineMismatchView[]; canOverride?: boolean };
      if (payload.code === "LINE_MISMATCH") {
        const go = await new Promise<boolean>((resolve) => setLineAsk({ mismatches: payload.mismatches ?? [], canOverride: Boolean(payload.canOverride), resolve }));
        setLineAsk(null);
        if (!go) throw new Error("Ordem não criada: troque o lote por um da linha do produto ou peça para José ou Suzi aprovarem.");
        response = await send(true);
      }
    }
    if (!response.ok) {
      throw new Error(
        await readApiError(
          response,
          "Não foi possível criar a ordem. Verifique os lotes e o saldo disponível.",
        ),
      );
    }
    const created = (await response.json()) as Record<string, unknown>;
    await refreshOrders();
    setWizard(false);
    setMessage(
      `${String(created.code)} criada e ${number.format(order.plannedQuantity)} kg reservados no estoque disponível.`,
    );
  };
  return (
    <div className="mx-auto max-w-[1280px] space-y-3 text-[#1d2d3e]">
      <LabHeader
        crumb="Torra › Ordens de torra"
        icon={<Factory size={12} />}
        title="Produção"
        actions={
          <>
            <LabButton href="/producao/visao-geral">Visão geral</LabButton>
            <LabButton href="/producao/recursos"><Factory size={13} />Recursos e máquinas</LabButton>
            <LabButton onClick={() => setWizard(true)} primary><Play size={14} />Iniciar produção</LabButton>
          </>
        }
        kpis={[
          { label: "Planejado hoje", value: `${number.format(summary.plannedTodayKg)} kg`, note: summary.producedTodayKg > 0 ? `${number.format(summary.producedTodayKg)} kg feitos hoje` : summary.plannedTodayKg > 0 ? "nada torrado ainda" : "nenhuma ordem para hoje", action: "gerar ordem", onClick: () => setWizard(true) },
          { label: "Torrado no mês", value: `${number.format(monthOutKg)} kg`, note: `${monthBatches.length} torra(s) neste mês`, action: "ver ordens", onClick: () => goToOrders("all"), active: orderTab === "all" },
          { label: "Perda média", value: monthLoss === null ? "—" : `${number.format(monthLoss)}%`, note: monthLoss === null ? "nenhuma torra no mês" : weekLosses.length ? `semanas: ${number.format(Math.min(...weekLosses))}–${number.format(Math.max(...weekLosses))}%` : "do mês", tone: suspicious.length ? "warn" : undefined, action: suspicious.length ? `${suspicious.length} para conferir` : undefined, onClick: suspicious.length ? () => setSelected(suspicious[0]!.order) : undefined },
          { label: "Torrado livre", value: `${number.format(freeKg)} kg`, note: orderedKg > 0 ? `${number.format(orderedKg)} kg em pedidos` : "nada em pedidos", action: "ver por linha", href: "/estoque#cafe-torrado" },
          { label: "Em aberto", value: String(counts.planned + counts.roasting + counts.bulk + counts.blocked), note: counts.blocked ? `${counts.blocked} bloqueada(s)` : counts.roasting ? `${counts.roasting} torrando agora` : "nada travado", tone: counts.blocked ? "bad" : undefined, action: "ver abertas", onClick: () => goToOrders("open"), active: orderTab === "open" },
          { label: "Validade pendente", value: String(missingExpiry), note: missingExpiry ? "lote(s) sem data" : "todas lançadas", tone: missingExpiry ? "warn" : "good", action: missingExpiry ? "lançar validades" : "ver rastreabilidade", href: "/producao/controle" },
        ]}
      />
      {message && (
        <div className="flex items-center justify-between rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">
          <span className="flex items-center gap-2">
            <Check size={15} />
            {message}
          </span>
          <button onClick={() => setMessage("")} aria-label="Fechar aviso">
            <X size={15} />
          </button>
        </div>
      )}

      <div className="grid gap-3 md:grid-cols-3">
        <LabCard color={LAB.blue} title="Torrado por semana" sub={`kg de café torrado, últimas ${weeks.length} semanas`}>
          <LabColumns
            highlightLast
            format={(value) => number.format(Math.round(value))}
            items={weeks.map((week) => ({ label: week.label, value: week.outputKg, title: `Semana de ${week.label}: ${number.format(week.outputKg)} kg em ${week.count} torra(s)` }))}
          />
        </LabCard>
        <LabCard color={LAB.orange} title="Perda de torra" sub="% de peso perdido por semana">
          {lossLine ? (
            <svg viewBox="0 0 300 118" className="h-[118px] w-full" role="img" aria-label="Perda de torra por semana">
              {lossLine.avg !== null && lossLine.avg >= lossLine.lo && lossLine.avg <= lossLine.hi && (
                <>
                  <line x1="8" x2="292" y1={lossLine.y(lossLine.avg)} y2={lossLine.y(lossLine.avg)} stroke="#c5cfd8" strokeDasharray="4 3" />
                  <text x="8" y={lossLine.y(lossLine.avg) + 11} fontSize="9" fill="#556b82">média do mês {number.format(lossLine.avg)}%</text>
                </>
              )}
              <polyline fill="none" stroke={LAB.orange} strokeWidth="2" points={lossLine.valid.map((p) => `${lossLine.x(p.i)},${lossLine.y(p.value)}`).join(" ")} />
              {lossLine.valid.map((p) => {
                const bad = p.value < 0 || p.value > 30;
                return (
                  <g key={p.i}>
                    <circle cx={lossLine.x(p.i)} cy={lossLine.y(p.value)} r={bad ? 4 : 3.2} fill={bad ? LAB.red : "#fff"} stroke={bad ? LAB.red : LAB.orange} strokeWidth="2"><title>{`Semana de ${p.label}: ${number.format(p.value)}%`}</title></circle>
                    <text x={lossLine.x(p.i)} y="116" textAnchor="middle" fontSize="8.5" fill="#556b82">{p.label}</text>
                  </g>
                );
              })}
            </svg>
          ) : (
            <p className="py-8 text-center text-[12px] text-[#556b82]">Sem torras nas últimas semanas.</p>
          )}
          {suspicious.length > 0 && (
            <button type="button" onClick={() => setSelected(suspicious[0]!.order)} className="mt-1 text-left text-[11.5px] font-bold text-[#aa0808] hover:underline">
              {suspicious.length} torra(s) com peso de saída impossível ({suspicious.slice(0, 2).map(({ order }) => order.code).join(", ")}) · conferir →
            </button>
          )}
        </LabCard>
        <LabCard color={LAB.green} title="Situação das ordens" sub="Todas as ordens, por etapa">
          <div className="flex items-center gap-4">
            <LabDonut parts={[[counts.done, LAB.green], [counts.bulk, LAB.blue], [counts.roasting, LAB.violet], [counts.planned, LAB.orange], [counts.blocked, LAB.red]]} total={orders.length} label={`${orders.length} ordens`} />
            <LabLegend
              rows={[
                { label: "✓ Concluídas / empacotadas", value: counts.done, color: LAB.green, onClick: () => goToOrders("done") },
                { label: "Torradas, com granel", value: counts.bulk, color: LAB.blue, onClick: () => goToOrders("bulk") },
                { label: "🔥 Torrando agora", value: counts.roasting, color: LAB.violet, onClick: () => goToOrders("roasting") },
                { label: "⏳ Planejadas", value: counts.planned, color: LAB.orange, onClick: () => goToOrders("planned") },
                ...(counts.blocked ? [{ label: "⛔ Bloqueadas", value: counts.blocked, color: LAB.red, onClick: () => goToOrders("open") }] : []),
              ]}
            />
          </div>
        </LabCard>
      </div>

      <div className="grid gap-3 md:grid-cols-3">
        <LabTile tone="amber" icon={<Target size={18} />} title="Gerar ordem" text="Escolher produto, volume e lote de café verde." onClick={() => setWizard(true)} />
        <LabTile tone="sky" icon={<Flame size={18} />} title="Controle e rastreabilidade" text={missingExpiry ? `Lotes de torra e validade · ${missingExpiry} sem data.` : "Lotes de torra, validade e destino de cada pacote."} href="/producao/controle" />
        <LabTile tone="violet" icon={<Factory size={18} />} title="Recursos e máquinas" text="Torrador, consumo de gás e energia por torra." href="/producao/recursos" />
      </div>

      <div id="ordens" className="scroll-mt-24">
        <LabTable title="Ordens de torra">
          <LabTabs
            value={orderTab}
            onChange={setOrderTab}
            tabs={[
              { value: "open", label: "Em aberto", count: ordersInTab("open").length },
              { value: "planned", label: "Planejadas", count: counts.planned },
              { value: "roasting", label: "Torrando", count: counts.roasting },
              { value: "bulk", label: "Com granel", count: counts.bulk },
              { value: "done", label: "Concluídas", count: counts.done },
              { value: "all", label: "Todas", count: orders.length },
            ]}
          />
          <div className="overflow-x-auto">
            <table className="w-full min-w-[900px] text-[12.5px]">
              <thead>
                <tr className={labTh}>
                  <th className="px-4 py-2 font-bold sm:px-5">Torra</th>
                  <th className="px-3 py-2 font-bold">Ordem</th>
                  <th className="px-3 py-2 font-bold">Data</th>
                  <th className="px-3 py-2 text-right font-bold">Planejado</th>
                  <th className="px-3 py-2 text-right font-bold">Torrado</th>
                  <th className="px-3 py-2 text-right font-bold">A granel</th>
                  <th className="px-3 py-2 text-right font-bold">Perda</th>
                  <th className="px-3 py-2 font-bold">Situação</th>
                  <th className="px-3 py-2 font-bold">Responsável</th>
                </tr>
              </thead>
              <tbody>
                {visibleOrders.map((order) => {
                  const progress = bulkProgress(order);
                  const badge = progress.badge ?? status[order.status];
                  const input = order.batches.reduce((sum, batch) => sum + batch.greenInputKg, 0);
                  const output = order.batches.reduce((sum, batch) => sum + batch.roastedOutputKg, 0);
                  const loss = input > 0 ? (1 - output / input) * 100 : null;
                  const lossBad = loss !== null && (loss < 0 || loss > 30);
                  return (
                    <tr key={order.id} className={`${labRow} cursor-pointer`} onClick={() => setSelected(order)}>
                      <td className="px-4 py-2.5 font-bold sm:px-5">{roastTitle(order)}</td>
                      <td className="px-3 py-2.5 text-[#556b82]">{order.code}</td>
                      <td className="px-3 py-2.5">{productionDay(order.plannedAt)}</td>
                      <td className="px-3 py-2.5 text-right">{number.format(order.plannedQuantity)} kg</td>
                      <td className="px-3 py-2.5 text-right font-semibold">{order.costs.roastedOutputKg > 0 ? `${number.format(order.costs.roastedOutputKg)} kg` : "—"}</td>
                      <td className="px-3 py-2.5 text-right">{order.costs.roastedOutputKg > 0 ? `${number.format(progress.bulkKg)} kg` : "—"}</td>
                      <td className={`px-3 py-2.5 text-right ${lossBad ? "font-bold text-[#aa0808]" : ""}`}>{loss === null ? "—" : `${number.format(loss)}%`}</td>
                      <td className="px-3 py-2.5"><LabPill tone={badge.tone === "success" ? "ok" : badge.tone === "danger" ? "bad" : badge.tone === "warning" ? "warn" : "neutral"}>{badge.label}</LabPill></td>
                      <td className="px-3 py-2.5">{order.responsible || "—"}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            {visibleOrders.length === 0 && (
              <p className="py-10 text-center text-[12.5px] text-[#556b82]">{orders.length ? "✓ Nenhuma ordem nesta aba." : "Nenhuma ordem ainda. Use “Gerar ordem” para reservar o café verde."}</p>
            )}
          </div>
        </LabTable>
      </div>
      {wizard && (
        <NewOrderWizard onClose={() => setWizard(false)} onCreate={create} />
      )}
      {lineAsk && (
        <LineMismatchDialog mismatches={lineAsk.mismatches} canOverride={lineAsk.canOverride} onAnswer={lineAsk.resolve} />
      )}{" "}
      {selected && (
        <OrderDrawer
          order={selected}
          alert={undefined}
          onClose={() => setSelected(null)}
          onChanged={async (successMessage) => {
            await refreshOrders(successMessage);
          }}
        />
      )}
    </div>
  );
}

type LineMismatchView = { lotCode: string; productLine: string; impact: "PROFIT" | "QUALITY" | "UNKNOWN"; message: string };

/** "Tem certeza?" ao usar lote de outra linha: mostra o impacto; só a diretoria confirma. */
function LineMismatchDialog({ mismatches, canOverride, onAnswer }: { mismatches: LineMismatchView[]; canOverride: boolean; onAnswer: (go: boolean) => void }) {
  const profit = mismatches.some((m) => m.impact === "PROFIT");
  return (
    <div className="fixed inset-0 z-[300] grid place-items-center bg-black/40 p-4" role="alertdialog" aria-modal="true" aria-labelledby="line-ask-title">
      <div className="w-full max-w-[520px] rounded-2xl bg-white p-5 shadow-2xl">
        <p className={`text-[12px] font-extrabold uppercase tracking-[.08em] ${profit ? "text-red-700" : "text-amber-700"}`}>{profit ? "Atenção · prejuízo na margem" : "Atenção · impacto na qualidade"}</p>
        <h2 id="line-ask-title" className="mt-1 text-[19px] font-bold">Lote de outra linha nesta ordem. Tem certeza?</h2>
        <ul className="mt-3 space-y-2">
          {mismatches.map((m) => <li key={m.lotCode} className={`rounded-xl px-3 py-2.5 text-[13.5px] leading-snug ${m.impact === "PROFIT" ? "bg-red-50 text-red-900" : "bg-amber-50 text-amber-900"}`}>{m.message}</li>)}
        </ul>
        <p className="mt-3 text-[12.5px] text-stone-500">{canOverride ? "Só a diretoria (José e Suzi) pode aplicar um lote de outra linha. A decisão fica registrada." : "Só a diretoria (José e Suzi) pode aplicar um lote de outra linha. Troque o lote por um da linha do produto ou peça a aprovação deles."}</p>
        <div className="mt-4 flex flex-wrap justify-end gap-2">
          <button type="button" autoFocus onClick={() => onAnswer(false)} className="min-h-11 rounded-xl border border-stone-300 bg-white px-4 text-sm font-bold">Não, trocar o lote</button>
          {canOverride && <button type="button" onClick={() => onAnswer(true)} className="min-h-11 rounded-xl bg-red-700 px-4 text-sm font-bold text-white">Sim, aplicar mesmo assim</button>}
        </div>
      </div>
    </div>
  );
}
