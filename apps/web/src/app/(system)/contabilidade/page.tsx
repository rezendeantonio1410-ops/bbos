"use client";

import * as React from "react";
import Link from "next/link";
import { AlertTriangle, Check, CircleHelp, Download, Info, LoaderCircle, Paperclip, Upload } from "lucide-react";
import { getApiBaseUrl } from "@/lib/api-url";
import { BispoSeal } from "@/components/bispo-seal";
import { SapRadial, sapTd, sapTh } from "@/components/signa-sap";

type Step = { key: string; label: string; detail: string; state: "OK" | "PENDING" | "BLOCKED"; amount: number | null };
type Outbound = { id: string; number: string | null; series: string | null; status: string; day: string | null; accessKey: string | null; amount: number; customerName: string | null; uf: string | null; cfops: string[]; cst: string[]; icms: number; orderCode: string | null; xmlUrl: string | null; danfeUrl: string | null };
type Inbound = { id: string; number: string | null; day: string | null; accessKey: string | null; amount: number; issuerName: string | null; uf: string | null; operationNature: string | null; hasXml: boolean; cfops: string[]; rates: number[]; icmsBase: number | null; icms: number | null };
type Receivable = { id: string; customerName: string | null; orderCode: string | null; invoiceId: string | null; issueDate: string | null; dueDate: string | null; paymentDate: string | null; status: string; amount: number; openAmount: number };
type Payable = { id: string; description: string | null; supplierName: string | null; category: string | null; costCenter: string | null; documentType: string | null; documentNumber: string | null; attachments: Array<{ id: string; fileName: string }>; documentStatus: "ATTACHED" | "INBOUND_NFE" | "MISSING"; bankMatched: boolean; paymentDate: string | null; amount: number };
type StateRow = { movement: "SALE" | "PURCHASE"; uf: string; count: number; amount: number; icms: number; interstate: boolean };
type StockItem = { key: string; label: string; unit: string; quantity: number; cost: number | null; state: "OK" | "NO_COST" | "EMPTY" | "NOT_TRACKED" };
type Close = {
  period: { month: string; label: string; from: string; to: string };
  taxRegime: string | null;
  steps: Step[];
  totals: { outboundCount: number; outboundAmount: number; cancelledCount: number; inboundCount: number; inboundAmount: number; receivablesCount: number; receivablesPaid: number; receivablesAmount: number; payablesCount: number; payablesAmount: number; payablesWithoutDocument: number };
  outbound: Outbound[];
  inbound: Inbound[];
  receivables: Receivable[];
  payables: Payable[];
  bank: { count: number; inflow: number; outflow: number; openingBalance: number | null; closingBalance: number | null; openingDay: string; closingDay: string; coverage: { from: string; to: string } | null };
  states: StateRow[];
  stock: { items: StockItem[]; asOf: string };
  icms: { credits: number; creditDocuments: number; debits: number; debitDocuments: number; inboundWithoutXml: number; exportShare: number; exemptShare: number; interstatePurchases: number };
  missing: Array<{ kind: string; title: string; detail: string; fiscalDocumentId: string }>;
  roast: { costPerKg: number; idleCost: number; referenceKg: number; roastedKg: number } | null;
  assets: Array<{ code: string; name: string; purchaseValue: number; monthlyDepreciation: number; partnerContribution: boolean }>;
};

const API = `${getApiBaseUrl()}/accounting`;
const brl = (value: number | null | undefined) => (value == null ? "—" : value.toLocaleString("pt-BR", { style: "currency", currency: "BRL" }));
const brl0 = (value: number) => value.toLocaleString("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 0 });
const day = (iso: string | null) => (iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}` : "—");
const pct = (value: number) => `${Math.round(value * 100)}%`;
const UF: Record<string, string> = { PR: "Paraná", SP: "São Paulo", SC: "Santa Catarina", RS: "Rio Grande do Sul", MG: "Minas Gerais", RJ: "Rio de Janeiro", ES: "Espírito Santo", BA: "Bahia", GO: "Goiás", DF: "Distrito Federal", MS: "Mato Grosso do Sul", MT: "Mato Grosso", EX: "Exterior" };
const ufLabel = (uf: string) => (UF[uf] ? `${UF[uf]}${uf === "EX" ? "" : ` (${uf})`}` : uf);

function lastMonths(count: number) {
  const now = new Date(Date.now() - 3 * 3600_000);
  const months: Array<{ value: string; label: string }> = [];
  for (let i = 1; i <= count; i += 1) {
    const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - i, 1));
    const value = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
    const label = d.toLocaleDateString("pt-BR", { month: "long", year: "numeric", timeZone: "UTC" });
    months.push({ value, label: label.charAt(0).toUpperCase() + label.slice(1) });
  }
  // Mês corrente por último, para acompanhar parcial.
  const current = `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, "0")}`;
  months.unshift({ value: current, label: "Mês atual (parcial)" });
  return months;
}

const SECTIONS = [
  { id: "fechamento", label: "Fechamento" },
  { id: "estados", label: "Vendas e compras por estado" },
  { id: "estoque", label: "Estoque" },
  { id: "caixa", label: "Caixa e bancos" },
  { id: "custos", label: "Custos (Lucro Real)" },
  { id: "icms", label: "ICMS do mês" },
];

function Card({ title, aside, children, id }: { title?: string; aside?: React.ReactNode; children: React.ReactNode; id?: string }) {
  return (
    <section id={id} className="scroll-mt-24 rounded-[4px] border border-[#d9d9d9] bg-[#ffffff]">
      {title && (
        <header className="flex items-center justify-between gap-3 border-b border-[#d9d9d9] px-4 py-3">
          <h2 className="text-[12px] font-semibold uppercase tracking-[0.06em] text-[#6a6d70]">{title}</h2>
          {aside}
        </header>
      )}
      {children}
    </section>
  );
}

function Section({ id, title, sub, children }: { id: string; title: string; sub: string; children: React.ReactNode }) {
  return (
    <section id={id} className="mt-8 scroll-mt-24">
      <div className="mb-2.5 flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="text-[18px] font-semibold text-[#1d1d1b]">{title}</h3>
        <span className="text-[13px] text-[#6a6d70]">{sub}</span>
      </div>
      <div className="rounded-[4px] border border-[#d9d9d9] bg-[#ffffff]">{children}</div>
    </section>
  );
}

function Reading({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex gap-2.5 border-t border-[#d9d9d9] bg-[#f5f9fd] px-4 py-3 text-[13px] leading-5 text-[#1d1d1b]">
      <b className="shrink-0 text-[#0a6ed1]">{label}</b>
      <span>{children}</span>
    </div>
  );
}

function Tile({ label, value, sub }: { label: string; value: string; sub: string }) {
  return (
    <div className="min-w-0 border-[#d9d9d9] px-4 py-3.5 [&:not(:last-child)]:border-r max-md:[&:nth-child(2)]:border-r-0 max-md:[&:nth-child(-n+2)]:border-b">
      <p className="text-[11px] uppercase tracking-[0.05em] text-[#6a6d70]">{label}</p>
      <p className="mt-1 truncate text-[20px] font-semibold tabular-nums text-[#1d1d1b]">{value}</p>
      <p className="text-[12px] text-[#6a6d70]">{sub}</p>
    </div>
  );
}

function StepDot({ state, index }: { state: Step["state"]; index: number }) {
  if (state === "OK") return <span className="grid size-[22px] place-items-center rounded-full bg-[#e6f2ea] text-[#107e3e]"><Check size={13} strokeWidth={3} /></span>;
  if (state === "BLOCKED") return <span className="grid size-[22px] place-items-center rounded-full bg-[#fbe9e9] text-[12px] font-bold text-[#bb0000]">!</span>;
  return <span className="grid size-[22px] place-items-center rounded-full bg-[#eef1f4] text-[12px] font-bold text-[#6a6d70]">{index + 1}</span>;
}

function Tag({ tone, children }: { tone: "ok" | "warn" | "neutral"; children: React.ReactNode }) {
  const cls = tone === "ok" ? "bg-[#e6f2ea] text-[#107e3e]" : tone === "warn" ? "bg-[#fdf3e1] text-[#8a5a00]" : "bg-[#eef1f4] text-[#6a6d70]";
  return <span className={`inline-block whitespace-nowrap rounded-[3px] px-2 py-0.5 text-[12px] font-semibold ${cls}`}>{children}</span>;
}

type Tab = "outbound" | "inbound" | "receivables" | "payables";

export default function AccountingPage() {
  const months = React.useMemo(() => lastMonths(12), []);
  const [month, setMonth] = React.useState(months[1]!.value);
  const [data, setData] = React.useState<Close | null>(null);
  const [error, setError] = React.useState("");
  const [loading, setLoading] = React.useState(true);
  const [tab, setTab] = React.useState<Tab>("outbound");
  const [showAll, setShowAll] = React.useState(false);
  const [downloading, setDownloading] = React.useState(false);
  const [active, setActive] = React.useState("fechamento");
  const [reload, setReload] = React.useState(0);
  const silentReload = React.useRef(false);
  const [canAttach, setCanAttach] = React.useState(false);

  React.useEffect(() => {
    fetch(`${getApiBaseUrl()}/auth/me`, { credentials: "include", cache: "no-store" })
      .then((response) => (response.ok ? response.json() : null))
      .then((body) => setCanAttach(["ADMIN", "EXECUTIVE", "FINANCE"].includes(String(body?.user?.role ?? ""))))
      .catch(() => setCanAttach(false));
  }, []);

  React.useEffect(() => {
    let cancelled = false;
    if (!silentReload.current) setLoading(true);
    silentReload.current = false;
    setError("");
    fetch(`${API}/close?month=${month}`, { credentials: "include", cache: "no-store" })
      .then(async (response) => {
        const body = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(typeof body.message === "string" ? body.message : "Não foi possível carregar o fechamento.");
        if (!cancelled) setData(body as Close);
      })
      .catch((cause) => !cancelled && setError(cause instanceof Error ? cause.message : "Não foi possível carregar o fechamento."))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [month, reload]);

  React.useEffect(() => {
    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries.filter((entry) => entry.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)[0];
        if (visible) setActive(visible.target.id);
      },
      { rootMargin: "-80px 0px -60% 0px" },
    );
    SECTIONS.forEach((section) => {
      const element = document.getElementById(section.id);
      if (element) observer.observe(element);
    });
    return () => observer.disconnect();
  }, [data]);

  const download = async () => {
    setDownloading(true);
    try {
      const response = await fetch(`${API}/close/package?month=${month}`, { credentials: "include" });
      if (!response.ok) throw new Error("Não foi possível gerar o pacote.");
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `bispo-contabil-${month}.zip`;
      link.click();
      URL.revokeObjectURL(url);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Não foi possível gerar o pacote.");
    } finally {
      setDownloading(false);
    }
  };

  const ready = data?.steps.filter((step) => step.state === "OK").length ?? 0;
  const blocked = data?.steps.filter((step) => step.state === "BLOCKED") ?? [];
  const pendingText = data?.steps.filter((step) => step.state !== "OK").map((step) => step.label.toLowerCase()) ?? [];

  return (
    <div className="mx-auto w-full max-w-[1240px] px-4 pb-16 pt-5 text-[14px] text-[#1d1d1b] sm:px-6">
      <header className="flex flex-wrap items-end justify-between gap-4 border-b border-[#d9d9d9] pb-4">
        <div className="flex min-w-0 items-center gap-3.5">
          <BispoSeal className="size-12 shrink-0 text-[#1d1d1b]" />
          <div className="min-w-0">
            <p className="text-[12px] text-[#6a6d70]">Contabilidade · Bispo Coffees{data?.taxRegime === "LUCRO_REAL" ? " · Lucro Real" : ""}</p>
            <h1 className="mt-0.5 text-[24px] font-semibold leading-tight">Fechamento do mês</h1>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <label className="sr-only" htmlFor="close-month">Mês</label>
          <select
            id="close-month"
            value={month}
            onChange={(event) => {
              setMonth(event.target.value);
              setShowAll(false);
            }}
            className="h-9 rounded-[4px] border border-[#d9d9d9] bg-[#ffffff] px-3 text-[14px] font-semibold"
          >
            {months.map((option) => (
              <option key={option.value} value={option.value}>{option.label}</option>
            ))}
          </select>
          <button
            type="button"
            onClick={download}
            disabled={downloading || !data}
            className="inline-flex h-9 items-center gap-2 rounded-[4px] bg-[#0a6ed1] px-4 text-[14px] font-semibold text-[#ffffff] hover:bg-[#0854a0] disabled:opacity-60"
          >
            {downloading ? <LoaderCircle size={15} className="animate-spin" /> : <Download size={15} />}
            {downloading ? "Gerando pacote…" : "Baixar pacote do mês"}
          </button>
        </div>
      </header>

      {error && (
        <p role="alert" className="mt-4 rounded-[4px] border border-[#d9d9d9] border-l-[3px] border-l-[#bb0000] bg-[#ffffff] px-4 py-3 text-[#bb0000]">{error}</p>
      )}

      {loading && !data ? (
        <div className="mt-6 grid gap-4" aria-busy="true">
          {[0, 1, 2].map((i) => <div key={i} className="h-32 animate-pulse rounded-[4px] bg-[#eceff1]" />)}
        </div>
      ) : data ? (
        <div className={`mt-4 grid gap-5 lg:grid-cols-[210px_minmax(0,1fr)] ${loading ? "opacity-60" : ""}`}>
          <nav aria-label="Seções" className="sticky top-20 hidden self-start rounded-[4px] border border-[#d9d9d9] bg-[#ffffff] lg:block">
            {SECTIONS.map((section) => (
              <a
                key={section.id}
                href={`#${section.id}`}
                className={`flex items-center justify-between border-t border-[#eeeeee] px-3.5 py-2.5 first:border-t-0 ${active === section.id ? "border-l-[3px] border-l-[#0a6ed1] pl-[11px] font-semibold text-[#0a6ed1]" : "text-[#1d1d1b] hover:bg-[#f5f9fd]"}`}
              >
                {section.label}
                {section.id === "fechamento" && <small className="font-normal text-[#6a6d70]">{ready}/{data.steps.length}</small>}
              </a>
            ))}
          </nav>

          <main className="min-w-0">
      <Link href="/contabilidade/historico" className="inline-flex rounded border border-blue-700 px-3 py-2 text-sm font-semibold text-blue-700">Histórico fiscal completo · Bling</Link>
            {blocked.length > 0 && (
              <div className="flex gap-3 rounded-[4px] border border-[#d9d9d9] border-l-[3px] border-l-[#bb0000] bg-[#ffffff] px-4 py-3">
                <AlertTriangle size={18} className="mt-0.5 shrink-0 text-[#bb0000]" />
                <p>
                  <b className="text-[#bb0000]">{blocked.length === 1 ? "1 pendência impede o fechamento:" : `${blocked.length} pendências impedem o fechamento:`}</b>{" "}
                  {blocked.map((step) => (step.key === "payables" ? `${data.totals.payablesWithoutDocument} contas pagas em ${data.period.label.split(" ")[0]} estão sem o documento da despesa (fatura, recibo ou nota)` : step.detail)).join(" · ")}.{" "}
                  {blocked.some((step) => step.key === "payables") && (
                    <button type="button" className="font-semibold text-[#0a6ed1]" onClick={() => { setTab("payables"); setShowAll(true); document.getElementById("documentos")?.scrollIntoView({ behavior: "smooth" }); }}>
                      Ver as contas →
                    </button>
                  )}
                </p>
              </div>
            )}

            {data.missing.length > 0 && (
              <div className="mt-3">
                <Card title="Notas que faltam">
                  <ul>
                    {data.missing.map((item) => (
                      <li key={item.fiscalDocumentId} className="flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-[#eeeeee] px-4 py-2.5 first:border-t-0">
                        <CircleHelp size={16} className="text-[#6a6d70]" />
                        <span className="font-medium">{item.title}</span>
                        <span className="text-[#6a6d70]">{item.detail}</span>
                        <Link href="/notas-entrada" className="ml-auto font-semibold text-[#0a6ed1]">Importar XML</Link>
                      </li>
                    ))}
                  </ul>
                </Card>
              </div>
            )}

            <div id="fechamento" className="mt-3 grid scroll-mt-24 gap-4 xl:grid-cols-[272px_minmax(0,1fr)]">
              <Card title="Situação do fechamento">
                <div className="flex items-center gap-4 px-4 py-4">
                  <div className="relative">
                    <SapRadial pct={(ready / Math.max(1, data.steps.length)) * 100} size={60} />
                  </div>
                  <div>
                    <p className="text-[20px] font-semibold">{ready} de {data.steps.length} prontos</p>
                    <p className="text-[13px] text-[#6a6d70]">{pendingText.length ? `Falta: ${pendingText.join(", ")}.` : "Tudo pronto para fechar."}</p>
                  </div>
                </div>
                <ol>
                  {data.steps.map((step, index) => (
                    <li key={step.key} className="grid grid-cols-[28px_1fr_auto] items-center gap-2.5 border-t border-[#eeeeee] px-4 py-3">
                      <StepDot state={step.state} index={index} />
                      <span className="min-w-0">
                        <span className="block">{step.label}</span>
                        <small className="block text-[12px] text-[#6a6d70]">{step.detail}</small>
                      </span>
                      <span className="text-right font-semibold tabular-nums">{step.amount == null ? "" : brl0(step.amount)}</span>
                    </li>
                  ))}
                </ol>
              </Card>

              <section id="documentos" className="min-w-0 scroll-mt-24 rounded-[4px] border border-[#d9d9d9] bg-[#ffffff]">
                <div className="grid grid-cols-2 border-b border-[#d9d9d9] md:grid-cols-4">
                  <Tile label="Faturado" value={brl0(data.totals.outboundAmount)} sub={`${data.totals.outboundCount} NF-e de saída`} />
                  <Tile label="Recebido" value={`${data.totals.receivablesPaid} de ${data.totals.receivablesCount}`} sub="títulos do mês" />
                  <Tile label="Compras" value={brl0(data.totals.inboundAmount)} sub={`${data.totals.inboundCount} NF-e de entrada`} />
                  <Tile label="Pago" value={brl0(data.totals.payablesAmount)} sub={`${data.totals.payablesCount} contas`} />
                </div>
                <div role="tablist" className="flex gap-1 overflow-x-auto border-b border-[#d9d9d9] px-3">
                  {([
                    ["outbound", "Notas de saída", data.outbound.length],
                    ["inbound", "Notas de entrada", data.inbound.length],
                    ["receivables", "Recebimentos", data.receivables.length],
                    ["payables", "Pagamentos", data.payables.length],
                  ] as Array<[Tab, string, number]>).map(([key, label, count]) => (
                    <button
                      key={key}
                      role="tab"
                      aria-selected={tab === key}
                      onClick={() => { setTab(key); setShowAll(false); }}
                      className={`whitespace-nowrap border-b-2 px-2.5 py-2.5 text-[14px] font-semibold ${tab === key ? "border-[#0a6ed1] text-[#0a6ed1]" : "border-transparent text-[#6a6d70] hover:text-[#1d1d1b]"}`}
                    >
                      {label} <span className="font-normal">{count}</span>
                    </button>
                  ))}
                </div>
                <DocumentTable data={data} tab={tab} showAll={showAll} onShowAll={() => setShowAll(true)} canAttach={canAttach} onChanged={() => { silentReload.current = true; setReload((value) => value + 1); }} />
              </section>
            </div>

            <Section id="estados" title="Vendas e compras por estado" sub={`base para o ICMS · ${data.period.label}`}>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[640px] border-collapse">
                  <thead className="bg-[#fafafa] text-left text-[12px] text-[#6a6d70]">
                    <tr><th className={sapTh}>Movimento</th><th className={sapTh}>Estado</th><th className={`${sapTh} text-right`}>Notas</th><th className={`${sapTh} text-right`}>Valor</th><th className={`${sapTh} text-right`}>ICMS na nota</th><th className={sapTh}>Operação</th></tr>
                  </thead>
                  <tbody>
                    {data.states.length === 0 && <tr><td colSpan={6} className={`${sapTd} py-6 text-center text-[#6a6d70]`}>Sem notas neste mês.</td></tr>}
                    {data.states.map((row) => (
                      <tr key={`${row.movement}-${row.uf}`} className={`border-t border-[#eeeeee] ${row.movement === "PURCHASE" && row.interstate && row.uf !== "EX" ? "bg-[#f5f9fd] font-semibold" : ""}`}>
                        <td className={sapTd}>{row.movement === "SALE" ? "Venda" : "Compra"}</td>
                        <td className={sapTd}>{ufLabel(row.uf)}</td>
                        <td className={`${sapTd} text-right tabular-nums`}>{row.count}</td>
                        <td className={`${sapTd} text-right tabular-nums`}>{brl(row.amount)}</td>
                        <td className={`${sapTd} text-right tabular-nums`}>{brl(row.icms)}</td>
                        <td className={sapTd}>{row.uf === "EX" ? "Exportação · sem ICMS" : row.interstate ? "Interestadual" : "Interna"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <Reading label="Leitura:">
                {(() => {
                  const interstateBuys = data.states.filter((row) => row.movement === "PURCHASE" && row.interstate && row.uf !== "EX");
                  const interstateSales = data.states.filter((row) => row.movement === "SALE" && row.interstate && row.uf !== "EX");
                  const parts: string[] = [];
                  parts.push(interstateSales.length ? `Vendas para ${interstateSales.map((r) => r.uf).join(", ")}: confira a alíquota interestadual e o DIFAL.` : "Nenhuma venda para outro estado.");
                  if (interstateBuys.length) parts.push(`Compras de ${interstateBuys.map((r) => ufLabel(r.uf)).join(", ")} trouxeram ${brl(interstateBuys.reduce((s, r) => s + r.icms, 0))} de ICMS destacado.`);
                  if (data.icms.exemptShare > 0.5) parts.push(`${pct(data.icms.exemptShare)} das vendas saíram isentas (CST 40/41): confirme a manutenção ou o estorno dos créditos.`);
                  return parts.join(" ");
                })()}
              </Reading>
            </Section>

            <Section id="estoque" title="Estoque" sub={`posição de ${day(data.stock.asOf)} · inventário para o balanço`}>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[520px] border-collapse">
                  <thead className="bg-[#fafafa] text-left text-[12px] text-[#6a6d70]"><tr><th className={sapTh}>Item</th><th className={`${sapTh} text-right`}>Quantidade</th><th className={`${sapTh} text-right`}>Custo</th><th className={sapTh}>Situação</th></tr></thead>
                  <tbody>
                    {data.stock.items.map((item) => (
                      <tr key={item.key} className="border-t border-[#eeeeee]">
                        <td className={sapTd}>{item.label}</td>
                        <td className={`${sapTd} text-right tabular-nums`}>{item.state === "NOT_TRACKED" ? <span className="text-[#6a6d70]">não controladas</span> : `${item.quantity.toLocaleString("pt-BR", { maximumFractionDigits: 1 })} ${item.unit}`}</td>
                        <td className={`${sapTd} text-right tabular-nums`}>{item.cost == null ? <span className="text-[#6a6d70]">—</span> : brl0(item.cost)}</td>
                        <td className={sapTd}>{item.state === "OK" ? <Tag tone="ok">Com custo</Tag> : item.state === "NO_COST" ? <Tag tone="warn">Sem custo</Tag> : item.state === "NOT_TRACKED" ? <Tag tone="warn">Sem saldo</Tag> : <Tag tone="neutral">Zerado</Tag>}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {data.stock.items.some((item) => item.state === "NO_COST") && (
                <Reading label="Custo do torrado:">
                  {data.roast
                    ? `Fechado em ${brl(data.roast.costPerKg)}/kg (café verde, gás, energia e máquinas pela meta de ${data.roast.referenceKg.toLocaleString("pt-BR")} kg/mês). Ociosidade de ${brl(data.roast.idleCost)} lançada como despesa do mês.`
                    : "Ainda não fechado para este mês. Feche em Custos > Custo do torrado para levar o custo ao estoque."}
                  {data.assets.some((a) => a.partnerContribution) && " Máquinas recebidas como aporte do sócio: sem conta a pagar (planilha 10 do pacote)."}
                </Reading>
              )}
            </Section>

            <Section id="caixa" title="Caixa e bancos" sub="pelo extrato importado">
              <div className="grid grid-cols-2 md:grid-cols-4">
                <Tile label={`Saldo em ${day(data.bank.openingDay)}`} value={brl(data.bank.openingBalance)} sub="início do mês" />
                <Tile label="Entradas" value={brl0(data.bank.inflow)} sub={`${data.bank.count} lançamentos`} />
                <Tile label="Saídas" value={brl0(data.bank.outflow)} sub="no extrato" />
                <Tile label={`Saldo em ${day(data.bank.closingDay)}`} value={brl(data.bank.closingBalance)} sub="fim do mês" />
              </div>
              <Reading label={data.bank.openingBalance == null || data.bank.closingBalance == null ? "Falta:" : "Fonte:"}>
                {data.bank.openingBalance == null || data.bank.closingBalance == null
                  ? `O extrato importado cobre ${data.bank.coverage ? `${day(data.bank.coverage.from)} a ${day(data.bank.coverage.to)}` : "nenhum período"}. Importe o extrato do mês inteiro (OFX) para fechar o saldo.`
                  : "Saldo calculado a partir do último saldo do extrato e de todos os lançamentos importados."}
              </Reading>
            </Section>

            <Section id="custos" title="Custos do mês" sub="Lucro Real · todos os custos apurados">
              <div className="grid grid-cols-2 md:grid-cols-4">
                <Tile label="Receita bruta" value={brl0(data.totals.outboundAmount)} sub="notas de saída" />
                <Tile label="Custo das vendas" value="—" sub="depende do custo do estoque" />
                <Tile label="Pagamentos" value={brl0(data.totals.payablesAmount)} sub={`${data.totals.payablesCount} contas pagas`} />
                <Tile label="Sem centro de custo" value={String(data.payables.filter((p) => !p.costCenter).length)} sub="contas a classificar" />
              </div>
              <div className="overflow-x-auto border-t border-[#d9d9d9]">
                <table className="w-full min-w-[520px] border-collapse">
                  <thead className="bg-[#fafafa] text-left text-[12px] text-[#6a6d70]"><tr><th className={sapTh}>Grupo de custo</th><th className={`${sapTh} text-right`}>Valor pago</th><th className={`${sapTh} text-right`}>Contas</th></tr></thead>
                  <tbody>
                    {Object.entries(
                      data.payables.reduce<Record<string, { amount: number; count: number }>>((groups, row) => {
                        const key = row.costCenter || row.category || "Sem classificação";
                        groups[key] = { amount: (groups[key]?.amount ?? 0) + row.amount, count: (groups[key]?.count ?? 0) + 1 };
                        return groups;
                      }, {}),
                    )
                      .sort((a, b) => b[1].amount - a[1].amount)
                      .map(([group, value]) => (
                        <tr key={group} className="border-t border-[#eeeeee]"><td className={sapTd}>{group}</td><td className={`${sapTd} text-right tabular-nums`}>{brl(value.amount)}</td><td className={`${sapTd} text-right tabular-nums`}>{value.count}</td></tr>
                      ))}
                    {data.payables.length === 0 && <tr><td colSpan={3} className={`${sapTd} py-6 text-center text-[#6a6d70]`}>Nenhum pagamento no mês.</td></tr>}
                  </tbody>
                </table>
              </div>
            </Section>

            <Section id="icms" title="ICMS do mês" sub="créditos e débitos das notas · base do livro de créditos">
              <div className="grid grid-cols-2 md:grid-cols-4">
                <Tile label="Créditos" value={brl(data.icms.credits)} sub={`${data.icms.creditDocuments} NF-e de entrada`} />
                <Tile label="Débitos" value={brl(data.icms.debits)} sub={`${data.icms.debitDocuments} NF-e de saída`} />
                <Tile label="Saldo do mês" value={brl(data.icms.credits - data.icms.debits)} sub={data.icms.credits >= data.icms.debits ? "credor" : "devedor"} />
                <Tile label="Vendas isentas" value={pct(data.icms.exemptShare)} sub={`exportação ${pct(data.icms.exportShare)}`} />
              </div>
              <Reading label="Próxima etapa:">
                O livro de créditos (saldo anterior do SPED, créditos homologados no SISCRED e uso em operações interestaduais) entra na próxima publicação. {data.icms.inboundWithoutXml > 0 && `${data.icms.inboundWithoutXml} nota(s) de entrada sem XML ficam fora deste total.`}
              </Reading>
            </Section>

            <p className="mt-6 flex items-start gap-2 text-[12px] text-[#6a6d70]">
              <Info size={14} className="mt-px shrink-0" />
              O contador vê e baixa tudo; pedidos, notas e pagamentos não podem ser alterados por este perfil. O pacote traz planilhas (Excel), os XML das notas e um LEIA-ME com o que faltar.
            </p>
          </main>
        </div>
      ) : null}
    </div>
  );
}

const PAYABLES_API = `${getApiBaseUrl()}/finance/payables`;

function PayableDocument({ row, canAttach, onChanged }: { row: Payable; canAttach: boolean; onChanged: () => void }) {
  const input = React.useRef<HTMLInputElement>(null);
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState("");
  const upload = async (file?: File) => {
    if (!file) return;
    setBusy(true);
    setError("");
    try {
      const form = new FormData();
      form.append("file", file);
      const response = await fetch(`${PAYABLES_API}/${row.id}/attachments`, { method: "POST", body: form, credentials: "include" });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(typeof body.message === "string" ? body.message : "Não foi possível anexar.");
      onChanged();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Não foi possível anexar.");
    } finally {
      setBusy(false);
      if (input.current) input.current.value = "";
    }
  };
  return (
    <div className="flex items-center gap-x-2 whitespace-nowrap">
      {row.documentStatus === "INBOUND_NFE" && <Tag tone="ok">NF de entrada</Tag>}
      {row.documentStatus === "MISSING" && <Tag tone="warn">Falta</Tag>}
      {row.attachments.map((file, index) => (
        <a key={file.id} href={`${PAYABLES_API}/${row.id}/attachments/${file.id}`} target="_blank" rel="noreferrer" title={file.fileName} className="inline-flex items-center gap-1 rounded-[3px] bg-[#e6f2ea] px-2 py-0.5 text-[12px] font-semibold text-[#107e3e] hover:underline">
          <Paperclip size={12} />{index === 0 ? "Anexado" : index + 1}
        </a>
      ))}
      {canAttach && (
        <>
          <input ref={input} type="file" accept="application/pdf,image/jpeg,image/png,image/webp" className="hidden" onChange={(event) => void upload(event.target.files?.[0])} />
          <button type="button" disabled={busy} title={row.documentStatus === "MISSING" ? "Anexar a fatura, o recibo ou a nota" : "Anexar outro arquivo"} aria-label={row.documentStatus === "MISSING" ? "Anexar documento" : "Anexar outro arquivo"} onClick={() => input.current?.click()} className="inline-flex items-center gap-1 text-[12px] font-semibold text-[#0a6ed1] disabled:opacity-50">
            {busy ? <LoaderCircle size={12} className="animate-spin" /> : <Upload size={12} />}{row.documentStatus === "MISSING" ? "Anexar" : null}
          </button>
        </>
      )}
      {error && <span className="w-full text-[11.5px] text-[#bb0000]">{error}</span>}
    </div>
  );
}

function DocumentTable({ data, tab, showAll, onShowAll, canAttach, onChanged }: { data: Close; tab: Tab; showAll: boolean; onShowAll: () => void; canAttach: boolean; onChanged: () => void }) {
  const limit = showAll ? Infinity : 8;
  const head = (cells: Array<[string, boolean?]>) => (
    <thead className="bg-[#fafafa] text-left text-[12px] text-[#6a6d70]"><tr>{cells.map(([label, right]) => <th key={label} className={`${sapTh} ${right ? "text-right" : ""}`}>{label}</th>)}</tr></thead>
  );
  const more = (total: number) =>
    total > limit ? (
      <tr className="border-t border-[#eeeeee]"><td colSpan={8} className={`${sapTd} text-[#6a6d70]`}>+ {total - limit} · <button type="button" onClick={onShowAll} className="font-semibold text-[#0a6ed1]">ver todas</button></td></tr>
    ) : null;
  const empty = (cols: number) => <tr><td colSpan={cols} className={`${sapTd} py-8 text-center text-[#6a6d70]`}>Nada neste mês.</td></tr>;

  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[680px] xl:min-w-0 border-collapse">
        {tab === "outbound" && (
          <>
            {head([["Nº"], ["Emissão"], ["Cliente"], ["UF"], ["Situação"], ["Valor", true], ["Arquivos", true]])}
            <tbody>
              {data.outbound.length === 0 && empty(7)}
              {data.outbound.slice(0, limit).map((row) => (
                <tr key={row.id} className="border-t border-[#eeeeee]">
                  <td className={`${sapTd} tabular-nums`}>{row.number ?? "—"}</td>
                  <td className={sapTd}>{day(row.day)}</td>
                  <td className={sapTd}><div className="max-w-[150px] truncate" title={row.customerName ?? ""}>{row.customerName ?? "—"}</div></td>
                  <td className={sapTd}>{row.uf ?? "—"}</td>
                  <td className={sapTd}>{row.status === "CANCELLED" ? <Tag tone="neutral">Cancelada</Tag> : <Tag tone="ok">Autorizada</Tag>}</td>
                  <td className={`${sapTd} text-right font-semibold tabular-nums`}>{brl(row.amount)}</td>
                  <td className={`${sapTd} whitespace-nowrap text-right text-[12px]`}>
                    {row.xmlUrl ? <a href={row.xmlUrl} target="_blank" rel="noreferrer" className="font-semibold text-[#0a6ed1]">XML</a> : "—"}
                    {row.danfeUrl && <> · <a href={row.danfeUrl} target="_blank" rel="noreferrer" className="font-semibold text-[#0a6ed1]">DANFE</a></>}
                  </td>
                </tr>
              ))}
              {more(data.outbound.length)}
            </tbody>
          </>
        )}
        {tab === "inbound" && (
          <>
            {head([["Nº"], ["Emissão"], ["Fornecedor"], ["UF"], ["CFOP"], ["ICMS", true], ["Valor", true], ["XML"]])}
            <tbody>
              {data.inbound.length === 0 && empty(8)}
              {data.inbound.slice(0, limit).map((row) => (
                <tr key={row.id} className="border-t border-[#eeeeee]">
                  <td className={`${sapTd} tabular-nums`}>{row.number ?? "—"}</td>
                  <td className={sapTd}>{day(row.day)}</td>
                  <td className={sapTd}><div className="max-w-[180px] truncate" title={row.issuerName ?? ""}>{row.issuerName ?? "—"}</div></td>
                  <td className={sapTd}>{row.uf ?? "—"}</td>
                  <td className={sapTd}>{row.cfops.join(", ") || "—"}</td>
                  <td className={`${sapTd} text-right tabular-nums`}>{row.icms == null ? "—" : `${brl(row.icms)}${row.rates.length ? ` · ${row.rates.join("/")}%` : ""}`}</td>
                  <td className={`${sapTd} text-right font-semibold tabular-nums`}>{brl(row.amount)}</td>
                  <td className={sapTd}>{row.hasXml ? <Tag tone="ok">Com XML</Tag> : <Tag tone="warn">Sem XML</Tag>}</td>
                </tr>
              ))}
              {more(data.inbound.length)}
            </tbody>
          </>
        )}
        {tab === "receivables" && (
          <>
            {head([["Cliente"], ["Pedido"], ["Vencimento"], ["Pagamento"], ["Situação"], ["Valor", true]])}
            <tbody>
              {data.receivables.length === 0 && empty(6)}
              {data.receivables.slice(0, limit).map((row) => (
                <tr key={row.id} className="border-t border-[#eeeeee]">
                  <td className={sapTd}><div className="max-w-[180px] truncate" title={row.customerName ?? ""}>{row.customerName ?? "—"}</div></td>
                  <td className={sapTd}>{row.orderCode ?? "—"}</td>
                  <td className={sapTd}>{day(row.dueDate)}</td>
                  <td className={sapTd}>{day(row.paymentDate)}</td>
                  <td className={sapTd}>{row.status === "PAID" ? <Tag tone="ok">Recebido</Tag> : <Tag tone="neutral">Em aberto</Tag>}</td>
                  <td className={`${sapTd} text-right font-semibold tabular-nums`}>{brl(row.amount)}</td>
                </tr>
              ))}
              {more(data.receivables.length)}
            </tbody>
          </>
        )}
        {tab === "payables" && (
          <>
            {head([["Descrição"], ["Fornecedor"], ["Pago em"], ["Documento"], ["Valor", true]])}
            <tbody>
              {data.payables.length === 0 && empty(5)}
              {data.payables.slice(0, limit).map((row) => (
                <tr key={row.id} className="border-t border-[#eeeeee]">
                  <td className={sapTd}><div className="max-w-[130px] truncate" title={row.description ?? ""}>{row.description ?? "—"}</div></td>
                  <td className={sapTd}><div className="max-w-[130px] truncate" title={row.supplierName ?? ""}>{row.supplierName ?? "—"}</div><div className="max-w-[130px] truncate text-[12px] text-[#6a6d70]" title={row.costCenter ?? ""}>{row.costCenter ?? "sem centro de custo"}</div></td>
                  <td className={`${sapTd} whitespace-nowrap`}>{day(row.paymentDate)}{row.bankMatched && <span title="Conferido no extrato bancário" className="ml-1.5 inline-flex h-4 w-4 items-center justify-center rounded-full bg-[#e6f2ea] align-[-2px] text-[#107e3e]"><Check size={11} strokeWidth={3} /><span className="sr-only">conferido no extrato</span></span>}</td>
                  <td className={sapTd}><PayableDocument row={row} canAttach={canAttach} onChanged={onChanged} /></td>
                  <td className={`${sapTd} text-right font-semibold tabular-nums`}>{brl(row.amount)}</td>
                </tr>
              ))}
              {more(data.payables.length)}
              {data.payables.length > 0 && (
                <tr className="border-t border-[#eeeeee]">
                  <td colSpan={5} className={`${sapTd} text-[12px] text-[#6a6d70]`}>
                    <span className="mr-1 inline-flex h-4 w-4 items-center justify-center rounded-full bg-[#e6f2ea] align-[-2px] text-[#107e3e]"><Check size={11} strokeWidth={3} /></span>
                    ao lado da data: pagamento conferido no extrato. O documento (fatura, recibo ou nota) prova o que foi pago; o extrato prova que o dinheiro saiu.
                  </td>
                </tr>
              )}
            </tbody>
          </>
        )}
      </table>
    </div>
  );
}

