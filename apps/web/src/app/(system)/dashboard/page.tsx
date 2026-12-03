"use client";

import { useEffect, useState } from "react";
import type { ExecutiveDashboard } from "@bbos/shared";
import { AnalyticsHero, Band, ExportButton, HeroTabs, KpiCards, Panel, PanelLink, PendingDataNote, PERIOD_OPTIONS, Skeleton, downloadCsv, periodNoun, periodTag, type PanelPeriod } from "@/components/analytics-ui";
import { ChannelList, CumulativeChart, RankList } from "@/components/analytics-charts";
import { SalesRegionExplorer } from "@/components/sales-region-explorer";
import type { SalesMetric } from "@/components/sales-geo-map";

const money = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 0 });
const kilos = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 0 });
const pct = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 1 });

type HomeFigures = {
  productionActualKg: number;
  productionPlannedKg: number;
  overdueOrders: number;
  pendingLab: number;
  roastedStock?: { physicalKg: number };
};

/**
 * Executive panel (decide): real figures only. Indicators without a data source
 * become one line saying what is missing instead of an empty card.
 */
export default function ExecutiveDashboardPage() {
  const [period, setPeriod] = useState<PanelPeriod>("month");
  const [data, setData] = useState<ExecutiveDashboard | null>(null);
  const [home, setHome] = useState<HomeFigures | null>(null);
  const [error, setError] = useState("");
  const [metric, setMetric] = useState<SalesMetric>("revenue");

  useEffect(() => {
    const controller = new AbortController();
    setError("");
    setData(null);
    void fetch(`/api/dashboard/executive?period=${period}`, { credentials: "include", cache: "no-store", signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error();
        return (await response.json()) as ExecutiveDashboard;
      })
      .then((payload) => !controller.signal.aborted && setData(payload))
      .catch(() => !controller.signal.aborted && setError("Não foi possível carregar o painel agora."));
    return () => controller.abort();
  }, [period]);

  useEffect(() => {
    void fetch("/api/dashboard/home", { credentials: "include", cache: "no-store" })
      .then(async (response) => (response.ok ? ((await response.json()) as HomeFigures) : null))
      .then(setHome)
      .catch(() => setHome(null));
  }, []);

  const summary = data?.summary;
  const numbers = data?.numbers;
  const overdueShare = numbers && numbers.openReceivables > 0 ? (numbers.overdueReceivables / numbers.openReceivables) * 100 : 0;
  const roastShare = home && home.productionPlannedKg > 0 ? (home.productionActualKg / home.productionPlannedKg) * 100 : null;
  const coffeeStock = (numbers?.greenCoffeeKg ?? 0) + (home?.roastedStock?.physicalKg ?? 0);
  const hasMargin = Boolean(data?.salesMap?.hasMargin);

  const exportAll = () => {
    if (!summary || !numbers) return;
    downloadCsv(`painel-executivo-${period}.csv`, [
      ["Indicador", "Valor"],
      ["Receita (R$)", summary.revenue],
      ["Receita do período anterior (R$)", summary.previousRevenue],
      ["Pedidos", summary.orders],
      ["Ticket médio (R$)", summary.averageTicket],
      ["A receber (R$)", numbers.openReceivables],
      ["A receber vencido (R$)", numbers.overdueReceivables],
      ["A pagar (R$)", numbers.openPayables],
      ["Café verde (kg)", numbers.greenCoffeeKg],
      [],
      ["Cliente", "Receita (R$)", "Pedidos"],
      ...summary.topCustomers.map((customer) => [customer.name, customer.revenue, customer.orders]),
    ]);
  };

  const overdueNote = numbers
    ? numbers.overdueReceivables > 0 ? `${money.format(numbers.overdueReceivables)} vencidos · ${pct.format(overdueShare)}% do total` : "nada vencido"
    : undefined;
  const channels = data?.channels;
  const growth = channels ? channels.growthPercent : summary?.growthPercent;
  const revenue = channels?.revenue ?? summary?.revenue;
  const orders = channels?.orders ?? summary?.orders;
  const ticket = channels?.averageTicket ?? summary?.averageTicket;

  return (
    <div className="mx-auto w-full max-w-[1260px] pb-10 text-stone-900">
      <AnalyticsHero title="Painel executivo" question="Como está o negócio?" photo="/brand/story/parana-solo-basalto.webp" position="center 40%">
        <HeroTabs label="Período" options={PERIOD_OPTIONS} value={period} onChange={setPeriod} />
        <ExportButton onClick={exportAll} />
      </AnalyticsHero>

      {error && <p role="alert" className="mt-3 rounded-[14px] bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}

      <Band color="#1f6b4f" name="Resultado" question="Quanto vendemos e quanto entra?" when={periodTag[period]}>
        <KpiCards
          items={[
            {
              label: "Receita",
              value: revenue != null ? money.format(revenue) : "…",
              spark: (channels?.cumulative ?? summary?.cumulative)?.map((point) => point.current),
              note: growth != null ? <><b>{growth >= 0 ? "▲" : "▼"} {pct.format(Math.abs(growth))}%</b> contra o mesmo período antes</> : data ? "sem período anterior para comparar" : undefined,
              tone: growth != null ? (growth >= 0 ? "ok" : "attention") : "neutral",
              href: "/vendas",
            },
            { label: "Vendas", value: orders != null ? String(orders) : "…", note: ticket != null ? `ticket médio ${money.format(ticket)} · todos os canais` : undefined, href: "/pedidos" },
            {
              label: "A receber",
              value: numbers ? money.format(numbers.openReceivables) : "…",
              note: overdueNote,
              tone: numbers && numbers.overdueReceivables > 0 ? (overdueShare > 20 ? "critical" : "attention") : "ok",
              href: "/financeiro/receber",
            },
            { label: "A pagar", value: numbers ? money.format(numbers.openPayables) : "…", note: "em aberto", href: "/financeiro/pagar" },
          ]}
        />
        {!hasMargin && (
          <PendingDataNote href="/custos" cta="Fazer o fechamento">
            Lucro, margem e ROI aparecem aqui assim que o primeiro fechamento de custos for concluído.
          </PendingDataNote>
        )}
        <div className="mt-3 grid gap-3 xl:grid-cols-[1.55fr_1fr]">
          <Panel title="Receita acumulada" subtitle={`todos os canais · agora × mesmo período antes, ${periodNoun[period]}`}>
            {data ? <CumulativeChart points={channels?.cumulative ?? summary?.cumulative ?? []} unit={channels?.unit ?? "dia"} /> : <Skeleton h={230} />}
          </Panel>
          <Panel title="De onde vem o faturamento" subtitle={`por grupo de venda, ${periodNoun[period]}`} action={<PanelLink href="/vendas/visao-geral">Vendas</PanelLink>}>
            {channels ? <ChannelList groups={channels.groups} total={channels.revenue} empty={`Sem vendas ${periodNoun[period]}.`} /> : <Skeleton h={220} />}
          </Panel>
        </div>
      </Band>

      <Band color="#d9a91a" name="Operação" question="Onde a operação precisa de atenção?" when="agora">
        <KpiCards
          items={[
            {
              label: "Torra do mês",
              value: home ? `${kilos.format(home.productionActualKg)} kg` : "…",
              note: home && home.productionPlannedKg > 0 ? `${pct.format(roastShare ?? 0)}% de ${kilos.format(home.productionPlannedKg)} kg planejados` : "sem plano no mês",
              tone: roastShare != null && roastShare < 50 ? "attention" : "neutral",
              bar: roastShare != null ? { percent: roastShare, tone: roastShare < 80 ? "attention" : "ok" } : undefined,
              href: "/dashboard-industrial",
            },
            { label: "Estoque de café", value: numbers ? `${kilos.format(coffeeStock)} kg` : "…", note: numbers ? `${kilos.format(numbers.greenCoffeeKg)} kg verde · ${kilos.format(home?.roastedStock?.physicalKg ?? 0)} kg torrado` : undefined, href: "/estoque" },
            {
              label: "Pedidos atrasados",
              value: home ? String(home.overdueOrders) : "…",
              note: home ? (home.overdueOrders ? "com prazo de entrega vencido" : "nenhum atrasado") : undefined,
              tone: home?.overdueOrders ? "critical" : "ok",
              href: "/pedidos?filtro=atrasados",
            },
            {
              label: "Qualidade",
              value: home ? String(home.pendingLab) : "…",
              note: home ? (home.pendingLab ? "lotes aguardando análise" : "nenhum lote esperando") : undefined,
              tone: home?.pendingLab ? "attention" : "ok",
              href: "/laboratorio",
            },
          ]}
        />
      </Band>

      <Band color="#1f5f8b" name="Mercado" question="Onde e para quem vendemos?" when={periodTag[period]}>
        {summary ? <SalesRegionExplorer summary={summary} metric={metric} onMetric={setMetric} period={period} /> : <Skeleton h={420} />}
        <Panel className="mt-3" title="Quem mais comprou" subtitle={periodNoun[period]} action={<PanelLink href="/clientes">Clientes</PanelLink>}>
          {summary ? <RankList columns rows={summary.topCustomers} total={summary.revenue} empty={`Sem vendas ${periodNoun[period]}.`} /> : <Skeleton h={140} />}
        </Panel>
      </Band>
    </div>
  );
}
