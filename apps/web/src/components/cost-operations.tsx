"use client";
/* eslint-disable @typescript-eslint/no-explicit-any, react-hooks/exhaustive-deps */

import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { AlertTriangle, CheckCircle2, Plus } from "lucide-react";
import { Badge, Card } from "@bbos/ui";
import Link from "next/link";
import { CostNavigation } from "./cost-navigation";
import { getApiBaseUrl } from "@/lib/api-url";

const API = `${getApiBaseUrl()}/costing`;
const brl = new Intl.NumberFormat("pt-BR", {
  style: "currency",
  currency: "BRL",
});
const costFetch = (input: RequestInfo | URL, init: RequestInit = {}) =>
  fetch(input, { credentials: "include", cache: "no-store", ...init });
type Mode =
  "events" | "centers" | "machines" | "tariffs" | "allocations" | "closings";
type Option = {
  id: string;
  name: string;
  code?: string;
  sku?: string;
  line?: string;
  grams?: number;
  productVariantId?: string;
};
type Options = {
  companyId: string;
  centers: Option[];
  suppliers: Option[];
  resources: Option[];
  orders: Option[];
  variants: Option[];
};

export function CostOperations({ mode }: { mode: Mode }) {
  const [options, setOptions] = useState<Options | null>(null);
  const [items, setItems] = useState<any[]>([]);
  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const endpoint =
    mode === "events"
      ? "events"
      : mode === "centers"
        ? "cost-centers"
        : mode === "machines"
          ? "resources"
          : mode === "tariffs"
            ? "tariffs"
            : mode === "allocations"
              ? "allocation-rules"
              : "periods";
  const reload = async () => {
    setLoading(true);
    setLoadError(false);
    try {
      const [o, r] = await Promise.all([
        costFetch(`${API}/options`),
        costFetch(`${API}/${endpoint}`),
      ]);
      if (!o.ok || !r.ok) throw new Error("costing-unavailable");
      setOptions(await o.json());
      setItems(await r.json());
    } catch {
      setLoadError(true);
    } finally {
      setLoading(false);
    }
  };
  useEffect(() => {
    void reload();
  }, [endpoint]);
  const notify = (value: string) => {
    setMessage(value);
    setTimeout(() => setMessage(""), 3500);
  };
  return (
    <div className="mx-auto max-w-[1600px]">
      <Header mode={mode} />
      <CostNavigation />
      {message && (
        <div className="mt-4 rounded-xl border border-forest-100 bg-forest-50 p-3 text-xs font-semibold text-forest-900">
          {message}
        </div>
      )}
      {loading ? (
        <Card className="mt-6 p-8 text-sm text-stone-500">
          Carregando dados operacionais…
        </Card>
      ) : loadError ? (
        <Card className="mt-6 border-amber-200 bg-amber-50 p-6 text-sm text-amber-900">
          <strong>Dados de custos indisponíveis.</strong>
          <p className="mt-1 text-xs">
            O BBOS não substituiu a falha por valores zerados. Verifique a
            conexão e tente novamente.
          </p>
          <button
            onClick={() => void reload()}
            className="mt-4 rounded-xl border border-amber-300 px-3 py-2 text-xs font-bold"
          >
            Tentar novamente
          </button>
        </Card>
      ) : (
        <>
          {mode === "events" && (
            <Events
              options={options}
              items={items}
              reload={reload}
              notify={notify}
            />
          )}{" "}
          {mode === "centers" && <Centers items={items} />}{" "}
          {mode === "machines" && (
            <Machines
              options={options}
              items={items}
              reload={reload}
              notify={notify}
            />
          )}{" "}
          {mode === "tariffs" && (
            <Tariffs
              options={options}
              items={items}
              reload={reload}
              notify={notify}
            />
          )}{" "}
          {mode === "allocations" && (
            <Allocations
              options={options}
              items={items}
              reload={reload}
              notify={notify}
            />
          )}{" "}
          {mode === "closings" && (
            <Closings
              options={options}
              items={items}
              reload={reload}
              notify={notify}
            />
          )}{" "}
        </>
      )}
    </div>
  );
}

function Header({ mode }: { mode: Mode }) {
  const names = {
    events: "Lançamentos",
    centers: "Centros de Custo",
    machines: "Máquinas e Equipamentos",
    tariffs: "Tarifas",
    allocations: "Rateios",
    closings: "Fechamentos",
  };
  return (
    <header>
      <p className="text-[10px] font-bold uppercase tracking-[.16em] text-forest-700">
        Cost Engine • camada operacional
      </p>
      <h1 className="mt-1 text-3xl font-bold">{names[mode]}</h1>
      <p className="mt-2 text-sm text-stone-600">
        Custos industriais compreensíveis, rastreáveis e prontos para ação.
      </p>
    </header>
  );
}
const field =
  "w-full rounded-xl border border-[#E1E6E4] bg-white px-3 py-2.5 text-sm outline-none focus:border-forest-500";

function Events({
  options,
  items,
  reload,
  notify,
}: {
  options: Options | null;
  items: any[];
  reload: () => Promise<void>;
  notify: (s: string) => void;
}) {
  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!options) return;
    const f = new FormData(e.currentTarget);
    const body = {
      companyId: options.companyId,
      occurredAt: f.get("date"),
      competenceAt: f.get("competence"),
      description: f.get("description"),
      type: f.get("type"),
      nature: f.get("nature"),
      costCenterId: f.get("center"),
      supplierId: f.get("supplier") || undefined,
      amount: Number(f.get("amount")),
      quantityBasis: f.get("quantity") ? Number(f.get("quantity")) : undefined,
      unit: f.get("unit") || undefined,
      productionOrderId: f.get("order") || undefined,
      productVariantId: f.get("variant") || undefined,
      resourceId: f.get("resource") || undefined,
      notes: f.get("notes") || undefined,
    };
    const r = await costFetch(`${API}/events`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });
    if (!r.ok)
      return notify(
        (await r.json()).message ?? "Não foi possível lançar o custo.",
      );
    e.currentTarget.reset();
    notify("Lançamento registrado com rastreabilidade.");
    await reload();
  };
  return (
    <>
      <div className="mt-6 flex flex-col gap-3 rounded-2xl border border-violet-100 bg-violet-50 p-4 text-sm text-violet-950 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="font-bold">
            Despesas gerais são lançadas no Financeiro
          </p>
          <p className="mt-1 text-xs leading-5 text-violet-800">
            Use esta tela apenas para medições e custos industriais sem conta a
            pagar. Água, energia, aluguel e demais contas entram uma única vez
            no fluxo financeiro integrado.
          </p>
        </div>
        <Link
          href="/financeiro/pagar"
          data-bbos-write-action
          className="inline-flex min-h-11 shrink-0 items-center justify-center rounded-xl bg-violet-900 px-4 text-xs font-bold text-white"
        >
          Lançar despesa
        </Link>
      </div>
      <Card className="mt-6 p-5">
        <Section
          title="Novo lançamento"
          subtitle="Registre somente medições industriais que não tenham uma conta a pagar."
        />
        <form
          onSubmit={submit}
          className="mt-4 grid gap-3 md:grid-cols-3 xl:grid-cols-4"
        >
          <Input name="date" type="date" label="Data" required />
          <Input name="competence" type="date" label="Competência" required />
          <Input
            name="description"
            label="Descrição"
            placeholder="Ex.: Conta de energia — agosto"
            required
          />
          <Select
            name="type"
            label="Categoria"
            values={[
              "ENERGY",
              "WATER",
              "GAS",
              "PACKAGING",
              "SUPPLIES",
              "MAINTENANCE",
              "LABOR",
              "DEPRECIATION",
              "RENT",
              "LOGISTICS",
              "TECHNOLOGY",
              "ADMINISTRATIVE",
              "COMMERCIAL",
              "OTHER",
            ]}
          />
          <Select
            name="nature"
            label="Tipo de custo"
            values={["DIRECT", "INDIRECT_INDUSTRIAL", "CORPORATE"]}
          />
          <SelectOptions
            name="center"
            label="Centro de custo"
            items={options?.centers ?? []}
            required
          />
          <SelectOptions
            name="supplier"
            label="Fornecedor (opcional)"
            items={options?.suppliers ?? []}
          />
          <Input
            name="amount"
            type="number"
            step="0.01"
            label="Valor R$"
            required
          />
          <Input
            name="quantity"
            type="number"
            step="0.001"
            label="Quantidade (opcional)"
          />
          <Input name="unit" label="Unidade" placeholder="kWh, kg, h…" />
          <SelectOptions
            name="order"
            label="OP (opcional)"
            items={options?.orders ?? []}
          />
          <SelectOptions
            name="variant"
            label="SKU (opcional)"
            items={options?.variants ?? []}
          />
          <SelectOptions
            name="resource"
            label="Máquina (opcional)"
            items={options?.resources ?? []}
          />
          <Input name="notes" label="Observação" />
          <button className="flex items-center justify-center gap-2 rounded-xl bg-forest-900 px-4 py-2.5 text-sm font-bold text-white">
            <Plus size={15} />
            Registrar custo
          </button>
        </form>
      </Card>
      <List title="Lançamentos recentes">
        {items.map((i) => (
          <Row
            key={i.id}
            title={i.description}
            subtitle={`${i.costCenter?.name ?? "Sem centro"} • ${i.type} • ${i.nature}`}
            value={brl.format(Number(i.amount))}
          />
        ))}
      </List>
    </>
  );
}

function Centers({ items }: { items: any[] }) {
  return (
    <List title="Estrutura oficial de centros">
      {items.map((i) => (
        <Row
          key={i.id}
          title={`${i.code} · ${i.name}`}
          subtitle={`${i.category} • Rateio: ${i.allocationMethod} • ${i.resources} recurso(s)`}
          value={`${brl.format(i.actual)} / ${brl.format(i.budget)}`}
          badge={i.active ? "Ativo" : "Inativo"}
        />
      ))}
    </List>
  );
}

const newMachine = {
  id: "",
  isNew: true,
  name: "",
  input: { usefulLifeMonths: 120, expectedProductiveHoursPerMonth: 40 },
};

function Machines({
  options,
  items,
  reload,
  notify,
}: {
  options: Options | null;
  items: any[];
  reload: () => Promise<void>;
  notify: (s: string) => void;
}) {
  const [selected, setSelected] = useState<any | null>(null);
  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!selected) return;
    const f = new FormData(e.currentTarget);
    const body = Object.fromEntries(
      [
        "purchaseValue",
        "residualValue",
        "usefulLifeMonths",
        "expectedProductiveHours",
        "maintenanceCostEstimate",
        "energyConsumption",
        "energyRatePerKwh",
        "gasConsumption",
        "gasRatePerUnit",
        "otherHourlyCost",
      ].map((k) => [k, Number(f.get(k))]),
    ) as Record<string, unknown>;
    body.fundingSource = f.get("fundingSource") || "COMPANY";
    if (selected.isNew) {
      body.name = String(f.get("name") ?? "").trim();
      body.code = String(f.get("code") ?? "").trim();
      body.costCenterId = f.get("center");
    }
    const r = await costFetch(
      selected.isNew ? `${API}/resources` : `${API}/resources/${selected.id}`,
      {
        method: selected.isNew ? "POST" : "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
      },
    );
    if (!r.ok) {
      const problem = await r.json().catch(() => null);
      return notify(problem?.message ?? "Revise os parâmetros informados.");
    }
    setSelected(null);
    notify(
      selected.isNew
        ? "Máquina cadastrada; custo/hora calculado."
        : "Parâmetros salvos; custo/hora recalculado.",
    );
    await reload();
  };
  return (
    <>
      <div className="mt-6 flex justify-end">
        <button
          onClick={() => setSelected({ ...newMachine })}
          className="inline-flex items-center gap-2 rounded-xl bg-forest-900 px-4 py-2.5 text-sm font-bold text-white"
        >
          <Plus size={16} /> Cadastrar máquina
        </button>
      </div>
      <div className="mt-4 grid gap-4 xl:grid-cols-2">
        {items.map((i) => (
          <Card key={i.id} className="p-5">
            <div className="flex justify-between">
              <div>
                <h2 className="font-bold">{i.name}</h2>
                <p className="text-xs text-stone-500">
                  {i.code} • {i.costCenter}
                  {i.fundingSource === "PARTNER_CONTRIBUTION" && " • Aporte do sócio"}
                </p>
              </div>
              <strong>{brl.format(i.cost.totalPerHour)}/h</strong>
            </div>
            <div className="mt-4 grid grid-cols-2 gap-3 text-xs sm:grid-cols-5">
              {[
                ["Depreciação", i.cost.depreciationPerHour],
                ["Manutenção", i.cost.maintenancePerHour],
                ["Energia", i.cost.energyPerHour],
                ["Gás", i.cost.gasPerHour],
                ["Outros", i.cost.otherPerHour],
              ].map(([l, v]) => (
                <div key={String(l)}>
                  <p className="text-stone-500">{l}</p>
                  <b>{brl.format(Number(v))}</b>
                </div>
              ))}
            </div>
            <button
              onClick={() => setSelected(i)}
              className="mt-4 text-xs font-bold text-forest-800"
            >
              Editar parâmetros →
            </button>
          </Card>
        ))}
      </div>
      {selected && (
        <Card className="mt-4 p-5">
          <Section
            title={
              selected.isNew
                ? "Nova máquina ou equipamento"
                : `Parâmetros · ${selected.name}`
            }
            subtitle={
              selected.isNew
                ? "Use o valor da nota fiscal. Depreciação e manutenção permanecem separadas."
                : "Depreciação e manutenção permanecem separadas."
            }
          />
          <form
            key={selected.id || "new"}
            onSubmit={submit}
            className="mt-4 grid gap-3 md:grid-cols-3"
          >
            {selected.isNew && (
              <>
                <Input
                  name="name"
                  label="Nome"
                  required
                  minLength={2}
                  placeholder="Ex.: Dosadora e seladora"
                />
                <SelectOptions
                  name="center"
                  label="Centro de custo"
                  items={options?.centers ?? []}
                  required
                />
                <Input
                  name="code"
                  label="Código (opcional)"
                  placeholder="Gerado sozinho se vazio"
                />
              </>
            )}
            {(
              [
                ["purchaseValue", "purchaseValue", "Aquisição"],
                ["residualValue", "residualValue", "Residual"],
                ["usefulLifeMonths", "usefulLifeMonths", "Vida útil (meses)"],
                [
                  "expectedProductiveHours",
                  "expectedProductiveHoursPerMonth",
                  "Horas produtivas/mês",
                ],
                [
                  "maintenanceCostEstimate",
                  "maintenanceCostEstimatePerMonth",
                  "Manutenção/mês",
                ],
                [
                  "energyConsumption",
                  "energyConsumptionKwhPerHour",
                  "Consumo kWh/h",
                ],
                ["energyRatePerKwh", "energyRatePerKwh", "Tarifa R$/kWh"],
                ["gasConsumption", "gasConsumptionPerHour", "Consumo gás kg/h"],
                ["gasRatePerUnit", "gasRatePerUnit", "Tarifa gás R$/kg"],
                ["otherHourlyCost", "otherHourlyCosts", "Outros/h"],
              ] as const
            ).map(([n, inputKey, l]) => (
              <Input
                key={n}
                name={n}
                label={l}
                type="number"
                step="0.0001"
                defaultValue={selected.input[inputKey] ?? 0}
              />
            ))}
            <label className="text-xs font-semibold text-stone-700">
              Origem
              <select
                name="fundingSource"
                defaultValue={selected.fundingSource ?? "COMPANY"}
                className={`${field} mt-1.5`}
              >
                <option value="COMPANY">Comprada pela empresa</option>
                <option value="PARTNER_CONTRIBUTION">Aporte do sócio (sem conta a pagar)</option>
              </select>
            </label>
            <div className="flex gap-2">
              <button className="flex-1 rounded-xl bg-forest-900 px-4 py-2.5 text-sm font-bold text-white">
                {selected.isNew ? "Cadastrar e calcular" : "Salvar e recalcular"}
              </button>
              <button
                type="button"
                onClick={() => setSelected(null)}
                className="rounded-xl border border-stone-300 px-4 py-2.5 text-sm font-bold"
              >
                Cancelar
              </button>
            </div>
          </form>
        </Card>
      )}
    </>
  );
}

function Tariffs({
  options,
  items,
  reload,
  notify,
}: {
  options: Options | null;
  items: any[];
  reload: () => Promise<void>;
  notify: (s: string) => void;
}) {
  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!options) return;
    const f = new FormData(e.currentTarget);
    const body = {
      companyId: options.companyId,
      type: f.get("type"),
      name: f.get("name"),
      unit: f.get("unit"),
      value: Number(f.get("value")),
      validFrom: f.get("from"),
      validUntil: f.get("until") || undefined,
      costCenterId: f.get("center"),
      supplierId: f.get("supplier") || undefined,
      resourceId: f.get("resource") || undefined,
    };
    const r = await costFetch(`${API}/tariffs`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });
    if (!r.ok) return notify((await r.json()).message ?? "Tarifa inválida.");
    e.currentTarget.reset();
    notify("Nova versão de tarifa criada; histórico preservado.");
    await reload();
  };
  return (
    <>
      <Card className="mt-6 p-5">
        <Section
          title="Nova versão de tarifa"
          subtitle="Uma nova vigência encerra a anterior sem sobrescrever o histórico."
        />
        <form onSubmit={submit} className="mt-4 grid gap-3 md:grid-cols-3">
          <Select
            name="type"
            label="Tipo"
            values={["ENERGY", "GAS", "LABOR", "OTHER"]}
          />
          <Input
            name="name"
            label="Nome"
            placeholder="Energia convencional"
            required
          />
          <Input name="unit" label="Unidade" placeholder="R$/kWh" required />
          <Input
            name="value"
            type="number"
            step="0.000001"
            label="Valor"
            required
          />
          <Input name="from" type="date" label="Início da vigência" required />
          <Input name="until" type="date" label="Fim (opcional)" />
          <SelectOptions
            name="center"
            label="Centro de custo"
            items={options?.centers ?? []}
            required
          />
          <SelectOptions
            name="supplier"
            label="Fornecedor"
            items={options?.suppliers ?? []}
          />
          <SelectOptions
            name="resource"
            label="Máquina"
            items={options?.resources ?? []}
          />
          <button className="rounded-xl bg-forest-900 px-4 py-2.5 text-sm font-bold text-white">
            Criar versão
          </button>
        </form>
      </Card>
      <List title="Histórico de tarifas">
        {items.map((i) => (
          <Row
            key={i.id}
            title={i.name}
            subtitle={`${i.type} • ${i.unit} • desde ${new Date(i.validFrom).toLocaleDateString("pt-BR")} • ${i.costCenter.name}`}
            value={Number(i.value).toLocaleString("pt-BR", {
              minimumFractionDigits: 4,
            })}
            badge={i.active ? "Ativa" : "Histórica"}
          />
        ))}
      </List>
    </>
  );
}

function Allocations({
  options,
  items,
  reload,
  notify,
}: {
  options: Options | null;
  items: any[];
  reload: () => Promise<void>;
  notify: (s: string) => void;
}) {
  const [periods, setPeriods] = useState<any[]>([]);
  useEffect(() => {
    void costFetch(`${API}/periods`)
      .then((r) => r.json())
      .then(setPeriods);
  }, []);
  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!options) return;
    const f = new FormData(e.currentTarget);
    const destination = String(f.get("destination"));
    const method = String(f.get("method"));
    const body = {
      companyId: options.companyId,
      periodId: f.get("period"),
      costCenterId: f.get("center"),
      origin: f.get("origin"),
      method,
      baseAmount: Number(f.get("amount")),
      destinations: [
        {
          id: destination,
          baseValue: method === "FIXED_PERCENTAGE" ? 100 : 1,
          fixedPercentage: method === "FIXED_PERCENTAGE" ? 100 : undefined,
        },
      ],
    };
    const r = await costFetch(`${API}/allocation-rules`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });
    if (!r.ok) return notify((await r.json()).message ?? "Rateio inválido.");
    notify("Regra de distribuição criada com memória de cálculo.");
    await reload();
  };
  return (
    <>
      <Card className="mt-6 p-5">
        <Section
          title="Distribuir custo"
          subtitle="Defina origem, critério, base e destino sem perder a memória."
        />
        <form onSubmit={submit} className="mt-4 grid gap-3 md:grid-cols-3">
          <SelectRaw
            name="period"
            label="Período"
            items={periods.map((p) => ({
              id: p.id,
              label: `${p.name ?? p.code} · ${p.status}`,
            }))}
          />
          <SelectOptions
            name="center"
            label="Origem / centro"
            items={options?.centers ?? []}
            required
          />
          <Input name="origin" label="Custo de origem" required />
          <Select
            name="method"
            label="Critério"
            values={[
              "KG_PRODUCED",
              "MACHINE_HOURS",
              "LABOR_HOURS",
              "ENERGY_CONSUMPTION",
              "AREA",
              "REVENUE",
              "FIXED_PERCENTAGE",
              "UNITS_PRODUCED",
            ]}
          />
          <Input
            name="amount"
            type="number"
            step="0.01"
            label="Valor a distribuir"
            required
          />
          <SelectOptions
            name="destination"
            label="Destino (SKU)"
            items={options?.variants ?? []}
            required
          />
          <button className="rounded-xl bg-forest-900 px-4 py-2.5 text-sm font-bold text-white">
            Distribuir custo
          </button>
        </form>
      </Card>
      <List title="Regras e memória de distribuição">
        {items.map((i) => (
          <Row
            key={i.id}
            title={i.origin}
            subtitle={`${i.costCenter.name} → ${i.method} → ${(i.destinations as any[]).length} destino(s)`}
            value={brl.format(Number(i.baseAmount))}
            badge={i.status}
          />
        ))}
      </List>
    </>
  );
}

function Closings({
  options,
  items,
  reload,
  notify,
}: {
  options: Options | null;
  items: any[];
  reload: () => Promise<void>;
  notify: (s: string) => void;
}) {
  const [checks, setChecks] = useState<Record<string, any>>({});
  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!options) return;
    const f = new FormData(e.currentTarget);
    const r = await costFetch(`${API}/periods`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        companyId: options.companyId,
        code: f.get("code"),
        name: f.get("name"),
        startsAt: f.get("from"),
        endsAt: f.get("until"),
      }),
    });
    if (!r.ok) return notify((await r.json()).message ?? "Período inválido.");
    e.currentTarget.reset();
    notify("Período aberto.");
    await reload();
  };
  const action = async (
    id: string,
    type: "preflight" | "calculate" | "close",
  ) => {
    const r = await costFetch(`${API}/periods/${id}/${type}`, {
      method: type === "preflight" ? "GET" : "POST",
    });
    const data = await r.json();
    if (type === "preflight") setChecks((c) => ({ ...c, [id]: data }));
    else if (!r.ok)
      notify(data.message?.message ?? data.message ?? "Ação bloqueada.");
    else {
      notify(
        type === "close"
          ? "Mês fechado e snapshot preservado."
          : "Cálculo concluído; período em revisão.",
      );
      await reload();
    }
  };
  return (
    <>
      <Card className="mt-6 p-5">
        <Section
          title="Abrir mês"
          subtitle="Períodos fechados permanecem imutáveis e auditáveis."
        />
        <form onSubmit={submit} className="mt-4 grid gap-3 md:grid-cols-5">
          <Input name="name" label="Nome" placeholder="Agosto/2026" required />
          <Input name="code" label="Código" placeholder="2026-08" required />
          <Input name="from" type="date" label="Início" required />
          <Input name="until" type="date" label="Fim" required />
          <button className="rounded-xl bg-forest-900 px-4 py-2.5 text-sm font-bold text-white">
            Abrir período
          </button>
        </form>
      </Card>
      <div className="mt-6 space-y-4">
        {items.map((i) => (
          <Card key={i.id} className="p-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="font-bold">{i.name ?? i.code}</h2>
                <p className="text-xs text-stone-500">
                  {new Date(i.startsAt).toLocaleDateString("pt-BR")} —{" "}
                  {new Date(i.endsAt).toLocaleDateString("pt-BR")} •{" "}
                  {i.snapshots.length} snapshot(s)
                </p>
              </div>
              <Badge
                tone={
                  i.status === "CLOSED"
                    ? "neutral"
                    : i.status === "REVIEW"
                      ? "warning"
                      : "success"
                }
              >
                {i.status}
              </Badge>
            </div>
            <div className="mt-4 flex flex-wrap gap-2">
              <button
                onClick={() => action(i.id, "preflight")}
                className="rounded-xl border px-3 py-2 text-xs font-bold"
              >
                Verificar inconsistências
              </button>
              {i.status !== "CLOSED" && (
                <button
                  onClick={() => action(i.id, "calculate")}
                  className="rounded-xl border border-forest-200 bg-forest-50 px-3 py-2 text-xs font-bold text-forest-900"
                >
                  Calcular custos
                </button>
              )}
              {i.status === "REVIEW" && (
                <button
                  onClick={() => action(i.id, "close")}
                  className="rounded-xl bg-forest-900 px-3 py-2 text-xs font-bold text-white"
                >
                  Fechar mês
                </button>
              )}
            </div>
            {checks[i.id] && (
              <div className="mt-4 space-y-2">
                {checks[i.id].issues.length === 0 ? (
                  <p className="flex items-center gap-2 text-xs font-semibold text-emerald-700">
                    <CheckCircle2 size={15} />
                    Pronto para fechamento.
                  </p>
                ) : (
                  checks[i.id].issues.map((x: any) => (
                    <p
                      key={x.code}
                      className="flex items-center gap-2 rounded-lg bg-red-50 p-2 text-xs text-red-800"
                    >
                      <AlertTriangle size={14} />
                      {x.message}
                    </p>
                  ))
                )}
              </div>
            )}
          </Card>
        ))}
      </div>
    </>
  );
}

function List({ title, children }: { title: string; children: ReactNode }) {
  return (
    <Card className="mt-6 p-5">
      <Section title={title} subtitle="Dados persistidos no Cost Engine" />
      <div className="mt-4 divide-y divide-[#E8ECEB]">{children}</div>
    </Card>
  );
}
function Row({
  title,
  subtitle,
  value,
  badge,
}: {
  title: string;
  subtitle: string;
  value: string;
  badge?: string;
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 py-3">
      <div>
        <p className="text-sm font-semibold">{title}</p>
        <p className="mt-1 text-xs text-stone-500">{subtitle}</p>
      </div>
      <div className="flex items-center gap-3">
        <strong className="text-sm">{value}</strong>
        {badge && (
          <Badge
            tone={
              badge === "Ativo" || badge === "Ativa" || badge === "ACTIVE"
                ? "success"
                : "neutral"
            }
          >
            {badge}
          </Badge>
        )}
      </div>
    </div>
  );
}
function Section({ title, subtitle }: { title: string; subtitle: string }) {
  return (
    <div>
      <h2 className="text-base font-bold">{title}</h2>
      <p className="mt-1 text-xs text-stone-500">{subtitle}</p>
    </div>
  );
}
function Input({
  label,
  ...props
}: {
  label: string;
  name: string;
  [key: string]: any;
}) {
  return (
    <label className="text-xs font-semibold text-stone-700">
      {label}
      <input {...props} className={`${field} mt-1.5`} />
    </label>
  );
}
function Select({
  name,
  label,
  values,
}: {
  name: string;
  label: string;
  values: string[];
}) {
  return (
    <label className="text-xs font-semibold text-stone-700">
      {label}
      <select name={name} className={`${field} mt-1.5`}>
        {values.map((v) => (
          <option key={v} value={v}>
            {v.replaceAll("_", " ")}
          </option>
        ))}
      </select>
    </label>
  );
}
function SelectOptions({
  name,
  label,
  items,
  required = false,
}: {
  name: string;
  label: string;
  items: Option[];
  required?: boolean;
}) {
  return (
    <SelectRaw
      name={name}
      label={label}
      required={required}
      items={items.map((i) => ({
        id: i.id,
        label: i.sku
          ? `${i.name} · ${i.sku}`
          : `${i.code ? `${i.code} · ` : ""}${i.name ?? i.id}`,
      }))}
    />
  );
}
function SelectRaw({
  name,
  label,
  items,
  required = false,
}: {
  name: string;
  label: string;
  items: Array<{ id: string; label: string }>;
  required?: boolean;
}) {
  return (
    <label className="text-xs font-semibold text-stone-700">
      {label}
      <select name={name} required={required} className={`${field} mt-1.5`}>
        <option value="">Selecione</option>
        {items.map((i) => (
          <option key={i.id} value={i.id}>
            {i.label}
          </option>
        ))}
      </select>
    </label>
  );
}
