"use client";

import { useEffect, useState, type ReactNode } from "react";
import type { ExecutiveDashboard } from "@bbos/shared";
import { AnalyticsHero, Band, ExportButton, HeroTabs, KpiCards, Panel, PanelLink, PendingDataNote, PERIOD_OPTIONS, Skeleton, downloadCsv, periodNoun, periodTag, type PanelPeriod } from "@/components/analytics-ui";
import { ChannelList, CumulativeChart, RankList } from "@/components/analytics-charts";
import { SalesRegionExplorer } from "@/components/sales-region-explorer";
import type { SalesMetric } from "@/components/sales-geo-map";
import { AgingBar, CashWeeksChart, MixChart, MonthlyRevenueChart, ParetoChart, ResultChart, SmallLine, WeekdayBars, monthLabel, short, type ExecutiveTrends } from "@/components/executive-trends";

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
  const [trends, setTrends] = useState<ExecutiveTrends | null>(null);
  const [trendsError, setTrendsError] = useState(false);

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
    void fetch("/api/dashboard/executive/trends", { credentials: "include", cache: "no-store" })
      .then(async (response) => {
        if (!response.ok) throw new Error();
        setTrends((await response.json()) as ExecutiveTrends);
      })
      .catch(() => setTrendsError(true));
  }, []);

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
  // Mês corrente pelas notas fiscais, contra o mês anterior inteiro (não só os mesmos dias).
  const tMonths = trends?.months ?? [];
  const tNow = tMonths[tMonths.length - 1];
  const tPrev = tMonths.length > 1 ? tMonths[tMonths.length - 2] : undefined;
  const dayShare = trends ? (() => {
    const [y, m, d] = trends.today.split("-").map(Number);
    return (100 * (d ?? 1)) / new Date(y ?? 2000, m ?? 1, 0).getDate();
  })() : null;
  const ofPrev = tNow && tPrev && tPrev.revenue > 0 ? (100 * tNow.revenue) / tPrev.revenue : null;
  const topGroup = channels?.groups?.[0];
  const topShare = topGroup && channels?.revenue ? (100 * topGroup.revenue) / channels.revenue : 0;
  const cover = trends?.cash != null && numbers?.openPayables ? trends.cash / numbers.openPayables : null;
  const narrative: Array<ReactNode> = [];
  if (period === "month" && tNow && tPrev && ofPrev !== null && dayShare !== null) {
    narrative.push(<>Com <b>{pct.format(dayShare)}% do mês</b> passado, {monthLabel(tNow.month)} já faturou <b>{pct.format(ofPrev)}% de {monthLabel(tPrev.month)} inteiro</b> ({money.format(tNow.revenue)} de {money.format(tPrev.revenue)}, pelas notas fiscais).</>);
  }
  if (topGroup && topShare >= 50) narrative.push(<><b>{pct.format(topShare)}% da receita veio de {topGroup.name.replace(" · parceira B2B", "")}</b>: o mês depende de um só grupo.</>);
  if (trends && (trends.aging.overdue > 0 || trends.aging.today > 0)) {
    narrative.push(<>{trends.aging.overdue > 0 && <><b className="text-red-700">{money.format(trends.aging.overdue)} vencidos</b> ({trends.aging.overdueCount} título{trends.aging.overdueCount === 1 ? "" : "s"}). </>}{trends.aging.today > 0 && <b>Hoje vencem {money.format(trends.aging.today)}.</b>}</>);
  }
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

      {narrative.length > 0 && (
        <section aria-label="Leitura do mês" className="mt-4 rounded-[14px] border border-stone-200 border-l-4 border-l-[#0a6ed1] bg-white px-4 py-3">
          <p className="text-[11.5px] font-extrabold uppercase tracking-[.08em] text-[#0a6ed1]">Leitura do mês · gerada dos dados</p>
          <ul className="mt-1 list-disc space-y-0.5 pl-5 text-[13.5px] text-stone-800">{narrative.map((line, i) => <li key={i}>{line}</li>)}</ul>
        </section>
      )}

      <Band color="#1f6b4f" name="Resultado" question="Quanto vendemos e quanto entra?" when={periodTag[period]}>
        <KpiCards
          items={[
            period === "month" && tNow && tPrev && ofPrev !== null
              ? {
                  label: "Receita",
                  tag: "por NF",
                  value: money.format(tNow.revenue),
                  bar: { percent: ofPrev, marker: dayShare ?? undefined, tone: ofPrev >= (dayShare ?? 0) ? "ok" : "attention" },
                  note: <><b>{pct.format(ofPrev)}%</b> de {monthLabel(tPrev.month)} inteiro ({money.format(tPrev.revenue)}) · traço = hoje</>,
                  tone: ofPrev >= (dayShare ?? 0) ? "ok" : "attention",
                  href: "/vendas",
                }
              : {
                  label: "Receita",
                  value: revenue != null ? money.format(revenue) : "…",
                  spark: (channels?.cumulative ?? summary?.cumulative)?.map((point) => point.current),
                  // Base pequena (menos de 5% do atual) gera percentuais sem sentido: mostra o valor de antes.
                  note: growth != null && revenue != null && summary && summary.previousRevenue >= revenue * 0.05
                    ? <><b>{growth >= 0 ? "▲" : "▼"} {pct.format(Math.abs(growth))}%</b> contra o mesmo período antes</>
                    : summary && summary.previousRevenue > 0 ? <>antes: {money.format(summary.previousRevenue)} · base pequena, % não exibido</> : data ? "sem período anterior para comparar" : undefined,
                  tone: growth != null ? (growth >= 0 ? "ok" : "attention") : "neutral",
                  href: "/vendas",
                },
            { label: "Vendas", value: orders != null ? String(orders) : "…", note: ticket != null ? `ticket médio ${money.format(ticket)} · todos os canais` : undefined, href: "/pedidos" },
            {
              label: "A receber",
              value: numbers ? money.format(numbers.openReceivables) : "…",
              note: trends ? <AgingBar aging={trends.aging} /> : overdueNote,
              tone: numbers && numbers.overdueReceivables > 0 ? (overdueShare > 20 ? "critical" : "attention") : "ok",
              href: "/financeiro/receber",
            },
            { label: "A pagar", value: numbers ? money.format(numbers.openPayables) : "…", note: cover !== null ? <>em aberto · <b>caixa cobre {pct.format(cover)}×</b><br />caixa {money.format(trends!.cash!)} ÷ a pagar</> : "em aberto", tone: cover !== null && cover < 1 ? "critical" : "neutral", href: "/financeiro/pagar" },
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
            {topGroup && topShare >= 50 && <p className="mt-2 rounded-lg bg-[#fff4e5] px-2.5 py-1.5 text-[12.5px] text-stone-800">⚠ <b>Concentração alta:</b> {topGroup.name.replace(" · parceira B2B", "")} = {pct.format(topShare)}% da receita. Acima de 50% é risco.</p>}
          </Panel>
        </div>
      </Band>

      <Band color="#0a6ed1" name="Tendência" question="Estamos crescendo? Com quem? Vai sobrar caixa?" when={trends?.firstInvoiceDay ? `desde ${monthLabel(trends.firstInvoiceDay.slice(0, 7))}/${trends.firstInvoiceDay.slice(2, 4)}` : "histórico"}>
        {trendsError && <p role="alert" className="rounded-[14px] bg-red-50 px-3 py-2 text-sm text-red-700">Não foi possível carregar as tendências agora.</p>}
        <Panel title="Receita × despesas por mês" subtitle="competência · receita pelas notas fiscais de venda (desde a NF 000001) · sobra antes do custo do café · * mês em curso">
          {trends ? <ResultChart months={tMonths} /> : <Skeleton h={260} />}
          <p className="mt-1 text-[11.5px] text-stone-500">Aluguel no mês a que pertence (pago no mês seguinte); o que passar do valor fixo é juros. Compra de café verde é estoque: vira custo no fechamento. Mês sem despesa lançada aparece só com a receita.</p>
        </Panel>
        <div className="mt-3 grid gap-3 xl:grid-cols-2">
          <Panel title="Receita por mês" subtitle="notas fiscais · tracejado = mês anterior (meta) · verde/vermelho = diferença contra o mês anterior">
            {trends ? <MonthlyRevenueChart months={tMonths.filter((m) => m.revenue > 0 || m.partial)} /> : <Skeleton h={240} />}
          </Panel>
          <Panel title="Mix por grupo de venda" subtitle="cada coluna = 100% do mês · mostra a dependência de um grupo">
            {trends ? <MixChart mix={trends.mix} /> : <Skeleton h={240} />}
          </Panel>
          <Panel title="Clientes que fazem 80% da receita" subtitle="últimos 90 dias · curva ABC (Pareto) · % = acumulado" action={<PanelLink href="/clientes">Clientes</PanelLink>}>
            {trends ? <ParetoChart data={trends.pareto} /> : <Skeleton h={240} />}
          </Panel>
          <Panel title="Caixa nas próximas 4 semanas" subtitle="a receber que vence · a pagar e despesas fixas · saldo previsto no fim de cada semana" action={<PanelLink href="/financeiro/fluxo-caixa">Fluxo de caixa</PanelLink>}>
            {trends ? <CashWeeksChart weeks={trends.weeks} /> : <Skeleton h={240} />}
            {trends && trends.aging.overdue > 0 && <p className="text-[11.5px] text-stone-500">Não inclui o vencido a receber ({money.format(trends.aging.overdue)}).</p>}
          </Panel>
        </div>
        <div className="mt-3 grid gap-3 md:grid-cols-3">
          <Panel title="Notas por mês" subtitle="quantidade de vendas faturadas">
            {trends ? <SmallLine points={tMonths.filter((m) => m.invoices > 0).map((m) => ({ label: `${monthLabel(m.month)}${m.partial ? "*" : ""}`, value: m.invoices }))} format={(v) => String(v)} /> : <Skeleton h={130} />}
          </Panel>
          <Panel title="Ticket médio por mês" subtitle="receita ÷ notas">
            {trends ? <SmallLine points={tMonths.filter((m) => m.invoices > 0).map((m) => ({ label: `${monthLabel(m.month)}${m.partial ? "*" : ""}`, value: m.revenue / m.invoices }))} format={(v) => `R$ ${short(v)}`} /> : <Skeleton h={130} />}
          </Panel>
          <Panel title="Dia da semana que mais vende" subtitle="notas, últimos 90 dias · escuro = picos">
            {trends ? <WeekdayBars counts={trends.weekdays} /> : <Skeleton h={130} />}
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
