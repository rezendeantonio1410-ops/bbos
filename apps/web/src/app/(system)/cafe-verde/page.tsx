"use client";

import Link from "next/link";
import * as React from "react";
import { ArrowRight, Download, Plus, RefreshCw, Sparkles } from "lucide-react";
import { getApiBaseUrl } from "@/lib/api-url";
import { fetchSessionIdentity, type SessionIdentity } from "@/lib/auth-session";
import { GreenLotCountDialog } from "@/components/green-lot-count-dialog";
import { greenCoffeeInsight, type GreenOverview } from "@/lib/green-coffee-overview";

/**
 * Café verde no padrão SAP (Overview Page): cabeçalho com 6 números, trilha
 * das etapas com contagem (Salesforce Path), sugestão da BISU (Oracle "next
 * best action"), cards com micrográficos e uma ação no rodapé de cada card.
 */

const API = getApiBaseUrl();
type Purchase = { approvalStatus: string; externalAcceptanceStatus: string; operationalStatus: string; balanceKg: number };
type StockSummary = { activeLots?: number; attentionLots?: number; blockedLots?: number };

const brl = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 0 });
const brl2 = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
const kg = (v: number) => `${Math.round(v).toLocaleString("pt-BR")} kg`;
const ddmm = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;
const MONTH = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
/** Paleta categórica validada (uma cor por linha, ordem fixa). */
const LINE_COLOR: Record<string, string> = { SUPERIOR: "#257de0", GOURMET: "#f47230", CLASSICOS: "#00b894", EPICOS: "#f2a600", RAROS: "#ee7fac" };
const LINE_LABEL: Record<string, string> = { SUPERIOR: "Superior", GOURMET: "Gourmet", CLASSICOS: "Clássicos", EPICOS: "Épicos", RAROS: "Raros" };
const LOT_STATUS: Record<string, [string, string]> = {
  APPROVED: ["✓ aprovado", "bg-emerald-50 text-emerald-800"],
  RECEIVED: ["⏳ aguardando análise", "bg-amber-50 text-amber-800"],
  QUALITY_REVIEW: ["⏳ em análise", "bg-amber-50 text-amber-800"],
  BLOCKED: ["⛔ bloqueado", "bg-red-50 text-red-800"],
};
const LOT_ORDER: Record<string, number> = { BLOCKED: 0, RECEIVED: 1, QUALITY_REVIEW: 1, APPROVED: 2 };

async function getJson<T>(url: string): Promise<T> {
  const response = await fetch(url, { credentials: "include", cache: "no-store" });
  if (!response.ok) throw Object.assign(new Error(`HTTP ${response.status}`), { status: response.status });
  return (await response.json()) as T;
}

function todayLocal() {
  return new Date(Date.now() - 3 * 3_600_000).toISOString().slice(0, 10);
}

export default function GreenCoffeeHome() {
  const [data, setData] = React.useState<GreenOverview | null>(null);
  const [counts, setCounts] = React.useState({ purchases: 0, delivery: 0, receipts: 0, stock: 0, attention: 0, blocked: 0 });
  const [loading, setLoading] = React.useState(true);
  const [refreshing, setRefreshing] = React.useState(false);
  const [warning, setWarning] = React.useState("");
  const [noAccess, setNoAccess] = React.useState(false);
  const [session, setSession] = React.useState<SessionIdentity | null>(null);
  const [line, setLine] = React.useState<string>("ALL");
  const [countLotId, setCountLotId] = React.useState<string | null>(null);
  const [countMessage, setCountMessage] = React.useState("");
  const [referenceMessage, setReferenceMessage] = React.useState("");
  const [initializingReferences, setInitializingReferences] = React.useState(false);

  const load = React.useCallback(async (manual = false) => {
    if (manual) setRefreshing(true);
    const [overview, purchases, receipts, stock, me] = await Promise.allSettled([
      getJson<GreenOverview>(`${API}/command-center/green-overview`),
      getJson<Purchase[]>(`${API}/green-coffee-purchases`),
      getJson<unknown[]>(`${API}/receipts`),
      getJson<StockSummary>(`${API}/inventory/summary`),
      fetchSessionIdentity(API),
    ]);
    if (me.status === "fulfilled") setSession(me.value);
    if (overview.status === "fulfilled") setData(overview.value);
    else setNoAccess((overview.reason as { status?: number })?.status === 403);
    setCounts((current) => ({
      purchases: purchases.status === "fulfilled" ? purchases.value.length : current.purchases,
      delivery: purchases.status === "fulfilled" ? purchases.value.filter((p) => ["AWAITING_DELIVERY", "PARTIALLY_RECEIVED"].includes(p.operationalStatus)).length : current.delivery,
      receipts: receipts.status === "fulfilled" ? receipts.value.length : current.receipts,
      stock: stock.status === "fulfilled" ? stock.value.activeLots ?? 0 : current.stock,
      attention: stock.status === "fulfilled" ? stock.value.attentionLots ?? 0 : current.attention,
      blocked: stock.status === "fulfilled" ? stock.value.blockedLots ?? 0 : current.blocked,
    }));
    const failed = [overview, purchases, receipts, stock].filter((r) => r.status === "rejected" && (r.reason as { status?: number })?.status !== 403).length;
    setWarning(failed ? "Algumas informações estão temporariamente indisponíveis. Os dados que chegaram foram mantidos." : "");
    setLoading(false);
    setRefreshing(false);
  }, []);

  React.useEffect(() => { void load(); }, [load]);

  const initializeReferences = async () => {
    setInitializingReferences(true); setReferenceMessage("");
    try {
      const response = await fetch(`${API}/admin/coffee-reference-data/initialize`, { method: "POST", credentials: "include" });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok || payload.success !== true) throw new Error(payload.message ?? "Não foi possível inicializar os dados mestres.");
      setReferenceMessage("Dados mestres configurados"); await load(true);
    } catch (error) { setReferenceMessage(error instanceof Error ? error.message : "Não foi possível inicializar os dados mestres."); }
    finally { setInitializingReferences(false); }
  };

  const today = todayLocal();
  const canCount = ["ADMIN", "EXECUTIVE", "INDUSTRIAL"].includes(String(session?.role ?? ""));
  const lots = (data?.lots ?? []).filter((l) => line === "ALL" || (l.lines ?? []).includes(line));
  const quality = { approved: lots.filter((l) => l.status === "APPROVED").length, waiting: lots.filter((l) => l.status === "RECEIVED" || l.status === "QUALITY_REVIEW").length, blocked: lots.filter((l) => l.status === "BLOCKED").length };
  const scored = lots.filter((l) => l.score != null);
  const avgScore = scored.length ? scored.reduce((s, l) => s + Number(l.score), 0) / scored.length : null;
  const cov = data?.coverageDays ?? null;
  const awaitingKg = (data?.openPurchases ?? []).reduce((s, p) => s + Math.max(0, p.kg - p.received), 0);
  const next30 = new Date(Date.now() + 27 * 86_400_000).toISOString().slice(0, 10);
  const payables = data?.payables ?? [];
  const overdue = payables.filter((p) => p.due && p.due < today);
  const due30 = payables.filter((p) => !p.due || p.due <= next30).reduce((s, p) => s + p.amount, 0);
  const consumptionDelta = data && data.usedPrev30 > 0 ? Math.round(((data.used30 - data.usedPrev30) / data.usedPrev30) * 100) : null;
  const insight = data ? greenCoffeeInsight(data, today) : null;
  const oldestWaiting = (data?.waitingLots ?? []).find((l) => l.status !== "BLOCKED" && l.since);
  const waitingDays = oldestWaiting?.since ? Math.max(0, Math.round((Date.parse(today) - Date.parse(oldestWaiting.since)) / 86_400_000)) : null;
  const lineRows = (data?.lineCosts?.lines ?? []).filter((l) => line === "ALL" || l.key === line);
  const maxLineKg = Math.max(1, ...lineRows.map((l) => l.kg));
  const lowestLine = [...(data?.lineCosts?.lines ?? [])].filter((l) => l.lots > 0).sort((a, b) => a.kg - b.kg)[0];

  const stages = [
    { label: "Compra", n: counts.purchases, detail: "registradas", href: "/compras-cafe-verde", state: counts.purchases > 0 ? "done" : "cur" },
    { label: "Entrega", n: counts.delivery, detail: awaitingKg ? `${kg(awaitingKg)} aguardando` : "nada a receber", href: "/recebimento", state: counts.delivery > 0 ? "cur" : "done" },
    { label: "Recebimento", n: counts.receipts, detail: "entradas", href: "/recebimento", state: "done" },
    { label: "Laboratório", n: counts.attention + counts.blocked, detail: counts.blocked ? `${counts.blocked} bloqueado(s)` : "em análise", href: "/laboratorio", state: counts.blocked ? "bad" : counts.attention ? "cur" : "done" },
    { label: "Estoque liberado", n: counts.stock, detail: "lotes ativos", href: "/estoque", state: counts.stock ? "done" : "cur" },
  ] as const;

  const kpis: Array<{ label: string; value: string; note: string; tone?: "warn" | "bad" | "good" }> = data ? [
    { label: "Estoque livre", value: kg(data.freeKg), note: "aprovado para torra" },
    { label: "Cobertura", value: cov === null ? "—" : `${cov} dias`, note: cov === null ? "sem torra em 30 dias" : cov < 45 ? `meta 45 · ▼ ${45 - cov}` : "meta 45 · ok", tone: cov === null ? undefined : cov < 15 ? "bad" : cov < 45 ? "warn" : "good" },
    { label: "Consumo 30 dias", value: kg(data.used30), note: consumptionDelta === null ? "café verde na torra" : `${consumptionDelta >= 0 ? "▲" : "▼"} ${Math.abs(consumptionDelta)}% vs 30 dias antes` },
    { label: "Custo médio", value: data.avgPricePerKg === null ? "—" : brl2.format(data.avgPricePerKg), note: "por kg verde" },
    { label: "A receber", value: kg(awaitingKg), note: `${(data.openPurchases ?? []).length} compra(s) em trânsito` },
    { label: "A pagar 30 dias", value: brl.format(due30), note: overdue.length ? `${overdue.length} parcela(s) vencida(s)` : "nenhuma vencida", tone: overdue.length ? "bad" : undefined },
  ] : [];

  const monthly = (() => {
    if (!data) return [] as Array<{ key: string; received: number; roasted: number }>;
    const keys: string[] = [];
    const now = new Date(Date.parse(`${today}T12:00:00Z`));
    for (let i = 5; i >= 0; i -= 1) {
      const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - i, 1));
      keys.push(d.toISOString().slice(0, 7));
    }
    return keys.map((key) => ({ key, received: data.receivedMonthly?.find((m) => m.key === key)?.kg ?? 0, roasted: data.monthly.find((m) => m.key === key)?.green ?? 0 }));
  })();
  const maxMonth = Math.max(1, ...monthly.flatMap((m) => [m.received, m.roasted]));

  return (
    <div className="mx-auto max-w-[1280px] space-y-3 pb-10 text-[#1d2d3e]">
      {/* Cabeçalho SAP: título, ações, 6 números e trilha de etapas */}
      <section className="overflow-hidden rounded-xl border border-[#d9e1e8] bg-white">
        <div className="flex flex-wrap items-start justify-between gap-3 px-4 pb-2.5 pt-3.5 sm:px-5">
          <div>
            <p className="text-[11.5px] text-[#556b82]">Compras › Café verde</p>
            <h1 className="mt-0.5 text-[22px] font-bold">Café verde</h1>
          </div>
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => void load(true)} disabled={refreshing} className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-[#d9e1e8] bg-white px-3 text-[12px] font-bold text-[#0a6ed1]"><RefreshCw size={13} className={refreshing ? "animate-spin" : ""} />Atualizar</button>
            <Link href="/cafe-verde/visao-geral" className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-[#d9e1e8] bg-white px-3 text-[12px] font-bold text-[#0a6ed1]"><Download size={13} />Detalhes e classificação</Link>
            <Link href="/compras-cafe-verde-v2" className="inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-[#0e191d] px-3.5 text-[12px] font-bold text-white"><Plus size={14} />Nova compra</Link>
          </div>
        </div>
        {data && (
          <dl className="grid grid-cols-2 border-t border-[#d9e1e8] sm:grid-cols-3 lg:grid-cols-6">
            {kpis.map((k) => (
              <div key={k.label} className="border-b border-r border-[#d9e1e8] px-4 py-2.5 last:border-r-0 lg:border-b-0 sm:px-5">
                <dt className="text-[10.5px] font-bold uppercase tracking-[.06em] text-[#556b82]">{k.label}</dt>
                <dd className={`mt-0.5 text-[21px] font-bold ${k.tone === "bad" ? "text-[#aa0808]" : k.tone === "warn" ? "text-[#e76500]" : ""}`}>{k.value}</dd>
                <dd className={`text-[11.5px] ${k.tone === "bad" ? "font-bold text-[#aa0808]" : "text-[#556b82]"}`}>{k.note}</dd>
              </div>
            ))}
          </dl>
        )}
        <nav aria-label="Etapas do café verde" className="grid border-t border-[#d9e1e8] bg-[#fafbfc] sm:grid-cols-5">
          {stages.map((s) => (
            <Link key={s.label} href={s.href} className={`flex items-center justify-between gap-2 border-b border-r border-[#d9e1e8] px-4 py-2 last:border-r-0 sm:border-b-0 ${s.state === "done" ? "bg-[#eef6f1]" : s.state === "bad" ? "bg-red-50 shadow-[inset_0_-3px_0_#aa0808]" : "bg-[#fff4e5] shadow-[inset_0_-3px_0_#e76500]"}`}>
              <span>
                <b className={`block text-[12.5px] ${s.state === "done" ? "text-[#256f3a]" : s.state === "bad" ? "text-[#aa0808]" : "text-[#e76500]"}`}>{s.state === "done" ? "✓ " : ""}{s.label}</b>
                <span className="text-[11px] text-[#556b82]">{s.detail}</span>
              </span>
              <span className="text-[18px] font-extrabold">{loading ? "…" : s.n}</span>
            </Link>
          ))}
        </nav>
      </section>

      {insight && (
        <section className="flex flex-wrap items-center gap-3 rounded-xl border border-[#d8d0fb] bg-gradient-to-r from-[#f3f0ff] to-[#eef6ff] px-4 py-2.5">
          <Sparkles size={18} className="text-[#5b3fd1]" />
          <p className="min-w-0 flex-1 text-[12.5px]"><b className="text-[#5b3fd1]">BISU sugere:</b> {insight.text}</p>
          <Link href={insight.href} className="rounded-lg bg-[#0e191d] px-3 py-1.5 text-[11.5px] font-bold text-white">{insight.action}</Link>
        </section>
      )}

      {(session?.role === "ADMIN" || session?.role === "EXECUTIVE") && referenceMessage !== "Dados mestres configurados" && data && data.lots.length === 0 && (
        <div className="flex justify-end"><button type="button" onClick={() => void initializeReferences()} disabled={initializingReferences} className="rounded-lg border border-[#d9e1e8] bg-white px-3 py-1.5 text-[12px] font-bold text-stone-600 disabled:opacity-50">Inicializar dados mestres</button></div>
      )}
      {referenceMessage && <p className="text-sm font-semibold text-forest-800">{referenceMessage}</p>}
      {warning && <p className="rounded-xl bg-amber-50 px-4 py-2.5 text-[12.5px] text-amber-900">{warning}</p>}
      {noAccess && <p className="rounded-xl border border-[#d9e1e8] bg-white px-4 py-3 text-[12.5px] text-[#556b82]">Os números e gráficos do café verde ficam disponíveis para liderança, indústria e financeiro. Use as etapas acima para abrir compras, recebimento, laboratório e estoque.</p>}

      {data && (
        <>
          <div className="flex flex-wrap gap-2" role="group" aria-label="Filtrar por linha">
            {["ALL", "SUPERIOR", "GOURMET", "CLASSICOS", "EPICOS", "RAROS"].map((key) => (
              <button key={key} type="button" onClick={() => setLine(key)} aria-pressed={line === key} className={`rounded-full border px-3 py-1 text-[12px] font-semibold ${line === key ? "border-[#9cc3ea] bg-[#e8f1fb] text-[#0a6ed1]" : "border-[#d9e1e8] bg-white"}`}>
                {key === "ALL" ? "Todas as linhas" : LINE_LABEL[key]}
              </button>
            ))}
          </div>

          <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
            {/* Cobertura: gráfico de bala (bullet) com faixas e meta */}
            <Card color="#e76500" title="Cobertura de estoque" link={{ href: "/estoque", label: "Estoque" }} sub="Dias de torra que o café aprovado aguenta"
              foot={cov !== null && cov < 45 ? <><span>Acaba em ~<b>{ddmm(new Date(Date.parse(today) + cov * 86_400_000).toISOString().slice(0, 10))}</b> sem nova compra</span><Action href="/compras-cafe-verde-v2">Nova compra</Action></> : <span>Estoque com folga para a torra.</span>}>
              <div className="flex items-baseline gap-2"><span className="text-[26px] font-extrabold">{cov ?? "—"}</span><span>dias</span>{cov !== null && <Pill tone={cov < 15 ? "bad" : cov < 45 ? "warn" : "good"}>{cov < 15 ? "crítico" : cov < 45 ? "abaixo da meta" : "na meta"}</Pill>}</div>
              <svg viewBox="0 0 300 34" className="mt-1.5 w-full" role="img" aria-label={`Cobertura de ${cov ?? 0} dias; meta 45`}>
                <rect x="0" y="6" width="50" height="22" fill="#fde8e8" /><rect x="50" y="6" width="100" height="22" fill="#fff4e5" /><rect x="150" y="6" width="150" height="22" fill="#e7f4ea" />
                <rect x="0" y="13" width={Math.min(300, ((cov ?? 0) / 90) * 300)} height="8" rx="2" fill="#1d2d3e" />
                <rect x="150" y="3" width="2.5" height="28" fill="#1d2d3e" /><text x="155" y="12" fontSize="9" fill="#556b82">meta 45</text>
              </svg>
              <Legend items={[["#fde8e8", "<15 crítico"], ["#fff4e5", "15–45 atenção"], ["#e7f4ea", ">45 folga"]]} />
            </Card>

            {/* Estoque aprovado por linha: barras horizontais, cor = linha */}
            <Card color="#1f6b4f" title="Estoque aprovado por linha" link={{ href: "/estoque", label: "Lotes" }} sub="kg livres para torra · lote em mais de uma linha conta em cada"
              foot={lowestLine ? <><span>Menor estoque: <b>{lowestLine.label}</b> ({kg(lowestLine.kg)})</span><Action href="/compras-cafe-verde-v2">Comprar {lowestLine.label}</Action></> : <span>Classifique os lotes por linha em Detalhes.</span>}>
              <div className="space-y-1.5">
                {lineRows.map((l) => (
                  <div key={l.key} className="grid grid-cols-[72px_1fr_60px] items-center gap-2 text-[12px]">
                    <span>{l.label}</span>
                    <span className="h-3 rounded-r bg-stone-100"><i className="block h-full rounded-r" style={{ width: `${(l.kg / maxLineKg) * 100}%`, background: LINE_COLOR[l.key] }} /></span>
                    <span className="text-right font-semibold">{kg(l.kg)}</span>
                  </div>
                ))}
                {data.lineCosts && data.lineCosts.unclassified.lots > 0 && <p className="pt-1 text-[11.5px] text-[#556b82]">{kg(data.lineCosts.unclassified.kg)} em {data.lineCosts.unclassified.lots} lote(s) sem linha.</p>}
              </div>
            </Card>

            {/* Qualidade: rosca + lista */}
            <Card color="#6a4ce2" title="Qualidade dos lotes" link={{ href: "/laboratorio", label: "Laboratório" }} sub="Situação dos lotes com saldo"
              foot={quality.waiting + quality.blocked > 0 ? <><span>{waitingDays !== null ? <>Lote esperando análise há <b className="text-[#e76500]">{waitingDays} dia(s)</b></> : `${quality.blocked} lote(s) bloqueado(s)`}</span><Action href="/laboratorio">Analisar</Action></> : <span>Todos os lotes estão aprovados.</span>}>
              <div className="flex items-center gap-4">
                <Donut parts={[[quality.approved, "#256f3a"], [quality.waiting, "#e76500"], [quality.blocked, "#aa0808"]]} total={lots.length} />
                <div className="flex-1 text-[12px]">
                  <Row label="✓ Aprovados" value={String(quality.approved)} />
                  <Row label="⏳ Aguardando análise" value={String(quality.waiting)} />
                  <Row label="⛔ Bloqueados" value={String(quality.blocked)} />
                  <Row label="Pontuação média" value={avgScore === null ? "—" : avgScore.toLocaleString("pt-BR", { maximumFractionDigits: 1 })} />
                </div>
              </div>
            </Card>

            {/* Compras em andamento */}
            <Card color="#0a6ed1" title="Compras em andamento" link={{ href: "/compras-cafe-verde", label: "Todas" }} sub="Aguardando entrega ou recebidas em parte"
              foot={(data.openPurchases ?? []).length ? <><span>{kg(awaitingKg)} a receber · {brl.format((data.openPurchases ?? []).reduce((s, p) => s + p.value, 0))}</span><Action href="/recebimento">Registrar recebimento</Action></> : <span>Nenhuma compra aguardando entrega.</span>}>
              {(data.openPurchases ?? []).length === 0 ? <p className="py-3 text-center text-[12px] text-[#556b82]">Tudo recebido.</p> : (
                <table className="w-full text-[12px]">
                  <thead><tr className="text-left text-[10.5px] uppercase tracking-[.05em] text-[#556b82]"><th className="pb-1 font-bold">Compra</th><th className="pb-1 text-right font-bold">Falta</th><th className="pb-1 font-bold">Previsão</th><th /></tr></thead>
                  <tbody>{(data.openPurchases ?? []).map((p) => (
                    <tr key={p.id} className="border-t border-[#eef1f4]">
                      <td className="py-1.5"><b>{p.number}</b> · {p.supplier}</td>
                      <td className="py-1.5 text-right">{kg(Math.max(0, p.kg - p.received))}</td>
                      <td className={`py-1.5 ${p.expected && p.expected < today ? "font-bold text-[#aa0808]" : ""}`}>{p.expected ? ddmm(p.expected) : "—"}</td>
                      <td className="py-1.5 text-right"><Pill tone={p.status === "PARTIALLY_RECEIVED" ? "warn" : "info"}>{p.status === "PARTIALLY_RECEIVED" ? "parcial" : "em trânsito"}</Pill></td>
                    </tr>
                  ))}</tbody>
                </table>
              )}
            </Card>

            {/* Parcelas a pagar */}
            <Card color="#aa0808" title="Parcelas a pagar" link={{ href: "/financeiro/pagar", label: "Contas a pagar" }} sub="Pagamento aos fornecedores de café verde"
              foot={payables.length ? <><span>Próximos 30 dias <b>{brl.format(due30)}</b></span><Action href="/financeiro/pagar">{overdue.length ? "Pagar vencida" : "Abrir contas a pagar"}</Action></> : <span>Nenhuma parcela em aberto.</span>}>
              {payables.slice(0, 5).map((p, i) => (
                <Row key={`${p.due}-${i}`} label={<>{p.due && p.due < today && <Pill tone="bad">vencida</Pill>} {p.due ? ddmm(p.due) : "sem data"}{p.number ? ` · ${p.number}` : ""}{p.payable ? "" : " · fora do contas a pagar"}</>} value={brl.format(p.amount)} />
              ))}
            </Card>

            {/* Custo por linha */}
            <Card color="#f2a600" title="Custo por linha" link={{ href: "/cafe-verde/visao-geral", label: "Detalhe" }} sub={`R$/kg verde → torrado · perda de ${data.lossPercent == null ? "13% (estimada)" : `${data.lossPercent.toLocaleString("pt-BR")}%`}`}>
              <table className="w-full text-[12px]">
                <thead><tr className="text-left text-[10.5px] uppercase tracking-[.05em] text-[#556b82]"><th className="pb-1 font-bold">Linha</th><th className="pb-1 text-right font-bold">Verde</th><th className="pb-1 text-right font-bold">Torrado</th><th className="pb-1 text-right font-bold">Lotes</th></tr></thead>
                <tbody>{lineRows.map((l) => (
                  <tr key={l.key} className="border-t border-[#eef1f4]">
                    <td className="py-1.5"><i className="mr-1.5 inline-block size-2.5 rounded-sm align-[-1px]" style={{ background: LINE_COLOR[l.key] }} />{l.label}</td>
                    <td className="py-1.5 text-right">{l.greenCostPerKg === null ? "—" : brl2.format(l.greenCostPerKg)}</td>
                    <td className="py-1.5 text-right font-semibold">{l.roastedCostPerKg === null ? "—" : brl2.format(l.roastedCostPerKg)}</td>
                    <td className="py-1.5 text-right">{l.lots}</td>
                  </tr>
                ))}</tbody>
              </table>
            </Card>

            {/* Recebido x torrado por mês */}
            <Card wide color="#1d2d3e" title="Entradas × consumo por mês" link={{ href: "/producao", label: "Torra" }} sub="Café verde recebido (cinza) e usado na torra (escuro) · kg · últimos 6 meses">
              <div className="flex h-36 items-end gap-3 border-b border-[#d9e1e8] px-2 sm:gap-8">
                {monthly.map((m, i) => (
                  <div key={m.key} className="flex h-full flex-1 flex-col justify-end">
                    <div className="flex h-full items-end justify-center gap-1">
                      <i title={`Recebido ${kg(m.received)}`} className="block w-1/3 max-w-9 rounded-t bg-[#c5cfd8]" style={{ height: `${(m.received / maxMonth) * 100}%` }} />
                      <i title={`Torrado ${kg(m.roasted)}`} className={`block w-1/3 max-w-9 rounded-t ${i === monthly.length - 1 ? "border border-dashed border-[#1d2d3e] bg-[#1d2d3e]/45" : "bg-[#1d2d3e]"}`} style={{ height: `${(m.roasted / maxMonth) * 100}%` }} />
                    </div>
                  </div>
                ))}
              </div>
              <div className="flex gap-3 px-2 pt-1 text-center text-[11.5px] text-[#556b82] sm:gap-8">{monthly.map((m, i) => <span key={m.key} className="flex-1">{MONTH[Number(m.key.slice(5, 7)) - 1]}{i === monthly.length - 1 ? " (parcial)" : ""}</span>)}</div>
              <Legend items={[["#c5cfd8", "Recebido"], ["#1d2d3e", "Usado na torra"]]} />
            </Card>

            {/* Lista de lotes (SAP List Report) */}
            <Card wide color="#256f3a" title="Lotes de café verde" link={{ href: "/estoque", label: "Abrir lista completa" }} sub="Ordenado pelo que precisa de ação primeiro">
              {countMessage && <p role="status" className="mb-2 rounded-lg px-3 py-2 text-[12.5px] font-semibold" style={{ background: "#eef6f1", color: "#1f6b4f" }}>{countMessage}</p>}
              <div className="overflow-x-auto">
                <table className="w-full min-w-[720px] text-[12px]">
                  <thead><tr className="text-left text-[10.5px] uppercase tracking-[.05em] text-[#556b82]"><th className="pb-1 font-bold">Lote</th><th className="pb-1 font-bold">Origem / variedade</th><th className="pb-1 font-bold">Linhas</th><th className="pb-1 font-bold">Situação</th><th className="pb-1 text-right font-bold">Pontos</th><th className="pb-1 text-right font-bold">Saldo</th><th className="pb-1 text-right font-bold">Reservado</th><th className="pb-1 text-right font-bold">R$/kg</th><th /></tr></thead>
                  <tbody>{[...lots].sort((a, b) => (LOT_ORDER[a.status] ?? 3) - (LOT_ORDER[b.status] ?? 3)).slice(0, 12).map((l) => {
                    const st = LOT_STATUS[l.status] ?? [l.status.toLowerCase(), "bg-stone-100 text-stone-700"];
                    return (
                      <tr key={l.id} className="border-t border-[#eef1f4]">
                        <td className="py-1.5 font-bold">{l.code ?? "—"}</td>
                        <td className="py-1.5">{[l.origin, l.variety].filter(Boolean).join(" · ") || "—"}</td>
                        <td className="py-1.5">{(l.lines ?? []).map((k) => LINE_LABEL[k] ?? k).join(" · ") || <span className="text-[#556b82]">sem linha</span>}</td>
                        <td className="py-1.5"><span className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${st[1]}`}>{st[0]}</span></td>
                        <td className="py-1.5 text-right">{l.score == null ? "—" : Number(l.score).toLocaleString("pt-BR")}</td>
                        <td className="py-1.5 text-right">{kg(l.current)}</td>
                        <td className="py-1.5 text-right">{kg(l.reserved)}</td>
                        <td className="py-1.5 text-right">{l.cost > 0 && l.initial ? brl2.format(l.cost / l.initial) : "—"}</td>
                        <td className="py-1.5 text-right">{l.status === "BLOCKED" ? <Action href="/laboratorio">Revisar</Action> : l.status !== "APPROVED" ? <Action href="/laboratorio">Analisar</Action> : canCount ? <button type="button" onClick={() => { setCountMessage(""); setCountLotId(l.id); }} className="whitespace-nowrap rounded-md border border-[#d9e1e8] px-2.5 py-1 text-[11.5px] font-bold text-[#0a6ed1]">Ajustar</button> : null}</td>
                      </tr>
                    );
                  })}</tbody>
                </table>
              </div>
            </Card>
          </div>
        </>
      )}
      {loading && !data && !noAccess && <p className="px-1 text-[12.5px] text-[#556b82]">Carregando o café verde…</p>}
      {countLotId && data && (
        <GreenLotCountDialog
          lots={data.lots.filter((l) => l.status === "APPROVED").map((l) => ({ id: l.id, code: l.code ?? "Lote", detail: [l.origin?.trim(), l.variety].filter(Boolean).join(" · "), currentKg: l.current }))}
          initialLotId={countLotId}
          onClose={() => setCountLotId(null)}
          onSaved={(message) => { setCountLotId(null); setCountMessage(message); void load(true); }}
        />
      )}
    </div>
  );
}

function Card({ color, title, sub, link, foot, wide, children }: { color: string; title: string; sub: string; link?: { href: string; label: string }; foot?: React.ReactNode; wide?: boolean; children: React.ReactNode }) {
  return (
    <section className={`flex flex-col rounded-xl border border-[#d9e1e8] bg-white px-3.5 py-3 ${wide ? "md:col-span-2 xl:col-span-3" : ""}`} style={{ borderTop: `3px solid ${color}` }}>
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-[13.5px] font-bold">{title}</h2>
        {link && <Link href={link.href} className="text-[11.5px] font-bold text-[#0a6ed1]">{link.label} ›</Link>}
      </div>
      <p className="mb-2 mt-0.5 text-[11.5px] text-[#556b82]">{sub}</p>
      <div className="flex-1">{children}</div>
      {foot && <div className="mt-2 flex items-center justify-between gap-2 border-t border-[#d9e1e8] pt-2 text-[11.5px]">{foot}</div>}
    </section>
  );
}

function Action({ href, children }: { href: string; children: React.ReactNode }) {
  return <Link href={href} className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-md bg-[#0e191d] px-2.5 py-1 text-[11.5px] font-bold text-white">{children}<ArrowRight size={12} /></Link>;
}

function Pill({ tone, children }: { tone: "good" | "warn" | "bad" | "info"; children: React.ReactNode }) {
  const cls = tone === "good" ? "bg-[#e7f4ea] text-[#256f3a]" : tone === "warn" ? "bg-[#fff4e5] text-[#e76500]" : tone === "bad" ? "bg-[#fde8e8] text-[#aa0808]" : "bg-[#e8f1fb] text-[#0a6ed1]";
  return <span className={`inline-block rounded-full px-2 py-px text-[11px] font-bold ${cls}`}>{children}</span>;
}

function Row({ label, value }: { label: React.ReactNode; value: string }) {
  return <div className="flex items-center justify-between gap-2 border-b border-[#eef1f4] py-1.5 text-[12px] last:border-b-0"><span>{label}</span><b>{value}</b></div>;
}

function Legend({ items }: { items: Array<[string, string]> }) {
  return <div className="mt-1.5 flex flex-wrap gap-3 text-[11px] text-[#556b82]">{items.map(([c, l]) => <span key={l}><i className="mr-1 inline-block size-2.5 rounded-sm align-[-1px]" style={{ background: c }} />{l}</span>)}</div>;
}

function Donut({ parts, total }: { parts: Array<[number, string]>; total: number }) {
  const sum = parts.reduce((s, [n]) => s + n, 0) || 1;
  let offset = 25;
  return (
    <svg viewBox="0 0 42 42" className="w-[104px] shrink-0" role="img" aria-label={`${total} lotes`}>
      <circle cx="21" cy="21" r="15.9" fill="none" stroke="#eef1f4" strokeWidth="6" />
      {parts.filter(([n]) => n > 0).map(([n, c]) => {
        const len = (n / sum) * 100;
        const el = <circle key={c} cx="21" cy="21" r="15.9" fill="none" stroke={c} strokeWidth="6" strokeDasharray={`${Math.max(0, len - 1)} ${100 - Math.max(0, len - 1)}`} strokeDashoffset={offset} />;
        offset -= len;
        return el;
      })}
      <text x="21" y="23.5" textAnchor="middle" fontSize="7" fontWeight="800" fill="#1d2d3e">{total}</text>
    </svg>
  );
}
