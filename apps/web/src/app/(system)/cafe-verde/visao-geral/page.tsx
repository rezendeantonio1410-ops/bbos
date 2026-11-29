"use client";

import * as React from "react";
import { getApiBaseUrl } from "@/lib/api-url";
import { LotLinesEditor } from "@/components/lot-lines-picker";
import { MiniBars, MiniDonut, OverviewCard, OverviewGrid, OverviewHeader, OverviewRows, type NextAction } from "@/components/overview-kit";

type Green = {
  freeKg: number; coverageDays: number | null; used30: number; avgPricePerKg: number | null;
  lots: Array<{ id: string; code: string | null; origin: string | null; variety: string | null; status: string; current: number; reserved: number; cost: number; score: number | null; lines?: string[] | null; initial?: number }>;
  purchases: Array<{ approval: string; operational: string; acceptance: string; n: number; kg: number; value: number }>;
  installments: Array<{ due: string | null; amount: number; payable: boolean }>;
  monthly: Array<{ key: string; green: number; roasted: number }>;
  lossPercent?: number | null;
  lineCosts?: { lines: Array<{ key: string; label: string; lots: number; kg: number; greenCostPerKg: number | null; roastedCostPerKg: number | null; shared: number }>; unclassified: { lots: number; kg: number } };
};

const brl = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 0 });
const brl2 = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
const kg = (v: number) => `${Math.round(v).toLocaleString("pt-BR")} kg`;
const ddmm = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;
const MONTH = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
const LOT: Record<string, [string, string]> = { APPROVED: ["aprovado", "#1f6b4f"], QUARANTINE: ["em quarentena", "#d9a91a"], PENDING: ["aguardando análise", "#d9a91a"], BLOCKED: ["bloqueado", "#c62828"], REJECTED: ["recusado", "#c62828"] };
const OPS: Record<string, string> = { RECEIVED: "recebida", AWAITING_DELIVERY: "aguardando entrega", PARTIALLY_RECEIVED: "recebida em parte", DRAFT: "rascunho", CANCELLED: "cancelada" };

/** Café verde · visão geral: estoque, cobertura, compras, custo, parcelas, qualidade e rendimento, cada um com a próxima ação. */
export default function GreenOverviewPage() {
  const [data, setData] = React.useState<Green | null>(null);
  const [error, setError] = React.useState("");
  const load = React.useCallback(() => {
    void fetch(`${getApiBaseUrl()}/command-center/green-overview`, { credentials: "include", cache: "no-store" })
      .then(async (r) => {
        if (r.status === 403) throw new Error("Seu perfil não tem acesso à visão geral de café verde.");
        if (!r.ok) throw new Error("Não foi possível carregar a visão geral agora.");
        setData((await r.json()) as Green);
      })
      .catch((e: Error) => setError(e.message));
  }, []);
  React.useEffect(() => { load(); }, [load]);
  const [classifying, setClassifying] = React.useState(false);
  if (error) return <div className="p-6"><p className="rounded-2xl bg-red-50 p-4 text-red-800">{error}</p></div>;
  if (!data) return <div className="p-6 text-stone-500">Carregando a visão geral de café verde…</div>;

  const today = new Date(Date.now() - 3 * 3_600_000).toISOString().slice(0, 10);
  const approved = data.lots.filter((l) => l.status === "APPROVED");
  const notApproved = data.lots.filter((l) => l.status !== "APPROVED");
  const cov = data.coverageDays;
  const coverAction: NextAction | null = cov === null ? null : cov < 15
    ? { label: "Registrar nova compra", href: "/compras-cafe-verde-v2", why: `Desafio: o café verde acaba em ~${cov} dias. Comprar agora evita parar a torra.`, tone: "urgent" }
    : cov < 45 ? { label: "Registrar nova compra", href: "/compras-cafe-verde-v2", why: `Cobertura de ~${cov} dias: bom momento para cotar e comprar com folga.`, tone: "attention" } : null;
  const awaiting = data.purchases.filter((p) => p.operational === "AWAITING_DELIVERY" || p.operational === "PARTIALLY_RECEIVED");
  const awaitingKg = awaiting.reduce((s, p) => s + p.kg, 0);
  const statusRows = Object.entries(data.purchases.reduce<Record<string, { n: number; kg: number; v: number }>>((acc, p) => {
    const k = OPS[p.operational] ?? p.operational.toLowerCase();
    (acc[k] ??= { n: 0, kg: 0, v: 0 }).n += p.n; acc[k]!.kg += p.kg; acc[k]!.v += p.value;
    return acc;
  }, {}));
  const overdue = data.installments.filter((i) => i.due && i.due < today);
  const noPayable = data.installments.filter((i) => !i.payable);
  const instAction: NextAction | null = overdue.length
    ? { label: "Conferir pagamentos", href: "/compras-cafe-verde", why: `${overdue.length} parcela(s) com vencimento passado ainda aparecem como pendentes. Se já foram pagas, dar baixa deixa o caixa certo.`, tone: "attention" }
    : noPayable.length ? { label: "Lançar no contas a pagar", href: "/financeiro/pagar", why: `${noPayable.length} parcela(s) ainda fora do contas a pagar.`, tone: "attention" } : null;
  const yieldRows = data.monthly.filter((m) => m.green > 0);
  const lastYield = yieldRows.at(-1);
  const loss = lastYield ? Math.round((1 - lastYield.roasted / lastYield.green) * 100) : null;
  const qualityParts = Object.entries(data.lots.reduce<Record<string, number>>((acc, l) => ((acc[l.status] = (acc[l.status] ?? 0) + 1), acc), {}));

  return (
    <div className="-mx-1 pb-10 text-stone-900">
      <OverviewHeader trail={[{ label: "Central", href: "/home" }, { label: "Compras", href: "/cafe-verde" }, { label: "Café verde · visão geral" }]} title="Café verde · visão geral">
        <span className="pb-1.5 text-[12.5px] text-stone-500">Do negócio ao lote liberado · cada cartão termina com a próxima ação</span>
      </OverviewHeader>
      <OverviewGrid>
        <OverviewCard title="Estoque livre" sub="lotes aprovados, menos o reservado" kpi={kg(data.freeKg)} note={<>{approved.length} lote(s)<br />aprovado(s)</>} action={coverAction} foot={{ label: "Abrir o estoque de café verde", href: "/estoque" }}>
          <OverviewRows max={Math.max(...approved.map((l) => l.current - l.reserved), 1)} rows={approved.map((l) => ({ key: l.id, label: [l.code, l.variety].filter(Boolean).join(" · ") || "lote", value: kg(l.current - l.reserved), bar: l.current - l.reserved, href: "/estoque" }))} />
        </OverviewCard>
        <OverviewCard title="Cobertura" sub="no ritmo de torra dos últimos 30 dias" kpi={cov === null ? "—" : `~${cov} dias`} note={<>{kg(data.used30)} de verde<br />em 30 dias</>}>
          <div className="px-4 pb-3"><div className="h-2 rounded-full bg-stone-100"><i className="block h-full rounded-full" style={{ width: `${Math.min(100, ((cov ?? 0) / 90) * 100)}%`, background: cov !== null && cov < 15 ? "#c62828" : cov !== null && cov < 45 ? "#d9a91a" : "#1f6b4f" }} /></div><p className="mt-1.5 text-[12px] text-stone-500">meta saudável: 45 dias ou mais</p></div>
        </OverviewCard>
        <OverviewCard title="Compras" sub="por situação · kg e valor" kpi={`${data.purchases.reduce((s, p) => s + p.n, 0)}`} note={<>compras<br />registradas</>} action={awaiting.length ? { label: "Registrar recebimento", href: "/recebimento", why: `${kg(awaitingKg)} comprados aguardando entrega.`, tone: "attention" } : null} foot={{ label: "Abrir compras de café verde", href: "/compras-cafe-verde" }}>
          <OverviewRows max={Math.max(...statusRows.map(([, v]) => v.v), 1)} rows={statusRows.map(([k, v]) => ({ key: k, label: `${k} · ${kg(v.kg)}`, value: brl.format(v.v), bar: v.v, count: v.n, href: "/compras-cafe-verde" }))} />
        </OverviewCard>
        {data.lineCosts && (() => {
          const lc = data.lineCosts;
          const priced = lc.lines.filter((l) => l.roastedCostPerKg !== null);
          const shared = lc.lines.reduce((t, l) => t + l.shared, 0);
          return (
            <OverviewCard title="Custo da matéria-prima por linha" sub={`café verde por kg torrado · perda de ${data.lossPercent == null ? "15% (estimada)" : `${data.lossPercent.toLocaleString("pt-BR")}%`}`}
              kpi={priced.length ? `${brl2.format(Math.min(...priced.map((l) => l.roastedCostPerKg!)))}–${brl2.format(Math.max(...priced.map((l) => l.roastedCostPerKg!)))}` : "—"} note={<>por kg torrado<br />Gourmet → Raros</>}
              foot={{ label: "Abrir lotes no estoque", href: "/estoque" }}>
              {(() => {
                const pending = data.lots.filter((l) => l.status === "APPROVED" && l.current - l.reserved > 0 && !(l.lines ?? []).length);
                const all = data.lots.filter((l) => l.status === "APPROVED" && l.current - l.reserved > 0);
                const list = classifying ? all : pending;
                return (
                  <div className={`border-b px-4 py-3 ${pending.length ? "border-amber-200 bg-amber-50/70" : "border-stone-100"}`}>
                    {pending.length > 0 && !classifying && <p className="text-[12.5px] text-amber-900"><b className="block text-[11px] uppercase tracking-[.08em]">Próxima ação</b>{kg(lc.unclassified.kg)} de café verde em {pending.length} lote(s) ainda sem linha. Classificar mostra quanto custa cada linha.</p>}
                    <button type="button" onClick={() => setClassifying((v) => !v)} className="mt-2 min-h-10 rounded-xl bg-stone-900 px-4 text-[13px] font-bold text-white">
                      {classifying ? "Concluir" : pending.length ? `Classificar ${pending.length} lote(s) agora` : "Mudar a linha de um lote"}
                    </button>
                    {classifying && (
                      <ul className="mt-3 space-y-3">
                        {list.map((l) => (
                          <li key={l.id} className="rounded-xl border border-stone-200 bg-white p-3">
                            <p className="mb-2 text-[13px] font-bold">{[l.code, l.variety, l.origin].filter(Boolean).join(" · ") || "Lote"} <span className="font-normal text-stone-500">· {kg(l.current - l.reserved)} livres{l.cost > 0 && l.initial ? ` · verde ${brl2.format(l.cost / l.initial)}/kg` : ""}</span></p>
                            <LotLinesEditor lotId={l.id} initial={l.lines ?? []} onSaved={() => load()} />
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                );
              })()}
              <OverviewRows max={Math.max(...lc.lines.map((l) => l.roastedCostPerKg ?? 0), 1)} rows={lc.lines.map((l) => ({ key: l.key, label: <>{l.label}<span className="text-stone-400"> · {l.lots ? `${l.lots} lote(s) · ${kg(l.kg)}${l.greenCostPerKg !== null ? ` · verde ${brl2.format(l.greenCostPerKg)}` : ""}` : "sem lote"}</span></>, value: l.roastedCostPerKg === null ? "—" : `${brl2.format(l.roastedCostPerKg)}/kg`, bar: l.roastedCostPerKg ?? 0, href: "/estoque" }))} />
              {shared > 0 && <p className="px-4 pb-3 text-[12px] text-stone-500">Lote marcado em mais de uma linha conta em cada uma delas.</p>}
            </OverviewCard>
          );
        })()}
        <OverviewCard title="Custo médio do verde" sub="valor das compras ÷ kg contratados" kpi={data.avgPricePerKg === null ? "—" : brl2.format(data.avgPricePerKg) + "/kg"} note={data.avgPricePerKg === null ? null : <>{brl.format(data.avgPricePerKg * 60)}<br />por saca de 60 kg</>} foot={{ label: "Abrir custos", href: "/custos" }} />
        <OverviewCard title="Parcelas a fornecedores" sub="a pagar, fora do Contas a pagar" kpi={brl.format(data.installments.reduce((s, i) => s + i.amount, 0))} note={<>{data.installments.length} parcela(s)</>} action={instAction}>
          {data.installments.length === 0 ? <p className="px-4 py-6 text-center text-[13px] text-stone-500">Nenhuma parcela pendente. As compras pagas já estão no Contas a pagar.</p> : <OverviewRows max={Math.max(...data.installments.map((i) => i.amount), 1)} rows={data.installments.map((i, k) => ({ key: `${i.due}-${k}`, label: <span className={i.due && i.due < today ? "font-bold text-amber-800" : ""}>{i.due ? `vence ${ddmm(i.due)}` : "sem data"}{i.due && i.due < today ? " · passou" : ""}{i.payable ? "" : " · fora do contas a pagar"}</span>, value: brl.format(i.amount), bar: i.amount, href: "/compras-cafe-verde" }))} />}
        </OverviewCard>
        <OverviewCard title="Qualidade dos lotes" sub="lotes com peso em estoque" action={notApproved.length ? { label: `Avaliar ${notApproved.length} lote(s)`, href: "/laboratorio", why: "Lotes fora de aprovado não podem ir para a torra.", tone: "attention" } : null} foot={{ label: "Abrir o laboratório", href: "/laboratorio" }}>
          {qualityParts.length ? <MiniDonut parts={qualityParts.map(([s, n]) => [LOT[s]?.[0] ?? s.toLowerCase(), n, LOT[s]?.[1] ?? "#9aa09d"])} /> : <p className="px-4 py-6 text-center text-[13px] text-stone-500">Nenhum lote em estoque.</p>}
        </OverviewCard>
        <OverviewCard title="Consumo de café verde" sub="kg de verde que entraram na torra, por mês" kpi={lastYield ? kg(lastYield.green) : "—"} note={<>mês atual</>} foot={{ label: "Abrir a torra", href: "/producao" }}>
          {yieldRows.length > 0 && <div className="px-4 pb-3 pt-1"><MiniBars values={yieldRows.map((m) => m.green)} labels={yieldRows.map((m) => MONTH[Number(m.key.slice(5, 7)) - 1]!)} highlight={yieldRows.length - 1} /></div>}
        </OverviewCard>
        <OverviewCard title="Rendimento na torra" sub="torrado ÷ verde, por mês" kpi={loss === null ? "—" : `${loss}% de perda`} note={lastYield ? <>{kg(lastYield.green)} → {kg(lastYield.roasted)}</> : null} action={loss !== null && loss > 18 ? { label: "Ver torras", href: "/producao", why: "Perda acima de 18%: vale revisar o perfil de torra.", tone: "attention" } : null}>
          <OverviewRows max={30} rows={yieldRows.map((m) => { const l = Math.round((1 - m.roasted / m.green) * 100); return { key: m.key, label: `${MONTH[Number(m.key.slice(5, 7)) - 1]} · ${kg(m.green)} → ${kg(m.roasted)}`, value: `${l}%`, bar: l, href: "/producao" }; })} />
        </OverviewCard>
      </OverviewGrid>
    </div>
  );
}
