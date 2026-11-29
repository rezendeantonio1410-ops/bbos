"use client";

import * as React from "react";
import { getApiBaseUrl } from "@/lib/api-url";
import { MiniBars, MiniDonut, OverviewCard, OverviewGrid, OverviewHeader, OverviewRows, type NextAction } from "@/components/overview-kit";

type Roast = {
  days: Array<{ day: string; value: number }>;
  monthKg: number; batches30: number; lossPercent: number | null;
  greenCostPerKg: number | null; roastedCostPerKg: number | null;
  statuses: Array<{ status: string; n: number; kg: number }>;
  late: Array<{ id: string; code: string; product: string; kg: number; planned: string | null }>;
  waiting: Array<{ id: string; code: string; product: string; kg: number; since: string | null }>;
  products: Array<{ product: string; kg: number; orders: number }>;
  machines: Array<{ machine: string; batches: number; roasted: number; lossPercent: number | null }>;
};

const brl2 = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
const kg = (v: number) => `${v.toLocaleString("pt-BR", { maximumFractionDigits: v < 100 ? 1 : 0 })} kg`;
const ddmm = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;
const STATUS: Record<string, [string, string]> = {
  PLANNED: ["planejada", "#9aa09d"], RESERVED: ["café reservado", "#b9cbc2"], IN_PROGRESS: ["torrando", "#3b6fb6"],
  ROASTED: ["torrada · empacotar", "#d9a91a"], PACKAGING: ["empacotando", "#d9a91a"], COMPLETED: ["concluída no mês", "#1f6b4f"], BLOCKED: ["bloqueada", "#c62828"],
};
const op = (id: string) => `/producao?op=${encodeURIComponent(id)}`;

/** Torra · visão geral: ritmo, perda, custo, fila de ordens e o que espera empacotar, cada cartão com a próxima ação. */
export default function RoastOverviewPage() {
  const [data, setData] = React.useState<Roast | null>(null);
  const [error, setError] = React.useState("");
  React.useEffect(() => {
    void fetch(`${getApiBaseUrl()}/command-center/roast-overview`, { credentials: "include", cache: "no-store" })
      .then(async (r) => {
        if (r.status === 403) throw new Error("Seu perfil não tem acesso à visão geral da torra.");
        if (!r.ok) throw new Error("Não foi possível carregar a visão geral agora.");
        setData((await r.json()) as Roast);
      })
      .catch((e: Error) => setError(e.message));
  }, []);
  if (error) return <div className="p-6"><p className="rounded-2xl bg-red-50 p-4 text-red-800">{error}</p></div>;
  if (!data) return <div className="p-6 text-stone-500">Carregando a visão geral da torra…</div>;

  const last14 = data.days.slice(-14);
  const roasted30 = data.days.reduce((s, d) => s + d.value, 0);
  const activeDays = data.days.filter((d) => d.value > 0).length;
  const perDay = activeDays ? roasted30 / activeDays : 0;
  const waitingKg = data.waiting.reduce((s, w) => s + w.kg, 0);
  const open = data.statuses.filter((s) => s.status !== "COMPLETED");
  const loss = data.lossPercent;
  const lossAction: NextAction | null = loss !== null && loss > 17
    ? { label: "Rever curvas de torra", href: "/producao/controle", why: `Desafio: a perda de ${loss.toLocaleString("pt-BR")}% está acima de 17%. Cada ponto a menos é café a mais para vender.`, tone: "attention" } : null;

  return (
    <div className="-mx-1 pb-10 text-stone-900">
      <OverviewHeader trail={[{ label: "Central", href: "/home" }, { label: "Torra", href: "/producao" }, { label: "Torra · visão geral" }]} title="Torra · visão geral">
        <span className="pb-1.5 text-[12.5px] text-stone-500">Últimos 30 dias · passe o mouse nos gráficos · cada cartão termina com a próxima ação</span>
      </OverviewHeader>
      <OverviewGrid>
        <OverviewCard title="Café torrado" sub="kg por dia · últimas 2 semanas" kpi={kg(data.monthKg)} note={<>no mês<br />{data.batches30} bateladas em 30 dias</>} foot={{ label: "Abrir as ordens de torra", href: "/producao" }}>
          <div className="px-4 pb-3 pt-1"><MiniBars values={last14.map((d) => d.value)} labels={last14.map((d, i) => ((13 - i) % 4 === 0 ? ddmm(d.day) : ""))} titles={last14.map((d) => ddmm(d.day))} highlight={13} fmt={kg} trend /></div>
        </OverviewCard>
        <OverviewCard title="Esperando empacotar" sub="ordens torradas que ainda não viraram produto" kpi={kg(waitingKg)} note={<>{data.waiting.length} ordem(ns)</>}
          action={data.waiting.length ? { label: "Empacotar agora", href: op(data.waiting[0]!.id), why: `${data.waiting.length} ordem(ns) torrada(s) parada(s). Empacotar libera o café para os pedidos e acerta o estoque.`, tone: data.waiting.length > 5 ? "urgent" : "attention" } : null}>
          {data.waiting.length ? <OverviewRows max={Math.max(...data.waiting.map((w) => w.kg), 1)} rows={data.waiting.slice(0, 6).map((w) => ({ key: w.id, label: <>{w.product}<span className="text-stone-400"> · {w.code}{w.since ? ` · desde ${ddmm(w.since)}` : ""}</span></>, value: kg(w.kg), bar: w.kg, href: op(w.id) }))} /> : <p className="px-4 py-6 text-center text-[13px] text-stone-500">Nada parado entre torra e embalagem.</p>}
        </OverviewCard>
        <OverviewCard title="Ordens em aberto" sub="por etapa" kpi={String(open.reduce((s, o) => s + o.n, 0))} note={<>{kg(open.reduce((s, o) => s + o.kg, 0))}</>} foot={{ label: "Abrir a fila de torra", href: "/producao" }}>
          <MiniDonut parts={data.statuses.map((s) => [STATUS[s.status]?.[0] ?? s.status.toLowerCase(), s.n, STATUS[s.status]?.[1] ?? "#9aa09d"])} />
        </OverviewCard>
        <OverviewCard title="Ordens atrasadas" sub="data planejada já passou" kpi={String(data.late.length)} note={<>{data.late.length ? "atrasada(s)" : "tudo em dia"}</>}
          action={data.late.length ? { label: "Reprogramar", href: op(data.late[0]!.id), why: "Ordem atrasada atrasa o pedido do cliente. Torrar hoje ou mudar a data deixa a fila verdadeira.", tone: "urgent" } : null}>
          {data.late.length ? <OverviewRows max={Math.max(...data.late.map((l) => l.kg), 1)} rows={data.late.map((l) => ({ key: l.id, label: <>{l.product}<span className="text-stone-400"> · era {l.planned ? ddmm(l.planned) : "—"}</span></>, value: kg(l.kg), bar: l.kg, href: op(l.id) }))} /> : <p className="px-4 py-6 text-center text-[13px] text-stone-500">Nenhuma ordem com data vencida.</p>}
        </OverviewCard>
        <OverviewCard title="Perda de torra" sub="1 − torrado ÷ verde · pelo peso" kpi={loss === null ? "—" : `${loss.toLocaleString("pt-BR")}%`} note={<>referência<br />até 17%</>} action={lossAction}>
          <OverviewRows max={Math.max(...data.machines.map((m) => m.roasted), 1)} rows={data.machines.map((m) => ({ key: m.machine, label: <>{m.machine}<span className="text-stone-400"> · perda {m.lossPercent === null ? "—" : `${m.lossPercent.toLocaleString("pt-BR")}%`}</span></>, value: kg(m.roasted), bar: m.roasted, count: m.batches, href: "/producao/recursos" }))} />
        </OverviewCard>
        <OverviewCard title="Custo da matéria-prima" sub="café verde por kg torrado (estimado)" kpi={data.roastedCostPerKg === null ? "—" : `${brl2.format(data.roastedCostPerKg)}/kg`} note={data.greenCostPerKg === null ? null : <>verde a<br />{brl2.format(data.greenCostPerKg)}/kg</>} foot={{ label: "Ver lotes e custos no café verde", href: "/cafe-verde/visao-geral" }}>
          <p className="px-4 pb-3 text-[12.5px] text-stone-600">Custo médio dos lotes em estoque dividido pelo que sobra depois da perda{loss === null ? " (15% quando ainda não há torra no período)" : ` (${loss.toLocaleString("pt-BR")}%)`}. Não inclui embalagem, energia e mão de obra.</p>
        </OverviewCard>
        <OverviewCard title="Produção do mês por produto" sub="kg torrados" kpi={String(data.products.length)} note={<>produto(s)</>} foot={{ label: "Receitas (blends)", href: "/blends" }}>
          {data.products.length ? <OverviewRows max={data.products[0]!.kg || 1} rows={data.products.map((p) => ({ key: p.product, label: p.product, value: kg(p.kg), bar: p.kg, count: p.orders, href: "/producao" }))} /> : <p className="px-4 py-6 text-center text-[13px] text-stone-500">Nenhuma ordem concluída no mês.</p>}
        </OverviewCard>
        <OverviewCard title="Ritmo" sub="média por dia com torra · 30 dias" kpi={kg(perDay)} note={<>{activeDays} dia(s)<br />com torra</>}>
          <div className="px-4 pb-3 pt-1"><MiniBars values={data.days.map((d) => d.value)} labels={data.days.map((d, i) => ((data.days.length - 1 - i) % 7 === 0 && i > 1 ? ddmm(d.day) : ""))} titles={data.days.map((d) => ddmm(d.day))} highlight={data.days.length - 1} fmt={kg} trend /></div>
        </OverviewCard>
      </OverviewGrid>
    </div>
  );
}
