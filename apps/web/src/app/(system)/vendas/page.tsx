"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import type { SalesSummaryData } from "@bbos/shared";
import { AnalyticsHero, Band, ExportButton, HeroTabs, KpiCards, Panel, PanelLink, PERIOD_OPTIONS, Skeleton, downloadCsv, periodNoun, periodTag, type PanelPeriod } from "@/components/analytics-ui";
import { RankList } from "@/components/analytics-charts";
import { SalesRegionExplorer } from "@/components/sales-region-explorer";
import type { SalesMetric } from "@/components/sales-geo-map";

const money = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 0 });
const kilos = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 1 });
const pct = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 1, signDisplay: "always" });


/** Sales performance with the interactive map (real IBGE outlines). */
export default function VendasPage() {
  const [period, setPeriod] = useState<PanelPeriod>("year");
  const [metric, setMetric] = useState<SalesMetric>("revenue");
  const [summary, setSummary] = useState<SalesSummaryData | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    setError("");
    setSummary(null);
    void fetch(`/api/dashboard/sales-geography?period=${period}`, { credentials: "include", cache: "no-store", signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error();
        return (await response.json()) as SalesSummaryData;
      })
      .then((data) => !controller.signal.aborted && setSummary(data))
      .catch(() => !controller.signal.aborted && setError("Não foi possível carregar as vendas agora."));
    return () => controller.abort();
  }, [period]);

  const exportRows = () => {
    if (!summary) return;
    downloadCsv(`vendas-por-cidade-${period}.csv`, [
      ["Estado", "Cidade", "Valor (R$)", "Pedidos", "Clientes", "Volume (kg)"],
      ...summary.byCity.map((city) => [city.state, city.city, city.revenue, city.orders, city.customers, city.volumeKg]),
      ...(summary.unlocated.orders ? [["—", "Sem cidade no cadastro", summary.unlocated.revenue, summary.unlocated.orders, "", ""]] : []),
    ]);
  };

  const growth = summary?.growthPercent;

  return (
    <div className="mx-auto w-full max-w-[1260px] pb-10 text-stone-900">
      <AnalyticsHero title="Desempenho de vendas" question="Onde e para quem vendemos?" photo="/brand/story/bispo-parana-mundo.jpeg" position="center 45%">
        <HeroTabs label="Período" options={PERIOD_OPTIONS} value={period} onChange={setPeriod} />
        <ExportButton onClick={exportRows} />
        <Link href="/vendas/relatorio" className="inline-flex min-h-10 items-center gap-1.5 whitespace-nowrap rounded-[12px] bg-white px-4 text-[14px] font-semibold text-[#1d2d3e] shadow-sm hover:bg-white/90">Por vendedor e metas →</Link>
      </AnalyticsHero>

      {error && <p role="alert" className="mt-3 rounded-[14px] bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}

      <Band color="#1f6b4f" name="Resultado" question="Quanto vendemos?" when={periodTag[period]}>
        <KpiCards
          items={[
            {
              label: "Receita",
              value: summary ? money.format(summary.revenue) : "…",
              spark: summary?.cumulative.map((point) => point.current),
              note: summary ? (growth == null ? "sem vendas no período anterior" : <><b>{growth >= 0 ? "▲" : "▼"} {pct.format(Math.abs(growth)).replace("+", "")}%</b> contra antes ({money.format(summary.previousRevenue)})</>) : undefined,
              tone: growth == null ? "neutral" : growth >= 0 ? "ok" : "attention",
            },
            { label: "Pedidos", value: summary ? String(summary.orders) : "…", note: summary ? `ticket médio ${money.format(summary.averageTicket)}` : undefined, href: "/pedidos" },
            { label: "Volume", value: summary ? `${kilos.format(summary.volumeKg)} kg` : "…", note: summary && summary.orders ? `${kilos.format(summary.volumeKg / summary.orders)} kg por pedido` : undefined },
            { label: "Cidades atendidas", value: summary ? String(summary.byCity.length) : "…", note: summary ? `em ${summary.byState.length} ${summary.byState.length === 1 ? "estado" : "estados"}` : undefined },
          ]}
        />
      </Band>

      <Band color="#1f5f8b" name="Mercado" question="Onde vendemos?" when={periodTag[period]}>
        {summary ? (
          <SalesRegionExplorer summary={summary} metric={metric} onMetric={setMetric} period={period} />
        ) : (
          <Skeleton h={420} />
        )}
        <Panel className="mt-3" title="Quem mais comprou" subtitle={periodNoun[period]} action={<PanelLink href="/clientes">Clientes</PanelLink>}>
          {summary ? <RankList columns rows={summary.topCustomers} total={summary.revenue} empty={`Sem vendas ${periodNoun[period]}.`} /> : <Skeleton h={140} />}
        </Panel>
      </Band>
    </div>
  );
}
