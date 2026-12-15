"use client";
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  ArrowRight,
  Check,
  PackageOpen,
  X,
} from "lucide-react";
import { Button, Card } from "@bbos/ui";
import { fetchSessionIdentity, type SessionIdentity } from "@/lib/auth-session";
import { getApiBaseUrl } from "@/lib/api-url";
import { GiftReceiptForm } from "@/components/gift-receipt-form";
import { LotLinesPicker } from "@/components/lot-lines-picker";
const ROOT =
    getApiBaseUrl(),
  API = `${ROOT}/receipts`,
  css =
    "w-full rounded-xl border bg-stone-50 px-3 py-3 text-sm outline-none focus:border-forest-700";
type O = { id: string; name: string };
type P = {
  id: string;
  purchaseNumber: string;
  supplierId: string;
  species: string;
  originRegion: string;
  farmName?: string;
  municipality?: string;
  state?: string;
  country?: string;
  harvest: string;
  variety?: string;
  process?: string;
  qualityCategory?: string;
  qualityDescription?: string;
  contractedScreen?: string;
  maxDefects?: number;
  minimumScore?: string;
  weightTolerancePercent?: string;
  supplierLotCode?: string;
  packagingType: string;
  volumeQuantity: number;
  nominalUnitWeightKg: string;
  contractedWeightKg: string;
  maxMoisturePercent?: string;
  expectedAt?: string;
  receivedKg: number;
  balanceKg: number;
  supplier: O;
};
type Opt = {
  company: { id: string } | null;
  suppliers: O[];
  warehouses: O[];
  users: O[];
  purchases: P[];
  currentUser?: SessionIdentity;
  fiscalDocuments?: FiscalDocument[];
};
type FiscalDocument = { id: string; number: string | null; accessKey: string; status: string; issuerName: string | null; totalAmount: string | number | null; matchStatus: string; purchaseIds: string[] };
type Row = {
  id: string;
  receiptNumber: string;
  confirmedAt?: string | null;
  receivedOn?: string | null;
  receiptType?: "PURCHASE" | "GIFT";
  purchaseId?: string | null;
  warehouse?: { name?: string } | null;
  qualityStatus: string;
  netWeightKg: string;
  origin: string;
  stockBalanceKg: number;
  supplier: O;
  coffeeLot: { id: string; code: string; status?: string };
  labSample?: { sampleNumber: string; status?: string };
};
type ReceiptResult = {
  receiptNumber: string;
  lotCode: string;
  sampleNumber: string;
  contractedWeightKg?: number;
  receivedAfterKg?: number;
  differenceKg?: number;
  differencePercent?: number;
  tolerancePercent?: number;
  withinTolerance?: boolean;
};
async function req<T>(u: string, i?: RequestInit): Promise<T> {
  const r = await fetch(u, { credentials: "include", ...i }),
    d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(d.message ?? "Falha");
  return d;
}
function F({ l, c }: { l: string; c: React.ReactNode }) {
  return (
    <label>
      <span className="text-xs font-semibold">{l}</span>
      {c}
    </label>
  );
}
const steps = [
  "Origem",
  "Café",
  "Quantidade",
  "Triagem",
  "Documentos",
  "Conferência",
];
const displayEnum = (value?: string | null) => value ? value.replaceAll("_", " ").replace(/\b\w/g, (letter) => letter.toUpperCase()) : "—";
const speciesDisplay: Record<string, string> = { ARABICA: "Arábica", ROBUSTA_CONILON: "Robusta/Conilon" };
function Wizard({
  o,
  close,
  done,
  initialPurchaseId,
}: {
  o: Opt;
  close: () => void;
  done: (x: ReceiptResult) => void;
  initialPurchaseId: string;
}) {
  const first = o.purchases.find((purchase) => purchase.id === initialPurchaseId) ?? o.purchases[0];
  const base = (p: P) => {
    const fiscalDocument = (o.fiscalDocuments ?? []).find((document) => document.purchaseIds?.includes(p.id) && document.status === "AUTHORIZED" && document.matchStatus === "MATCHED");
    return {
      purchaseId: p.id,
      supplierId: p.supplierId,
      warehouseId: o.warehouses[0]?.id ?? "",
      species: p.species === "ARABICA" ? "ARABICA" : "ROBUSTA_CONILON",
      origin: p.originRegion,
      farmName: p.farmName ?? "",
      municipality: p.municipality ?? "",
      state: p.state ?? "",
      country: p.country ?? "Brasil",
      harvest: p.harvest,
      variety: p.variety ?? "",
      process: p.process ?? "",
      supplierLotCode: p.supplierLotCode ?? "",
      packagingType: p.packagingType,
      volumeQuantity: p.volumeQuantity,
      nominalWeightKg: Number(p.nominalUnitWeightKg),
      weightEntryMode: "DOCUMENTAL" as "DOCUMENTAL" | "SCALE",
      grossWeightKg: 0,
      tareWeightKg: 0,
      moisturePercent: "",
      sampleCollected: true,
      visualCondition: "NORMAL",
      invoiceNumber: fiscalDocument?.number ?? "",
      fiscalDocumentId: fiscalDocument?.id ?? "",
      transportDocument: "",
      notes: "",
      unit: "KG",
      bagQuantity: p.volumeQuantity,
      bagWeightKg: Number(p.nominalUnitWeightKg),
      intendedLines: [] as string[],
    };
  };
  const [d, setD] = useState(() => base(first!)),
    [s, setS] = useState(0),
    [busy, setBusy] = useState(false),
    [err, setErr] = useState("");
  const net = d.weightEntryMode === "DOCUMENTAL" ? Number(d.volumeQuantity) * Number(d.nominalWeightKg) : Math.max(0, Number(d.grossWeightKg) - Number(d.tareWeightKg));
  const set = (k: keyof typeof d, v: (typeof d)[keyof typeof d]) => setD((x) => ({ ...x, [k]: v }));
  const submit = async () => {
    setBusy(true);
    try {
      const x = await req<ReceiptResult>(API, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...d,
          idempotencyKey: crypto.randomUUID(),
          netWeightKg: net,
          grossWeightKg: d.weightEntryMode === "DOCUMENTAL" ? undefined : d.grossWeightKg,
          tareWeightKg: d.weightEntryMode === "DOCUMENTAL" ? undefined : d.tareWeightKg,
          qualityStatus: "AWAITING_ANALYSIS",
          moisturePercent: d.moisturePercent
            ? Number(d.moisturePercent)
            : undefined,
        }),
      });
      done(x);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Falha");
      setBusy(false);
    }
  };
  const purchase = o.purchases.find((p) => p.id === d.purchaseId);
  const purchaseFiscalDocuments = (o.fiscalDocuments ?? []).filter((document) => document.purchaseIds?.includes(d.purchaseId) && document.status === "AUTHORIZED");
  const selectedFiscalDocument = purchaseFiscalDocuments.find((document) => document.id === d.fiscalDocumentId);
  const contractedKg = Number(purchase?.contractedWeightKg ?? 0);
  const receivedAfterKg = Number(purchase?.receivedKg ?? 0) + net;
  const differenceKg = receivedAfterKg - contractedKg;
  const differencePercent = contractedKg > 0 ? (differenceKg / contractedKg) * 100 : 0;
  const tolerancePercent = Number(purchase?.weightTolerancePercent ?? 0);
  const isPartial = receivedAfterKg < contractedKg;
  const withinTolerance = isPartial || Math.abs(differencePercent) <= tolerancePercent;
  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-forest-950/30 p-2">
      <div className="flex max-h-[96vh] w-full max-w-4xl flex-col overflow-hidden rounded-3xl bg-white">
        <header className="flex justify-between border-b p-5">
          <div>
            <p className="text-xs font-bold uppercase text-forest-700">
              Novo recebimento · {s + 1}/6
            </p>
            <h2 className="text-xl font-bold">{steps[s]}</h2>
          </div>
          <button onClick={close}>
            <X />
          </button>
        </header>
        <div className="grid grid-cols-6 gap-1 px-5 py-3">
          {steps.map((x, i) => (
            <div
              key={x}
              className={`h-1.5 rounded ${i <= s ? "bg-forest-800" : "bg-stone-100"}`}
            />
          ))}
        </div>
        <main className="overflow-y-auto p-5 sm:p-8">
          <div className="mx-auto grid max-w-2xl gap-4 sm:grid-cols-2">
            {s === 0 && (
              <>
                <div className="sm:col-span-2">
                  <F
                    l="Compra vinculada"
                    c={
                      <select
                        className={css}
                        value={d.purchaseId}
                        onChange={(e) => {
                          const p = o.purchases.find(
                            (x) => x.id === e.target.value,
                          );
                          if (p) setD(base(p));
                        }}
                      >
                        {o.purchases.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.purchaseNumber} · {p.supplier.name} · saldo{" "}
                            {p.balanceKg} kg
                          </option>
                        ))}
                      </select>
                    }
                  />
                </div>
                <F
                  l="Fornecedor"
                  c={
                    <input
                      disabled
                      className={css}
                      value={purchase?.supplier.name ?? ""}
                    />
                  }
                />
                <F
                  l="Responsável"
                  c={
                    <input
                      disabled
                      className={css}
                      value={o.currentUser?.name ?? "Usuário logado"}
                    />
                  }
                />
                <F
                  l="Armazém"
                  c={
                    <select
                      className={css}
                      value={d.warehouseId}
                      onChange={(e) => set("warehouseId", e.target.value)}
                    >
                      {o.warehouses.map((x) => (
                        <option key={x.id} value={x.id}>
                          {x.name}
                        </option>
                      ))}
                    </select>
                  }
                />
                <F
                  l="Região de origem"
                  c={
                    <input
                      readOnly={Boolean(purchase?.originRegion)}
                      className={css}
                      value={d.origin}
                      placeholder="Ex.: Norte do Paraná, Sul de Minas"
                      onChange={(e) => set("origin", e.target.value)}
                    />
                  }
                />
                <F
                  l="Fazenda"
                  c={
                    <input
                      readOnly={Boolean(purchase?.farmName)}
                      className={css}
                      value={d.farmName}
                      placeholder="Nome da fazenda (opcional)"
                      onChange={(e) => set("farmName", e.target.value)}
                    />
                  }
                />
                <F
                  l="Município / Estado / País"
                  c={
                    <div className="grid grid-cols-[1fr_72px_1fr] gap-2">
                      <input
                        readOnly={Boolean(purchase?.municipality)}
                        className={css}
                        value={d.municipality}
                        placeholder="Cidade"
                        aria-label="Município"
                        onChange={(e) => set("municipality", e.target.value)}
                      />
                      <input
                        readOnly={Boolean(purchase?.state)}
                        className={css}
                        value={d.state}
                        placeholder="UF"
                        maxLength={2}
                        aria-label="Estado (UF)"
                        onChange={(e) => set("state", e.target.value.toUpperCase())}
                      />
                      <input
                        readOnly={Boolean(purchase?.country && purchase.country !== "Brasil")}
                        className={css}
                        value={d.country}
                        placeholder="País"
                        aria-label="País"
                        onChange={(e) => set("country", e.target.value)}
                      />
                    </div>
                  }
                />
              </>
            )}
            {s === 1 && (
              <>
                <F
                  l="Espécie *"
                  c={
                    <select
                      disabled
                      className={css}
                      value={d.species}
                    >
                      <option value="ARABICA">Arábica</option>
                      <option value="ROBUSTA_CONILON">
                        Canephora / Robusta / Conilon
                      </option>
                    </select>
                  }
                />
                <F
                  l="Safra *"
                  c={
                    <input
                      readOnly
                      className={css}
                      value={d.harvest}
                    />
                  }
                />
                <F
                  l="Variedade/Cultivar"
                  c={
                    <input
                      readOnly
                      className={css}
                      value={d.variety}
                    />
                  }
                />
                <F
                  l="Processo"
                  c={
                    <select
                      disabled
                      className={css}
                      value={d.process}
                    >
                      {[
                        "Natural",
                        "Cereja Descascado",
                        "Honey",
                        "Lavado",
                        "Fermentado",
                        "Outro",
                      ].map((x) => (
                        <option key={x}>{x}</option>
                      ))}
                    </select>
                  }
                />
                <F
                  l="Lote fornecedor"
                  c={
                    <input
                      className={css}
                      value={d.supplierLotCode}
                      onChange={(e) => set("supplierLotCode", e.target.value)}
                    />
                  }
                />
                <div className="sm:col-span-2">
                  <p className="mb-1.5 text-xs font-bold text-stone-700">Linhas em que este café será usado</p>
                  <LotLinesPicker value={d.intendedLines} onChange={(lines) => setD((x) => ({ ...x, intendedLines: lines }))} />
                </div>
              </>
            )}
            {s === 2 && (
              <>
                <div className="sm:col-span-2 rounded-xl border border-stone-200 bg-stone-50 p-4">
                  <p className="text-xs font-semibold">Base do peso de entrada</p>
                  <div className="mt-2 grid gap-2 sm:grid-cols-2">
                    <button type="button" onClick={() => set("weightEntryMode", "DOCUMENTAL")} className={`rounded-xl border px-3 py-3 text-left text-sm font-semibold ${d.weightEntryMode === "DOCUMENTAL" ? "border-forest-700 bg-emerald-50 text-forest-900" : "bg-white"}`}>Quantidade fiscal / nominal<span className="mt-1 block text-xs font-normal text-stone-500">Volumes × peso nominal. Use quando a entrada física já ocorreu e o peso está documentado.</span></button>
                    <button type="button" onClick={() => set("weightEntryMode", "SCALE")} className={`rounded-xl border px-3 py-3 text-left text-sm font-semibold ${d.weightEntryMode === "SCALE" ? "border-forest-700 bg-emerald-50 text-forest-900" : "bg-white"}`}>Pesagem em balança<span className="mt-1 block text-xs font-normal text-stone-500">Peso bruto real − tara.</span></button>
                  </div>
                </div>
                <F
                  l="Acondicionamento"
                  c={
                    <select
                      className={css}
                      value={d.packagingType}
                      onChange={(e) => set("packagingType", e.target.value)}
                    >
                      <option value="BAG_30_KG">Saca 30 kg</option>
                      <option value="BAG_60_KG">Saca 60 kg</option>
                      <option value="BIG_BAG">Big Bag</option>
                      <option value="OTHER">Outro</option>
                    </select>
                  }
                />
                <F
                  l="Volumes"
                  c={
                    <input
                      type="number"
                      className={css}
                      value={d.volumeQuantity}
                      onChange={(e) =>
                        set("volumeQuantity", Number(e.target.value))
                      }
                    />
                  }
                />
                <F
                  l="Peso nominal/volume"
                  c={
                    <input
                      type="number"
                      className={css}
                      value={d.nominalWeightKg}
                      onChange={(e) =>
                        set("nominalWeightKg", Number(e.target.value))
                      }
                    />
                  }
                />
                {d.weightEntryMode === "SCALE" && (
                  <>
                    <F
                      l="Peso bruto real"
                      c={
                        <input
                          type="number"
                          className={css}
                          value={d.grossWeightKg || ""}
                          onChange={(e) =>
                            set("grossWeightKg", Number(e.target.value))
                          }
                        />
                      }
                    />
                    <F
                      l="Tara"
                      c={
                        <input
                          type="number"
                          className={css}
                          value={d.tareWeightKg || ""}
                          onChange={(e) =>
                            set("tareWeightKg", Number(e.target.value))
                          }
                        />
                      }
                    />
                  </>
                )}
                <Card className="bg-forest-950 p-4 text-white">
                  <small>Peso líquido oficial</small>
                  <b className="block text-xl">{net} kg</b>
                </Card>
                <div className="rounded-xl border border-stone-200 bg-stone-50 p-4 text-sm sm:col-span-2">
                  <p className="font-semibold">Conferência de peso</p>
                  <div className="mt-2 grid gap-2 sm:grid-cols-4">
                    <span>Contratado <b className="block">{contractedKg.toLocaleString("pt-BR")} kg</b></span>
                    <span>Recebido após entrada <b className="block">{receivedAfterKg.toLocaleString("pt-BR")} kg</b></span>
                    <span>Diferença <b className="block">{differenceKg.toFixed(2)} kg ({differencePercent.toFixed(2)}%)</b></span>
                    <span>Tolerância <b className="block">±{tolerancePercent.toFixed(2)}%</b></span>
                  </div>
                  <p className={`mt-3 font-semibold ${withinTolerance ? "text-forest-800" : "text-amber-800"}`}>
                    {isPartial
                      ? `Recebimento parcial. Saldo após esta entrada: ${Math.max(0, contractedKg - receivedAfterKg).toLocaleString("pt-BR")} kg.`
                      : withinTolerance
                        ? "Recebimento dentro da tolerância."
                        : "Atenção: peso recebido fora da tolerância contratada."}
                  </p>
                </div>
              </>
            )}
            {s === 3 && (
              <>
                <div className="sm:col-span-2 rounded-xl bg-amber-50 p-4 text-sm">
                  <b>Status: AGUARDANDO ANÁLISE</b>
                  <br />A triagem cria uma amostra LAB e mantém o lote em
                  quarentena.
                </div>
                <F
                  l="Umidade inicial (%)"
                  c={
                    <input
                      type="number"
                      step=".1"
                      className={css}
                      value={d.moisturePercent}
                      onChange={(e) => set("moisturePercent", e.target.value)}
                    />
                  }
                />
                <F
                  l="Amostra coletada"
                  c={
                    <select className={css} value="SIM">
                      <option>SIM</option>
                    </select>
                  }
                />
                <F
                  l="Condição visual"
                  c={
                    <select
                      className={css}
                      value={d.visualCondition}
                      onChange={(e) => set("visualCondition", e.target.value)}
                    >
                      <option>NORMAL</option>
                      <option>ATENÇÃO</option>
                      <option>NÃO_CONFORME</option>
                    </select>
                  }
                />
                <F
                  l="Observações"
                  c={
                    <textarea
                      className={css}
                      value={d.notes}
                      onChange={(e) => set("notes", e.target.value)}
                    />
                  }
                />
              </>
            )}
            {s === 4 && (
              <>
                <div className="sm:col-span-2 rounded-xl bg-stone-50 p-4">
                  <b>Compra vinculada:</b> {purchase?.purchaseNumber}
                </div>
                <div className="sm:col-span-2"><F l="NF-e capturada e conciliada" c={<select className={css} value={d.fiscalDocumentId} onChange={(e) => set("fiscalDocumentId", e.target.value)}><option value="">Receber com pendência fiscal</option>{purchaseFiscalDocuments.map((document) => <option key={document.id} value={document.id}>NF-e {document.number ?? "identificada"} · {document.issuerName ?? "emitente"} · {Number(document.totalAmount ?? 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}</option>)}</select>}/>{selectedFiscalDocument ? <p className="mt-2 rounded-xl bg-emerald-50 p-3 text-xs font-semibold text-emerald-800">XML autorizado encontrado · chave {selectedFiscalDocument.accessKey}</p> : <p className="mt-2 rounded-xl bg-amber-50 p-3 text-xs text-amber-900">Sem uma NF-e vinculada, o recebimento será registrado com pendência fiscal. <Link href="/notas-entrada" className="font-bold underline">Abrir Notas de entrada</Link></p>}</div>
                <F
                  l="CT-e / MDF-e / transporte"
                  c={
                    <input
                      className={css}
                      value={d.transportDocument}
                      onChange={(e) => set("transportDocument", e.target.value)}
                    />
                  }
                />
                <F
                  l="Romaneio / ticket de balança"
                  c={<input className={css} placeholder="Referência" />}
                />
                <F
                  l="Observações"
                  c={
                    <textarea
                      className={css}
                      value={d.notes}
                      onChange={(e) => set("notes", e.target.value)}
                    />
                  }
                />
              </>
            )}
            {s === 5 && (
              <div className="sm:col-span-2">
                <h3 className="font-bold">COMPRADO × RECEBIDO × ANALISADO</h3>
                <div className="mt-4 grid gap-2">
                  {[
                    ["Espécie", purchase?.species, d.species],
                    ["Safra", purchase?.harvest, d.harvest],
                    ["Quantidade", `${purchase?.contractedWeightKg} kg`, `${receivedAfterKg} kg acumulados`],
                    ["Origem", purchase?.originRegion, d.origin],
                    [
                      "Umidade máxima",
                      purchase?.maxMoisturePercent
                        ? `${purchase.maxMoisturePercent}%`
                        : "—",
                      d.moisturePercent
                        ? `${d.moisturePercent}%`
                        : "Aguardando Lab",
                    ],
                    ["Peneira", purchase?.contractedScreen ?? "—", "Aguardando Lab"],
                    ["Defeitos", purchase?.maxDefects != null ? String(purchase.maxDefects) : "—", "Aguardando Lab"],
                    ["Pontuação mínima", purchase?.minimumScore ?? "—", "Aguardando Lab"],
                    ["Qualidade", purchase?.qualityDescription ?? purchase?.qualityCategory ?? "—", "Aguardando Lab"],
                  ].map(([a, b, c]) => (
                    <div
                      key={a}
                      className="grid grid-cols-3 gap-2 rounded-xl bg-stone-50 p-3 text-xs"
                    >
                      <b>{a}</b>
                      <span>{b}</span>
                      <span>{c}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
            {err && (
              <p className="sm:col-span-2 rounded-xl bg-red-50 p-3 text-sm text-red-700">
                {err}
              </p>
            )}
          </div>
        </main>
        <footer className="flex justify-between border-t p-4">
          <button
            disabled={!s}
            onClick={() => setS((x) => x - 1)}
            className="min-h-11 px-3"
          >
            <ArrowLeft className="inline" /> Voltar
          </button>
          {s < 5 ? (
            <Button onClick={() => setS((x) => x + 1)}>
              Continuar <ArrowRight />
            </Button>
          ) : (
            <Button disabled={busy || net <= 0} onClick={submit}>
              <Check />
              Confirmar entrada e gerar lote
            </Button>
          )}
        </footer>
      </div>
    </div>
  );
}
const QUALITY: Record<string, [string, string]> = {
  AWAITING_ANALYSIS: ["⏳ em quarentena", "bg-[#fff4e5] text-[#e76500]"],
  APPROVED: ["✓ aprovado", "bg-[#e7f4ea] text-[#256f3a]"],
  APPROVED_WITH_RESTRICTION: ["✓ aprovado com restrição", "bg-[#e8f1fb] text-[#0a6ed1]"],
  BLOCKED: ["⛔ bloqueado", "bg-[#fde8e8] text-[#aa0808]"],
  REJECTED: ["⛔ recusado", "bg-[#fde8e8] text-[#aa0808]"],
};
export default function Page() {
  const [o, setO] = useState<Opt | null>(null),
    [rows, setRows] = useState<Row[]>([]),
    [open, setOpen] = useState(false),
    [giftOpen, setGiftOpen] = useState(false),
    [msg, setMsg] = useState(""),
    [err, setErr] = useState(""),
    [selectedPurchaseId, setSelectedPurchaseId] = useState(""),
    [tab, setTab] = useState<"WAITING" | "PARTIAL" | "QUARANTINE" | "DONE">("WAITING");
  const load = () =>
    Promise.all([
      req<Opt>(`${API}/options`, { credentials: "include" }),
      req<Row[]>(API, { credentials: "include" }),
      req<{ documents: FiscalDocument[] }>(`${ROOT}/fiscal-inbound`, { credentials: "include" }),
      fetchSessionIdentity(ROOT),
      ])
      .then(async ([a, b, fiscal, identity]) => {
        setO({ ...a, currentUser: identity, fiscalDocuments: fiscal.documents });
        setRows(b);
      })
      .catch((e) => setErr(String(e)));
  useEffect(() => {
    const requestedPurchaseId = new URLSearchParams(window.location.search).get("purchaseId");
    if (requestedPurchaseId) {
      setSelectedPurchaseId(requestedPurchaseId);
      setOpen(true);
      window.history.replaceState({}, "", "/recebimento");
    }
    void load();
  }, []);
  const kg = useMemo(
    () => rows.reduce((s, r) => s + Number(r.netWeightKg), 0),
    [rows],
  );
  const today = new Date(Date.now() - 3 * 3_600_000).toISOString().slice(0, 10);
  const waiting = (o?.purchases ?? []).filter((p) => Number(p.receivedKg) <= 0);
  const partial = (o?.purchases ?? []).filter((p) => Number(p.receivedKg) > 0);
  const toReceive = (o?.purchases ?? []).reduce((sum, p) => sum + Number(p.balanceKg), 0);
  const quarantine = rows.filter((r) => r.qualityStatus === "AWAITING_ANALYSIS");
  const done = rows.filter((r) => r.qualityStatus !== "AWAITING_ANALYSIS");
  const monthRows = rows.filter((r) => (r.confirmedAt ?? "").slice(0, 7) === today.slice(0, 7));
  const monthKg = monthRows.reduce((sum, r) => sum + Number(r.netWeightKg), 0);
  const oldest = quarantine.map((r) => r.confirmedAt).filter(Boolean).sort()[0];
  const oldestDays = oldest ? Math.max(0, Math.round((Date.parse(today) - Date.parse(oldest.slice(0, 10))) / 86_400_000)) : null;
  return (
    <div className="mx-auto max-w-[1280px] text-[#1d2d3e]">
      {msg && <p className="mb-3 rounded-lg border border-[#b9dcc3] bg-[#e7f4ea] px-3 py-2 text-[12.5px] text-[#256f3a]">{msg}</p>}
      {err && <p className="mb-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-[12.5px] text-red-700">{err}</p>}
      <section className="overflow-hidden rounded-xl border border-[#d9e1e8] bg-white">
        <div className="flex flex-wrap items-start justify-between gap-3 px-4 pb-2.5 pt-3.5 sm:px-5">
          <div>
            <p className="text-[11.5px] text-[#556b82]"><Link href="/cafe-verde" className="hover:text-[#0a6ed1]">Compras</Link> › Recebimento</p>
            <h1 className="mt-0.5 text-[21px] font-bold">Recebimento de café verde</h1>
          </div>
          <div className="flex flex-wrap gap-2">
            <button type="button" disabled={!o?.warehouses.length} onClick={() => setGiftOpen(true)} className="inline-flex min-h-9 items-center rounded-lg border border-[#d9e1e8] bg-white px-3 text-[12px] font-bold text-[#0a6ed1] disabled:opacity-40">Receber presente</button>
            <Link href="/compras-cafe-verde" className="inline-flex min-h-9 items-center rounded-lg border border-[#d9e1e8] bg-white px-3 text-[12px] font-bold text-[#0a6ed1]">Compras</Link>
            <button type="button" disabled={!o?.purchases.length} onClick={() => { setSelectedPurchaseId(waiting[0]?.id ?? partial[0]?.id ?? ""); setOpen(true); }} className="inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-[#0e191d] px-3.5 text-[12px] font-bold text-white disabled:opacity-40"><PackageOpen size={14} />Registrar entrada</button>
          </div>
        </div>
        <dl className="grid grid-cols-2 border-t border-[#d9e1e8] lg:grid-cols-4">
          {[
            { label: "A receber", value: `${Math.round(toReceive).toLocaleString("pt-BR")} kg`, note: `${o?.purchases.length ?? 0} compra(s)` },
            { label: "Recebido no mês", value: `${Math.round(monthKg).toLocaleString("pt-BR")} kg`, note: `${monthRows.length} entrada(s)` },
            { label: "Em quarentena", value: String(quarantine.length), note: oldestDays !== null ? `mais antigo há ${oldestDays} dia(s)` : "nenhum lote esperando", warn: quarantine.length > 0 },
            { label: "Saldo físico", value: `${Math.round(kg).toLocaleString("pt-BR")} kg`, note: `${rows.length} entrada(s) registradas` },
          ].map((k) => (
            <div key={k.label} className="border-b border-r border-[#d9e1e8] px-4 py-2.5 lg:border-b-0 lg:last:border-r-0 sm:px-5">
              <dt className="text-[10.5px] font-bold uppercase tracking-[.06em] text-[#556b82]">{k.label}</dt>
              <dd className={`mt-0.5 text-[18px] font-bold ${k.warn ? "text-[#e76500]" : ""}`}>{k.value}</dd>
              <dd className="text-[11.5px] text-[#556b82]">{k.note}</dd>
            </div>
          ))}
        </dl>
        <nav aria-label="Fila de recebimento" className="flex gap-1 overflow-x-auto border-t border-[#d9e1e8] px-2 sm:px-3">
          {([["WAITING", "Aguardando entrada", waiting.length], ["PARTIAL", "Recebimento parcial", partial.length], ["QUARANTINE", "Em quarentena", quarantine.length], ["DONE", "Entradas concluídas", done.length]] as const).map(([key, label, count]) => (
            <button key={key} type="button" onClick={() => setTab(key)} aria-pressed={tab === key} className={`whitespace-nowrap border-b-[3px] px-2.5 py-2 text-[12.5px] font-semibold ${tab === key ? "border-[#0a6ed1] text-[#0a6ed1]" : "border-transparent text-[#556b82] hover:text-[#1d2d3e]"}`}>
              {label}<span className="ml-1.5 rounded-full bg-[#eef1f4] px-1.5 text-[10.5px] text-[#1d2d3e]">{count}</span>
            </button>
          ))}
        </nav>
        <div className="overflow-x-auto">
          {(tab === "WAITING" || tab === "PARTIAL") ? (
            <table className="w-full min-w-[760px] text-[12.5px]">
              <thead><tr className="border-t border-[#d9e1e8] bg-[#f5f6f7] text-left text-[10.5px] uppercase tracking-[.05em] text-[#556b82]"><th className="px-4 py-2 font-bold sm:px-5">Compra</th><th className="px-3 py-2 font-bold">Fornecedor</th><th className="px-3 py-2 font-bold">Café</th><th className="px-3 py-2 text-right font-bold">Contratado</th><th className="px-3 py-2 text-right font-bold">Recebido</th><th className="px-3 py-2 text-right font-bold">Falta</th><th className="px-3 py-2 font-bold">Previsão</th><th className="px-4 py-2 sm:px-5" /></tr></thead>
              <tbody>
                {(tab === "WAITING" ? waiting : partial).length === 0 && <tr><td colSpan={8} className="px-5 py-8 text-center text-[#556b82]">{tab === "WAITING" ? "Nenhuma compra aguardando entrada." : "Nenhuma compra recebida pela metade."}</td></tr>}
                {(tab === "WAITING" ? waiting : partial).map((purchase) => {
                  const late = purchase.expectedAt && purchase.expectedAt.slice(0, 10) < today;
                  return (
                    <tr key={purchase.id} className="border-t border-[#eef1f4] hover:bg-[#f7f9fb]">
                      <td className="px-4 py-2 sm:px-5"><Link href={`/compras-cafe-verde/${purchase.id}`} className="font-bold hover:text-[#0a6ed1]">{purchase.purchaseNumber}</Link><span className="block text-[11px] text-[#556b82]">safra {purchase.harvest}</span></td>
                      <td className="px-3 py-2">{purchase.supplier.name}</td>
                      <td className="px-3 py-2">{[speciesDisplay[purchase.species] ?? displayEnum(purchase.species), purchase.variety ? displayEnum(purchase.variety.toLowerCase()) : null].filter(Boolean).join(" · ")}</td>
                      <td className="px-3 py-2 text-right">{Number(purchase.contractedWeightKg).toLocaleString("pt-BR")} kg<span className="block text-[11px] text-[#556b82]">{purchase.volumeQuantity} volume(s)</span></td>
                      <td className="px-3 py-2 text-right">{Number(purchase.receivedKg).toLocaleString("pt-BR")} kg</td>
                      <td className="px-3 py-2 text-right font-bold">{Number(purchase.balanceKg).toLocaleString("pt-BR")} kg</td>
                      <td className={`px-3 py-2 ${late ? "font-bold text-[#aa0808]" : ""}`}>{purchase.expectedAt ? `${late ? "atrasada · " : ""}${new Date(purchase.expectedAt).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" })}` : "sem data"}</td>
                      <td className="px-4 py-2 text-right sm:px-5"><button type="button" onClick={() => { setSelectedPurchaseId(purchase.id); setOpen(true); }} className="whitespace-nowrap text-[12px] font-bold text-[#0a6ed1] hover:underline">Receber ›</button></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          ) : (
            <table className="w-full min-w-[760px] text-[12.5px]">
              <thead><tr className="border-t border-[#d9e1e8] bg-[#f5f6f7] text-left text-[10.5px] uppercase tracking-[.05em] text-[#556b82]"><th className="px-4 py-2 font-bold sm:px-5">Entrada</th><th className="px-3 py-2 font-bold">Lote</th><th className="px-3 py-2 font-bold">Fornecedor / origem</th><th className="px-3 py-2 text-right font-bold">Peso líquido</th><th className="px-3 py-2 text-right font-bold">Saldo</th><th className="px-3 py-2 font-bold">Data</th><th className="px-3 py-2 font-bold">Qualidade</th><th className="px-4 py-2 sm:px-5" /></tr></thead>
              <tbody>
                {(tab === "QUARANTINE" ? quarantine : done).length === 0 && <tr><td colSpan={8} className="px-5 py-8 text-center text-[#556b82]">{tab === "QUARANTINE" ? "Nenhum lote em quarentena." : "Nenhuma entrada concluída ainda."}</td></tr>}
                {(tab === "QUARANTINE" ? quarantine : done).map((r) => {
                  const q = QUALITY[r.qualityStatus] ?? [r.qualityStatus.toLowerCase(), "bg-stone-100 text-stone-600"];
                  return (
                    <tr key={r.id} className="border-t border-[#eef1f4] hover:bg-[#f7f9fb]">
                      <td className="px-4 py-2 font-bold sm:px-5">{r.receiptNumber}{r.receiptType === "GIFT" && <span className="block text-[11px] font-normal text-[#256f3a]">Presente · sem compra</span>}{r.labSample?.sampleNumber && <span className="block text-[11px] font-normal text-[#556b82]">amostra {r.labSample.sampleNumber}</span>}</td>
                      <td className="px-3 py-2">{r.coffeeLot.code}</td>
                      <td className="px-3 py-2">{r.supplier.name}<span className="block text-[11px] text-[#556b82]">{r.origin}</span></td>
                      <td className="px-3 py-2 text-right">{Number(r.netWeightKg).toLocaleString("pt-BR")} kg</td>
                      <td className="px-3 py-2 text-right">{Math.round(r.stockBalanceKg).toLocaleString("pt-BR")} kg</td>
                      <td className="px-3 py-2">{r.receivedOn ? new Date(r.receivedOn).toLocaleDateString("pt-BR", { timeZone: "UTC" }) : r.confirmedAt ? new Date(r.confirmedAt).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" }) : "—"}</td>
                      <td className="px-3 py-2"><span className={`whitespace-nowrap rounded-full px-2 py-px text-[11px] font-bold ${q[1]}`}>{q[0]}</span></td>
                      <td className="px-4 py-2 text-right sm:px-5"><Link href={r.qualityStatus === "AWAITING_ANALYSIS" ? "/laboratorio" : `/estoque?lot=${r.coffeeLot.id}`} className="whitespace-nowrap text-[12px] font-bold text-[#0a6ed1] hover:underline">{r.qualityStatus === "AWAITING_ANALYSIS" ? "Analisar ›" : "Ver lote ›"}</Link></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
      </section>
      {giftOpen && o && <GiftReceiptForm warehouses={o.warehouses} suppliers={o.suppliers} close={() => setGiftOpen(false)} done={(result) => { setGiftOpen(false); setTab("QUARANTINE"); setMsg(`${result.receiptNumber} · ${result.lotCode} · presente registrado em quarentena, sem compra nem conta a pagar.`); void load(); }} />}
      {open && o && o.purchases.length > 0 && (
        <Wizard
          o={o}
          initialPurchaseId={selectedPurchaseId}
          close={() => setOpen(false)}
          done={(x: ReceiptResult) => {
            setOpen(false);
            setMsg(
              `${x.receiptNumber} · ${x.lotCode} · ${x.sampleNumber} criados em quarentena.`,
            );
            void load();
          }}
        />
      )}
    </div>
  );
}
