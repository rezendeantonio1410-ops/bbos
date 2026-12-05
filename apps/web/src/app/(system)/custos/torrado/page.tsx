"use client";

import * as React from "react";
import { Check, LoaderCircle, Lock } from "lucide-react";
import { getApiBaseUrl } from "@/lib/api-url";
import { BispoSeal } from "@/components/bispo-seal";
import { CostNavigation } from "@/components/cost-navigation";
import { sapTd, sapTh } from "@/components/signa-sap";

type Order = {
  orderId: string; orderCode: string; product: string; day: string; batches: number; greenKg: number; roastedKg: number;
  lossPercent: number; greenCost: number; totalCost: number; costPerKg: number; missingGreen: boolean;
};
type Overview = {
  period: { month: string; label: string; partial: boolean };
  settings: { referenceKg: number; minutesPerBatch: number };
  result: {
    batches: number; greenKg: number; roastedKg: number; lossPercent: number; machineHours: number; minutesPerBatch: number;
    referenceKg: number; referenceUse: number | null; variablePerHour: number;
    fixed: { depreciation: number; maintenance: number; monthly: number };
    greenCost: number; utilitiesCost: number; absorbedFixed: number; idleCost: number; totalCost: number; costPerKg: number;
    perKg: { green: number; utilities: number; fixed: number; fixedIfActual: number | null };
    greenCostPerGreenKg: number; missingGreenBatches: number; orders: Order[];
  };
  history: Array<{ month: string; label: string; batches: number; roastedKg: number; costPerKg: number; fixedPerKg: number; fixedIfActual: number | null; idleCost: number }>;
  machines: Array<{ code: string; name: string; costCenter: string; roasting: boolean; purchaseValue: number; monthlyFixed: number; partnerContribution: boolean }>;
  close: { costPerKg: number; idleCost: number; lotsUpdated: number; closedByName: string | null; closedAt: string } | null;
  canClose: boolean;
};

const API = `${getApiBaseUrl()}/costing/roast`;
const brl = (value: number | null | undefined, digits = 2) =>
  value == null ? "—" : value.toLocaleString("pt-BR", { style: "currency", currency: "BRL", minimumFractionDigits: digits, maximumFractionDigits: digits });
const num = (value: number, digits = 2) => value.toLocaleString("pt-BR", { minimumFractionDigits: digits, maximumFractionDigits: digits });
const kg = (value: number) => `${value.toLocaleString("pt-BR", { maximumFractionDigits: 1 })} kg`;
const cap = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

function monthOptions() {
  const now = new Date(Date.now() - 3 * 3600_000);
  return Array.from({ length: 13 }, (_, i) => {
    const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - i, 1));
    const value = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
    const label = cap(d.toLocaleDateString("pt-BR", { month: "long", year: "numeric", timeZone: "UTC" }));
    return { value, label: i === 0 ? `${label} (parcial)` : label };
  });
}

function Box({ title, aside, children, note }: { title: string; aside?: React.ReactNode; children: React.ReactNode; note?: React.ReactNode }) {
  return (
    <section className="mt-7">
      <div className="mb-2 flex items-baseline justify-between gap-3">
        <h2 className="text-[16px] font-semibold">{title}</h2>
        {aside && <span className="text-[12px] text-[#6a6d70]">{aside}</span>}
      </div>
      <div className="overflow-hidden rounded-[4px] border border-[#d9d9d9] bg-[#ffffff]">
        {children}
        {note && <div className="border-t border-[#d9d9d9] bg-[#f3f8fd] px-4 py-2.5 text-[12.5px] leading-5">{note}</div>}
      </div>
    </section>
  );
}

function Tile({ label, value, sub, children }: { label: string; value: string; sub: string; children?: React.ReactNode }) {
  return (
    <div className="border-t border-[#d9d9d9] px-4 py-3.5 first:border-t-0 sm:border-l sm:border-t-0 sm:first:border-l-0">
      <p className="text-[10.5px] uppercase tracking-[0.06em] text-[#6a6d70]">{label}</p>
      <p className="mt-0.5 text-[24px] font-semibold tabular-nums">{value}</p>
      <p className="text-[12px] text-[#6a6d70]">{sub}</p>
      {children}
    </div>
  );
}

const Tag = ({ tone, children }: { tone: "var" | "fix" | "idle" | "ok"; children: React.ReactNode }) => {
  const cls = { var: "bg-[#e8f2fc] text-[#0a5aa8]", fix: "bg-[#f1ecf9] text-[#5b3d9c]", idle: "bg-[#fff4e5] text-[#8a4b00]", ok: "bg-[#eaf5ec] text-[#256f3a]" }[tone];
  return <span className={`whitespace-nowrap rounded-[3px] px-1.5 py-0.5 text-[11px] font-semibold ${cls}`}>{children}</span>;
};

export default function RoastCostPage() {
  const months = React.useMemo(monthOptions, []);
  const [month, setMonth] = React.useState(months[1]!.value);
  const [data, setData] = React.useState<Overview | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState("");
  const [notice, setNotice] = React.useState("");
  const [busy, setBusy] = React.useState<"" | "close" | "settings">("");
  const [reference, setReference] = React.useState("");
  const [minutes, setMinutes] = React.useState("");

  const load = React.useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const response = await fetch(`${API}?month=${month}`, { credentials: "include", cache: "no-store" });
      const body = await response.json().catch(() => null);
      if (!response.ok) throw new Error(body?.message ?? "Não foi possível carregar o custo do torrado.");
      setData(body);
      setReference(String(body.settings.referenceKg));
      setMinutes(String(body.settings.minutesPerBatch));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Falha ao carregar.");
    } finally {
      setLoading(false);
    }
  }, [month]);
  React.useEffect(() => void load(), [load]);

  const send = async (kind: "close" | "settings") => {
    setBusy(kind);
    setError("");
    setNotice("");
    try {
      const response = await fetch(kind === "close" ? `${API}/close` : `${API}/settings`, {
        method: kind === "close" ? "POST" : "PUT",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(kind === "close" ? { month } : { referenceKgPerMonth: Number(reference.replace(",", ".")), minutesPerBatch: Number(minutes.replace(",", ".")) }),
      });
      const body = await response.json().catch(() => null);
      if (!response.ok) throw new Error(body?.message ?? "Não foi possível salvar.");
      setNotice(kind === "close" ? `Custo fechado: ${brl(body.costPerKg)} por kg gravado em ${body.lotsUpdated} lote(s) de torrado.` : "Parâmetros salvos; custo recalculado.");
      await load();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Falha ao salvar.");
    } finally {
      setBusy("");
    }
  };

  const r = data?.result;
  const parts = r ? [
    { label: "Café verde", value: r.perKg.green, color: "#0a6ed1" },
    { label: "Gás e energia", value: r.perKg.utilities, color: "#5899da" },
    { label: "Máquinas", value: r.perKg.fixed, color: "#7d5bbe" },
  ] : [];

  return (
    <div className="mx-auto w-full max-w-[1240px] px-4 pb-16 pt-5 text-[14px] text-[#1d1d1b] sm:px-6">
      <header className="flex flex-wrap items-end justify-between gap-4 border-b border-[#d9d9d9] pb-4">
        <div className="flex min-w-0 items-center gap-3.5">
          <BispoSeal className="size-12 shrink-0 text-[#1d1d1b]" />
          <div className="min-w-0">
            <p className="text-[12px] text-[#6a6d70]">Custos · Bispo Coffees · Lucro Real</p>
            <h1 className="mt-0.5 text-[24px] font-semibold leading-tight">Custo do café torrado</h1>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <label className="sr-only" htmlFor="roast-month">Mês</label>
          <select id="roast-month" value={month} onChange={(e) => setMonth(e.target.value)} className="h-9 rounded-[4px] border border-[#d9d9d9] bg-[#ffffff] px-3 text-[14px] font-semibold">
            {months.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
          </select>
          <button
            type="button"
            onClick={() => void send("close")}
            disabled={!data?.canClose || busy !== ""}
            title={data && !data.canClose ? (data.period.partial ? "O mês ainda não terminou." : "Sem torras completas para fechar.") : undefined}
            className="inline-flex h-9 items-center gap-2 rounded-[4px] bg-[#0a6ed1] px-4 text-[14px] font-semibold text-[#ffffff] hover:bg-[#0854a0] disabled:opacity-50"
          >
            {busy === "close" ? <LoaderCircle size={15} className="animate-spin" /> : data?.close ? <Check size={15} /> : <Lock size={15} />}
            {data?.close ? "Refazer fechamento" : "Fechar custo do mês"}
          </button>
        </div>
      </header>
      <CostNavigation />

      {error && <p role="alert" className="mt-4 rounded-[4px] border border-[#d9d9d9] border-l-[3px] border-l-[#bb0000] bg-[#ffffff] px-4 py-3 text-[#bb0000]">{error}</p>}
      {notice && <p role="status" className="mt-4 rounded-[4px] border border-[#d9d9d9] border-l-[3px] border-l-[#256f3a] bg-[#ffffff] px-4 py-3">{notice}</p>}

      {loading && !data ? (
        <div className="mt-6 grid gap-4" aria-busy="true">{[0, 1, 2].map((i) => <div key={i} className="h-32 animate-pulse rounded-[4px] bg-[#eceff1]" />)}</div>
      ) : data && r ? (
        <div className={loading ? "opacity-60" : ""}>
          <p className="mt-4 text-[12.5px] text-[#6a6d70]">
            {data.close
              ? <>Fechado em {data.close.closedAt}{data.close.closedByName ? ` por ${data.close.closedByName}` : ""}: {brl(data.close.costPerKg)}/kg gravado em {data.close.lotsUpdated} lote(s).</>
              : data.period.partial
                ? <>{cap(data.period.label)} ainda em andamento: os números são parciais.</>
                : <>{cap(data.period.label)} ainda não fechado. Ao fechar, o custo do kg vai para o estoque de torrado.</>}
          </p>

          <div className="mt-3 grid overflow-hidden rounded-[4px] border border-[#d9d9d9] bg-[#ffffff] sm:grid-cols-4">
            <Tile label="Custo do kg torrado" value={r.roastedKg ? brl(r.costPerKg) : "—"} sub="vai para o estoque" />
            <Tile label="Torrado no mês" value={kg(r.roastedKg)} sub={`${r.batches} torras · perda ${num(r.lossPercent, 1)}%`} />
            <Tile label="Volume de referência" value={kg(r.referenceKg)} sub={`meta · ${Math.round((r.referenceUse ?? 0) * 100)}% atingido`}>
              <div className="mt-2 h-1.5 rounded-full bg-[#eeeeee]"><div className="h-1.5 rounded-full bg-[#0a6ed1]" style={{ width: `${Math.min(100, (r.referenceUse ?? 0) * 100)}%` }} /></div>
            </Tile>
            <Tile label="Ociosidade do mês" value={brl(r.idleCost)} sub="custo fixo não usado → despesa" />
          </div>

          {r.missingGreenBatches > 0 && (
            <p className="mt-4 rounded-[4px] border border-[#d9d9d9] border-l-[3px] border-l-[#bb0000] bg-[#ffffff] px-4 py-3">
              <b className="text-[#bb0000]">{r.missingGreenBatches} torra(s) sem consumo de café verde registrado.</b> O fechamento fica bloqueado até a ordem de produção ter o lote de café verde.
            </p>
          )}

          <div className="grid gap-x-4 lg:grid-cols-[1.25fr_1fr]">
            <Box
              title="Composição do custo"
              aside="por kg de café torrado"
              note={<><b className="text-[#0a6ed1]">Regra:</b> o que varia com a torra entra pelo gasto real. O custo fixo é dividido pela meta de {kg(r.referenceKg)}, então o preço do café não pula quando o volume muda.</>}
            >
              {r.roastedKg > 0 && (
                <>
                  <div className="mx-4 mt-4 flex h-3.5 gap-[2px] overflow-hidden rounded-[2px]" aria-hidden>
                    {parts.map((part) => <span key={part.label} style={{ flex: Math.max(part.value, 0.25), background: part.color }} />)}
                  </div>
                  <div className="flex flex-wrap gap-4 px-4 pb-3 pt-2 text-[12px] text-[#6a6d70]">
                    {parts.map((part) => <span key={part.label} className="inline-flex items-center gap-1.5"><i className="inline-block size-2.5 rounded-[2px]" style={{ background: part.color }} />{part.label}</span>)}
                  </div>
                </>
              )}
              <div className="overflow-x-auto">
                <table className="w-full min-w-[560px] border-collapse">
                  <thead><tr className="bg-[#fafafa] text-left text-[12px] text-[#6a6d70]"><th className={sapTh}>Item</th><th className={sapTh}>Tipo</th><th className={sapTh}>Base</th><th className={`${sapTh} text-right`}>R$ por kg</th></tr></thead>
                  <tbody>
                    <tr className="border-t border-[#eeeeee]"><td className={sapTd}>Café verde</td><td className={sapTd}><Tag tone="var">Varia com a torra</Tag></td><td className={sapTd}>{brl(r.greenCostPerGreenKg)}/kg verde ÷ {num(100 - r.lossPercent, 1)}% de rendimento</td><td className={`${sapTd} text-right tabular-nums`}>{num(r.perKg.green)}</td></tr>
                    <tr className="border-t border-[#eeeeee]"><td className={sapTd}>Gás e energia</td><td className={sapTd}><Tag tone="var">Varia com a torra</Tag></td><td className={sapTd}>{r.batches} torras × {num(r.minutesPerBatch, 0)} min × {brl(r.variablePerHour)}/h</td><td className={`${sapTd} text-right tabular-nums`}>{num(r.perKg.utilities)}</td></tr>
                    <tr className="border-t border-[#eeeeee]"><td className={sapTd}>Depreciação e manutenção</td><td className={sapTd}><Tag tone="fix">Fixo</Tag></td><td className={sapTd}>{brl(r.fixed.monthly)}/mês ÷ {kg(Math.max(r.referenceKg, r.roastedKg))}</td><td className={`${sapTd} text-right tabular-nums`}>{num(r.perKg.fixed)}</td></tr>
                    <tr className="border-t border-[#d9d9d9] bg-[#fafafa] font-semibold"><td className={sapTd} colSpan={3}>Custo do kg torrado</td><td className={`${sapTd} whitespace-nowrap text-right tabular-nums`}>{r.roastedKg ? brl(r.costPerKg) : "—"}</td></tr>
                  </tbody>
                </table>
              </div>
            </Box>

            <div>
              <Box
                title="Por que o custo não pula"
                aside="custo fixo por kg"
                note={<><b className="text-[#0a6ed1]">Ociosidade:</b> a parte do custo fixo que a meta ainda não usa vai para a despesa do mês (CPC 16, item 13). O estoque não fica mais caro por causa de um mês fraco.</>}
              >
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[440px] border-collapse">
                    <thead><tr className="bg-[#fafafa] text-left text-[12px] text-[#6a6d70]"><th className={sapTh}>Mês</th><th className={`${sapTh} text-right`}>Torrado</th><th className={`${sapTh} text-right`}>Pela meta</th><th className={`${sapTh} text-right`}>Se dividisse pelo mês</th><th className={`${sapTh} text-right`}>Ociosidade</th></tr></thead>
                    <tbody>
                      {data.history.map((row) => (
                        <tr key={row.month} className={`border-t border-[#eeeeee] ${row.month === data.period.month ? "font-semibold" : ""}`}>
                          <td className={sapTd}>{cap(row.label.split(" de ")[0]!)}</td>
                          <td className={`${sapTd} whitespace-nowrap text-right tabular-nums`}>{kg(row.roastedKg)}</td>
                          <td className={`${sapTd} whitespace-nowrap text-right tabular-nums`}>{brl(row.fixedPerKg)}</td>
                          <td className={`${sapTd} whitespace-nowrap text-right tabular-nums text-[#8396a8]`}>{brl(row.fixedIfActual)}</td>
                          <td className={`${sapTd} whitespace-nowrap text-right tabular-nums`}>{brl(row.idleCost)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </Box>

              <Box title="Máquinas" aside="imobilizado" note={<><b className="text-[#0a6ed1]">Aporte do sócio:</b> sem conta a pagar. O contador lança como capital; a depreciação entra no custo normalmente. Altere a origem em Máquinas e Equipamentos.</>}>
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[440px] border-collapse">
                    <thead><tr className="bg-[#fafafa] text-left text-[12px] text-[#6a6d70]"><th className={sapTh}>Máquina</th><th className={sapTh}>Origem</th><th className={`${sapTh} text-right`}>Valor</th><th className={`${sapTh} text-right`}>Fixo/mês</th></tr></thead>
                    <tbody>
                      {data.machines.map((m) => (
                        <tr key={m.code} className="border-t border-[#eeeeee]">
                          <td className={sapTd}><div className="max-w-[200px] truncate" title={m.name}>{m.name}</div><div className="text-[11px] text-[#6a6d70]">{m.costCenter}{m.roasting ? " · entra no torrado" : ""}</div></td>
                          <td className={sapTd}>{m.partnerContribution ? <Tag tone="idle">Aporte do sócio</Tag> : <Tag tone="ok">Empresa</Tag>}</td>
                          <td className={`${sapTd} whitespace-nowrap text-right tabular-nums`}>{num(m.purchaseValue)}</td>
                          <td className={`${sapTd} whitespace-nowrap text-right tabular-nums`}>{num(m.monthlyFixed)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </Box>
            </div>
          </div>

          <Box title="Torras do mês" aside="custo por ordem de produção">
            {r.orders.length === 0 ? (
              <p className="px-4 py-6 text-[#6a6d70]">Nenhuma torra registrada neste mês.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[760px] border-collapse">
                  <thead><tr className="bg-[#fafafa] text-left text-[12px] text-[#6a6d70]"><th className={sapTh}>Ordem</th><th className={sapTh}>Data</th><th className={sapTh}>Café</th><th className={`${sapTh} text-right`}>Torras</th><th className={`${sapTh} text-right`}>Verde</th><th className={`${sapTh} text-right`}>Torrado</th><th className={`${sapTh} text-right`}>Perda</th><th className={`${sapTh} text-right`}>Custo total</th><th className={`${sapTh} text-right`}>R$/kg</th></tr></thead>
                  <tbody>
                    {r.orders.map((o) => (
                      <tr key={o.orderId} className="border-t border-[#eeeeee]">
                        <td className={`${sapTd} whitespace-nowrap`}>{o.orderCode}</td>
                        <td className={sapTd}>{o.day.slice(8, 10)}/{o.day.slice(5, 7)}</td>
                        <td className={sapTd}><div className="max-w-[220px] truncate" title={o.product}>{o.product}</div></td>
                        <td className={`${sapTd} text-right tabular-nums`}>{o.batches}</td>
                        <td className={`${sapTd} whitespace-nowrap text-right tabular-nums`}>{kg(o.greenKg)}</td>
                        <td className={`${sapTd} whitespace-nowrap text-right tabular-nums`}>{kg(o.roastedKg)}</td>
                        <td className={`${sapTd} text-right tabular-nums`}>{num(o.lossPercent, 1)}%</td>
                        <td className={`${sapTd} text-right tabular-nums`}>{o.missingGreen ? <span className="font-semibold text-[#bb0000]">Sem café verde</span> : num(o.totalCost)}</td>
                        <td className={`${sapTd} text-right font-semibold tabular-nums`}>{o.missingGreen ? "—" : num(o.costPerKg)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Box>

          <Box title="Parâmetros" aside="revisar a cada trimestre">
            <form
              onSubmit={(event) => { event.preventDefault(); void send("settings"); }}
              className="grid sm:grid-cols-[1fr_1fr_auto]"
            >
              <label className="block border-b border-[#d9d9d9] px-4 py-3.5 sm:border-b-0 sm:border-r">
                <span className="text-[10.5px] uppercase tracking-[0.06em] text-[#6a6d70]">Volume de referência (kg torrado/mês)</span>
                <input inputMode="decimal" value={reference} onChange={(e) => setReference(e.target.value)} className="mt-1.5 h-9 w-full rounded-[4px] border border-[#d9d9d9] px-3 font-semibold" />
                <span className="mt-1.5 block text-[12px] text-[#6a6d70]">Meta da operação. Abaixo dela, a sobra vira ociosidade.</span>
              </label>
              <label className="block border-b border-[#d9d9d9] px-4 py-3.5 sm:border-b-0 sm:border-r">
                <span className="text-[10.5px] uppercase tracking-[0.06em] text-[#6a6d70]">Tempo médio de uma torra (minutos)</span>
                <input inputMode="decimal" value={minutes} onChange={(e) => setMinutes(e.target.value)} className="mt-1.5 h-9 w-full rounded-[4px] border border-[#d9d9d9] px-3 font-semibold" />
                <span className="mt-1.5 block text-[12px] text-[#6a6d70]">Define o gás e a energia por kg.</span>
              </label>
              <div className="flex items-end px-4 py-3.5">
                <button type="submit" disabled={busy !== ""} className="inline-flex h-9 items-center gap-2 rounded-[4px] border border-[#0a6ed1] px-4 font-semibold text-[#0a6ed1] hover:bg-[#f3f8fd] disabled:opacity-50">
                  {busy === "settings" && <LoaderCircle size={15} className="animate-spin" />}Salvar parâmetros
                </button>
              </div>
            </form>
          </Box>
          <p className="mt-4 text-[12px] text-[#6a6d70]">O café verde usa o custo real de cada lote consumido na ordem de produção. Embalagem entra no custo do produto acabado, não do torrado.</p>
        </div>
      ) : null}
    </div>
  );
}
