"use client";

import Link from "next/link";
import { Fragment, useEffect, useMemo, useState } from "react";
import {
  ArrowDownToLine,
  ArrowRight,
  ArrowUpFromLine,
  Check,
  Flame,
  RefreshCw,
  Search,
  Warehouse,
  X,
} from "lucide-react";
import { Badge, Button } from "@bbos/ui";
import {
  calculateInventorySummary,
  type InventoryAlert,
  type InventoryLot,
  type InventoryMovement,
  type InventoryMovementType,
  type ReceiptStatus,
} from "@bbos/shared";
import { getApiBaseUrl } from "@/lib/api-url";
import { LotLinesEditor } from "@/components/lot-lines-picker";
import { GreenLotCountDialog } from "@/components/green-lot-count-dialog";
import { LAB, LabButton, LabCard, LabDonut, LabHeader, LabLegend, LabPill, LabRows, LabTable, LabTabs, labRow, labTh } from "@/components/lab-kit";
import { greenByLine, LINE_ORDER } from "@/lib/stock-lines";

const currency = new Intl.NumberFormat("pt-BR", {
  style: "currency",
  currency: "BRL",
  maximumFractionDigits: 2,
});
const integer = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 0 });
const kilograms = new Intl.NumberFormat("pt-BR", {
  minimumFractionDigits: 0,
  maximumFractionDigits: 3,
});
const statusMap: Record<
  ReceiptStatus,
  { label: string; tone: "neutral" | "success" | "warning" | "danger" }
> = {
  approved: { label: "Disponível", tone: "success" },
  attention: { label: "Atenção", tone: "warning" },
  blocked: { label: "Bloqueado", tone: "danger" },
  "awaiting-lab": { label: "Aguardando laboratório", tone: "neutral" },
};
const movementLabels: Record<InventoryMovementType, string> = {
  entry: "Entrada",
  exit: "Saída",
  "internal-transfer": "Transferência interna",
  "production-reservation": "Reserva para OP",
  "reservation-release": "Liberação de reserva",
  "inventory-adjustment": "Ajuste de inventário",
};
const inputClass =
  "w-full rounded-xl border bg-stone-50 px-3 py-2.5 text-sm outline-none focus:border-forest-700 focus:bg-white";

type FinishedGoodsOption = {
  id: string;
  sku: string;
  product: string;
  line: string;
  lineCode: string;
  presentationGrams: number;
  salesUnit: string;
};

type FinishedGoodsStock = {
  finishedProductId: string;
  productVariantId: string | null;
  source: "catalog" | "legacy";
  line: string;
  product: string;
  sku: string;
  presentationGrams: number;
  salesUnit: string;
  location: string;
  physicalUnits: number;
  reservedUnits: number;
  availableUnits: number;
};

type RoastedStockProfile = {
  productId: string;
  profileName: string;
  physicalKg: number;
  reservedKg: number;
  availableKg: number;
  lotCount: number;
  lastRoastedAt: string | null;
};

type RoastedStockLine = {
  lineCode: string;
  lineName: string;
  physicalKg: number;
  reservedKg: number;
  availableKg: number;
  lotCount: number;
  profiles: RoastedStockProfile[];
};

function DataPoint({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl bg-stone-50 p-3">
      <p className="text-[10px] uppercase tracking-wider text-stone-400">
        {label}
      </p>
      <p className="mt-1 text-xs font-semibold text-stone-800">{value}</p>
    </div>
  );
}

function LotDrawer({
  lot,
  lines,
  onLinesSaved,
  movements,
  onClose,
}: {
  lot: InventoryLot;
  lines: string[];
  onLinesSaved: (lines: string[]) => void;
  movements: InventoryMovement[];
  onClose: () => void;
}) {
  const status = statusMap[lot.status];
  const lotMovements = movements.filter((item) => item.lotId === lot.id);
  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      <button
        aria-label="Fechar"
        className="absolute inset-0 bg-forest-950/25 backdrop-blur-[2px]"
        onClick={onClose}
      />
      <aside
        role="dialog"
        aria-modal="true"
        className="relative h-full w-full max-w-2xl overflow-y-auto border-l bg-white shadow-2xl"
      >
        <header className="sticky top-0 z-10 flex items-start justify-between border-b bg-white/95 p-6 backdrop-blur">
          <div>
            <p className="text-xs font-bold uppercase tracking-[.15em] text-forest-700">
              Lote em estoque
            </p>
            <h2 className="mt-1 font-[var(--font-manrope)] text-xl font-semibold">
              {lot.code}
            </h2>
          </div>
          <div className="flex items-center gap-3">
            <Badge tone={status.tone}>{status.label}</Badge>
            <button
              onClick={onClose}
              className="rounded-xl border p-2 text-stone-500"
            >
              <X size={18} />
            </button>
          </div>
        </header>
        <div className="space-y-8 p-6">
          <section className="rounded-2xl border border-teal-100 bg-teal-50/40 p-4">
            <LotLinesEditor key={lot.id} lotId={lot.id} initial={lines} onSaved={onLinesSaved} />
          </section>
          <section>
            <h3 className="text-xs font-bold uppercase tracking-[.14em] text-stone-400">
              Origem
            </h3>
            <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3">
              <DataPoint label="Fornecedor" value={lot.supplier} />
              <DataPoint label="Produtor" value={lot.producer} />
              <DataPoint label="Fazenda" value={lot.farm} />
              <DataPoint label="Cidade/Estado" value={lot.cityState} />
              <DataPoint label="Safra" value={lot.harvest} />
              <DataPoint label="Variedade" value={lot.variety} />
              <DataPoint label="Processo" value={lot.process} />
            </div>
          </section>
          <section>
            <h3 className="text-xs font-bold uppercase tracking-[.14em] text-stone-400">
              Qualidade
            </h3>
            <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3">
              <DataPoint
                label="Umidade"
                value={
                  lot.quality.moisturePercent !== undefined
                    ? `${lot.quality.moisturePercent}%`
                    : "Pendente"
                }
              />
              <DataPoint
                label="Aw"
                value={lot.quality.waterActivity?.toString() ?? "Pendente"}
              />
              <DataPoint
                label="Densidade"
                value={
                  lot.quality.densityGPerL
                    ? `${lot.quality.densityGPerL} g/L`
                    : "—"
                }
              />
              <DataPoint label="Peneira" value={lot.quality.screen ?? "—"} />
              <DataPoint
                label="Defeitos"
                value={lot.quality.defects?.toString() ?? "—"}
              />
              <DataPoint
                label="SCA"
                value={
                  lot.quality.scaScore?.toLocaleString("pt-BR") ?? "Pendente"
                }
              />
            </div>
            {lot.quality.notes && (
              <p className="mt-3 rounded-xl bg-stone-50 p-4 text-xs leading-5 text-stone-600">
                {lot.quality.notes}
              </p>
            )}
          </section>
          <section>
            <h3 className="text-xs font-bold uppercase tracking-[.14em] text-stone-400">
              Custos
            </h3>
            <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3">
              <DataPoint
                label="Valor de compra"
                value={currency.format(lot.costs.coffeeValue)}
              />
              <DataPoint
                label="Frete"
                value={currency.format(lot.costs.freight)}
              />
              <DataPoint
                label="Impostos não recuperáveis"
                value={currency.format(lot.costs.nonRecoverableTaxes)}
              />
              <DataPoint
                label="Descarga"
                value={currency.format(lot.costs.unloading)}
              />
              <DataPoint
                label="Outros custos"
                value={currency.format(
                  lot.costs.initialProcessing + lot.costs.otherDirectCosts,
                )}
              />
              <DataPoint
                label="Custo total"
                value={currency.format(lot.totalLotCost)}
              />
            </div>
            <div className="mt-3 rounded-2xl bg-forest-950 p-5 text-white">
              <p className="text-xs text-white/50">Custo real por kg</p>
              <p className="mt-1 text-2xl font-bold">
                {currency.format(lot.realCostPerKg)}
              </p>
            </div>
          </section>
          <section>
            <h3 className="text-xs font-bold uppercase tracking-[.14em] text-stone-400">
              Estoque
            </h3>
            <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3">
              <DataPoint
                label="Quantidade inicial"
                value={`${integer.format(lot.initialQuantityKg)} kg`}
              />
              <DataPoint
                label="Disponível"
                value={`${integer.format(lot.availableQuantityKg)} kg`}
              />
              <DataPoint
                label="Reservada"
                value={`${integer.format(lot.reservedQuantityKg)} kg`}
              />
              <DataPoint label="Localização" value={lot.location} />
              <DataPoint
                label="Valor atual"
                value={currency.format(lot.currentStockValue)}
              />
            </div>
          </section>
          <section>
            <h3 className="text-xs font-bold uppercase tracking-[.14em] text-stone-400">
              Rastreabilidade
            </h3>
            <div className="mt-4">
              {lot.traceability.map((event, index) => (
                <div key={event.id} className="flex gap-3">
                  <div className="flex flex-col items-center">
                    <span
                      className={`grid size-7 place-items-center rounded-full ${event.status === "complete" ? "bg-emerald-100 text-emerald-700" : event.status === "current" ? "bg-amber-100 text-amber-700" : "bg-stone-100 text-stone-400"}`}
                    >
                      {event.status === "complete" ? (
                        <Check size={13} />
                      ) : (
                        <span className="size-1.5 rounded-full bg-current" />
                      )}
                    </span>
                    {index < lot.traceability.length - 1 && (
                      <span className="h-8 w-px bg-stone-200" />
                    )}
                  </div>
                  <div>
                    <p
                      className={`text-sm font-semibold ${event.status === "future" ? "text-stone-400" : ""}`}
                    >
                      {event.label}
                    </p>
                    <p className="mt-0.5 text-[11px] text-stone-400">
                      {event.occurredAt}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          </section>
          {lotMovements.length > 0 && (
            <section>
              <h3 className="text-xs font-bold uppercase tracking-[.14em] text-stone-400">
                Movimentações recentes
              </h3>
              <div className="mt-3 space-y-2">
                {lotMovements.map((item) => (
                  <div
                    key={item.id}
                    className="flex items-center gap-3 rounded-xl border p-3"
                  >
                    <RefreshCw size={15} className="text-forest-700" />
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-semibold">
                        {movementLabels[item.type]} •{" "}
                        {integer.format(item.quantityKg)} kg
                      </p>
                      <p className="mt-1 truncate text-[11px] text-stone-400">
                        {item.userName} • {item.reason}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          )}
        </div>
      </aside>
    </div>
  );
}

function AlertDrawer({
  alert,
  lot,
  onClose,
  onOpenLot,
}: {
  alert: InventoryAlert;
  lot?: InventoryLot;
  onClose: () => void;
  onOpenLot: () => void;
}) {
  const stages = [
    ["Dado", alert.datum],
    ["Alerta", alert.alert],
    ["Diagnóstico", alert.diagnosis],
    [
      "Impacto",
      `${integer.format(alert.impactKg)} kg • ${currency.format(alert.impactAmount)}`,
    ],
    ["Ação", alert.action],
    ["Resultado", alert.expectedResult],
  ];
  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      <button
        aria-label="Fechar"
        className="absolute inset-0 bg-forest-950/25"
        onClick={onClose}
      />
      <aside className="relative h-full w-full max-w-lg overflow-y-auto border-l bg-white p-6 shadow-2xl">
        <div className="flex items-start justify-between">
          <div>
            <p className="text-xs font-bold uppercase tracking-[.14em] text-red-700">
              Diagnóstico de estoque
            </p>
            <h2 className="mt-2 text-xl font-bold">{alert.alert}</h2>
          </div>
          <button onClick={onClose} className="rounded-xl border p-2">
            <X size={18} />
          </button>
        </div>
        <div className="mt-7 space-y-4">
          {stages.map(([label, value], index) => (
            <div key={label} className="flex gap-3">
              <span
                className={`grid size-8 shrink-0 place-items-center rounded-full text-xs font-bold ${index < 4 ? "bg-red-50 text-red-700" : "bg-forest-50 text-forest-700"}`}
              >
                {index + 1}
              </span>
              <div>
                <p className="text-[10px] font-bold uppercase tracking-wider text-stone-400">
                  {label}
                </p>
                <p className="mt-1 text-sm leading-6 text-stone-600">{value}</p>
              </div>
            </div>
          ))}
        </div>
        {lot && (
          <Button
            onClick={onOpenLot}
            className="mt-7 flex w-full items-center justify-center gap-2"
          >
            Abrir lote {lot.code}
            <ArrowRight size={15} />
          </Button>
        )}
      </aside>
    </div>
  );
}


export default function InventoryPage() {
  const [lots, setLots] = useState<InventoryLot[]>([]);
  const [movements, setMovements] = useState<InventoryMovement[]>([]);
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [locationFilter, setLocationFilter] = useState("all");
  const [lineTab, setLineTab] = useState("all");
  const [selectedLot, setSelectedLot] = useState<InventoryLot | null>(null);
  const [lotLines, setLotLines] = useState<Record<string, string[]>>({});
  const [selectedAlert, setSelectedAlert] = useState<InventoryAlert | null>(
    null,
  );
  const [movementOpen, setMovementOpen] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);
  const [result, setResult] = useState<string | null>(null);
  const [finishedGoods, setFinishedGoods] = useState<FinishedGoodsStock[]>([]);
  const [roastedStock, setRoastedStock] = useState<RoastedStockLine[]>([]);
  const [finishedGoodsOptions, setFinishedGoodsOptions] = useState<
    FinishedGoodsOption[]
  >([]);
  const [stockVariantId, setStockVariantId] = useState("");
  const [stockQuantity, setStockQuantity] = useState("1");
  const [stockBusy, setStockBusy] = useState(false);
  useEffect(() => {
    const api = getApiBaseUrl();
    void Promise.all([
      fetch(`${api}/inventory/finished-goods`, {
        cache: "no-store",
        credentials: "include",
      }).then((response) =>
        response.ok ? (response.json() as Promise<FinishedGoodsStock[]>) : [],
      ),
      fetch(`${api}/inventory/lots`, {
        cache: "no-store",
        credentials: "include",
      }).then((response) => (response.ok ? response.json() : [])),
      fetch(`${api}/inventory/movements`, {
        cache: "no-store",
        credentials: "include",
      }).then((response) => (response.ok ? response.json() : [])),
      fetch(`${api}/inventory/finished-goods/options`, {
        cache: "no-store",
        credentials: "include",
      }).then((response) => (response.ok ? response.json() : { variants: [] })),
      fetch(`${api}/operations-flow/roasted-stock-by-line`, {
        cache: "no-store",
        credentials: "include",
      }).then((response) =>
        response.ok ? (response.json() as Promise<RoastedStockLine[]>) : [],
      ),
    ])
      .then(([goods, rawLots, rawMovements, stockOptions, roasted]) => {
        setFinishedGoods(goods as FinishedGoodsStock[]);
        setRoastedStock(roasted as RoastedStockLine[]);
        setLotLines(
          Object.fromEntries(
            (rawLots as Array<Record<string, unknown>>).map((lot) => [
              String(lot.id),
              Array.isArray(lot.intendedLines) ? (lot.intendedLines as string[]) : [],
            ]),
          ),
        );
        setLots(
          (rawLots as Array<Record<string, unknown>>).map((lot) => {
            const supplier = lot.supplier as { name?: string } | undefined;
            const receipt = lot.receipt as Record<string, unknown> | undefined;
            const purchase = receipt?.purchase as
              Record<string, unknown> | undefined;
            const originUnit = purchase?.originUnit as
              Record<string, unknown> | undefined;
            const region = originUnit?.coffeeRegion as
              { name?: string } | undefined;
            const qualityStatus = String(
              receipt?.qualityStatus ?? "AWAITING_ANALYSIS",
            );
            const available =
              lot.status === "APPROVED" ? Number(lot.currentWeightKg ?? 0) : 0;
            const traceability = (
              (lot.traceability as
                | Array<{
                    id: string;
                    label: string;
                    detail?: string;
                    occurredAt?: string;
                    status: "complete" | "current" | "future";
                  } | null>
                | undefined) ?? []
            )
              .filter(
                (
                  event,
                ): event is {
                  id: string;
                  label: string;
                  detail?: string;
                  occurredAt?: string;
                  status: "complete" | "current" | "future";
                } => Boolean(event),
              )
              .map((event) => ({
                ...event,
                occurredAt: event.occurredAt
                  ? new Date(event.occurredAt).toLocaleString("pt-BR")
                  : "—",
              }));
            return {
              id: String(lot.id),
              code: String(lot.code),
              supplier: supplier?.name ?? "—",
              producer: supplier?.name ?? "—",
              farm: String(receipt?.farmName ?? originUnit?.name ?? "—"),
              cityState: `${String(receipt?.municipality ?? originUnit?.municipality ?? "—")}/${String(receipt?.state ?? originUnit?.state ?? "—")}`,
              origin: String(lot.origin ?? "—"),
              harvest: String(receipt?.harvest ?? lot.harvest ?? "—"),
              variety: String(receipt?.variety ?? lot.variety ?? "—"),
              process: String(receipt?.process ?? "—"),
              initialQuantityKg: Number(lot.initialWeightKg ?? 0),
              availableQuantityKg: available,
              reservedQuantityKg: Number(lot.reservedWeightKg ?? 0),
              realCostPerKg:
                Number(lot.initialWeightKg ?? 0) > 0
                  ? Number(lot.landedCost ?? 0) / Number(lot.initialWeightKg)
                  : 0,
              totalLotCost: Number(lot.landedCost ?? 0),
              currentStockValue:
                (available + Number(lot.reservedWeightKg ?? 0)) *
                (Number(lot.initialWeightKg ?? 0) > 0
                  ? Number(lot.landedCost ?? 0) / Number(lot.initialWeightKg)
                  : 0),
              location: String(
                (lot.warehouse as { name?: string } | undefined)?.name ?? "—",
              ),
              status:
                lot.status === "APPROVED"
                  ? "approved"
                  : lot.status === "BLOCKED"
                    ? "blocked"
                    : "awaiting-lab",
              minimumStockKg: 0,
              quality: {
                moisturePercent:
                  receipt?.moisturePercent == null
                    ? undefined
                    : Number(receipt.moisturePercent),
                screen: receipt?.screen ? String(receipt.screen) : undefined,
                defects:
                  receipt?.defects == null
                    ? undefined
                    : Number(receipt.defects),
                scaScore:
                  lot.qualityScore == null
                    ? undefined
                    : Number(lot.qualityScore),
                notes: receipt?.qualityNotes
                  ? String(receipt.qualityNotes)
                  : undefined,
              },
              costs: {
                coffeeValue: Number(lot.purchaseCost ?? 0),
                freight: 0,
                nonRecoverableTaxes: 0,
                unloading: 0,
                initialProcessing: 0,
                otherDirectCosts: 0,
              },
              traceability,
              region: region?.name ?? String(receipt?.origin ?? "—"),
              qualityStatus,
              physicalQuantityKg: Number(lot.currentWeightKg ?? 0),
            };
          }),
        );
        setMovements(rawMovements as InventoryMovement[]);
        const options =
          (stockOptions as { variants?: FinishedGoodsOption[] }).variants ?? [];
        setFinishedGoodsOptions(options);
        setStockVariantId((current) => current || options[0]?.id || "");
      })
      .catch(() => {
        setFinishedGoods([]);
        setRoastedStock([]);
        setLots([]);
        setMovements([]);
        setFinishedGoodsOptions([]);
      });
  }, [reloadKey]);

  const stockInFinishedGoods = async () => {
    const quantity = Number(stockQuantity);
    if (!stockVariantId || !Number.isSafeInteger(quantity) || quantity <= 0) {
      setResult(
        "Selecione o produto e informe uma quantidade inteira maior que zero.",
      );
      return;
    }
    setStockBusy(true);
    try {
      const api = getApiBaseUrl();
      const response = await fetch(`${api}/inventory/finished-goods/stock-in`, {
        method: "POST",
        credentials: "include",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          productVariantId: stockVariantId,
          quantity,
          reason: "Entrada manual de produto acabado pelo BBOS",
        }),
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok)
        throw new Error(
          payload.message ?? "Não foi possível registrar a entrada.",
        );
      const goodsResponse = await fetch(`${api}/inventory/finished-goods`, {
        cache: "no-store",
        credentials: "include",
      });
      if (goodsResponse.ok) setFinishedGoods(await goodsResponse.json());
      setStockQuantity("1");
      setResult(
        `Entrada registrada: ${payload.product} · ${payload.sku} · +${payload.quantityAdded} un. · disponível ${payload.availableUnits} un.`,
      );
    } catch (error) {
      setResult(
        error instanceof Error
          ? error.message
          : "Não foi possível registrar a entrada.",
      );
    } finally {
      setStockBusy(false);
    }
  };

  const finishedGoodsByLine = useMemo(
    () =>
      Object.entries(
        finishedGoods.reduce<Record<string, FinishedGoodsStock[]>>(
          (groups, item) => {
            (groups[item.line] ??= []).push(item);
            return groups;
          },
          {},
        ),
      ),
    [finishedGoods],
  );
  const summary = useMemo(() => calculateInventorySummary(lots, 0), [lots]);
  const roastedSummary = useMemo(
    () =>
      roastedStock.reduce(
        (totals, line) => ({
          physicalKg: totals.physicalKg + line.physicalKg,
          reservedKg: totals.reservedKg + line.reservedKg,
          availableKg: totals.availableKg + line.availableKg,
          lotCount: totals.lotCount + line.lotCount,
        }),
        { physicalKg: 0, reservedKg: 0, availableKg: 0, lotCount: 0 },
      ),
    [roastedStock],
  );
  const locations = [...new Set(lots.map((lot) => lot.location))];
  const filteredLots = lots.filter((lot) => {
    const text =
      `${lot.code} ${lot.supplier} ${lot.origin} ${lot.variety} ${lot.harvest} ${lot.status} ${lot.location}`.toLowerCase();
    return (
      text.includes(query.toLowerCase()) &&
      (statusFilter === "all" || lot.status === statusFilter) &&
      (locationFilter === "all" || lot.location === locationFilter)
    );
  });
  const availableKg = lots.reduce(
    (sum, lot) => sum + lot.availableQuantityKg,
    0,
  );
  const awaitingQualityKg = lots
    .filter((lot) => lot.status === "awaiting-lab")
    .reduce((sum, lot) => sum + lot.initialQuantityKg, 0);

  const blockedKg = lots
    .filter((lot) => lot.status === "blocked")
    .reduce((sum, lot) => sum + lot.initialQuantityKg, 0);
  const green = greenByLine(
    lots
      .filter((lot) => lot.status === "approved")
      .map((lot) => ({ id: lot.id, kg: lot.availableQuantityKg, lines: lotLines[lot.id] ?? [] })),
  );
  const approvedCount = lots.filter((lot) => lot.status === "approved" && lot.availableQuantityKg > 0).length;
  const awaitingCount = lots.filter((lot) => lot.status === "awaiting-lab").length;
  const blockedCount = lots.filter((lot) => lot.status === "blocked").length;
  const reservedGreenKg = lots.reduce((sum, lot) => sum + lot.reservedQuantityKg, 0);
  const lotsInTab = (tab: string) =>
    tab === "all" ? filteredLots : tab === "blocked" ? filteredLots.filter((lot) => lot.status === "blocked") : filteredLots.filter((lot) => (lotLines[lot.id] ?? []).includes(tab));
  const visibleLots = lotsInTab(lineTab);
  const goToLots = (tab: string, status = "all") => {
    setLineTab(tab);
    setStatusFilter(status);
    document.getElementById("lotes")?.scrollIntoView({ behavior: "smooth", block: "start" });
  };
  const sacks = Math.round(summary.totalGreenCoffeeKg / 60);
  const kgShort = (value: number) => `${kilograms.format(Math.round(value * 10) / 10)} kg`;
  const lineWarnings = green.lines
    .filter((line) => line.totalKg > 0 && line.exclusiveKg === 0)
    .map((line) => ({ line, text: line.sharesWith.length === 1 ? `mesmo lote do ${line.sharesWith[0]}` : "sem lote próprio" }));
  const emptyLines = green.lines.filter((line) => line.totalKg === 0);
  const okLines = green.lines.filter((line) => line.exclusiveKg > 0);

  return (
    <div className="mx-auto max-w-[1280px] space-y-3 text-[#1d2d3e]">
      <LabHeader
        crumb="Estoque › Visão geral"
        icon={<Warehouse size={12} />}
        title="Estoque"
        actions={
          <>
            <LabButton onClick={() => setMovementOpen(true)}>Ajustar pela contagem</LabButton>
            <LabButton href="/producao?nova=1" primary><Flame size={14} />Iniciar produção</LabButton>
          </>
        }
        kpis={[
          { label: "Café verde", value: `${integer.format(summary.totalGreenCoffeeKg)} kg`, note: `${summary.activeLots} lote(s)${sacks ? ` · ≈ ${sacks} saca(s)` : ""}`, action: "ver lotes", onClick: () => goToLots("all"), active: lineTab === "all" && statusFilter === "all" },
          { label: "Livre para torrar", value: `${integer.format(availableKg)} kg`, note: reservedGreenKg > 0 ? `${integer.format(reservedGreenKg)} kg reservado` : "nada reservado", tone: availableKg > 0 ? "good" : "warn", action: "ver disponíveis", onClick: () => goToLots("all", "approved"), active: statusFilter === "approved" },
          { label: "No laboratório", value: `${integer.format(awaitingQualityKg)} kg`, note: awaitingCount ? `${awaitingCount} lote(s) esperando` : "nada esperando", tone: awaitingCount ? "warn" : undefined, action: "abrir laboratório", href: "/laboratorio" },
          { label: "Bloqueado", value: `${integer.format(blockedKg)} kg`, note: blockedCount ? `${blockedCount} lote(s) travado(s)` : "nenhum lote travado", tone: blockedCount ? "bad" : undefined, action: "ver bloqueados", onClick: () => goToLots("blocked"), active: lineTab === "blocked" },
          { label: "Valor em estoque", value: currency.format(summary.financialStockValue), note: summary.totalGreenCoffeeKg > 0 ? `média ${currency.format(summary.averageCostPerKg)}/kg` : "sem custo lançado", action: "ver por lote", onClick: () => goToLots("all") },
          { label: "Torrado livre", value: kgShort(roastedSummary.availableKg), note: `${integer.format(roastedSummary.lotCount)} lote(s) de torra`, action: "ver torrado", onClick: () => document.getElementById("cafe-torrado")?.scrollIntoView({ behavior: "smooth", block: "start" }) },
        ]}
      />
      {result && (
        <div className="flex items-center justify-between rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">
          <span className="flex items-center gap-2">
            <Check size={15} />
            {result}
          </span>
          <button onClick={() => setResult(null)} aria-label="Fechar aviso">
            <X size={15} />
          </button>
        </div>
      )}

      <div className="grid gap-3 md:grid-cols-3">
        <LabCard color={LAB.blue} title="Café verde por linha" sub="Quanto café cru cada linha pode usar (kg). Clique para ver os lotes.">
          <LabRows
            rows={green.lines.map((line) => ({
              label: line.name,
              solid: line.exclusiveKg,
              striped: line.sharedKg,
              value: line.totalKg > 0 ? `até ${integer.format(line.totalKg)}` : "0",
              onClick: () => goToLots(line.code),
              active: lineTab === line.code,
            }))}
          />
          <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-[#556b82]">
            <span><i className="mr-1 inline-block h-2 w-3 rounded-sm bg-[#1d5fb0]" />só da linha</span>
            <span><i className="mr-1 inline-block h-2 w-3 rounded-sm" style={{ background: "repeating-linear-gradient(135deg,#8fb6e3 0 3px,#dbe8f6 3px 6px)" }} />dividido com outras</span>
            <span>Total real: <b className="text-[#1d2d3e]">{integer.format(green.totalKg)} kg</b></span>
          </div>
          {green.withoutLineKg > 0 && (
            <p className="mt-1 text-[11px] text-[#e76500]">{integer.format(green.withoutLineKg)} kg sem linha definida. Abra o lote para escolher.</p>
          )}
        </LabCard>
        <LabCard color={LAB.green} title="Situação do café verde" sub="Lotes por situação">
          <div className="flex items-center gap-4">
            <LabDonut parts={[[approvedCount, LAB.green], [awaitingCount, LAB.orange], [blockedCount, LAB.red]]} total={approvedCount + awaitingCount + blockedCount} label={`${approvedCount + awaitingCount + blockedCount} lotes`} />
            <LabLegend
              rows={[
                { label: "✓ Aprovados com saldo", value: `${approvedCount} · ${integer.format(availableKg)} kg`, color: LAB.green, onClick: () => goToLots("all", "approved") },
                { label: "⏳ No laboratório", value: awaitingCount, color: LAB.orange, onClick: () => goToLots("all", "awaiting-lab") },
                { label: "Reservado", value: `${integer.format(reservedGreenKg)} kg`, color: LAB.blue },
                { label: "⛔ Bloqueados", value: blockedCount, color: LAB.red, onClick: () => goToLots("blocked") },
              ]}
            />
          </div>
        </LabCard>
        <LabCard color={LAB.orange} title="Atenção por linha" sub="Linhas sem lote só delas dependem de lote dividido">
          <div className="text-[12px]">
            {lineWarnings.map(({ line, text }) => (
              <button key={line.code} type="button" onClick={() => goToLots(line.code)} className="flex w-full items-center justify-between border-b border-[#eef1f4] py-1.5 text-left hover:text-[#0a6ed1]">
                <span>{line.name}</span>
                <LabPill tone="warn">{text}</LabPill>
              </button>
            ))}
            {emptyLines.map((line) => (
              <button key={line.code} type="button" onClick={() => goToLots(line.code)} className="flex w-full items-center justify-between border-b border-[#eef1f4] py-1.5 text-left hover:text-[#0a6ed1]">
                <span>{line.name}</span>
                <LabPill tone="bad">sem café verde</LabPill>
              </button>
            ))}
            {okLines.length > 0 && (
              <div className="flex items-center justify-between py-1.5">
                <span>{okLines.map((line) => line.name).join(" · ")}</span>
                <LabPill tone="ok">✓ têm lote próprio</LabPill>
              </div>
            )}
          </div>
        </LabCard>
      </div>

      <div id="lotes" className="scroll-mt-24">
        <LabTable
          title="Lotes de café verde"
          aside={
            <div className="flex flex-wrap gap-2">
              <label className="flex min-w-56 items-center gap-2 rounded-lg border border-[#d9e1e8] bg-white px-2.5 py-1.5">
                <Search size={14} className="text-[#556b82]" />
                <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Código, fornecedor, origem..." className="w-full bg-transparent text-[12px] outline-none" />
              </label>
              <select value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)} aria-label="Situação" className="rounded-lg border border-[#d9e1e8] bg-white px-2 py-1.5 text-[12px] outline-none">
                <option value="all">Todas as situações</option>
                <option value="approved">Disponível</option>
                <option value="awaiting-lab">Aguardando laboratório</option>
                <option value="blocked">Bloqueado</option>
              </select>
              {locations.length > 1 && (
                <select value={locationFilter} onChange={(event) => setLocationFilter(event.target.value)} aria-label="Local" className="rounded-lg border border-[#d9e1e8] bg-white px-2 py-1.5 text-[12px] outline-none">
                  <option value="all">Todos os locais</option>
                  {locations.map((location) => <option key={location}>{location}</option>)}
                </select>
              )}
            </div>
          }
        >
          <LabTabs
            value={lineTab}
            onChange={setLineTab}
            tabs={[
              { value: "all", label: "Todas", count: lotsInTab("all").length },
              ...green.lines.map((line) => ({ value: line.code, label: line.name, count: lotsInTab(line.code).length })),
              { value: "blocked", label: "Bloqueados", count: lotsInTab("blocked").length },
            ]}
          />
          <div className="overflow-x-auto">
            <table className="w-full min-w-[860px] text-[12.5px]">
              <thead>
                <tr className={labTh}>
                  <th className="px-4 py-2 font-bold sm:px-5">Lote</th>
                  <th className="px-3 py-2 font-bold">Fornecedor / origem</th>
                  <th className="px-3 py-2 font-bold">Linhas liberadas</th>
                  <th className="px-3 py-2 text-right font-bold">Saldo</th>
                  <th className="px-3 py-2 text-right font-bold">Reservado</th>
                  <th className="px-3 py-2 text-right font-bold">Custo/kg</th>
                  <th className="px-3 py-2 text-right font-bold">SCA</th>
                  <th className="px-3 py-2 font-bold">Situação</th>
                </tr>
              </thead>
              <tbody>
                {visibleLots.map((lot) => {
                  const lines = (lotLines[lot.id] ?? []).map((code) => LINE_ORDER.find((line) => line.code === code)?.name ?? code);
                  return (
                    <tr key={lot.id} className={`${labRow} cursor-pointer`} onClick={() => setSelectedLot(lot)}>
                      <td className="px-4 py-2.5 font-bold sm:px-5">{lot.code}</td>
                      <td className="px-3 py-2.5"><span className="block">{lot.supplier}</span><span className="text-[11px] text-[#556b82]">{[lot.origin, lot.variety].filter((v) => v && v !== "—").join(" · ") || "—"}</span></td>
                      <td className="px-3 py-2.5">{lines.length ? lines.join(" · ") : <span className="text-[#e76500]">sem linha</span>}</td>
                      <td className="px-3 py-2.5 text-right font-semibold">{integer.format(lot.status === "approved" ? lot.availableQuantityKg : lot.initialQuantityKg)} kg</td>
                      <td className="px-3 py-2.5 text-right">{integer.format(lot.reservedQuantityKg)} kg</td>
                      <td className="px-3 py-2.5 text-right">{lot.realCostPerKg > 0 ? currency.format(lot.realCostPerKg) : "—"}</td>
                      <td className="px-3 py-2.5 text-right">{lot.quality.scaScore?.toLocaleString("pt-BR") ?? "—"}</td>
                      <td className="px-3 py-2.5"><LabPill tone={lot.status === "approved" ? "ok" : lot.status === "blocked" ? "bad" : "warn"}>{lot.status === "approved" ? "✓ disponível" : lot.status === "blocked" ? "⛔ bloqueado" : "⏳ laboratório"}</LabPill></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            {visibleLots.length === 0 && (
              <p className="py-10 text-center text-[12.5px] text-[#556b82]">Nenhum lote nesta aba com os filtros atuais.</p>
            )}
          </div>
        </LabTable>
      </div>

      <div id="cafe-torrado" className="scroll-mt-24">
        <LabTable
          title="Café torrado a granel"
          aside={<Link href="/producao/controle" className="text-[12px] font-bold text-[#0a6ed1] hover:underline">Ver lotes de torra →</Link>}
        >
          <p className="px-4 pb-2 text-[11.5px] text-[#556b82] sm:px-5">Saldo em kg. A embalagem (250 g, 500 g ou 1 kg) só é separada quando o pedido é confirmado.</p>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] text-[12.5px]">
              <thead>
                <tr className={labTh}>
                  <th className="px-4 py-2 font-bold sm:px-5">Linha · perfil</th>
                  <th className="px-3 py-2 text-right font-bold">Lotes</th>
                  <th className="px-3 py-2 text-right font-bold">Físico</th>
                  <th className="px-3 py-2 text-right font-bold">Reservado</th>
                  <th className="px-3 py-2 text-right font-bold">Livre</th>
                  <th className="px-3 py-2 font-bold">Última torra</th>
                </tr>
              </thead>
              <tbody>
                {roastedStock.map((line) => (
                  <Fragment key={line.lineCode}>
                    <tr className="border-t border-[#d9e1e8] bg-[#fafbfc]">
                      <td className="px-4 py-2 font-bold sm:px-5">{line.lineName}</td>
                      <td className="px-3 py-2 text-right">{integer.format(line.lotCount)}</td>
                      <td className="px-3 py-2 text-right">{kilograms.format(line.physicalKg)} kg</td>
                      <td className="px-3 py-2 text-right">{kilograms.format(line.reservedKg)} kg</td>
                      <td className="px-3 py-2 text-right font-bold text-[#256f3a]">{kilograms.format(line.availableKg)} kg</td>
                      <td className="px-3 py-2" />
                    </tr>
                    {line.profiles.map((profile) => (
                      <tr key={`${profile.productId}-${profile.profileName}`} className="border-t border-[#eef1f4]">
                        <td className="py-2 pl-8 pr-3 text-[#556b82] sm:pl-9">{profile.profileName}</td>
                        <td className="px-3 py-2 text-right">{integer.format(profile.lotCount)}</td>
                        <td className="px-3 py-2 text-right">{kilograms.format(profile.physicalKg)} kg</td>
                        <td className="px-3 py-2 text-right">{kilograms.format(profile.reservedKg)} kg</td>
                        <td className="px-3 py-2 text-right font-semibold">{kilograms.format(profile.availableKg)} kg</td>
                        <td className="px-3 py-2 text-[#556b82]">{profile.lastRoastedAt ? new Date(profile.lastRoastedAt).toLocaleDateString("pt-BR") : "—"}</td>
                      </tr>
                    ))}
                  </Fragment>
                ))}
              </tbody>
            </table>
            {!roastedStock.length && (
              <p className="py-10 text-center text-[12.5px] text-[#556b82]">Nenhum café torrado com saldo. Ao concluir uma torra, o saldo aparece aqui na linha dela.</p>
            )}
          </div>
        </LabTable>
      </div>

      <div id="produto-acabado" className="scroll-mt-24">
        <LabTable title="Produto acabado" aside={<span className="text-[11.5px] text-[#556b82]">Saldo por produto e apresentação</span>}>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] text-[12.5px]">
              <thead>
                <tr className={labTh}>
                  <th className="px-4 py-2 font-bold sm:px-5">Produto</th>
                  <th className="px-3 py-2 font-bold">Linha</th>
                  <th className="px-3 py-2 font-bold">SKU</th>
                  <th className="px-3 py-2 font-bold">Local</th>
                  <th className="px-3 py-2 text-right font-bold">Físico</th>
                  <th className="px-3 py-2 text-right font-bold">Reservado</th>
                  <th className="px-3 py-2 text-right font-bold">Disponível</th>
                </tr>
              </thead>
              <tbody>
                {finishedGoodsByLine.flatMap(([, items]) => items).map((item) => (
                  <tr key={item.finishedProductId} className={labRow}>
                    <td className="px-4 py-2 sm:px-5"><b>{item.product}</b> <span className="text-[11px] text-[#556b82]">{item.presentationGrams === 1000 ? "1 kg" : `${item.presentationGrams} g`}</span>{item.source === "legacy" && <span className="ml-2"><LabPill tone="neutral">legado</LabPill></span>}</td>
                    <td className="px-3 py-2">{item.line}</td>
                    <td className="px-3 py-2 text-[#556b82]">{item.sku}</td>
                    <td className="px-3 py-2 text-[#556b82]">{item.location}</td>
                    <td className="px-3 py-2 text-right">{integer.format(item.physicalUnits)} un.</td>
                    <td className="px-3 py-2 text-right">{integer.format(item.reservedUnits)} un.</td>
                    <td className="px-3 py-2 text-right font-bold text-[#256f3a]">{integer.format(item.availableUnits)} un.</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {!finishedGoods.length && (
              <p className="py-10 text-center text-[12.5px] text-[#556b82]">Nenhum saldo de produto acabado. Conclua uma ordem ou use o ajuste abaixo.</p>
            )}
          </div>
          <details className="border-t border-[#d9e1e8]">
            <summary className="cursor-pointer list-none px-4 py-2.5 text-[12px] font-semibold text-[#556b82] sm:px-5">Ajuste manual de produto acabado · uso excepcional</summary>
            <div className="grid gap-3 px-4 pb-4 sm:px-5 md:grid-cols-[1fr_130px_auto] md:items-end">
              <label className="text-xs font-semibold">
                Produto
                <select value={stockVariantId} onChange={(event) => setStockVariantId(event.target.value)} className={`${inputClass} mt-2`}>
                  {finishedGoodsOptions.map((option) => (
                    <option key={option.id} value={option.id}>
                      {option.product} · {option.sku} · {option.presentationGrams === 1000 ? "1 kg" : `${option.presentationGrams} g`}
                    </option>
                  ))}
                </select>
              </label>
              <label className="text-xs font-semibold">
                Quantidade
                <input type="number" min="1" step="1" value={stockQuantity} onChange={(event) => setStockQuantity(event.target.value)} className={`${inputClass} mt-2`} />
              </label>
              <Button disabled={stockBusy || !stockVariantId} onClick={() => void stockInFinishedGoods()}>
                {stockBusy ? "Registrando…" : "Registrar ajuste"}
              </Button>
            </div>
          </details>
        </LabTable>
      </div>

      <LabTable title="Movimentações recentes" aside={<button type="button" onClick={() => setMovementOpen(true)} className="text-[12px] font-bold text-[#0a6ed1] hover:underline">+ Ajustar pela contagem</button>}>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[700px] text-[12.5px]">
            <thead>
              <tr className={labTh}>
                <th className="px-4 py-2 font-bold sm:px-5">Tipo</th>
                <th className="px-3 py-2 font-bold">Lote</th>
                <th className="px-3 py-2 text-right font-bold">Quantidade</th>
                <th className="px-3 py-2 font-bold">Motivo</th>
                <th className="px-3 py-2 font-bold">Quem</th>
              </tr>
            </thead>
            <tbody>
              {movements.slice(0, 8).map((item) => (
                <tr key={item.id} className="border-t border-[#eef1f4]">
                  <td className="px-4 py-2 sm:px-5">
                    <span className="inline-flex items-center gap-1.5">
                      {item.type === "entry" ? <ArrowDownToLine size={13} className="text-[#256f3a]" /> : item.type === "exit" ? <ArrowUpFromLine size={13} className="text-[#aa0808]" /> : <RefreshCw size={13} className="text-[#0a6ed1]" />}
                      {movementLabels[item.type]}
                    </span>
                  </td>
                  <td className="px-3 py-2 font-semibold">{item.lotCode}</td>
                  <td className="px-3 py-2 text-right">{integer.format(item.quantityKg)} kg</td>
                  <td className="px-3 py-2 text-[#556b82]">{item.reason}</td>
                  <td className="px-3 py-2 text-[#556b82]">{item.userName}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {!movements.length && <p className="py-8 text-center text-[12.5px] text-[#556b82]">Nenhuma movimentação registrada.</p>}
        </div>
      </LabTable>
      {selectedLot && (
        <LotDrawer
          lot={selectedLot}
          lines={lotLines[selectedLot.id] ?? []}
          onLinesSaved={(next) =>
            setLotLines((current) => ({ ...current, [selectedLot.id]: next }))
          }
          movements={movements}
          onClose={() => setSelectedLot(null)}
        />
      )}
      {selectedAlert && (
        <AlertDrawer
          alert={selectedAlert}
          lot={lots.find((item) => item.id === selectedAlert.lotId)}
          onClose={() => setSelectedAlert(null)}
          onOpenLot={() => {
            const lot = lots.find((item) => item.id === selectedAlert.lotId);
            setSelectedAlert(null);
            if (lot) setSelectedLot(lot);
          }}
        />
      )}
      {movementOpen && (
        <GreenLotCountDialog
          lots={lots
            .filter((lot) => lot.status === "approved")
            .map((lot) => ({ id: lot.id, code: lot.code, detail: [lot.origin, lot.variety].filter((v) => v && v !== "—").join(" · "), currentKg: lot.availableQuantityKg }))}
          initialLotId={selectedLot?.status === "approved" ? selectedLot.id : undefined}
          onClose={() => setMovementOpen(false)}
          onSaved={(message) => {
            setMovementOpen(false);
            setResult(message);
            setReloadKey((key) => key + 1);
          }}
        />
      )}
    </div>
  );
}
