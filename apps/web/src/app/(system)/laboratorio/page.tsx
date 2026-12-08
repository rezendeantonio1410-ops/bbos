"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Check, Coffee, FlaskConical, GraduationCap, Layers, Plus, X } from "lucide-react";
import { Button, Card } from "@bbos/ui";
import { getApiBaseUrl } from "@/lib/api-url";
import { LotLinesPicker } from "@/components/lot-lines-picker";
import { labDecisionForForm } from "@/lib/lab-decision";

type Sample = {
  id: string;
  sampleNumber: string;
  status: string;
  createdAt: string;
  receipt: {
    id: string;
    receiptNumber: string;
    confirmedAt: string;
    netWeightKg: number;
    qualityStatus: string;
    qualityNotes?: string | null;
  };
  supplier: { name: string };
  origin: {
    farmName?: string | null;
    municipality?: string | null;
    state?: string | null;
    region?: string | null;
    harvest?: string | null;
    species: string;
    variety?: string | null;
    process?: string | null;
  };
  lot: {
    id: string;
    code: string;
    status: string;
    qualityScore?: number | null;
  };
  contract: {
    purchaseNumber: string;
    contractedWeightKg: number;
    maxMoisturePercent?: number | null;
    maxDefects?: number | null;
    minimumScore?: number | null;
    contractedScreen?: string | null;
  } | null;
  measured: {
    moisturePercent?: number | null;
    defects?: number | null;
    screen?: string | null;
    score?: number | null;
  };
  comparison: {
    issues: string[];
    withinContract: boolean;
    moisture?: { contracted: number; measured: number; difference: number };
    defects?: { contracted: number; measured: number; difference: number };
    score?: { contracted: number; measured: number; difference: number };
    screen?: { contracted: string; measured: string; within: boolean };
  };
};

const api = `${getApiBaseUrl()}/receipts`;
const professionalApi = `${getApiBaseUrl()}/professional-samples`;

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, { credentials: "include", ...init });
  const body = await response.json().catch(() => ({}));
  if (!response.ok)
    throw new Error(body.message ?? "Não foi possível carregar as amostras.");
  return body as T;
}

type SupplierOption = { id: string; name: string; originUnits: { id: string; name: string; state: string; municipality?: string | null; coffeeRegion?: { name: string } | null }[] };
type ProfessionalSample = { id: string; code: string; source: string; status: string; supplier?: { name: string } | null; originUnit?: { name: string } | null; harvest?: string | null; species?: string | null; cultivar?: string | null; process?: string | null; evaluations: { score?: number | null }[] };

function NewSessionChooser({ close, offer, professional, training }: { close: () => void; offer: () => void; professional: () => void; training: () => void }) {
  const choices = [
    { title: "Amostra de oferta", text: "Avaliar um café antes da compra.", flow: "Oferta → Cupping → Resultado → Aprovar para compra", icon: Coffee, action: offer, tone: "border-amber-200 bg-amber-50" },
    { title: "Lote / avaliação profissional", text: "Avaliar um café ligado à operação.", flow: "Recebimento → Cupping → Decisão operacional", icon: Layers, action: professional, tone: "border-sky-200 bg-sky-50" },
    { title: "Treinamento & calibração", text: "Treinar percepção e comparar resultados.", flow: "Sessão → Prova → Comparação → Aprendizado", icon: GraduationCap, action: training, tone: "border-violet-200 bg-violet-50" },
  ];
  return <div className="fixed inset-0 z-50 bg-black/30 p-3"><section role="dialog" aria-modal="true" className="mx-auto mt-8 max-h-[calc(100%-4rem)] w-full max-w-3xl overflow-y-auto rounded-3xl bg-white p-5 shadow-xl sm:p-7"><div className="flex items-start justify-between"><div><p className="text-xs font-bold uppercase tracking-[.14em] text-forest-700">Nova sessão</p><h2 className="mt-2 text-2xl font-bold">O que vamos avaliar hoje?</h2><p className="mt-1 text-sm text-stone-500">Escolha o caminho. O BBOS conduz o restante.</p></div><button type="button" onClick={close} aria-label="Fechar"><X /></button></div><div className="mt-6 grid gap-3">{choices.map(({ title, text, flow, icon: Icon, action, tone }) => <button type="button" key={title} onClick={action} className={`rounded-2xl border p-4 text-left transition hover:-translate-y-0.5 hover:shadow-md ${tone}`}><div className="flex items-start gap-3"><span className="rounded-xl bg-white p-2"><Icon size={20} /></span><span><strong className="block text-base">{title}</strong><span className="mt-1 block text-sm text-stone-600">{text}</span><span className="mt-3 block text-xs font-semibold text-stone-500">{flow}</span></span></div></button>)}</div><p className="mt-5 text-center text-xs text-stone-500">Training não aprova lotes nem movimenta estoque.</p></section></div>;
}

function SessionEntryCards({ offer, professional, training }: { offer: () => void; professional: () => void; training: () => void }) {
  return <section aria-label="Escolha o tipo de sessão" className="grid gap-3 md:grid-cols-3"><button type="button" onClick={offer} className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-left transition hover:-translate-y-0.5 hover:shadow-md"><div className="flex items-center gap-2 font-bold"><Coffee size={18} /> Amostra de oferta</div><p className="mt-2 text-sm text-stone-600">Avaliar um café antes da compra.</p></button><button type="button" onClick={professional} className="rounded-2xl border border-sky-200 bg-sky-50 p-4 text-left transition hover:-translate-y-0.5 hover:shadow-md"><div className="flex items-center gap-2 font-bold"><Layers size={18} /> Lote / avaliação profissional</div><p className="mt-2 text-sm text-stone-600">Avaliar um café ligado à operação.</p></button><button type="button" onClick={training} className="rounded-2xl border border-violet-200 bg-violet-50 p-4 text-left transition hover:-translate-y-0.5 hover:shadow-md"><div className="flex items-center gap-2 font-bold"><GraduationCap size={18} /> Training & calibração</div><p className="mt-2 text-sm text-stone-600">Treinar percepção e calibrar a equipe.</p></button></section>;
}

function OfferSampleForm({ close, saved }: { close: () => void; saved: () => void }) {
  const [suppliers, setSuppliers] = useState<SupplierOption[]>([]);
  const [supplierId, setSupplierId] = useState("");
  const [originUnitId, setOriginUnitId] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => { void request<SupplierOption[]>(`${professionalApi}/options`).then(setSuppliers).catch((e) => setError(e instanceof Error ? e.message : "Não foi possível carregar fornecedores.")); }, []);
  const supplier = suppliers.find((item) => item.id === supplierId);
  const submit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    setBusy(true); setError("");
    try {
      const payload = {
        source: "OFFER", supplierId, originUnitId: originUnitId || undefined,
        contactName: data.get("contactName"), country: data.get("country"), state: data.get("state"), municipality: data.get("municipality"), region: data.get("region"), harvest: data.get("harvest"), species: data.get("species"), cultivar: data.get("cultivar"), process: data.get("process"), screen: data.get("screen"),
        informedDefects: data.get("informedDefects") ? Number(data.get("informedDefects")) : undefined,
        informedMoisture: data.get("informedMoisture") ? Number(data.get("informedMoisture")) : undefined,
        supplierLotCode: data.get("supplierLotCode"), receivedAt: data.get("receivedAt") || undefined, notes: data.get("notes"),
      };
      await request(`${professionalApi}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });
      saved(); close();
    } catch (e) { setError(e instanceof Error ? e.message : "Não foi possível registrar a amostra."); } finally { setBusy(false); }
  };
  return <div className="fixed inset-0 z-50 bg-black/30 p-3"><form onSubmit={submit} className="mx-auto flex max-h-full w-full max-w-3xl flex-col overflow-hidden rounded-3xl bg-white shadow-xl"><header className="flex items-center justify-between border-b p-5"><div><p className="text-xs font-bold uppercase tracking-[.14em] text-forest-700">Amostra de oferta</p><h2 className="mt-1 text-xl font-bold">Registrar café antes da compra</h2></div><button type="button" onClick={close} aria-label="Fechar"><X /></button></header><main className="grid flex-1 gap-3 overflow-y-auto p-5 sm:grid-cols-2"><label className="text-sm font-semibold sm:col-span-2">Fornecedor<select required value={supplierId} onChange={(e) => { setSupplierId(e.target.value); setOriginUnitId(""); }} className="mt-1 w-full rounded-xl border p-3"><option value="">Selecione</option>{suppliers.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label><label className="text-sm font-semibold">Fazenda/unidade<select value={originUnitId} onChange={(e) => setOriginUnitId(e.target.value)} className="mt-1 w-full rounded-xl border p-3"><option value="">Não informada</option>{supplier?.originUnits.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label><label className="text-sm font-semibold">Contato<input name="contactName" className="mt-1 w-full rounded-xl border p-3" /></label>{["country:País", "state:Estado", "municipality:Município", "region:Região cafeeira", "harvest:Safra", "species:Espécie", "cultivar:Cultivar", "process:Processo", "screen:Peneira", "supplierLotCode:Lote do fornecedor", "receivedAt:Data de recebimento"].map((entry) => { const [name, label] = entry.split(":"); return <label key={name} className="text-sm font-semibold">{label}<input name={name} type={name === "receivedAt" ? "date" : "text"} className="mt-1 w-full rounded-xl border p-3" /></label>; })}<label className="text-sm font-semibold">Defeitos informados<input name="informedDefects" type="number" min="0" className="mt-1 w-full rounded-xl border p-3" /></label><label className="text-sm font-semibold">Umidade informada (%)<input name="informedMoisture" type="number" step=".1" min="0" className="mt-1 w-full rounded-xl border p-3" /></label><label className="text-sm font-semibold sm:col-span-2">Observações<textarea name="notes" className="mt-1 min-h-20 w-full rounded-xl border p-3" /></label>{error && <p className="rounded-xl bg-red-50 p-3 text-sm text-red-700 sm:col-span-2">{error}</p>}</main><footer className="flex justify-end gap-2 border-t p-4"><Button type="button" onClick={close} className="border bg-white text-stone-700">Cancelar</Button><Button type="submit" disabled={busy}>{busy ? "Salvando..." : "Registrar amostra"}</Button></footer></form></div>;
}

const statusLabel: Record<string, string> = {
  PENDING: "Pendente",
  IN_ANALYSIS: "Em análise",
  COMPLETED: "Concluída",
  REJECTED: "Reprovada",
};
const qualityLabel: Record<string, string> = {
  AWAITING_ANALYSIS: "Aguardando análise",
  APPROVED: "Aprovado",
  APPROVED_WITH_RESTRICTION: "Aprovado com ressalva",
  REJECTED: "Reprovado",
  BLOCKED: "Bloqueado",
};

function matchTab(sample: Sample, filter: string) {
  if (filter === "pending") return sample.status === "PENDING";
  if (filter === "analysis") return sample.status === "IN_ANALYSIS";
  if (filter === "approved") return sample.receipt.qualityStatus === "APPROVED" || sample.receipt.qualityStatus === "APPROVED_WITH_RESTRICTION";
  if (filter === "rejected") return sample.receipt.qualityStatus === "REJECTED";
  if (filter === "completed") return sample.status === "COMPLETED" || sample.status === "REJECTED";
  return true;
}
const SAMPLE_PILL: Record<string, [string, string]> = {
  AWAITING_ANALYSIS: ["bg-[#fff4e5] text-[#e76500]", "⏳ aguardando análise"],
  APPROVED: ["bg-[#e7f4ea] text-[#256f3a]", "✓ aprovado"],
  APPROVED_WITH_RESTRICTION: ["bg-[#e8f1fb] text-[#0a6ed1]", "✓ com ressalva"],
  REJECTED: ["bg-[#fde8e8] text-[#aa0808]", "⛔ reprovado"],
  BLOCKED: ["bg-[#fde8e8] text-[#aa0808]", "⛔ bloqueado"],
};
function LabCard({ color, title, sub, children }: { color: string; title: string; sub: string; children: React.ReactNode }) {
  return <section className="rounded-xl border border-[#d9e1e8] bg-white px-3.5 py-3" style={{ borderTop: `3px solid ${color}` }}><h2 className="text-[13.5px] font-bold">{title}</h2><p className="mb-2 text-[11.5px] text-[#556b82]">{sub}</p>{children}</section>;
}
function LabDonut({ parts, total }: { parts: Array<[number, string]>; total: number }) {
  const sum = parts.reduce((t, [n]) => t + n, 0) || 1;
  let offset = 25;
  return <svg viewBox="0 0 42 42" className="w-[96px] shrink-0" role="img" aria-label={`${total} amostras`}><circle cx="21" cy="21" r="15.9" fill="none" stroke="#eef1f4" strokeWidth="6" />{parts.filter(([n]) => n > 0).map(([n, c]) => { const len = (n / sum) * 100; const el = <circle key={c} cx="21" cy="21" r="15.9" fill="none" stroke={c} strokeWidth="6" strokeDasharray={`${Math.max(0, len - 1)} ${100 - Math.max(0, len - 1)}`} strokeDashoffset={offset} />; offset -= len; return el; })}<text x="21" y="23.5" textAnchor="middle" fontSize="7" fontWeight="800" fill="#1d2d3e">{total}</text></svg>;
}

function SampleDrawer({
  sample,
  close,
  reload,
}: {
  sample: Sample;
  close: () => void;
  reload: () => void;
}) {
  const [qualityStatus, setQualityStatus] = useState(() =>
    labDecisionForForm(sample.receipt.qualityStatus),
  );
  const [moisturePercent, setMoisturePercent] = useState(
    sample.measured.moisturePercent?.toString() ?? "",
  );
  const [defects, setDefects] = useState(
    sample.measured.defects?.toString() ?? "",
  );
  const [screen, setScreen] = useState(sample.measured.screen ?? "");
  const [score, setScore] = useState(sample.measured.score?.toString() ?? "");
  const [notes, setNotes] = useState(sample.receipt.qualityNotes ?? "");
  const [recommendedLines, setRecommendedLines] = useState<string[]>([]);
  const [divergence, setDivergence] = useState<{ message: string; canApprove: boolean } | null>(null);
  const [recommendedLineNotes, setRecommendedLineNotes] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const submit = async () => {
    setBusy(true);
    setError("");
    try {
      const response = await fetch(`${api}/lab-samples/${sample.id}/analysis`, {
        method: "PATCH",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          approveDivergence: divergence?.canApprove ? true : undefined,
          qualityStatus,
          moisturePercent: moisturePercent
            ? Number(moisturePercent)
            : undefined,
          defects: defects ? Number(defects) : undefined,
          screen: screen || undefined,
          score: score ? Number(score) : undefined,
          notes: notes || undefined,
          recommendedLines,
          recommendedLineNotes: recommendedLineNotes || undefined,
        }),
      });
      const payload = (await response.json().catch(() => ({}))) as { code?: string; message?: string; canApprove?: boolean };
      if (response.status === 409 && payload.code === "DIVERGENCE_PENDING") {
        setDivergence({ message: payload.message ?? "Divergência no recebimento.", canApprove: Boolean(payload.canApprove) });
        return;
      }
      if (!response.ok) throw new Error(payload.message ?? "Não foi possível salvar a análise.");
      reload();
      close();
    } catch (e) {
      setError(
        e instanceof Error ? e.message : "Não foi possível salvar a análise.",
      );
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="fixed inset-0 z-50 bg-forest-950/30 sm:p-3">
      <aside className="ml-auto flex h-dvh w-full max-w-2xl flex-col overflow-hidden bg-white shadow-xl sm:h-full sm:rounded-3xl">
        <header className="flex shrink-0 items-start justify-between border-b px-4 pb-3 pt-[max(.75rem,env(safe-area-inset-top))] sm:p-6">
          <div className="min-w-0 pr-3">
            <p className="text-xs font-bold uppercase tracking-[.14em] text-forest-700">
              Amostra {sample.sampleNumber}
            </p>
            <h2 className="mt-1 truncate text-lg font-bold sm:mt-2 sm:text-2xl">{sample.supplier.name}</h2>
            <p className="mt-0.5 truncate text-xs text-stone-500 sm:mt-1 sm:text-sm">
              {sample.receipt.receiptNumber} · lote {sample.lot.code}
            </p>
          </div>
          <button aria-label="Fechar" onClick={close} className="grid size-11 shrink-0 place-items-center rounded-full border border-stone-200 bg-white">
            <X />
          </button>
        </header>
        <main className="min-h-0 flex-1 overscroll-contain overflow-y-auto px-4 py-3 sm:p-6">
          <details className="group rounded-2xl border border-stone-200 bg-stone-50 sm:hidden">
            <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between px-3 text-xs font-bold text-stone-700">
              <span>Contexto do lote · {sample.receipt.netWeightKg.toLocaleString("pt-BR")} kg</span>
              <span className="text-forest-700 group-open:hidden">Ver</span>
              <span className="hidden text-forest-700 group-open:inline">Fechar</span>
            </summary>
            <div className="grid grid-cols-2 gap-2 border-t border-stone-200 px-3 py-3 text-xs">
              <span>Compra <b className="block">{sample.contract?.purchaseNumber ?? "—"}</b></span>
              <span>Café <b className="block">{sample.origin.species} · {sample.origin.variety ?? "—"}</b></span>
              <span>Origem <b className="block">{sample.origin.municipality ?? "—"}/{sample.origin.state ?? "—"}</b></span>
              <span>Safra / processo <b className="block">{sample.origin.harvest ?? "—"} · {sample.origin.process ?? "—"}</b></span>
            </div>
          </details>
          <Card className="hidden p-4 sm:block">
            <p className="text-xs font-bold uppercase tracking-wide text-stone-400">
              Contexto contratado
            </p>
            <div className="mt-3 grid grid-cols-2 gap-3 text-sm">
              <span>
                Compra{" "}
                <b className="block">
                  {sample.contract?.purchaseNumber ?? "—"}
                </b>
              </span>
              <span>
                Recebido{" "}
                <b className="block">
                  {sample.receipt.netWeightKg.toLocaleString("pt-BR")} kg
                </b>
              </span>
              <span>
                Origem{" "}
                <b className="block">
                  {sample.origin.farmName ?? "—"} ·{" "}
                  {sample.origin.municipality ?? "—"}/
                  {sample.origin.state ?? "—"}
                </b>
              </span>
              <span>
                Café{" "}
                <b className="block">
                  {sample.origin.species} · {sample.origin.variety ?? "—"}
                </b>
              </span>
              <span>
                Safra <b className="block">{sample.origin.harvest ?? "—"}</b>
              </span>
              <span>
                Processo <b className="block">{sample.origin.process ?? "—"}</b>
              </span>
            </div>
          </Card>
          <details className={`group mt-2 rounded-2xl border px-3 sm:hidden ${sample.comparison.withinContract ? "border-emerald-200 bg-emerald-50" : "border-amber-200 bg-amber-50"}`}>
            <summary className={`flex min-h-11 cursor-pointer list-none items-center justify-between text-xs font-bold ${sample.comparison.withinContract ? "text-emerald-800" : "text-amber-900"}`}>
              <span>{sample.comparison.withinContract ? "✓ Dentro do padrão contratado" : `${sample.comparison.issues.length} divergência(s) para revisar`}</span>
              <span className="group-open:hidden">Detalhes</span>
              <span className="hidden group-open:inline">Fechar</span>
            </summary>
            <div className="space-y-1 border-t border-current/10 py-3 text-xs text-stone-700">
              {sample.comparison.moisture && <p>Umidade: {sample.comparison.moisture.measured}% · máximo {sample.comparison.moisture.contracted}%</p>}
              {sample.comparison.defects && <p>Defeitos: {sample.comparison.defects.measured} · máximo {sample.comparison.defects.contracted}</p>}
              {sample.comparison.score && <p>Pontuação: {sample.comparison.score.measured} · mínimo {sample.comparison.score.contracted}</p>}
              {sample.comparison.screen && <p>Peneira: {sample.comparison.screen.measured} · contratada {sample.comparison.screen.contracted}</p>}
              {sample.comparison.issues.map((issue) => <p key={issue}>• {issue}</p>)}
            </div>
          </details>
          <Card className="mt-4 hidden p-4 sm:block">
            <p className="text-xs font-bold uppercase tracking-wide text-stone-400">
              Comparação automática
            </p>
            <div className="mt-3 space-y-2 text-sm">
              {sample.comparison.moisture && (
                <p>
                  Umidade: {sample.comparison.moisture.measured}% medida ·
                  máximo {sample.comparison.moisture.contracted}% · diferença{" "}
                  {sample.comparison.moisture.difference.toFixed(1)} p.p.
                </p>
              )}
              {sample.comparison.defects && (
                <p>
                  Defeitos: {sample.comparison.defects.measured} encontrados ·
                  máximo {sample.comparison.defects.contracted}
                </p>
              )}
              {sample.comparison.score && (
                <p>
                  Pontuação: {sample.comparison.score.measured} obtida · mínimo{" "}
                  {sample.comparison.score.contracted}
                </p>
              )}
              {sample.comparison.screen && (
                <p>
                  Peneira: {sample.comparison.screen.measured} observada ·
                  contratada {sample.comparison.screen.contracted}
                </p>
              )}
              {sample.comparison.withinContract ? (
                <p className="font-semibold text-forest-800">
                  Este lote atende ao padrão contratado.
                </p>
              ) : (
                <div className="rounded-xl bg-amber-50 p-3 text-amber-900">
                  <b>
                    Há {sample.comparison.issues.length} divergência(s) que
                    precisam da sua atenção.
                  </b>
                  {sample.comparison.issues.map((issue) => (
                    <p key={issue} className="mt-1 text-xs">
                      {issue}
                    </p>
                  ))}
                </div>
              )}
            </div>
          </Card>
          <div className="mt-3 grid grid-cols-2 gap-x-2 gap-y-3 sm:mt-4 sm:gap-4">
            <label className="text-xs font-semibold">
              <span className="sm:hidden">Umidade (%)</span><span className="hidden sm:inline">Umidade medida (%)</span>
              <input
                type="number"
                step=".1"
                value={moisturePercent}
                onChange={(e) => setMoisturePercent(e.target.value)}
                inputMode="decimal"
                className="mt-1 min-h-11 w-full rounded-xl border bg-stone-50 px-3 py-2 text-base sm:py-3 sm:text-sm"
              />
            </label>
            <label className="text-xs font-semibold">
              <span className="sm:hidden">Defeitos</span><span className="hidden sm:inline">Defeitos encontrados</span>
              <input
                type="number"
                min="0"
                value={defects}
                onChange={(e) => setDefects(e.target.value)}
                inputMode="numeric"
                className="mt-1 min-h-11 w-full rounded-xl border bg-stone-50 px-3 py-2 text-base sm:py-3 sm:text-sm"
              />
            </label>
            <label className="text-xs font-semibold">
              Peneira/classificação
              <input
                value={screen}
                onChange={(e) => setScreen(e.target.value)}
                className="mt-1 min-h-11 w-full rounded-xl border bg-stone-50 px-3 py-2 text-base sm:py-3 sm:text-sm"
              />
            </label>
            <label className="text-xs font-semibold">
              Pontuação
              <input
                type="number"
                step=".1"
                value={score}
                onChange={(e) => setScore(e.target.value)}
                inputMode="decimal"
                className="mt-1 min-h-11 w-full rounded-xl border bg-stone-50 px-3 py-2 text-base sm:py-3 sm:text-sm"
              />
            </label>
            <label className="col-span-2 text-xs font-semibold">
              Decisão de qualidade
              <select
                value={qualityStatus}
                onChange={(e) =>
                  setQualityStatus(labDecisionForForm(e.target.value))
                }
                className="mt-1 min-h-11 w-full rounded-xl border bg-stone-50 px-3 py-2 text-base sm:py-3 sm:text-sm"
              >
                <option value="APPROVED">Aprovado</option>
                <option value="APPROVED_WITH_RESTRICTION">
                  Aprovado com ressalva
                </option>
                <option value="BLOCKED">Bloqueado</option>
                <option value="REJECTED">Reprovado</option>
              </select>
            </label>
            <div className="col-span-2 text-xs font-semibold">
              Indicação de uso na Bispo · não restritiva
              <p className="mb-2 mt-0.5 font-normal text-stone-500">Escolha uma ou mais linhas. O lote já fica classificado nelas.</p>
              <LotLinesPicker value={recommendedLines} onChange={setRecommendedLines} />
            </div>
            <label className="col-span-2 text-xs font-semibold">
              Justificativa da indicação · opcional
              <textarea value={recommendedLineNotes} onChange={(e) => setRecommendedLineNotes(e.target.value)} className="mt-1 min-h-14 w-full rounded-xl border bg-stone-50 px-3 py-2 text-base sm:min-h-16 sm:py-3 sm:text-sm" placeholder="Ex.: perfil doce, chocolate e baixa acidez." />
            </label>
            <label className="col-span-2 text-xs font-semibold">
              Observações técnicas
              <textarea
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                className="mt-1 min-h-14 w-full rounded-xl border bg-stone-50 px-3 py-2 text-base sm:min-h-24 sm:py-3 sm:text-sm"
              />
            </label>
          </div>
          {divergence && (
            <div role="alert" className="mt-4 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
              <p className="font-semibold">{divergence.message}</p>
              <p className="mt-1 text-xs">
                {divergence.canApprove
                  ? "Clique em Salvar de novo para aprovar a divergência e liberar o lote. Fica registrado com seu nome."
                  : "Peça para a diretoria abrir esta análise e salvar."}
              </p>
            </div>
          )}
          {error && (
            <p className="mt-4 rounded-xl bg-red-50 p-3 text-sm text-red-700">
              {error}
            </p>
          )}
        </main>
        <footer className="grid shrink-0 grid-cols-[auto_minmax(0,1fr)] gap-2 border-t bg-white px-3 pb-[max(.75rem,env(safe-area-inset-bottom))] pt-3 sm:flex sm:justify-end sm:gap-3 sm:p-4">
          <Button
            onClick={close}
            className="min-h-12 border border-stone-200 bg-white px-3 text-stone-700"
          >
            Cancelar
          </Button>
          <Button disabled={busy} onClick={submit} className="min-h-12 justify-center px-3 text-sm">
            {busy ? "Salvando..." : qualityStatus === "APPROVED" ? "Aprovar e liberar lote" : "Concluir análise"}
          </Button>
        </footer>
      </aside>
    </div>
  );
}

export default function LaboratorioPage() {
  const [samples, setSamples] = useState<Sample[]>([]);
  const [professionalSamples, setProfessionalSamples] = useState<ProfessionalSample[]>([]);
  const [offerForm, setOfferForm] = useState(false);
  const [newSessionChooser, setNewSessionChooser] = useState(false);
  const [filter, setFilter] = useState("pending");
  const [selected, setSelected] = useState<Sample | null>(null);
  const [error, setError] = useState("");
  const load = () =>
    Promise.all([request<Sample[]>(`${api}/lab-samples`), request<ProfessionalSample[]>(professionalApi)])
      .then(([received, professional]) => { setSamples(received); setProfessionalSamples(professional); })
      .catch((e) =>
        setError(
          e instanceof Error
            ? e.message
            : "Não foi possível carregar o laboratório.",
        ),
      );
  useEffect(() => {
    void load();
  }, []);
  const visible = useMemo(() => samples.filter((sample) => matchTab(sample, filter)), [samples, filter]);
  const tabs = [
    ["pending", "Pendentes"],
    ["analysis", "Em análise"],
    ["completed", "Concluídas"],
    ["approved", "Aprovadas"],
    ["rejected", "Reprovadas"],
  ] as const;
  const count = (value: string) => samples.filter((sample) => matchTab(sample, value)).length;
  const decided = samples.filter((x) => ["APPROVED", "APPROVED_WITH_RESTRICTION", "REJECTED", "BLOCKED"].includes(x.receipt.qualityStatus));
  const approvedN = decided.filter((x) => x.receipt.qualityStatus === "APPROVED").length;
  const restrictedN = decided.filter((x) => x.receipt.qualityStatus === "APPROVED_WITH_RESTRICTION").length;
  const rejectedN = decided.filter((x) => ["REJECTED", "BLOCKED"].includes(x.receipt.qualityStatus)).length;
  const waitingN = samples.filter((x) => x.receipt.qualityStatus === "AWAITING_ANALYSIS").length;
  const scores = samples.map((x) => x.measured.score ?? x.lot.qualityScore).filter((v): v is number => typeof v === "number" && v > 0);
  const avgScore = scores.length ? scores.reduce((t, v) => t + v, 0) / scores.length : null;
  const measuredWithContract = samples.filter((x) => x.contract && (x.measured.score != null || x.measured.moisturePercent != null || x.measured.defects != null));
  const outside = measuredWithContract.filter((x) => !x.comparison.withinContract);
  const issueCounts = outside.flatMap((x) => x.comparison.issues).reduce<Record<string, number>>((acc, issue) => ((acc[issue] = (acc[issue] ?? 0) + 1), acc), {});
  const today = new Date(Date.now() - 3 * 3_600_000).toISOString().slice(0, 10);
  const oldestPending = samples.filter((x) => x.status === "PENDING").map((x) => x.createdAt).sort()[0];
  const oldestDays = oldestPending ? Math.max(0, Math.round((Date.parse(today) - Date.parse(oldestPending.slice(0, 10))) / 86_400_000)) : null;
  const buckets = [["< 80", 0, 80], ["80–82", 80, 82], ["82–84", 82, 84], ["84–86", 84, 86], ["86+", 86, 101]] as const;
  const bucketCounts = buckets.map(([label, min, max]) => ({ label, n: scores.filter((v) => v >= min && v < max).length }));
  const maxBucket = Math.max(1, ...bucketCounts.map((x) => x.n));
  const offers = professionalSamples.filter((item) => item.source === "OFFER");
  return (
    <div className="mx-auto max-w-[1280px] space-y-3 text-[#1d2d3e]">
      <section className="overflow-hidden rounded-xl border border-[#d9e1e8] bg-white">
        <div className="flex flex-wrap items-start justify-between gap-3 px-4 pb-2.5 pt-3.5 sm:px-5">
          <div>
            <p className="flex items-center gap-1.5 text-[11.5px] text-[#556b82]"><FlaskConical size={12} />Qualidade › Laboratório</p>
            <h1 className="mt-0.5 text-[21px] font-bold">Laboratório &amp; Cupping</h1>
          </div>
          <div className="flex flex-wrap gap-2">
            <Link href="/laboratorio/cupping" className="inline-flex min-h-9 items-center rounded-lg border border-[#d9e1e8] bg-white px-3 text-[12px] font-bold text-[#0a6ed1]">Histórico</Link>
            <Link href="/laboratorio/cupping-training" className="inline-flex min-h-9 items-center rounded-lg border border-[#d9e1e8] bg-white px-3 text-[12px] font-bold text-[#0a6ed1]">Treinamento</Link>
            <Link href="/laboratorio/aula" className="inline-flex min-h-9 items-center rounded-lg border border-[#d9e1e8] bg-white px-3 text-[12px] font-bold text-[#0a6ed1]">Aula guiada</Link>
            <button type="button" onClick={() => setNewSessionChooser(true)} className="inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-[#0e191d] px-3.5 text-[12px] font-bold text-white"><Plus size={14} />Nova sessão</button>
          </div>
        </div>
        <dl className="grid grid-cols-2 border-t border-[#d9e1e8] sm:grid-cols-3 lg:grid-cols-5">
          {[
            { label: "Pendentes", value: String(count("pending")), note: oldestDays !== null ? `mais antiga há ${oldestDays} dia(s)` : "nada esperando", tone: count("pending") ? "warn" : undefined },
            { label: "Em análise", value: String(count("analysis")), note: "amostras abertas" },
            { label: "Aprovação", value: decided.length ? `${Math.round(((approvedN + restrictedN) / decided.length) * 100)}%` : "—", note: `${decided.length} lote(s) decidido(s)`, tone: decided.length && rejectedN === 0 ? "good" : undefined },
            { label: "Pontuação média", value: avgScore === null ? "—" : avgScore.toLocaleString("pt-BR", { maximumFractionDigits: 1 }), note: `${scores.length} amostra(s) pontuada(s)` },
            { label: "Fora do contrato", value: String(outside.length), note: measuredWithContract.length ? `de ${measuredWithContract.length} medida(s)` : "sem medições", tone: outside.length ? "bad" : undefined },
          ].map((k) => (
            <div key={k.label} className="border-b border-r border-[#d9e1e8] px-4 py-2.5 lg:border-b-0 lg:last:border-r-0 sm:px-5">
              <dt className="text-[10.5px] font-bold uppercase tracking-[.06em] text-[#556b82]">{k.label}</dt>
              <dd className={`mt-0.5 text-[18px] font-bold ${k.tone === "warn" ? "text-[#e76500]" : k.tone === "bad" ? "text-[#aa0808]" : k.tone === "good" ? "text-[#256f3a]" : ""}`}>{k.value}</dd>
              <dd className="text-[11.5px] text-[#556b82]">{k.note}</dd>
            </div>
          ))}
        </dl>
      </section>
      {error && <p className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-[12.5px] text-red-700">{error}</p>}

      <div className="grid gap-3 md:grid-cols-3">
        <LabCard color="#6a4ce2" title="Pontuação das amostras" sub="Quantas amostras em cada faixa (SCA)">
          <div className="flex h-28 items-end gap-2 border-b border-[#d9e1e8] px-1">
            {bucketCounts.map((x, i) => (
              <div key={x.label} className="flex h-full flex-1 flex-col items-center justify-end gap-1">
                <span className="text-[11px] font-bold">{x.n || ""}</span>
                <i title={`${x.label}: ${x.n}`} className="block w-full max-w-10 rounded-t" style={{ height: `${(x.n / maxBucket) * 85}%`, minHeight: x.n ? 4 : 0, background: ["#c5cfd8", "#9fb3c8", "#257de0", "#1d5fb0", "#6a4ce2"][i] }} />
              </div>
            ))}
          </div>
          <div className="flex gap-2 px-1 pt-1 text-center text-[10.5px] text-[#556b82]">{bucketCounts.map((x) => <span key={x.label} className="flex-1">{x.label}</span>)}</div>
        </LabCard>
        <LabCard color="#256f3a" title="Decisões de qualidade" sub="Lotes recebidos, por resultado">
          <div className="flex items-center gap-4">
            <LabDonut parts={[[approvedN, "#256f3a"], [restrictedN, "#0a6ed1"], [rejectedN, "#aa0808"], [waitingN, "#e76500"]]} total={samples.length} />
            <div className="flex-1 text-[12px]">
              {([["✓ Aprovados", approvedN, "#256f3a"], ["✓ Com ressalva", restrictedN, "#0a6ed1"], ["⛔ Reprovados", rejectedN, "#aa0808"], ["⏳ Aguardando", waitingN, "#e76500"]] as const).map(([label, n, c]) => (
                <div key={label} className="flex items-center justify-between border-b border-[#eef1f4] py-1 last:border-b-0"><span><i className="mr-1.5 inline-block size-2 rounded-sm" style={{ background: c }} />{label}</span><b>{n}</b></div>
              ))}
            </div>
          </div>
        </LabCard>
        <LabCard color="#aa0808" title="Contrato × medido" sub="O que mais sai do combinado na compra">
          {measuredWithContract.length === 0 ? <p className="py-6 text-center text-[12px] text-[#556b82]">Ainda não há medições comparadas com o contrato.</p> : (
            <>
              <div className="flex h-3 overflow-hidden rounded-full bg-[#eef1f4]" title={`${measuredWithContract.length - outside.length} dentro · ${outside.length} fora`}>
                <i className="block h-full bg-[#256f3a]" style={{ width: `${((measuredWithContract.length - outside.length) / measuredWithContract.length) * 100}%` }} />
                <i className="block h-full bg-[#aa0808]" style={{ width: `${(outside.length / measuredWithContract.length) * 100}%` }} />
              </div>
              <p className="mt-1 text-[11.5px] text-[#556b82]"><b className="text-[#256f3a]">{measuredWithContract.length - outside.length} dentro</b> · <b className="text-[#aa0808]">{outside.length} fora</b> do contrato</p>
              <div className="mt-2 text-[12px]">
                {Object.entries(issueCounts).sort((x, y) => y[1] - x[1]).slice(0, 4).map(([issue, n]) => <div key={issue} className="flex justify-between gap-2 border-b border-[#eef1f4] py-1 last:border-b-0"><span className="min-w-0 truncate">{issue}</span><b>{n}</b></div>)}
                {outside.length === 0 && <p className="text-[#256f3a]">Todas as amostras medidas estão dentro do contrato.</p>}
              </div>
            </>
          )}
        </LabCard>
      </div>

      <SessionEntryCards offer={() => setOfferForm(true)} professional={() => { window.location.href = "/laboratorio/cupping"; }} training={() => { window.location.href = "/laboratorio/cupping-training"; }} />

      <section className="overflow-hidden rounded-xl border border-[#d9e1e8] bg-white">
        <div className="flex flex-wrap items-center justify-between gap-2 px-4 pt-2.5 sm:px-5"><h2 className="text-[14px] font-bold">Amostras de lotes recebidos</h2></div>
        <nav aria-label="Situação das amostras" className="mt-1 flex gap-1 overflow-x-auto border-b border-[#d9e1e8] px-2 sm:px-3">
          {tabs.map(([value, label]) => (
            <button key={value} type="button" onClick={() => setFilter(value)} aria-pressed={filter === value} className={`whitespace-nowrap border-b-[3px] px-2.5 py-2 text-[12.5px] font-semibold ${filter === value ? "border-[#0a6ed1] text-[#0a6ed1]" : "border-transparent text-[#556b82] hover:text-[#1d2d3e]"}`}>
              {label}<span className="ml-1.5 rounded-full bg-[#eef1f4] px-1.5 text-[10.5px] text-[#1d2d3e]">{count(value)}</span>
            </button>
          ))}
        </nav>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[860px] text-[12.5px]">
            <thead><tr className="bg-[#f5f6f7] text-left text-[10.5px] uppercase tracking-[.05em] text-[#556b82]"><th className="px-4 py-2 font-bold sm:px-5">Amostra</th><th className="px-3 py-2 font-bold">Lote</th><th className="px-3 py-2 font-bold">Fornecedor / origem</th><th className="px-3 py-2 font-bold">Café</th><th className="px-3 py-2 text-right font-bold">kg</th><th className="px-3 py-2 text-right font-bold">Pontos</th><th className="px-3 py-2 text-right font-bold">Umidade</th><th className="px-3 py-2 font-bold">Situação</th><th className="px-4 py-2 sm:px-5" /></tr></thead>
            <tbody>
              {visible.length === 0 && <tr><td colSpan={9} className="px-5 py-8 text-center text-[#556b82]"><Check className="mx-auto mb-1 text-[#256f3a]" size={18} />Nenhuma amostra nesta situação.</td></tr>}
              {visible.map((sample) => {
                const st = SAMPLE_PILL[sample.receipt.qualityStatus] ?? ["bg-stone-100 text-stone-700", qualityLabel[sample.receipt.qualityStatus] ?? statusLabel[sample.status] ?? sample.status];
                const score = sample.measured.score ?? sample.lot.qualityScore ?? null;
                const minScore = sample.contract?.minimumScore ?? null;
                const moist = sample.measured.moisturePercent ?? null;
                const maxMoist = sample.contract?.maxMoisturePercent ?? null;
                return (
                  <tr key={sample.id} className="cursor-pointer border-t border-[#eef1f4] hover:bg-[#f7f9fb]" onClick={() => setSelected(sample)}>
                    <td className="px-4 py-2 sm:px-5"><b>{sample.sampleNumber}</b><span className="block text-[11px] text-[#556b82]">{sample.receipt.receiptNumber} · {new Date(sample.createdAt).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" })}</span></td>
                    <td className="px-3 py-2">{sample.lot.code}</td>
                    <td className="px-3 py-2">{sample.supplier.name}<span className="block text-[11px] text-[#556b82]">{[sample.origin.farmName, sample.origin.municipality && `${sample.origin.municipality}/${sample.origin.state ?? "—"}`].filter(Boolean).join(" · ") || "origem não informada"}</span></td>
                    <td className="px-3 py-2">{[sample.origin.variety ?? sample.origin.species, sample.origin.process].filter(Boolean).map((v) => String(v).replaceAll("_", " ").toLowerCase()).join(" · ")}<span className="block text-[11px] text-[#556b82]">safra {sample.origin.harvest ?? "—"}</span></td>
                    <td className="px-3 py-2 text-right">{Number(sample.receipt.netWeightKg).toLocaleString("pt-BR")}</td>
                    <td className={`px-3 py-2 text-right font-bold ${score !== null && minScore !== null && score < minScore ? "text-[#aa0808]" : ""}`}>{score === null ? "—" : score.toLocaleString("pt-BR")}{minScore !== null && <span className="block text-[11px] font-normal text-[#556b82]">mín. {minScore}</span>}</td>
                    <td className={`px-3 py-2 text-right ${moist !== null && maxMoist !== null && moist > maxMoist ? "font-bold text-[#aa0808]" : ""}`}>{moist === null ? "—" : `${moist.toLocaleString("pt-BR")}%`}{maxMoist !== null && <span className="block text-[11px] font-normal text-[#556b82]">máx. {maxMoist}%</span>}</td>
                    <td className="px-3 py-2"><span className={`whitespace-nowrap rounded-full px-2 py-px text-[11px] font-bold ${st[0]}`}>{st[1]}</span>{sample.contract && !sample.comparison.withinContract && sample.comparison.issues.length > 0 && <span className="mt-0.5 block text-[11px] font-semibold text-[#aa0808]">fora do contrato</span>}</td>
                    <td className="px-4 py-2 text-right sm:px-5"><button type="button" onClick={(event) => { event.stopPropagation(); setSelected(sample); }} className="whitespace-nowrap text-[12px] font-bold text-[#0a6ed1] hover:underline">{sample.receipt.qualityStatus === "AWAITING_ANALYSIS" ? "Analisar ›" : "Ver ›"}</button></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      <section className="overflow-hidden rounded-xl border border-[#d9e1e8] bg-white">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#d9e1e8] px-4 py-2.5 sm:px-5"><h2 className="flex items-center gap-2 text-[14px] font-bold">Amostras de oferta <span className="rounded-full bg-[#e8f1fb] px-2 py-px text-[11px] font-bold text-[#0a6ed1]">{offers.length}</span></h2><button type="button" onClick={() => setOfferForm(true)} className="text-[12px] font-bold text-[#0a6ed1] hover:underline">+ Registrar oferta</button></div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[720px] text-[12.5px]">
            <thead><tr className="bg-[#f5f6f7] text-left text-[10.5px] uppercase tracking-[.05em] text-[#556b82]"><th className="px-4 py-2 font-bold sm:px-5">Oferta</th><th className="px-3 py-2 font-bold">Fornecedor / origem</th><th className="px-3 py-2 font-bold">Café</th><th className="px-3 py-2 text-right font-bold">Pontos</th><th className="px-3 py-2 font-bold">Situação</th><th className="px-4 py-2 sm:px-5" /></tr></thead>
            <tbody>
              {offers.length === 0 && <tr><td colSpan={6} className="px-5 py-6 text-center text-[#556b82]">Nenhuma oferta registrada. Registre uma amostra antes de comprar.</td></tr>}
              {offers.map((item) => {
                const evalScores = item.evaluations.map((e) => e.score).filter((v): v is number => typeof v === "number");
                const offerScore = evalScores.length ? evalScores.reduce((t, v) => t + v, 0) / evalScores.length : null;
                const pill = item.status === "APPROVED_FOR_PURCHASE" ? ["bg-[#e7f4ea] text-[#256f3a]", "aprovada para compra"] : item.status === "REJECTED" ? ["bg-[#fde8e8] text-[#aa0808]", "reprovada"] : item.status === "EVALUATED" ? ["bg-[#e8f1fb] text-[#0a6ed1]", "avaliada"] : item.status === "IN_ANALYSIS" ? ["bg-[#fff4e5] text-[#e76500]", "em análise"] : ["bg-stone-100 text-stone-700", "recebida"];
                return (
                  <tr key={item.id} className="border-t border-[#eef1f4] hover:bg-[#f7f9fb]">
                    <td className="px-4 py-2 font-bold sm:px-5">{item.code}</td>
                    <td className="px-3 py-2">{item.supplier?.name ?? "Fornecedor não informado"}<span className="block text-[11px] text-[#556b82]">{item.originUnit?.name ?? "origem não informada"}</span></td>
                    <td className="px-3 py-2">{[item.species, item.cultivar, item.process].filter(Boolean).map((v) => String(v).replaceAll("_", " ").toLowerCase()).join(" · ") || "—"}<span className="block text-[11px] text-[#556b82]">safra {item.harvest ?? "—"}</span></td>
                    <td className="px-3 py-2 text-right font-bold">{offerScore === null ? "—" : offerScore.toLocaleString("pt-BR", { maximumFractionDigits: 1 })}</td>
                    <td className="px-3 py-2"><span className={`whitespace-nowrap rounded-full px-2 py-px text-[11px] font-bold ${pill[0]}`}>{pill[1]}</span></td>
                    <td className="whitespace-nowrap px-4 py-2 text-right sm:px-5"><Link href={`/laboratorio/cupping-profissional/${encodeURIComponent(item.id)}`} className="text-[12px] font-bold text-[#0a6ed1] hover:underline">Cupping ›</Link>{item.status === "APPROVED_FOR_PURCHASE" && <Link href={`/compras-cafe-verde-v2?sampleId=${encodeURIComponent(item.id)}`} className="ml-3 text-[12px] font-bold text-[#256f3a] hover:underline">Comprar ›</Link>}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
      {selected && (
        <SampleDrawer
          sample={selected}
          close={() => setSelected(null)}
          reload={load}
        />
      )}
      {offerForm && <OfferSampleForm close={() => setOfferForm(false)} saved={() => setError("")} />}
      {newSessionChooser && <NewSessionChooser close={() => setNewSessionChooser(false)} offer={() => { setNewSessionChooser(false); setOfferForm(true); }} professional={() => { window.location.href = "/laboratorio/cupping"; }} training={() => { window.location.href = "/laboratorio/cupping-training"; }} />}
    </div>
  );
}
