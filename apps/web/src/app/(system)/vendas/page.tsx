"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import type { SalesSummaryData } from "@bbos/shared";
import { ExportButton, KpiStrip, Panel, PERIOD_OPTIONS, Segmented, downloadCsv, periodNoun, type PanelPeriod } from "@/components/analytics-ui";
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
    <div className="mx-auto w-full max-w-[1500px] space-y-4 pb-6">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-[.12em] text-[var(--bbos-coffee-green)]">Análises</p>
          <h1 className="text-2xl font-semibold tracking-tight">Vendas</h1>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Segmented label="Período" options={PERIOD_OPTIONS} value={period} onChange={setPeriod} />
          <ExportButton onClick={exportRows} />
        </div>
      </header>

      {error && <p role="alert" className="rounded-xl bg-[#fdecea] px-3 py-2 text-sm text-[var(--bbos-danger)]">{error}</p>}

      <KpiStrip
        items={[
          { label: "Receita", value: summary ? money.format(summary.revenue) : "…", spark: summary?.cumulative.map((point) => point.current) },
          {
            label: "Comparado ao período anterior",
            value: growth == null ? "—" : `${pct.format(growth)}%`,
            note: summary ? (growth == null ? "sem vendas no período anterior" : `antes: ${money.format(summary.previousRevenue)}`) : undefined,
            tone: growth == null ? "neutral" : growth >= 0 ? "ok" : "attention",
          },
          { label: "Pedidos", value: summary ? String(summary.orders) : "…", href: "/pedidos" },
          { label: "Ticket médio", value: summary ? money.format(summary.averageTicket) : "…" },
          { label: "Volume", value: summary ? `${kilos.format(summary.volumeKg)} kg` : "…" },
          { label: "Cidades atendidas", value: summary ? String(summary.byCity.length) : "…", note: summary ? `${summary.byState.length} estado(s)` : undefined },
        ]}
      />

      {summary ? (
        <SalesRegionExplorer summary={summary} metric={metric} onMetric={setMetric} period={period} />
      ) : (
        <div className="h-[420px] animate-pulse rounded-xl bg-[var(--bbos-surface-subtle)]" aria-hidden />
      )}

      <div className="grid gap-4 xl:grid-cols-2">
        <div>
          <Panel title="Quem mais comprou" action={<Link href="/clientes" className="text-xs font-semibold text-[var(--bbos-coffee-green)]">Clientes →</Link>}>
            {summary?.topCustomers.length ? (
              <ul className="space-y-2 text-sm">
                {summary.topCustomers.map((customer) => (
                  <li key={customer.id} className="flex items-center justify-between gap-3">
                    <span className="min-w-0 truncate">{customer.name}</span>
                    <span className="shrink-0 text-xs tabular-nums text-[var(--bbos-text-secondary)]">
                      {customer.orders} ped. · <b className="text-[var(--bbos-text-primary)]">{money.format(customer.revenue)}</b>
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-[var(--bbos-text-secondary)]">{summary ? `Sem vendas ${periodNoun[period]}.` : "Carregando…"}</p>
            )}
          </Panel>
        </div>
      </div>
    </div>
  );
}
