"use client";

import * as React from "react";
import Link from "next/link";
import { Plus, Save, Send, SlidersHorizontal, Trash2 } from "lucide-react";
import { applyActuals, computePlan, type PlanningActuals, type PlanningAssumptions, type PlanningMonthStatus, type PlanningResult } from "@bbos/shared";
import { formatPlanningNumber, parsePlanningNumber } from "@/lib/planning-number";
import { planningExpenseBreakdown } from "@/lib/planning-drilldown";
import { getApiBaseUrl } from "@/lib/api-url";

/**
 * Assistente de planejamento (padrão SAP, com o melhor de cada sistema):
 * versões e árvore de metas (SAP), DRE projetada mês a mês (Oracle), pessoas
 * com salário, encargos e mês de início (Workday), cenários e recálculo na
 * hora (Anaplan). Linhas e canais com sazonalidade de cada canal.
 */

type Channel = { key: string; label: string; revenue12m: number; sharePercent: number; monthly: number[]; seasonality: number[] };
type Line = { line: string; revenue: number; kg: number; pricePerKg: number | null; marginPercent: number | null };
type Scenario = { id: string; name: string; kind: string; status: string; assumptions: PlanningAssumptions; appliedAt: string | null; updatedByName: string | null; updatedAt: string };
type PlanningData = {
  year: number;
  history: {
    window: string;
    revenue12m: number;
    /** Meses com venda nos últimos 12; com menos de 12 a receita do ano vem do ritmo dos últimos 90 dias. */
    monthsWithData?: number;
    monthly: number[];
    seasonality: number[];
    channels: Channel[];
    marginPercent: number | null;
    fixed: { rent: number; marketing: number; payroll: number; other: number };
    fixedItems?: Array<{ label: string; category: string; group: "rent" | "marketing" | "payroll" | "other"; monthly: number; source: "cadastro" | "media-90-dias" }>;
    monthlyRevenue90: number;
    lines: Line[];
    previousYear: Array<number | null>;
    baseline: { lockedAt: string; lockedBy: string | null } | null;
  };
  fiscalBasis?: {
    available: boolean; confirmedRevenue: number; authorizedSales: number; pendingAmount: number; cancelledAmount: number; otherAmount: number;
    monthly: Array<{ month: string; confirmed: number; commercial: number; difference: number }>; costStatus: "ESTIMATED";
  };
  expenseEntries?: Array<{ month: number; category: string; total: number }>;
  actuals?: PlanningActuals;
  currentMonthBasis?: { day: number; large: { count: number; total: number }; threshold: number } | null;
  scenarios: Scenario[];
};

const API = () => `${getApiBaseUrl()}/bi/planning`;
const MONTHS = ["Jan", "Fev", "Mar", "Abr", "Mai", "Jun", "Jul", "Ago", "Set", "Out", "Nov", "Dez"];
const MONTHS_LONG = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
const VIOLET = "#6b4fbb";
const LINE_LABEL: Record<string, string> = { SUPERIOR: "Superior", GOURMET: "Gourmet", CLASSICOS: "Clássicos", EPICOS: "Épicos", RAROS: "Raros", GREEN_COFFEE: "Café verde" };
/** Paleta categórica validada (ordem fixa). */
const PALETTE = ["#257de0", "#f47230", "#00b894", "#f2a600", "#ee7fac", "#6a4ce2"];
const OTHER = "#a8a29e";
const brl = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 0 });
const brlK = (v: number) => (Math.abs(v) >= 1_000_000 ? `R$ ${(v / 1_000_000).toLocaleString("pt-BR", { maximumFractionDigits: 2 })} mi` : Math.abs(v) >= 1000 ? `R$ ${Math.round(v / 1000).toLocaleString("pt-BR")} mil` : brl(v));
const KEY_DATES: Record<number, string> = { 1: "Férias · recompra da carteira", 2: "Carnaval · kits para eventos", 3: "Volta às aulas e aos escritórios", 4: "Páscoa · presentes", 5: "Dia das Mães · Épicos e Raros", 6: "Dia dos Namorados · kits", 8: "Dia dos Pais · presentes", 10: "Dia Internacional do Café (1/10)", 11: "Black Friday · loja e Mercado Livre", 12: "Natal · cestas e corporativo" };
const SCENARIOS = [
  { kind: "PESSIMISTIC", label: "Pessimista", factor: 0.85, delta: -2 },
  { kind: "BASE", label: "Base", factor: 1, delta: 0 },
  { kind: "OPTIMISTIC", label: "Otimista", factor: 1.15, delta: 1 },
] as const;

function defaultsFrom(data: PlanningData): PlanningAssumptions {
  const h = data.history;
  const lineTotal = h.lines.reduce((t, l) => t + l.revenue, 0);
  return {
    revenueMode: "revenue",
    annualRevenue: Math.round(((h.monthsWithData ?? 12) < 12 || !h.revenue12m ? h.monthlyRevenue90 * 12 : h.revenue12m) / 1000) * 1000,
    desiredMonthlyProfit: 0,
    contributionMarginPercent: h.marginPercent ?? 40,
    proLaboreMonthly: 0,
    people: [],
    // Uma linha por despesa fixa cadastrada (ou média de 90 dias); marketing vai no campo próprio.
    expenses: h.fixedItems?.length
      ? h.fixedItems.filter((f) => f.group !== "marketing").map((f, i) => ({ id: `fx-${i}`, label: f.category, monthly: Math.round(f.monthly) }))
      : [
          ...(h.fixed.rent ? [{ id: "rent", label: "Aluguel", monthly: h.fixed.rent }] : []),
          ...(h.fixed.other ? [{ id: "other", label: "Outras despesas fixas", monthly: h.fixed.other }] : []),
        ],
    marketingMonthly: h.fixed.marketing || 0,
    marketingPercentOfRevenue: 0,
    seasonality: h.seasonality,
    lines: h.lines.map((l) => ({ key: l.line, label: LINE_LABEL[l.line] ?? l.line, sharePercent: lineTotal > 0 ? Math.round((l.revenue / lineTotal) * 1000) / 10 : 0, pricePerKg: l.pricePerKg, marginPercent: l.marginPercent })),
    channels: h.channels.map((c) => ({ key: c.key, label: c.label, sharePercent: c.sharePercent, weights: c.seasonality })),
    scenarioRevenueFactor: 1,
    scenarioMarginDelta: 0,
  };
}

/** focus="result": aba só de leitura do resultado projetado (DRE), sem as abas de premissas. */
export function PlanningAssistant({ focus }: { focus?: "result" } = {}) {
  const nowYear = new Date(Date.now() - 3 * 3_600_000).getUTCFullYear();
  // O resultado projetado abre no ano corrente; o assistente, no próximo ano a planejar.
  const [year, setYear] = React.useState(focus === "result" ? nowYear : nowYear + 1);
  const [data, setData] = React.useState<PlanningData | null>(null);
  const [error, setError] = React.useState("");
  const [message, setMessage] = React.useState("");
  const [busy, setBusy] = React.useState("");
  const [name, setName] = React.useState("Base");
  const [kind, setKind] = React.useState("BASE");
  const [a, setA] = React.useState<PlanningAssumptions | null>(null);
  const [dirty, setDirty] = React.useState(false);
  const [tab, setTab] = React.useState<"dre" | "receita" | "pessoas" | "despesas" | "sazonalidade" | "cenarios">("dre");

  const load = React.useCallback(async (y: number, keepName?: string) => {
    setError("");
    try {
      const response = await fetch(`${API()}?year=${y}`, { credentials: "include", cache: "no-store" });
      if (!response.ok) throw new Error(response.status === 403 ? "O planejamento é só para a diretoria." : "Não foi possível carregar o planejamento.");
      const next = (await response.json()) as PlanningData;
      setData(next);
      const chosen = next.scenarios.find((s) => s.name === keepName) ?? next.scenarios[0];
      if (chosen) { setName(chosen.name); setKind(chosen.kind); setA(chosen.assumptions); }
      else { setName("Base"); setKind("BASE"); setA(defaultsFrom(next)); }
      setDirty(false);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Falha ao carregar.");
    }
  }, []);
  React.useEffect(() => { void load(year); }, [load, year]);

  const result = React.useMemo(() => (a ? applyActuals(computePlan(a), data?.actuals) : null), [a, data]);
  const update = (patch: Partial<PlanningAssumptions>) => { setA((cur) => (cur ? { ...cur, ...patch } : cur)); setDirty(true); };

  const save = async (status: "DRAFT" | "APPROVED" = "DRAFT") => {
    if (!a) return;
    setBusy("save"); setMessage(""); setError("");
    try {
      const response = await fetch(API(), { method: "PUT", credentials: "include", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ year, name, kind, status, assumptions: a }) });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(payload.message ?? "Não foi possível salvar.");
      setMessage(`Versão "${name}" salva.`);
      await load(year, name);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Falha ao salvar."); }
    finally { setBusy(""); }
  };
  const apply = async () => {
    if (!result) return;
    if (dirty) { setError("Salve a versão antes de aplicar ao plano."); return; }
    if (!window.confirm(`Aplicar a versão "${name}" ao Plano e metas de ${year}? A meta de cada mês passa a ser a receita desta versão (${brlK(result.totals.revenue)} no ano). O plano original travado não muda.`)) return;
    setBusy("apply"); setMessage(""); setError("");
    try {
      const response = await fetch(`${API()}/apply`, { method: "POST", credentials: "include", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ year, name }) });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(payload.message ?? "Não foi possível aplicar.");
      setMessage(`Metas de ${year} atualizadas com a versão "${name}". Veja em Plano e metas.`);
      await load(year, name);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Falha ao aplicar."); }
    finally { setBusy(""); }
  };
  const pickScenario = (s: Scenario) => {
    if (dirty && !window.confirm("Há mudanças não salvas nesta versão. Trocar mesmo assim?")) return;
    setName(s.name); setKind(s.kind); setA(s.assumptions); setDirty(false);
  };
  const newVersion = () => {
    const label = window.prompt("Nome da nova versão (ex.: Otimista, Com novo vendedor):", "Nova versão");
    if (!label?.trim()) return;
    setName(label.trim().slice(0, 60)); setKind(/otimist/i.test(label) ? "OPTIMISTIC" : /pessimist/i.test(label) ? "PESSIMISTIC" : /base/i.test(label) ? "BASE" : "CUSTOM"); setDirty(true);
  };

  if (error && !data) return <p className="rounded-xl bg-red-50 p-4 text-sm text-red-800">{error}</p>;
  if (!data || !a || !result) return <p className="p-4 text-sm text-stone-500">Carregando o planejamento…</p>;
  const counted = Math.max(1, result.statuses.filter((st) => st !== "nodata").length);
  const perMonth = counted < 12 ? `por mês (${counted} meses)` : "por mês";
  const peopleYear = result.totals.people + result.totals.proLabore;
  const costYear = result.totals.expenses + result.totals.marketing;
  /** Folha e pró-labore sem cadastro não são custo zero: o resultado fica incompleto. */
  const missingPeople = [
    ...(a.proLaboreMonthly > 0 ? [] : ["pró-labore"]),
    ...(a.people.length > 0 || a.payrollConfirmedZero ? [] : ["salários da equipe"]),
  ];
  const peopleMissing = missingPeople.length > 0;
  const monthsWith = result.statuses.map((st, i) => (st !== "nodata" ? i : -1)).filter((i) => i >= 0);
  const span = monthsWith.length ? `${MONTHS_LONG[monthsWith[0]!]} a ${MONTHS_LONG[monthsWith[monthsWith.length - 1]!]}` : "";
  const kpis = [
    { label: "Receita do cenário", value: brlK(result.totals.revenue), note: `${brlK(result.totals.revenue / counted)} ${perMonth} · ${Math.round(result.totals.kg).toLocaleString("pt-BR")} kg estimados` },
    { label: "Margem estimada", value: `${result.marginPercent.toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%`, note: brlK(result.totals.contribution) },
    { label: "Pessoas e pró-labore", value: peopleMissing ? "Não cadastrado" : brlK(peopleYear), note: peopleMissing ? "R$ 0 aqui não é custo zero" : `${result.headcount} pessoa(s) + pró-labore` },
    { label: "Despesas e marketing", value: brlK(costYear), note: "no ano" },
    { label: "Resultado estimado", value: brlK(result.totals.result), note: `${brlK(result.totals.result / counted)} ${perMonth}`, tone: result.totals.result >= 0 ? "good" : "bad" },
    { label: "Ponto de equilíbrio", value: brlK(result.breakEvenMonthly), note: "receita mínima por mês" },
  ];

  return (
    <div className="space-y-3 text-[#1d2d3e]">
      <section className="overflow-hidden rounded-xl border border-[#d9e1e8] bg-white">
        <div className="flex flex-wrap items-start justify-between gap-3 px-4 pb-2.5 pt-3.5 sm:px-5">
          <div>
            <p className="text-[11.5px] text-[#556b82]">Inteligência › Planejamento</p>
            <h2 className="mt-0.5 flex flex-wrap items-center gap-2 text-[21px] font-bold">
              {focus === "result" ? "Resultado projetado" : "Assistente de planejamento"}
              <select value={year} onChange={(e) => setYear(Number(e.target.value))} className="rounded-lg border border-[#d9e1e8] bg-white px-2 py-0.5 text-[16px] font-bold" aria-label="Ano">
                {[nowYear, nowYear + 1, nowYear + 2].map((y) => <option key={y}>{y}</option>)}
              </select>
            </h2>
            <p className="text-[12px] text-[#556b82]">{focus === "result" ? `DRE do ano mês a mês, pela versão "${name}"${span ? ` · vendas de ${span} (${counted} ${counted === 1 ? "mês" : "meses"})` : ""}.` : `Muda um número e tudo recalcula na hora. Histórico: ${data.history.window}.`}</p>
          </div>
          {focus === "result" ? (
            <Link href="/bi?aba=assistente" className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-[#d9e1e8] bg-white px-3 text-[12px] font-bold text-[#0a6ed1]"><SlidersHorizontal size={13} />Ajustar premissas</Link>
          ) : (
          <div className="flex flex-wrap gap-2">
            <button type="button" disabled={!!busy} onClick={() => void save()} className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-[#d9e1e8] bg-white px-3 text-[12px] font-bold text-[#0a6ed1] disabled:opacity-50"><Save size={13} />{busy === "save" ? "Salvando…" : dirty ? "Salvar versão •" : "Salvar versão"}</button>
            <button type="button" disabled={!!busy} onClick={() => void apply()} className="inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-[#0e191d] px-3.5 text-[12px] font-bold text-white disabled:opacity-50"><Send size={13} />{busy === "apply" ? "Aplicando…" : "Aplicar ao plano"}</button>
          </div>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2 border-t border-[#d9e1e8] bg-[#fafbfc] px-4 py-2 sm:px-5">
          <span className="text-[11px] font-bold uppercase tracking-[.06em] text-[#556b82]">Versões</span>
          {data.scenarios.map((s) => (
            <button key={s.id} type="button" onClick={() => pickScenario(s)} className={`rounded-full border px-3 py-1 text-[12px] font-semibold ${s.name === name ? "border-[#9cc3ea] bg-[#e8f1fb] text-[#0a6ed1]" : "border-[#d9e1e8] bg-white"}`}>
              {s.name}{s.status === "APPROVED" ? " ✓" : ""}{s.appliedAt ? " · aplicada" : ""}
            </button>
          ))}
          {!data.scenarios.some((s) => s.name === name) && <span className="rounded-full border border-dashed border-[#9cc3ea] bg-[#e8f1fb] px-3 py-1 text-[12px] font-semibold text-[#0a6ed1]">{name} (não salva)</span>}
          {!focus && <>
          <button type="button" onClick={newVersion} className="inline-flex items-center gap-1 rounded-full border border-[#d9e1e8] bg-white px-3 py-1 text-[12px] font-bold text-[#0a6ed1]"><Plus size={12} />Nova versão</button>
          <button type="button" onClick={() => { if (window.confirm("Recomeçar esta versão a partir do histórico?")) { setA(defaultsFrom(data)); setDirty(true); } }} className="text-[12px] font-bold text-[#556b82] hover:underline">Recomeçar do histórico</button>
          </>}
        </div>
        {!focus && <dl className="grid grid-cols-2 border-t border-[#d9e1e8] sm:grid-cols-3 lg:grid-cols-6">
          {kpis.map((k) => (
            <div key={k.label} className="border-b border-r border-[#d9e1e8] px-4 py-2.5 lg:border-b-0 lg:last:border-r-0 sm:px-5">
              <dt className="text-[10.5px] font-bold uppercase tracking-[.06em] text-[#556b82]">{k.label}</dt>
              <dd className={`mt-0.5 text-[18px] font-bold ${k.tone === "good" ? "text-[#256f3a]" : k.tone === "bad" ? "text-[#aa0808]" : ""}`}>{k.value}</dd>
              <dd className="text-[11.5px] text-[#556b82]">{k.note}</dd>
            </div>
          ))}
        </dl>}
        {!focus && <nav aria-label="Partes do planejamento" className="flex gap-1 overflow-x-auto border-t border-[#d9e1e8] px-2 sm:px-3">
          {([["dre", "DRE projetada"], ["receita", "Receita"], ["pessoas", "Pessoas"], ["despesas", "Despesas"], ["sazonalidade", "Sazonalidade"], ["cenarios", "Cenários"]] as const).map(([key, label]) => (
            <button key={key} type="button" onClick={() => setTab(key)} aria-pressed={tab === key} className={`whitespace-nowrap border-b-[3px] px-2.5 py-2 text-[12.5px] font-semibold ${tab === key ? "border-[#0a6ed1] text-[#0a6ed1]" : "border-transparent text-[#556b82] hover:text-[#1d2d3e]"}`}>{label}</button>
          ))}
        </nav>}
      </section>

      {message && <p className="rounded-lg border border-[#b9dcc3] bg-[#e7f4ea] px-3 py-2 text-[12.5px] text-[#256f3a]">{message}</p>}
      {error && <p className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-[12.5px] text-red-700">{error}</p>}
      {focus === "result" && <ResultCards result={result} data={data} missing={missingPeople} span={span} counted={counted} />}
      {focus === "result" && <ResultBridge result={result} peopleMissing={peopleMissing} />}
      {data.fiscalBasis && <FiscalBasis data={data} />}
      {result.warnings.map((w) => <p key={w} className="rounded-lg border border-[#f5c48a] bg-[#fff8ef] px-3 py-2 text-[12.5px]"><b className="text-[#e76500]">Atenção: </b>{w}</p>)}

      {focus === "result" && <CostBasis a={a} data={data} update={update} dirty={dirty} busy={busy} onSave={() => void save()} />}
      {(focus === "result" || tab === "dre") && <DreTab a={a} result={result} data={data} />}
      {!focus && <>
      {tab === "receita" && <RevenueTab a={a} update={update} result={result} data={data} />}
      {tab === "pessoas" && <PeopleTab a={a} update={update} result={result} />}
      {tab === "despesas" && <ExpensesTab a={a} update={update} result={result} />}
      {tab === "sazonalidade" && <SeasonalityTab a={a} update={update} data={data} />}
      {tab === "cenarios" && <ScenariosTab a={a} update={update} />}
      </>}
    </div>
  );
}

function Panel({ title, sub, children, right }: { title: string; sub?: string; children: React.ReactNode; right?: React.ReactNode }) {
  return (
    <section className="overflow-hidden rounded-xl border border-[#d9e1e8] bg-white">
      <div className="flex flex-wrap items-start justify-between gap-2 border-b border-[#d9e1e8] px-4 py-2.5 sm:px-5">
        <div><h3 className="text-[14px] font-bold">{title}</h3>{sub && <p className="text-[11.5px] text-[#556b82]">{sub}</p>}</div>
        {right}
      </div>
      <div className="px-4 py-3 sm:px-5">{children}</div>
    </section>
  );
}

function Num({ value, onChange, suffix, prefix, width = "w-28", label, step }: { value: number | null; onChange: (v: number) => void; suffix?: string; prefix?: string; width?: string; label: string; step?: number }) {
  const [text, setText] = React.useState(formatPlanningNumber(value));
  React.useEffect(() => { setText(formatPlanningNumber(value)); }, [value]);
  return (
    <span className={`inline-flex items-center rounded-md border border-[#d9e1e8] bg-[#f7faff] px-2 py-1 ${width}`}>
      {prefix && <span className="mr-1 text-[11px] text-[#556b82]">{prefix}</span>}
      <input aria-label={label} inputMode="decimal" step={step} value={text} onChange={(e) => setText(e.target.value)} onBlur={() => { const n = parsePlanningNumber(text); if (n !== null) onChange(n); else setText(formatPlanningNumber(value)); }} onKeyDown={(e) => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); }} className="w-full min-w-0 bg-transparent text-right text-[12.5px] font-semibold outline-none" />
      {suffix && <span className="ml-1 text-[11px] text-[#556b82]">{suffix}</span>}
    </span>
  );
}

/** De onde vêm os custos fixos da projeção, e o que ainda falta informar. */
function CostBasis({ a, data, update, dirty, busy, onSave }: { a: PlanningAssumptions; data: PlanningData; update: (patch: Partial<PlanningAssumptions>) => void; dirty: boolean; busy: string; onSave: () => void }) {
  const items = data.history.fixedItems ?? [];
  const total = items.reduce((t, f) => t + f.monthly, 0);
  const missing = [
    ...(a.proLaboreMonthly > 0 ? [] : ["pró-labore"]),
    ...(a.people.length > 0 || a.payrollConfirmedZero ? [] : ["salários da equipe"]),
  ];
  return (
    <div id="custos" className="scroll-mt-24"><Panel title="Custos fixos usados" sub="Do seu cadastro de despesas fixas; categorias sem cadastro entram pela média dos últimos 90 dias.">
      {missing.length > 0 && <p className="mb-2 rounded-lg border border-[#f5c48a] bg-[#fff8ef] px-3 py-2 text-[12.5px]"><b className="text-[#e76500]">Falta informar: </b>{missing.join(" e ")}. Confirme se houve esse custo antes de tratar o resultado como apurado.</p>}
      {a.people.length === 0 && <label className="mb-3 flex items-center gap-2 text-[12.5px]"><input type="checkbox" checked={a.payrollConfirmedZero === true} onChange={(e) => update({ payrollConfirmedZero: e.target.checked })} />Confirmar que não houve salários em {data.year}</label>}
      <p className="mb-3 text-[12px] text-[#556b82]">A confirmação vale somente para o ano desta versão. Salários dos próximos anos devem ser cadastrados na versão correspondente.</p>
      <p className="mb-3 rounded-lg border border-[#d9e1e8] bg-[#f7faff] px-3 py-2 text-[12px]"><b>Aportes dos sócios:</b> devem aparecer no caixa e no patrimônio, separados das vendas. Não aumentam a receita nem reduzem o prejuízo operacional desta DRE. Empréstimos dos sócios precisam de classificação própria.</p>
      <div className="mb-3 flex flex-wrap items-center gap-x-4 gap-y-2 rounded-lg border border-[#d9e1e8] bg-[#fafbfc] px-3 py-2 text-[12.5px]">
        <span className="flex items-center gap-2 font-semibold">Pró-labore por mês <Num label="Pró-labore por mês" prefix="R$" width="w-36" value={a.proLaboreMonthly} onChange={(v) => update({ proLaboreMonthly: v })} /></span>
        <span className="text-[#556b82]">Equipe: {a.people.length ? `${a.people.length} pessoa(s)` : "nenhuma cadastrada"} · <Link href="/bi?aba=assistente" className="font-bold text-[#0a6ed1] hover:underline">{a.people.length ? "Editar salários" : "Adicionar salários"}</Link></span>
        <button type="button" disabled={!dirty || !!busy} onClick={onSave} className="ml-auto inline-flex min-h-8 items-center gap-1.5 rounded-lg bg-[#0e191d] px-3 text-[12px] font-bold text-white disabled:opacity-40"><Save size={13} />{busy === "save" ? "Salvando…" : "Salvar"}</button>
      </div>
      {items.length > 0 ? (
        <div className="-mx-4 overflow-x-auto sm:-mx-5">
          <table className="w-full min-w-[520px] text-[12px]">
            <thead><tr className="border-b border-[#d9e1e8] text-left text-[10.5px] uppercase tracking-[.06em] text-[#556b82]"><th className="px-4 py-1.5 sm:px-5">Despesa</th><th className="px-2 py-1.5">Origem</th><th className="px-4 py-1.5 text-right sm:px-5">Por mês</th></tr></thead>
            <tbody>
              {items.map((f) => (
                <tr key={`${f.category}-${f.label}`} className="border-b border-[#eef1f4]">
                  <td className="px-4 py-1.5 sm:px-5"><span className="font-semibold">{f.category}</span>{f.label !== f.category && <span className="text-[#556b82]"> · {f.label}</span>}</td>
                  <td className="px-2 py-1.5 text-[#556b82]">{f.source === "cadastro" ? "Despesa fixa cadastrada" : "Média 90 dias"}</td>
                  <td className="px-4 py-1.5 text-right tabular-nums sm:px-5">{brl(f.monthly)}</td>
                </tr>
              ))}
              <tr className="bg-[#f5f6f7] font-bold"><td className="px-4 py-1.5 sm:px-5" colSpan={2}>Total por mês</td><td className="px-4 py-1.5 text-right tabular-nums sm:px-5">{brl(total)}</td></tr>
            </tbody>
          </table>
        </div>
      ) : <p className="text-[12.5px] text-[#556b82]">Nenhuma despesa fixa encontrada.</p>}
    </Panel></div>
  );
}

function DreTab({ a, result, data }: { a: PlanningAssumptions; result: PlanningResult & { statuses?: PlanningMonthStatus[] }; data: PlanningData }) {
  const [detail, setDetail] = React.useState<string | null>(null);
  const statuses = result.statuses ?? result.months.map(() => "plan" as const);
  const hasActual = statuses.some((st) => st !== "plan");
  const rows: Array<[string, (m: PlanningResult["months"][number]) => number, string?]> = [
    ["Receita", (m) => m.revenue, "font-bold"],
    ["(−) Custos variáveis", (m) => -(m.revenue - m.contribution)],
    ["= Margem de contribuição", (m) => m.contribution, "font-bold bg-[#f5f6f7]"],
    ["(−) Pessoas", (m) => -m.people],
    ["(−) Pró-labore", (m) => -m.proLabore],
    ["(−) Despesas fixas", (m) => -m.expenses],
    ["(−) Marketing", (m) => -m.marketing],
    ["= Resultado", (m) => m.result, "font-extrabold bg-[#f5f6f7]"],
  ];
  const channelKeys = (a.channels.length ? a.channels.map((c) => c.key) : ["TOTAL"]);
  const color = (i: number) => PALETTE[i] ?? OTHER;
  const maxRev = Math.max(1, ...result.months.map((m) => m.revenue), ...data.history.previousYear.map((v) => v ?? 0));
  const maxAbs = Math.max(1, ...result.months.map((m) => Math.abs(m.result)));
  return (
    <div id="dre" className="scroll-mt-24 space-y-3">
      <Panel title="Árvore de metas" sub="Clique em um card para conferir os valores que formam o resultado.">
        <div className="grid items-stretch gap-2 text-center text-[12px] md:grid-cols-[1fr_auto_1fr_auto_1fr]">
          <TreeBox onClick={() => setDetail("result")} selected={detail === "result"} title="Resultado do ano" value={brlK(result.totals.result)} tone={result.totals.result >= 0 ? "good" : "bad"} />
          <span className="self-center text-[18px] text-[#556b82]">=</span>
          <div className="grid gap-2">
            <TreeBox onClick={() => setDetail("margin")} selected={detail === "margin"} title="Margem de contribuição" value={brlK(result.totals.contribution)} note={`${brlK(result.totals.revenue)} × ${result.marginPercent.toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%`} />
            <div className="grid grid-cols-2 gap-2">{a.channels.slice(0, 4).map((c, i) => <TreeBox key={c.key} onClick={() => setDetail(`channel:${c.key}`)} selected={detail === `channel:${c.key}`} small title={c.label} value={brlK(result.months.reduce((t, m) => t + (m.byChannel[c.key] ?? 0), 0))} color={color(i)} />)}</div>
          </div>
          <span className="self-center text-[18px] text-[#556b82]">−</span>
          <div className="grid gap-2">
            <TreeBox onClick={() => setDetail("people")} selected={detail === "people"} title="Pessoas e pró-labore" value={a.people.length === 0 && !(a.proLaboreMonthly > 0) ? "Não cadastrado" : brlK(result.totals.people + result.totals.proLabore)} note={a.people.length === 0 && !(a.proLaboreMonthly > 0) ? "cadastre na aba Pessoas" : `${result.headcount} pessoa(s)`} />
            <TreeBox onClick={() => setDetail("expenses")} selected={detail === "expenses"} title="Despesas e marketing" value={brlK(result.totals.expenses + result.totals.marketing)} />
          </div>
        </div>
      </Panel>
      {detail && <PlanningTreeDetail key={`${data.year}-${detail}`} detail={detail} a={a} result={result} data={data} onClose={() => setDetail(null)} />}
      <div className="grid gap-3 lg:grid-cols-2">
        <Panel title="Receita por mês" sub="Total dos meses fechados pela fonte indicada; distribuição por canal e kg estimados pelas premissas.">
          <div className="flex h-40 items-end gap-1.5 border-b border-[#d9e1e8]">
            {result.months.map((m, i) => (
              <div key={m.month} className="relative flex h-full flex-1 flex-col justify-end" title={`${MONTHS[i]}: ${brl(m.revenue)}`}>
                {data.history.previousYear[i] ? <i className="absolute left-0 right-0 border-t-2 border-[#8396a8]" style={{ bottom: `${((data.history.previousYear[i] ?? 0) / maxRev) * 100}%` }} /> : null}
                {channelKeys.map((key, ci) => <i key={key} className="block w-full first:rounded-b-none last:rounded-t" style={{ height: `${((m.byChannel[key] ?? 0) / maxRev) * 100}%`, background: a.channels.length ? color(ci) : "#257de0", borderTop: "1px solid #fff" }} />)}
              </div>
            ))}
          </div>
          <div className="flex gap-1.5 pt-1 text-center text-[10.5px] text-[#556b82]">{MONTHS.map((m) => <span key={m} className="flex-1">{m}</span>)}</div>
          {a.channels.length > 0 && <div className="mt-2 flex flex-wrap gap-3 text-[11px] text-[#556b82]">{a.channels.map((c, i) => <span key={c.key}><i className="mr-1 inline-block size-2.5 rounded-sm align-[-1px]" style={{ background: color(i) }} />{c.label}</span>)}</div>}
        </Panel>
        <Panel title="Resultado por mês" sub="Verde = sobra · vermelho = falta">
          <div className="relative flex h-40 items-center gap-1.5">
            <i className="absolute left-0 right-0 top-1/2 border-t border-[#d9e1e8]" />
            {result.months.map((m, i) => (
              <div key={m.month} className="relative flex h-full flex-1 flex-col" title={`${MONTHS[i]}: ${brl(m.result)}`}>
                <div className="flex h-1/2 items-end">{m.result > 0 && <i className="block w-full rounded-t bg-[#256f3a]" style={{ height: `${(m.result / maxAbs) * 100}%` }} />}</div>
                <div className="flex h-1/2 items-start">{m.result < 0 && <i className="block w-full rounded-b bg-[#aa0808]" style={{ height: `${(-m.result / maxAbs) * 100}%` }} />}</div>
              </div>
            ))}
          </div>
          <div className="flex gap-1.5 pt-1 text-center text-[10.5px] text-[#556b82]">{MONTHS.map((m) => <span key={m} className="flex-1">{m}</span>)}</div>
        </Panel>
      </div>
      <Panel title="DRE estimada · receita confirmada + projeção" sub="Receita dos meses fechados pela fonte indicada; margem e custos ainda contêm estimativas. Não é lucro contábil apurado.">
        <div className="-mx-4 overflow-x-auto sm:-mx-5">
          <table className="w-full min-w-[980px] text-[12px]">
            <thead><tr className="bg-[#f5f6f7] text-right text-[10.5px] uppercase tracking-[.05em] text-[#556b82]"><th className="px-3 py-2 text-left font-bold">Linha</th>{MONTHS.map((m, i) => <th key={m} className={`px-2 py-2 font-bold ${statuses[i] === "nodata" ? "text-[#a8b3bd]" : ""}`}>{m}{hasActual && <span className={`block text-[9.5px] font-semibold normal-case tracking-normal ${STATUS_TONE[statuses[i]!]}`}>{STATUS_LABEL[statuses[i]!]}</span>}</th>)}<th className="px-3 py-2 font-bold">Ano</th></tr></thead>
            <tbody>
              {rows.map(([label, pick, cls]) => {
                const values = result.months.map(pick);
                const total = values.reduce((t, v) => t + v, 0);
                return (
                  <tr key={label} className={`border-t border-[#eef1f4] text-right ${cls ?? ""}`}>
                    <td className="whitespace-nowrap px-3 py-1.5 text-left">{label}</td>
                    {values.map((v, i) => <td key={i} className={`px-2 py-1.5 ${statuses[i] === "actual" ? "bg-[#f3f8fd] " : ""}${label.startsWith("= Resultado") ? (v >= 0 ? "text-[#256f3a]" : "text-[#aa0808]") : ""}`}>{Math.round(v / 100) / 10 === 0 ? "—" : `${(v / 1000).toLocaleString("pt-BR", { maximumFractionDigits: 1 })}`}</td>)}
                    <td className={`px-3 py-1.5 font-bold ${label.startsWith("= Resultado") ? (total >= 0 ? "text-[#256f3a]" : "text-[#aa0808]") : ""}`}>{(total / 1000).toLocaleString("pt-BR", { maximumFractionDigits: 1 })}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <p className="mt-2 text-[11px] text-[#556b82]">{hasActual && "Receita fechada = NF-e de venda autorizadas quando há histórico fiscal, senão pedidos comerciais · Em curso = o maior entre confirmado e projetado · Sem dados = meses sem base histórica, fora deste cenário. "}Valores em milhares de reais (mil). Custos variáveis estimados pela margem de contribuição; despesas usam o maior entre lançamento e premissa. Canais e kg seguem o mix das premissas, não a composição fiscal de cada mês.</p>
      </Panel>
    </div>
  );
}

const STATUS_LABEL: Record<PlanningMonthStatus, string> = { actual: "Receita fechada", current: "Em curso", plan: "Proj.", nodata: "Sem dados" };
const STATUS_TONE: Record<PlanningMonthStatus, string> = { actual: "text-[#0a6ed1]", current: "text-[#e76500]", plan: "text-[#556b82]", nodata: "text-[#a8b3bd]" };

function PlanningTreeDetail({ detail, a, result, data, onClose }: { detail: string; a: PlanningAssumptions; result: PlanningResult & { statuses?: PlanningMonthStatus[] }; data: PlanningData; onClose: () => void }) {
  const section = React.useRef<HTMLElement>(null);
  React.useEffect(() => { section.current?.scrollIntoView({ behavior: "smooth", block: "center" }); }, []);
  const money = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
  const expenses = planningExpenseBreakdown(a, result);
  const channel = detail.startsWith("channel:") ? a.channels.find(c => c.key === detail.slice(8)) : null;
  const title = channel ? `Receita estimada · ${channel.label}` : ({ expenses: "Despesas e marketing", people: "Pessoas e pró-labore", margin: "Margem de contribuição", result: "Resultado do ano" }[detail] ?? "Detalhamento");
  const row = (label: string, value: number, note?: string) => <tr key={label} className="border-t border-[#eef1f4]"><td className="px-3 py-2"><b>{label}</b>{note && <span className="mt-0.5 block text-[11px] text-[#556b82]">{note}</span>}</td><td className="px-3 py-2 text-right tabular-nums">{money(value)}</td></tr>;
  return <section ref={section} id="planning-tree-detail" role="region" aria-label={`Detalhamento: ${title}`} className="rounded-xl border-2 border-[#0a6ed1] bg-white p-4 text-left text-[12.5px]" aria-live="polite">
    <div className="mb-3 flex items-center justify-between gap-3"><h3 className="text-base font-bold">{title} · {data.year}</h3><button type="button" onClick={onClose} className="rounded-md border px-3 py-1.5 font-semibold text-[#0a6ed1]">Fechar detalhes</button></div>
    {detail === "expenses" ? <>
      <p className="mb-3 text-[#556b82]">Composição do total mostrado no card, somente nos meses considerados no cenário. Premissas e lançamentos não são somados novamente: cada mês usa o maior valor entre eles.</p>
      <table className="w-full"><caption className="mb-2 text-left font-semibold">Despesas fixas e marketing incluídos no cenário</caption><thead><tr className="text-left text-[#556b82]"><th className="px-3 py-2">Item / origem</th><th className="px-3 py-2 text-right">Valor no cenário</th></tr></thead><tbody>
        {expenses.rows.map(e => row(e.label, e.amount, `${money(e.monthly)} por mês × ${e.months} mês(es) · premissa${data.history.fixedItems?.find(f => f.category === e.label)?.label ? ` · ${data.history.fixedItems.find(f => f.category === e.label)!.label}` : ""}`))}
        {expenses.expenseAdjustment !== 0 && row("Diferença das despesas lançadas / arredondamento", expenses.expenseAdjustment, "Parcela acima das premissas mensais, conforme o maior valor adotado em cada mês.")}
        {row("Marketing nas premissas", expenses.marketingPremise, `${money(a.marketingMonthly)} fixos por mês + ${a.marketingPercentOfRevenue}% da receita projetada.`)}
        {expenses.marketingAdjustment !== 0 && row("Diferença do marketing lançado / arredondamento", expenses.marketingAdjustment, "Parcela acima das premissas mensais, sem duplicar os lançamentos.")}
      </tbody><tfoot><tr className="border-t-2 font-bold"><td className="px-3 py-2">Total do card</td><td className="px-3 py-2 text-right">{money(expenses.total)}</td></tr></tfoot></table>
      {data.expenseEntries?.length ? <details className="mt-3 rounded-lg border p-3"><summary className="cursor-pointer font-semibold text-[#0a6ed1]">Ver despesas lançadas por categoria e mês</summary><p className="my-2 text-[11px] text-[#556b82]">Lançamentos usados como referência no cálculo, por vencimento. Não são somados outra vez ao cenário e não comprovam pagamento.</p><table className="w-full"><thead><tr><th className="p-2 text-left">Categoria</th><th className="p-2 text-left">Mês</th><th className="p-2 text-right">Lançado</th></tr></thead><tbody>{data.expenseEntries.filter(e => expenses.months.some(m => m.month === e.month)).map((e, i) => <tr key={i} className="border-t"><td className="p-2">{e.category}</td><td className="p-2">{MONTHS[e.month - 1]}</td><td className="p-2 text-right">{money(e.total)}</td></tr>)}</tbody></table></details> : <p className="mt-3 text-[#556b82]">Não há detalhamento de lançamentos carregado para este ano. Os valores acima mostram as premissas do cenário.</p>}
      <p className="mt-3"><Link className="font-bold text-[#0a6ed1] underline" href="/financeiro/pagar">Abrir contas a pagar e conferir os documentos</Link></p>
    </> : detail === "people" ? <>
      <p className="mb-3 text-[#556b82]">{a.people.length === 0 ? a.payrollConfirmedZero ? "Ausência de salários confirmada para este ano." : "Nenhuma pessoa cadastrada; confirme se houve custo de pessoal." : "Pessoas cadastradas nesta versão, com encargos e mês de início."}</p>
      <table className="w-full"><tbody>{a.people.map(p => row(p.name || p.role || "Pessoa cadastrada", p.monthlySalary, `Salário mensal · encargos ${p.chargesPercent}% · início ${MONTHS[p.startMonth - 1]}${p.endMonth ? ` · fim ${MONTHS[p.endMonth - 1]}` : ""}`))}{row("Salários e encargos no cenário", result.totals.people)}{row("Pró-labore no cenário", result.totals.proLabore, `${money(a.proLaboreMonthly)} por mês nas premissas.`)}{row("Total do card", result.totals.people + result.totals.proLabore)}</tbody></table>
    </> : channel ? <p className="mb-3 text-[#556b82]">Distribuição estimada pela participação e sazonalidade deste canal nas premissas. Não representa uma lista conciliada das NF-e do canal. Participação informada: {channel.sharePercent}%.</p> : <table className="mb-3 w-full"><tbody>{row("Receita do cenário", result.totals.revenue)}{row("Custos variáveis estimados", result.totals.revenue - result.totals.contribution)}{row("Margem de contribuição", result.totals.contribution, `${result.marginPercent}% sobre a receita do cenário.`)}{detail === "result" && <>{row("Pessoas e pró-labore (dedução)", -(result.totals.people + result.totals.proLabore))}{row("Despesas e marketing (dedução)", -expenses.total)}{row("Resultado estimado", result.totals.result)}</>}</tbody></table>}
    <div className="mt-3 overflow-x-auto"><table className="w-full min-w-[600px]"><caption className="mb-2 text-left font-semibold">Conferência mês a mês</caption><thead><tr className="text-left text-[#556b82]"><th className="p-2">Mês</th>{(detail === "expenses" ? ["Despesas", "Marketing", "Total"] : detail === "people" ? ["Pessoas", "Pró-labore", "Total"] : channel ? ["Receita estimada do canal"] : ["Receita", "Contribuição", "Resultado estimado"]).map(label => <th key={label} className="p-2 text-right">{label}</th>)}</tr></thead><tbody>{expenses.months.map(m => <tr key={m.month} className="border-t border-[#eef1f4]"><td className="p-2">{MONTHS[m.month - 1]}</td>{(detail === "expenses" ? [m.expenses, m.marketing, m.expenses + m.marketing] : detail === "people" ? [m.people, m.proLabore, m.people + m.proLabore] : channel ? [m.byChannel[channel.key] ?? 0] : [m.revenue, m.contribution, m.result]).map((v, i) => <td key={i} className="p-2 text-right tabular-nums">{money(v)}</td>)}</tr>)}</tbody></table></div>
    <p className="mt-3 text-[11px] text-[#556b82]">Detalhamento do cenário selecionado. Custos e resultado continuam estimados; esta consulta não altera lançamentos financeiros.</p>
  </section>;
}

function TreeBox({ title, value, note, tone, color, small, onClick, selected }: { title: string; value: string; note?: string; tone?: "good" | "bad"; color?: string; small?: boolean; onClick?: () => void; selected?: boolean }) {
  return (
    <button type="button" onClick={onClick} aria-expanded={selected === true} aria-controls={selected ? "planning-tree-detail" : undefined} className={`flex w-full flex-col items-center justify-center rounded-lg border border-[#d9e1e8] bg-white text-center hover:bg-[#f0f7ff] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#0a6ed1] ${selected ? "ring-2 ring-[#0a6ed1]" : ""} ${small ? "px-2 py-1.5" : "px-3 py-2.5"}`} style={color ? { borderLeft: `4px solid ${color}` } : undefined}>
      <span className={`${small ? "text-[10.5px]" : "text-[11px]"} font-bold uppercase tracking-[.05em] text-[#556b82]`}>{title}</span>
      <b className={`${small ? "text-[13px]" : "text-[17px]"} ${tone === "good" ? "text-[#256f3a]" : tone === "bad" ? "text-[#aa0808]" : ""}`}>{value}</b>
      {note && <span className="text-[11px] text-[#556b82]">{note}</span>}
      <span className="mt-1 text-[10px] font-semibold text-[#0a6ed1]">Ver detalhes</span>
    </button>
  );
}

function RevenueTab({ a, update, result, data }: { a: PlanningAssumptions; update: (p: Partial<PlanningAssumptions>) => void; result: PlanningResult; data: PlanningData }) {
  const lineSum = a.lines.reduce((t, l) => t + l.sharePercent, 0);
  const chSum = a.channels.reduce((t, c) => t + c.sharePercent, 0);
  return (
    <div className="space-y-3">
      <Panel title="Como definir a receita do ano" sub="Escolha entre digitar a receita ou pedir ao assistente a receita que entrega o resultado que você quer.">
        <div className="grid gap-3 md:grid-cols-2">
          <label className={`cursor-pointer rounded-lg border p-3 ${a.revenueMode === "revenue" ? "border-[#0a6ed1] bg-[#f3f8fe]" : "border-[#d9e1e8]"}`}>
            <span className="flex items-center gap-2 text-[13px] font-bold"><input type="radio" checked={a.revenueMode === "revenue"} onChange={() => update({ revenueMode: "revenue" })} />Digitar a receita do ano</span>
            <span className="mt-2 flex items-center gap-2 text-[12.5px]">Receita do ano <Num label="Receita do ano" prefix="R$" width="w-40" value={a.annualRevenue} onChange={(v) => update({ annualRevenue: v })} /></span>
            <span className="mt-1 block text-[11.5px] text-[#556b82]">Últimos 12 meses: {brlK(data.history.revenue12m)}.</span>
          </label>
          <label className={`cursor-pointer rounded-lg border p-3 ${a.revenueMode === "profit" ? "border-[#0a6ed1] bg-[#f3f8fe]" : "border-[#d9e1e8]"}`}>
            <span className="flex items-center gap-2 text-[13px] font-bold"><input type="radio" checked={a.revenueMode === "profit"} onChange={() => update({ revenueMode: "profit" })} />Calcular pela sobra desejada</span>
            <span className="mt-2 flex items-center gap-2 text-[12.5px]">Sobra por mês <Num label="Sobra desejada por mês" prefix="R$" width="w-36" value={a.desiredMonthlyProfit} onChange={(v) => update({ desiredMonthlyProfit: v })} /></span>
            <span className="mt-1 block text-[11.5px] text-[#556b82]">Receita necessária: <b>{brlK(result.totals.revenue)}</b> no ano ({brlK(result.totals.revenue / 12)}/mês).</span>
          </label>
        </div>
        <p className="mt-3 flex flex-wrap items-center gap-2 text-[12.5px]">Margem de contribuição <Num label="Margem de contribuição" suffix="%" width="w-24" value={a.contributionMarginPercent} onChange={(v) => update({ contributionMarginPercent: v })} /><span className="text-[11.5px] text-[#556b82]">Histórico (90 dias): {data.history.marginPercent == null ? "—" : `${data.history.marginPercent.toLocaleString("pt-BR")}%`} — já desconta café, torra, embalagem, frete, comissão e impostos.</span></p>
      </Panel>
      <Panel title="Receita por linha" sub={`% da receita e preço por kg → kg necessários. Soma: ${lineSum.toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%`} right={<button type="button" onClick={() => update({ lines: [...a.lines, { key: `NOVA${Date.now()}`, label: "Nova linha", sharePercent: 0, pricePerKg: null, marginPercent: null }] })} className="inline-flex items-center gap-1 text-[12px] font-bold text-[#0a6ed1]"><Plus size={12} />Adicionar linha</button>}>
        <EditTable head={["Linha", "% da receita", "R$/kg", "Receita no ano", "kg no ano", "kg/mês", ""]}>
          {a.lines.map((l, i) => {
            const revenue = result.months.reduce((t, m) => t + (m.byLine[l.key] ?? 0), 0);
            const kg = l.pricePerKg ? revenue / l.pricePerKg : 0;
            const set = (patch: Partial<typeof l>) => update({ lines: a.lines.map((x, k) => (k === i ? { ...x, ...patch } : x)) });
            return (
              <tr key={l.key} className="border-t border-[#eef1f4]">
                <td className="px-3 py-1.5"><i className="mr-1.5 inline-block size-2.5 rounded-sm align-[-1px]" style={{ background: PALETTE[i] ?? OTHER }} /><input aria-label="Nome da linha" value={l.label} onChange={(e) => set({ label: e.target.value })} className="w-32 bg-transparent font-semibold outline-none" /></td>
                <td className="px-3 py-1.5 text-right"><Num label={`% ${l.label}`} suffix="%" width="w-20" value={l.sharePercent} onChange={(v) => set({ sharePercent: v })} /></td>
                <td className="px-3 py-1.5 text-right"><Num label={`R$/kg ${l.label}`} prefix="R$" width="w-24" value={l.pricePerKg} onChange={(v) => set({ pricePerKg: v })} /></td>
                <td className="px-3 py-1.5 text-right font-semibold">{brlK(revenue)}</td>
                <td className="px-3 py-1.5 text-right">{kg ? Math.round(kg).toLocaleString("pt-BR") : "—"}</td>
                <td className="px-3 py-1.5 text-right">{kg ? Math.round(kg / 12).toLocaleString("pt-BR") : "—"}</td>
                <td className="px-3 py-1.5 text-right"><button type="button" aria-label="Remover linha" onClick={() => update({ lines: a.lines.filter((_, k) => k !== i) })} className="text-[#556b82] hover:text-[#aa0808]"><Trash2 size={14} /></button></td>
              </tr>
            );
          })}
        </EditTable>
      </Panel>
      <Panel title="Receita por canal" sub={`% da receita de cada canal; a sazonalidade de cada canal vem do histórico (aba Sazonalidade). Soma: ${chSum.toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%`} right={<button type="button" onClick={() => update({ channels: [...a.channels, { key: `CANAL${Date.now()}`, label: "Novo canal", sharePercent: 0, weights: null }] })} className="inline-flex items-center gap-1 text-[12px] font-bold text-[#0a6ed1]"><Plus size={12} />Adicionar canal</button>}>
        <EditTable head={["Canal", "% da receita", "Últimos 12 meses", "Plano no ano", "Plano/mês", "Crescimento", ""]}>
          {a.channels.map((c, i) => {
            const plan = result.months.reduce((t, m) => t + (m.byChannel[c.key] ?? 0), 0);
            const hist = data.history.channels.find((h) => h.key === c.key)?.revenue12m ?? 0;
            const set = (patch: Partial<typeof c>) => update({ channels: a.channels.map((x, k) => (k === i ? { ...x, ...patch } : x)) });
            return (
              <tr key={c.key} className="border-t border-[#eef1f4]">
                <td className="px-3 py-1.5"><i className="mr-1.5 inline-block size-2.5 rounded-sm align-[-1px]" style={{ background: PALETTE[i] ?? OTHER }} /><input aria-label="Nome do canal" value={c.label} onChange={(e) => set({ label: e.target.value })} className="w-40 bg-transparent font-semibold outline-none" /></td>
                <td className="px-3 py-1.5 text-right"><Num label={`% ${c.label}`} suffix="%" width="w-20" value={c.sharePercent} onChange={(v) => set({ sharePercent: v })} /></td>
                <td className="px-3 py-1.5 text-right text-[#556b82]">{hist ? brlK(hist) : "novo"}</td>
                <td className="px-3 py-1.5 text-right font-semibold">{brlK(plan)}</td>
                <td className="px-3 py-1.5 text-right">{brlK(plan / 12)}</td>
                <td className={`px-3 py-1.5 text-right font-semibold ${hist && Math.round(((plan - hist) / hist) * 100) > 0 ? "text-[#256f3a]" : hist && Math.round(((plan - hist) / hist) * 100) < 0 ? "text-[#aa0808]" : "text-[#556b82]"}`}>{hist ? (Math.round(((plan - hist) / hist) * 100) === 0 ? "igual" : `${plan > hist ? "▲" : "▼"} ${Math.abs(Math.round(((plan - hist) / hist) * 100))}%`) : "—"}</td>
                <td className="px-3 py-1.5 text-right"><button type="button" aria-label="Remover canal" onClick={() => update({ channels: a.channels.filter((_, k) => k !== i) })} className="text-[#556b82] hover:text-[#aa0808]"><Trash2 size={14} /></button></td>
              </tr>
            );
          })}
        </EditTable>
      </Panel>
    </div>
  );
}

function EditTable({ head, children }: { head: string[]; children: React.ReactNode }) {
  return (
    <div className="-mx-4 overflow-x-auto sm:-mx-5">
      <table className="w-full min-w-[720px] text-[12.5px]">
        <thead><tr className="bg-[#f5f6f7] text-[10.5px] uppercase tracking-[.05em] text-[#556b82]">{head.map((h, i) => <th key={i} className={`px-3 py-2 font-bold ${i === 0 ? "text-left" : "text-right"}`}>{h}</th>)}</tr></thead>
        <tbody>{children}</tbody>
      </table>
    </div>
  );
}

function MonthSelect({ value, onChange, label, allowNone }: { value: number | null | undefined; onChange: (v: number | null) => void; label: string; allowNone?: boolean }) {
  return (
    <select aria-label={label} value={value ?? ""} onChange={(e) => onChange(e.target.value ? Number(e.target.value) : null)} className="rounded-md border border-[#d9e1e8] bg-[#f7faff] px-2 py-1 text-[12.5px]">
      {allowNone && <option value="">até dez</option>}
      {MONTHS.map((m, i) => <option key={m} value={i + 1}>{m}</option>)}
    </select>
  );
}

function PeopleTab({ a, update, result }: { a: PlanningAssumptions; update: (p: Partial<PlanningAssumptions>) => void; result: PlanningResult }) {
  return (
    <div className="space-y-3">
      <Panel title="Pró-labore" sub="Retirada dos sócios por mês.">
        <span className="flex items-center gap-2 text-[12.5px]">Pró-labore mensal <Num label="Pró-labore mensal" prefix="R$" width="w-36" value={a.proLaboreMonthly} onChange={(v) => update({ proLaboreMonthly: v })} /><span className="text-[11.5px] text-[#556b82]">{brlK(a.proLaboreMonthly * 12)} no ano</span></span>
      </Panel>
      <Panel title="Equipe" sub="Funcionários com salário, encargos (INSS, FGTS, férias, 13º…) e mês de início. Quem entra no meio do ano só pesa a partir do mês de início." right={<button type="button" onClick={() => update({ people: [...a.people, { id: `p${Date.now()}`, name: "", role: "", monthlySalary: 0, chargesPercent: 70, startMonth: 1, endMonth: null }] })} className="inline-flex items-center gap-1 text-[12px] font-bold text-[#0a6ed1]"><Plus size={12} />Adicionar pessoa</button>}>
        <EditTable head={["Nome", "Cargo", "Salário", "Encargos", "Início", "Fim", "Custo/mês", "No ano", ""]}>
          {a.people.length === 0 && <tr><td colSpan={9} className="px-3 py-4 text-center text-[#556b82]">Nenhuma pessoa ainda. Adicione a equipe atual e as contratações previstas.</td></tr>}
          {a.people.map((p, i) => {
            const set = (patch: Partial<typeof p>) => update({ people: a.people.map((x, k) => (k === i ? { ...x, ...patch } : x)) });
            const monthly = p.monthlySalary * (1 + p.chargesPercent / 100);
            const months = Math.max(0, (p.endMonth ?? 12) - p.startMonth + 1);
            return (
              <tr key={p.id} className="border-t border-[#eef1f4]">
                <td className="px-3 py-1.5"><input aria-label="Nome" value={p.name} onChange={(e) => set({ name: e.target.value })} placeholder="Nome" className="w-32 rounded-md border border-[#d9e1e8] bg-[#f7faff] px-2 py-1" /></td>
                <td className="px-3 py-1.5 text-right"><input aria-label="Cargo" value={p.role} onChange={(e) => set({ role: e.target.value })} placeholder="Cargo" className="w-28 rounded-md border border-[#d9e1e8] bg-[#f7faff] px-2 py-1" /></td>
                <td className="px-3 py-1.5 text-right"><Num label="Salário" prefix="R$" width="w-28" value={p.monthlySalary} onChange={(v) => set({ monthlySalary: v })} /></td>
                <td className="px-3 py-1.5 text-right"><Num label="Encargos" suffix="%" width="w-20" value={p.chargesPercent} onChange={(v) => set({ chargesPercent: v })} /></td>
                <td className="px-3 py-1.5 text-right"><MonthSelect label="Mês de início" value={p.startMonth} onChange={(v) => set({ startMonth: v ?? 1 })} /></td>
                <td className="px-3 py-1.5 text-right"><MonthSelect label="Mês de saída" allowNone value={p.endMonth} onChange={(v) => set({ endMonth: v })} /></td>
                <td className="px-3 py-1.5 text-right font-semibold">{brl(monthly)}</td>
                <td className="px-3 py-1.5 text-right">{brlK(monthly * months)}</td>
                <td className="px-3 py-1.5 text-right"><button type="button" aria-label="Remover pessoa" onClick={() => update({ people: a.people.filter((_, k) => k !== i) })} className="text-[#556b82] hover:text-[#aa0808]"><Trash2 size={14} /></button></td>
              </tr>
            );
          })}
        </EditTable>
        <p className="mt-2 text-right text-[12.5px]">Pessoas no ano: <b>{brlK(result.totals.people)}</b> · com pró-labore: <b>{brlK(result.totals.people + result.totals.proLabore)}</b></p>
      </Panel>
    </div>
  );
}

function ExpensesTab({ a, update, result }: { a: PlanningAssumptions; update: (p: Partial<PlanningAssumptions>) => void; result: PlanningResult }) {
  return (
    <div className="space-y-3">
      <Panel title="Despesas fixas" sub="Começam com a média dos últimos 3 meses do Contas a pagar; edite, apague ou adicione." right={<button type="button" onClick={() => update({ expenses: [...a.expenses, { id: `e${Date.now()}`, label: "Nova despesa", monthly: 0, startMonth: 1 }] })} className="inline-flex items-center gap-1 text-[12px] font-bold text-[#0a6ed1]"><Plus size={12} />Adicionar despesa</button>}>
        <EditTable head={["Despesa", "Por mês", "A partir de", "No ano", ""]}>
          {a.expenses.map((e, i) => {
            const set = (patch: Partial<typeof e>) => update({ expenses: a.expenses.map((x, k) => (k === i ? { ...x, ...patch } : x)) });
            return (
              <tr key={e.id} className="border-t border-[#eef1f4]">
                <td className="px-3 py-1.5"><input aria-label="Nome da despesa" value={e.label} onChange={(ev) => set({ label: ev.target.value })} className="w-52 rounded-md border border-[#d9e1e8] bg-[#f7faff] px-2 py-1" /></td>
                <td className="px-3 py-1.5 text-right"><Num label="Valor por mês" prefix="R$" width="w-28" value={e.monthly} onChange={(v) => set({ monthly: v })} /></td>
                <td className="px-3 py-1.5 text-right"><MonthSelect label="Mês de início" value={e.startMonth ?? 1} onChange={(v) => set({ startMonth: v ?? 1 })} /></td>
                <td className="px-3 py-1.5 text-right">{brlK(e.monthly * (13 - (e.startMonth ?? 1)))}</td>
                <td className="px-3 py-1.5 text-right"><button type="button" aria-label="Remover despesa" onClick={() => update({ expenses: a.expenses.filter((_, k) => k !== i) })} className="text-[#556b82] hover:text-[#aa0808]"><Trash2 size={14} /></button></td>
              </tr>
            );
          })}
        </EditTable>
      </Panel>
      <Panel title="Marketing" sub="Valor fixo por mês e/ou % da receita (ex.: anúncios do Mercado Livre).">
        <div className="flex flex-wrap items-center gap-4 text-[12.5px]">
          <span className="flex items-center gap-2">Fixo por mês <Num label="Marketing fixo" prefix="R$" width="w-28" value={a.marketingMonthly} onChange={(v) => update({ marketingMonthly: v })} /></span>
          <span className="flex items-center gap-2">% da receita <Num label="Marketing % da receita" suffix="%" width="w-20" value={a.marketingPercentOfRevenue} onChange={(v) => update({ marketingPercentOfRevenue: v })} /></span>
          <span className="text-[#556b82]">Marketing no ano: <b className="text-[#1d2d3e]">{brlK(result.totals.marketing)}</b></span>
        </div>
      </Panel>
    </div>
  );
}

function SeasonalityTab({ a, update, data }: { a: PlanningAssumptions; update: (p: Partial<PlanningAssumptions>) => void; data: PlanningData }) {
  const max = Math.max(150, ...a.seasonality);
  return (
    <div className="space-y-3">
      <Panel title="Peso de cada mês" sub="100 = mês médio. 120 = 20% acima da média. Vale para canais sem ritmo próprio (canais novos); os demais seguem a sazonalidade do canal, abaixo. As datas trazem uma estratégia sugerida." right={<button type="button" onClick={() => update({ seasonality: data.history.seasonality })} className="text-[12px] font-bold text-[#0a6ed1]">Usar histórico</button>}>
        <div className="grid grid-cols-3 gap-2 sm:grid-cols-6 lg:grid-cols-12">
          {MONTHS.map((m, i) => (
            <div key={m} className="flex flex-col items-center gap-1 rounded-lg border border-[#eef1f4] px-1 py-2">
              <div className="flex h-20 w-full items-end justify-center"><i className="block w-6 rounded-t" style={{ height: `${(a.seasonality[i]! / max) * 100}%`, background: a.seasonality[i]! >= 110 ? "#256f3a" : a.seasonality[i]! <= 90 ? "#e76500" : "#257de0" }} /></div>
              <b className="text-[11.5px]">{m}</b>
              <Num label={`Peso de ${m}`} width="w-16" value={a.seasonality[i]!} onChange={(v) => update({ seasonality: a.seasonality.map((x, k) => (k === i ? Math.max(0, v) : x)) })} />
              {KEY_DATES[i + 1] && <span className="text-center text-[10px] leading-tight text-[#556b82]">{KEY_DATES[i + 1]}</span>}
            </div>
          ))}
        </div>
      </Panel>
      <Panel title="Sazonalidade por canal" sub="Como cada canal vendeu em cada mês nos últimos 12 meses (100 = mês médio do canal). O plano de cada canal segue o seu próprio ritmo.">
        <div className="grid gap-3 md:grid-cols-2">
          {a.channels.map((c, ci) => {
            const hist = data.history.channels.find((h) => h.key === c.key);
            const w = c.weights ?? a.seasonality;
            const cmax = Math.max(1, ...w);
            const peak = w.indexOf(Math.max(...w));
            const low = w.indexOf(Math.min(...w));
            return (
              <div key={c.key} className="rounded-lg border border-[#d9e1e8] p-3" style={{ borderLeft: `4px solid ${PALETTE[ci] ?? OTHER}` }}>
                <div className="flex items-center justify-between gap-2"><b className="text-[13px]">{c.label}</b>{hist && <button type="button" onClick={() => update({ channels: a.channels.map((x) => (x.key === c.key ? { ...x, weights: hist.seasonality } : x)) })} className="text-[11.5px] font-bold text-[#0a6ed1]">Usar histórico</button>}</div>
                <div className="mt-2 flex h-14 items-end gap-1">{w.map((v, i) => <i key={i} title={`${MONTHS[i]}: ${v}`} className="block flex-1 rounded-t" style={{ height: `${(v / cmax) * 100}%`, background: PALETTE[ci] ?? OTHER, opacity: i === peak ? 1 : 0.55 }} />)}</div>
                <div className="flex gap-1 text-center text-[9.5px] text-[#556b82]">{MONTHS.map((m) => <span key={m} className="flex-1">{m[0]}</span>)}</div>
                <p className="mt-1 text-[11.5px] text-[#556b82]">Pico em <b className="text-[#1d2d3e]">{MONTHS[peak]}</b> ({w[peak]}) · mais fraco em <b className="text-[#1d2d3e]">{MONTHS[low]}</b> ({w[low]}){hist ? ` · ${brlK(hist.revenue12m)} em 12 meses` : " · canal novo, usa o peso geral"}.</p>
              </div>
            );
          })}
          {a.channels.length === 0 && <p className="text-[12.5px] text-[#556b82]">Adicione canais na aba Receita.</p>}
        </div>
      </Panel>
    </div>
  );
}

function ScenariosTab({ a, update }: { a: PlanningAssumptions; update: (p: Partial<PlanningAssumptions>) => void }) {
  const results = SCENARIOS.map((s) => ({ ...s, r: computePlan({ ...a, scenarioRevenueFactor: s.factor, scenarioMarginDelta: s.delta }) }));
  return (
    <div className="space-y-3">
      <Panel title="Ajuste desta versão" sub="Multiplica a receita e soma pontos à margem desta versão (ex.: otimista ×1,15 e +1 p.p.).">
        <div className="flex flex-wrap items-center gap-4 text-[12.5px]">
          <span className="flex items-center gap-2">Receita × <Num label="Fator de receita" width="w-20" value={a.scenarioRevenueFactor} onChange={(v) => update({ scenarioRevenueFactor: v > 0 ? v : 1 })} /></span>
          <span className="flex items-center gap-2">Margem + <Num label="Pontos de margem" suffix="p.p." width="w-24" value={a.scenarioMarginDelta} onChange={(v) => update({ scenarioMarginDelta: v })} /></span>
          {SCENARIOS.map((s) => <button key={s.kind} type="button" onClick={() => update({ scenarioRevenueFactor: s.factor, scenarioMarginDelta: s.delta })} className="rounded-full border border-[#d9e1e8] bg-white px-3 py-1 text-[12px] font-semibold hover:border-[#9cc3ea]">Usar {s.label.toLowerCase()}</button>)}
        </div>
      </Panel>
      <div className="grid gap-3 md:grid-cols-3">
        {results.map((s) => (
          <section key={s.kind} className="rounded-xl border border-[#d9e1e8] bg-white px-4 py-3" style={{ borderTop: `3px solid ${s.kind === "OPTIMISTIC" ? "#256f3a" : s.kind === "PESSIMISTIC" ? "#aa0808" : "#0a6ed1"}` }}>
            <h3 className="text-[14px] font-bold">{s.label}</h3>
            <p className="text-[11.5px] text-[#556b82]">receita ×{s.factor.toLocaleString("pt-BR")} · margem {s.delta >= 0 ? "+" : ""}{s.delta} p.p.</p>
            <dl className="mt-2 text-[12.5px]">
              {[["Receita", brlK(s.r.totals.revenue)], ["Margem", brlK(s.r.totals.contribution)], ["Pessoas + fixos", brlK(s.r.totals.people + s.r.totals.proLabore + s.r.totals.expenses + s.r.totals.marketing)]].map(([k, v]) => <div key={k} className="flex justify-between border-b border-[#eef1f4] py-1"><dt className="text-[#556b82]">{k}</dt><dd className="font-semibold">{v}</dd></div>)}
              <div className="flex justify-between py-1"><dt className="font-bold">Resultado</dt><dd className={`font-extrabold ${s.r.totals.result >= 0 ? "text-[#256f3a]" : "text-[#aa0808]"}`}>{brlK(s.r.totals.result)}</dd></div>
            </dl>
            <p className="text-[11px] text-[#556b82]">{s.r.months.filter((m) => m.result < 0).length ? `${s.r.months.filter((m) => m.result < 0).length} mês(es) no vermelho` : "Todos os meses no azul"}</p>
          </section>
        ))}
      </div>
    </div>
  );
}

function FiscalBasis({ data }: { data: PlanningData }) {
  const f = data.fiscalBasis!;
  const money = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
  return <section className="rounded-xl border border-[#d9e1e8] bg-white p-4 text-[12.5px] sm:p-5" aria-label="Conciliação da base de cálculo">
    <div className="flex flex-wrap items-start justify-between gap-3"><div>
      <h3 className="text-[16px] font-bold">Base de cálculo · conciliação fiscal</h3>
      <p className="mt-1 text-[#556b82]">{f.available ? `${f.authorizedSales} NF-e de venda autorizadas · data de emissão · sem somar novamente os pedidos.` : "Histórico fiscal não importado para este ano. O cenário usa pedidos comerciais."}</p>
    </div><Link href="/contabilidade/historico" className="font-bold text-[#0a6ed1]">Conferir notas</Link></div>
    {f.available && <div className="mt-3 grid gap-3 sm:grid-cols-3">
      <div><p>Faturamento fiscal bruto confirmado</p><p className="mt-1 text-[22px] font-bold">{money(f.confirmedRevenue)}</p><p className="text-[#556b82]">Não equivale a recebimentos ou receita líquida.</p></div>
      <div><p>Sem autorização confirmada</p><p className="mt-1 text-[18px] font-bold">{money(f.pendingAmount)}</p><p className="text-[#556b82]">Fora do faturamento fiscal.</p></div>
      <div><p>Resultado contábil real</p><p className="mt-1 text-[18px] font-bold text-[#a44900]">Não apurado</p><p className="text-[#556b82]">Custos, tributos e pessoal ainda precisam de conciliação.</p></div>
    </div>}
    <p className="mt-3 rounded-lg bg-[#fff8ef] p-3 text-[#7c4200]">O resultado acima é uma estimativa. A margem de referência usa custos médios, fretes, comissões e uma premissa de imposto de 5% sobre vendas a CNPJ; essa premissa não é apuração tributária. Salários e pró-labore sem cadastro não comprovam custo zero. O mês atual também inclui projeção.</p>
    {f.available && <details className="mt-3"><summary className="cursor-pointer font-bold text-[#0a6ed1]">Conferir receita mês a mês e diferenças de origem</summary>
      <div className="mt-2 overflow-x-auto"><table className="w-full min-w-[540px] text-right"><thead><tr><th className="p-2 text-left">Mês</th><th className="p-2">NF-e autorizadas</th><th className="p-2">Pedidos / marketplace</th><th className="p-2">Diferença</th></tr></thead><tbody>{f.monthly.map((m) => <tr key={m.month} className="border-t border-[#eef1f4]"><td className="p-2 text-left">{m.month}</td><td className="p-2">{money(m.confirmed)}</td><td className="p-2">{money(m.commercial)}</td><td className="p-2">{money(m.difference)}</td></tr>)}</tbody></table></div>
      <p className="mt-2 text-[#556b82]">A receita do cenário usa as NF-e nos meses fechados; no mês corrente soma a previsão do que falta vender (pedidos), por isso pode passar do faturamento fiscal. Diferenças incluem datas de pedido e emissão, frete, pedidos sem nota e notas históricas sem pedido. Não são somadas como receita adicional.</p>
    </details>}
  </section>;
}

type Trust = { tone: "ok" | "estimate" | "missing"; label: string; text: string };
const TRUST: Record<Trust["tone"], string> = { ok: "bg-[#e6f2ec] text-[#1f6b4f]", estimate: "bg-amber-50 text-amber-800", missing: "bg-amber-50 text-amber-800" };

/** Cartão analítico (mesmo padrão da Central): período, valor, comparação, cálculo, selo, fonte e link. */
function ResultKpi({ title, period, value, valueTone, chip, rows, how, trust, source, href, linkLabel }: {
  title: string; period: string; value: string; valueTone?: "warn"; chip?: { text: string; tone: "pred" | "warn" };
  rows?: Array<[string, string, string?]>; how: string; trust: Trust; source: string; href: string; linkLabel: string;
}) {
  return (
    <article className="flex min-w-0 flex-col rounded-xl border border-[#d9e1e8] bg-white">
      <div className="px-4 pt-3.5"><h3 className="text-[14px] font-bold">{title}</h3><p className="text-[12.5px] text-[#556b82]">{period}</p></div>
      <div className="flex flex-wrap items-baseline gap-2 px-4 pt-1.5">
        <p className={`text-[26px] font-extrabold leading-tight tracking-tight ${valueTone === "warn" ? "text-amber-800" : ""}`}>{value}</p>
        {chip && <span className={`whitespace-nowrap rounded-full px-2 py-0.5 text-[12px] font-bold ${chip.tone === "pred" ? "bg-[#efeafb] text-[#6b4fbb]" : "bg-amber-50 text-amber-800"}`}>{chip.text}</span>}
      </div>
      {rows && rows.length > 0 && <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5 px-4 pt-2 text-[13px] text-[#556b82]">
        {rows.map(([k, v, color]) => <React.Fragment key={k}><dt>{k}</dt><dd className="text-right font-semibold" style={{ color: color ?? "#1d2d3e" }}>{v}</dd></React.Fragment>)}
      </dl>}
      <p className="mx-4 mt-2 rounded-[10px] bg-[#f5f6f7] px-2.5 py-2 text-[12.5px] text-[#556b82]"><b className="text-[#1d2d3e]">Como é calculado:</b> {how}</p>
      <p className="mx-4 my-2 flex flex-wrap items-center gap-1.5 text-[12.5px] text-[#556b82]"><span className={`whitespace-nowrap rounded-full px-2 py-0.5 text-[12px] font-bold ${TRUST[trust.tone]}`}>{trust.tone === "ok" ? "✓ " : ""}{trust.label}</span>{trust.text}</p>
      <div className="mt-auto flex flex-wrap items-center justify-between gap-2 border-t border-[#eef1f4] px-4 py-2.5 text-[12px] text-[#8396a8]">
        <span>Fonte: {source}</span><Link href={href} className="font-bold text-[#1f6b4f] hover:underline">{linkLabel} →</Link>
      </div>
    </article>
  );
}

function ResultCards({ result, data, missing, span, counted }: { result: PlanningResult & { realizedRevenue?: number; forecastRevenue?: number }; data: PlanningData; missing: string[]; span: string; counted: number }) {
  const peopleMissing = missing.length > 0;
  const realized = result.realizedRevenue ?? 0;
  const forecast = result.forecastRevenue ?? 0;
  const basis = data.currentMonthBasis;
  const costYear = result.totals.expenses + result.totals.marketing;
  const peopleYear = result.totals.people + result.totals.proLabore;
  const fiscal = data.fiscalBasis?.available ? data.fiscalBasis : null;
  const year = data.year;
  return (
    <>
      {peopleMissing && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#f2d39a] bg-[#fdf1dc] px-4 py-3 text-[13.5px]">
          <p><b className="text-amber-800">Resultado incompleto.</b> Falta informar {missing.join(" e ")}, então o resultado e o ponto de equilíbrio aparecem <b className="text-amber-800">sem esse custo</b> e estão otimistas.</p>
          <a href="#custos" className="inline-flex min-h-10 items-center rounded-lg border border-[#d9e1e8] bg-white px-3 text-[12.5px] font-bold text-[#0a6ed1]">Informar agora ↓</a>
        </div>
      )}
      <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
        <ResultKpi title="Receita do ano" period={`${year}${span ? ` · ${span}` : ""}`} value={brlK(result.totals.revenue)}
          chip={forecast > 0.5 ? { text: "inclui previsão", tone: "pred" } : undefined}
          rows={[["Realizado", brlK(realized)], ...(forecast > 0.5 ? [[basis ? `Previsto até o fim do mês (hoje é dia ${basis.day})` : "Previsto", `+ ${brlK(forecast)}`, VIOLET] as [string, string, string]] : [])]}
          how={`meses fechados com ${fiscal ? "as NF-e autorizadas" : "a venda real"}; o mês corrente soma a previsão do que falta pelo ritmo dos pedidos normais${basis && basis.large.count ? ` (${basis.large.count} ${basis.large.count === 1 ? "pedido grande" : "pedidos grandes"} de ${brlK(basis.threshold)} ou mais contam uma vez só)` : ""}, a mesma conta da Central.`}
          trust={fiscal ? { tone: "ok", label: "Confiável", text: `realizado conferido com ${fiscal.authorizedSales} NF-e` } : { tone: "estimate", label: "Pedidos", text: "sem histórico fiscal importado; usa os pedidos" }}
          source={fiscal ? "NF-e, pedidos e Mercado Livre" : "pedidos e Mercado Livre"} href="/contabilidade/historico" linkLabel="Conferir notas" />
        <ResultKpi title="Margem de contribuição" period={`${year} · premissa do planejamento`} value={`${result.marginPercent.toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%`}
          rows={[["Contribuição no ano", brlK(result.totals.contribution)]]}
          how="custo médio por linha, frete, comissão e imposto de 5% sobre vendas a CNPJ. É mais conservadora que a da Central, que usa o custo de cada venda do mês."
          trust={{ tone: "estimate", label: "Estimada", text: "premissa, não apuração contábil" }}
          source={`premissas da versão`} href="/bi?aba=margem" linkLabel="Ver margem" />
        <ResultKpi title="Pessoas e pró-labore" period={String(year)} value={peopleMissing ? (peopleYear > 0 ? brlK(peopleYear) : "Não cadastrado") : brlK(peopleYear)} valueTone={peopleMissing ? "warn" : undefined}
          rows={[["Pessoas cadastradas", data.year && result.headcount === 0 && !missing.includes("salários da equipe") ? "0 (confirmado)" : String(result.headcount)], ["Pró-labore por mês", missing.includes("pró-labore") ? "não informado" : brl(result.totals.proLabore / Math.max(1, counted))]]}
          how={peopleMissing ? "sem esse custo o resultado parece maior do que é. R$ 0 aqui não quer dizer custo zero." : "salário + encargos de cada pessoa a partir do mês de início + pró-labore."}
          trust={peopleMissing ? { tone: "missing", label: "Faltando", text: `falta ${missing.join(" e ")}` } : { tone: "ok", label: "Informado", text: result.headcount ? `${result.headcount} pessoa(s)` : "sem salários, confirmado" }}
          source="Assistente · Pessoas" href="#custos" linkLabel="Informar" />
        <ResultKpi title="Despesas e marketing" period={String(year)} value={brlK(costYear)}
          how="em cada mês, o maior entre o lançado no Financeiro e o previsto nas premissas."
          trust={{ tone: "ok", label: "Confiável", text: "lançamentos do Financeiro" }}
          source="Financeiro + premissas" href="/financeiro/pagar" linkLabel="Ver despesas" />
        <ResultKpi title="Resultado estimado" period={peopleMissing ? `${year} · antes de pessoas e pró-labore` : String(year)} value={brlK(result.totals.result)}
          chip={peopleMissing ? { text: "Incompleto", tone: "warn" } : undefined}
          rows={[["Margem de contribuição", brlK(result.totals.contribution)], ["− Despesas e marketing", brlK(costYear)], ["− Pessoas e pró-labore", peopleMissing ? "falta" : brlK(peopleYear), peopleMissing ? "#92400e" : undefined]]}
          how="margem de contribuição menos despesas, marketing, pessoas e pró-labore."
          trust={peopleMissing ? { tone: "missing", label: "Incompleto", text: "vai cair quando a folha for cadastrada" } : { tone: "estimate", label: "Estimado", text: "depende da margem estimada" }}
          source="cálculo da DRE" href="#dre" linkLabel="Ver DRE" />
        <ResultKpi title="Ponto de equilíbrio" period="receita mínima por mês" value={brlK(result.breakEvenMonthly)}
          chip={peopleMissing ? { text: "Incompleto", tone: "warn" } : undefined}
          how={`custos fixos do mês ÷ margem.${peopleMissing ? " Hoje os custos fixos estão sem a folha, por isso o número está baixo." : ""}`}
          trust={peopleMissing ? { tone: "missing", label: "Incompleto", text: "sem folha e pró-labore" } : { tone: "estimate", label: "Estimado", text: "depende da margem estimada" }}
          source="cálculo da DRE" href="#dre" linkLabel="Ver DRE" />
      </div>
    </>
  );
}

/** Ponte da receita ao resultado (DRE do SAP/Oracle); o custo que falta cadastrar aparece tracejado. */
function ResultBridge({ result, peopleMissing }: { result: PlanningResult; peopleMissing: boolean }) {
  const t = result.totals;
  const variable = t.revenue - t.contribution;
  const costs = t.expenses + t.marketing;
  const people = t.people + t.proLabore;
  const top = Math.max(1, t.revenue);
  const pct = (v: number) => `${Math.max(0, Math.min(100, (v / top) * 100))}%`;
  const rows: Array<{ label: string; from: number; to: number; text: string; kind: "total" | "cost" | "missing" | "result" }> = [
    { label: "Receita do ano", from: 0, to: t.revenue, text: brlK(t.revenue), kind: "total" },
    { label: "Custos variáveis", from: t.contribution, to: t.revenue, text: `− ${brlK(variable)}`, kind: "cost" },
    { label: "Contribuição", from: 0, to: t.contribution, text: brlK(t.contribution), kind: "total" },
    { label: "Despesas e marketing", from: Math.max(0, t.contribution - costs), to: t.contribution, text: `− ${brlK(costs)}`, kind: "cost" },
    peopleMissing
      ? { label: "Pessoas e pró-labore", from: 0, to: Math.max(0, t.result), text: "falta", kind: "missing" }
      : { label: "Pessoas e pró-labore", from: Math.max(0, t.contribution - costs - people), to: Math.max(0, t.contribution - costs), text: `− ${brlK(people)}`, kind: "cost" },
    { label: peopleMissing ? "Resultado (sem folha)" : "Resultado", from: Math.min(0, t.result), to: Math.max(0, t.result), text: brlK(t.result), kind: "result" },
  ];
  const style = (k: string): React.CSSProperties => k === "total" ? { background: "#1f6b4f" } : k === "cost" ? { background: "#c9cec9" } : k === "missing" ? { border: "2px dashed #b26b00", background: "repeating-linear-gradient(135deg,transparent 0 5px,#fdf1dc 5px 10px)" } : { background: result.totals.result >= 0 ? (peopleMissing ? "#d9a91a" : "#1f6b4f") : "#b42318" };
  return (
    <section className="rounded-xl border border-[#d9e1e8] bg-white p-4 sm:p-5" aria-label="Da receita ao resultado">
      <h3 className="text-[16px] font-bold">Da receita ao resultado</h3>
      <p className="text-[12.5px] text-[#556b82]">Ponte do ano: o que sai da receita até virar resultado.{peopleMissing ? " A faixa tracejada é o custo que ainda falta cadastrar." : ""}</p>
      <div className="mt-3 grid gap-1.5">
        {rows.map((r) => (
          <div key={r.label} className="grid grid-cols-[112px_minmax(0,1fr)_76px] items-center gap-2 text-[12.5px] sm:grid-cols-[170px_minmax(0,1fr)_96px] sm:text-[13px]">
            <span className="text-[#556b82]">{r.label}</span>
            <div className="relative h-[22px]"><i className="absolute bottom-0.5 top-0.5 rounded-[5px]" style={{ left: pct(r.from), width: `calc(${pct(r.to)} - ${pct(r.from)})`, minWidth: r.to > r.from || r.kind === "missing" ? 3 : 0, ...style(r.kind) }} /></div>
            <b className={`text-right ${r.kind === "missing" ? "text-amber-800" : ""}`}>{r.text}</b>
          </div>
        ))}
      </div>
    </section>
  );
}
