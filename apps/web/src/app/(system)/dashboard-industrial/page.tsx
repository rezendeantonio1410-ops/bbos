"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import type { IndustrialDashboard } from "@bbos/shared";
import { Coffee, Flame } from "lucide-react";
import { AnalyticsHero, Band, ExportButton, HeroTabs, KpiCards, Panel, PanelLink, PendingDataNote, PERIOD_OPTIONS, Skeleton, downloadCsv, periodTag, type PanelPeriod } from "@/components/analytics-ui";

const money = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 0 });
const kilos = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 0 });
const pct = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 1 });

/** Typical roast loss band used to flag a batch (shown on the chart). */
const LOSS_BAND = { min: 12, max: 20 };

/** Industrial panel (roast): plan × actual, losses and today's queue. Real data only. */
export default function IndustrialDashboardPage() {
  const [period, setPeriod] = useState<PanelPeriod>("month");
  const [data, setData] = useState<IndustrialDashboard | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    setError("");
    setData(null);
    void fetch(`/api/dashboard/industrial?period=${period}`, { credentials: "include", cache: "no-store", signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error();
        return (await response.json()) as IndustrialDashboard;
      })
      .then((payload) => !controller.signal.aborted && setData(payload))
      .catch(() => !controller.signal.aborted && setError("Não foi possível carregar o painel industrial agora."));
    return () => controller.abort();
  }, [period]);

  const numbers = data?.numbers;
  const planned = numbers?.plannedKg ?? data?.goals?.[0]?.targetKg ?? 0;
  const actual = numbers?.actualKg ?? data?.goals?.[0]?.actualKg ?? 0;
  const attainment = planned > 0 ? (actual / planned) * 100 : null;
  const sacks = (data?.inventory.greenAvailableKg ?? 0) / 60;
  const queue = (data?.history ?? []).filter((item) => item.status !== "completed").slice(0, 6);

  const exportAll = () => {
    if (!data) return;
    downloadCsv(`painel-industrial-${period}.csv`, [
      ["Indicador", "Valor"],
      ["Planejado (kg)", planned],
      ["Realizado (kg)", actual],
      ["Rendimento (%)", numbers?.yieldPercent ?? ""],
      ["Perda de torra (%)", numbers?.lossPercent ?? ""],
      ["Café verde disponível (kg)", data.inventory.greenAvailableKg],
      [],
      ["Ordem", "Produto", "Planejado (kg)", "Produzido (kg)", "Situação"],
      ...data.history.map((item) => [item.code, item.blend, item.plannedKg, item.producedKg, item.status]),
    ]);
  };

  const lossTone = numbers?.lossPercent != null && (numbers.lossPercent > LOSS_BAND.max || numbers.lossPercent < LOSS_BAND.min) ? "attention" : "ok";
  const capacity = data?.capacity;

  return (
    <div className="mx-auto w-full max-w-[1260px] pb-10 text-stone-900">
      <AnalyticsHero title="Painel industrial" question="Como está a produção?" photo="/brand/story/torrador-linhas-sem-barba.webp" position="center 35%">
        <HeroTabs label="Período" options={PERIOD_OPTIONS} value={period} onChange={setPeriod} />
        <ExportButton onClick={exportAll} />
      </AnalyticsHero>

      {error && <p role="alert" className="mt-3 rounded-[14px] bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}

      <Band color="#1f6b4f" name="Produção" question="Quanto torramos e com que perda?" when={periodTag[period]}>
        <KpiCards
          items={[
            {
              label: "Café torrado",
              value: data ? `${kilos.format(actual)} kg` : "…",
              note: attainment == null ? "sem plano no período" : `${pct.format(attainment)}% de ${kilos.format(planned)} kg planejados`,
              tone: attainment != null && attainment < 50 ? "attention" : "neutral",
              bar: attainment != null ? { percent: attainment, tone: attainment < 80 ? "attention" : "ok" } : undefined,
              href: "/producao",
            },
            { label: "Rendimento", value: numbers?.yieldPercent != null ? `${pct.format(numbers.yieldPercent)}%` : "—", note: "café torrado ÷ café verde" },
            {
              label: "Perda de torra",
              value: numbers?.lossPercent != null ? `${pct.format(numbers.lossPercent)}%` : "—",
              note: numbers?.lossPercent == null ? "sem lotes concluídos" : lossTone === "ok" ? `dentro da faixa de ${LOSS_BAND.min}–${LOSS_BAND.max}%` : `fora da faixa de ${LOSS_BAND.min}–${LOSS_BAND.max}%`,
              tone: numbers?.lossPercent == null ? "neutral" : lossTone,
            },
            { label: "Ordens abertas", value: data ? String(data.orders.open) : "…", note: data ? `${data.orders.inProgress} em andamento` : undefined, href: "/producao" },
          ]}
        />
        <PendingDataNote href="/custos" cta="Fazer o fechamento">
          O custo por kg aparece aqui assim que o primeiro fechamento de custos for concluído.
        </PendingDataNote>
        <div className="mt-3 grid gap-3 xl:grid-cols-[1.55fr_1fr]">
          <Panel title="Plano × realizado" subtitle="kg torrados por semana">
            {data ? <WeeklyBars weeks={data.weekly ?? []} /> : <Skeleton h={230} />}
          </Panel>
          <Panel title="Fila de torra" subtitle={queue.length ? `${queue.length} ${queue.length === 1 ? "ordem" : "ordens"} na fila` : undefined} action={<PanelLink href="/producao">Abrir ordens</PanelLink>}>
            {!data ? <Skeleton h={200} /> : queue.length === 0 ? (
              <p className="py-8 text-center text-sm text-stone-500">Nenhuma ordem aberta.</p>
            ) : (
              <ul className="divide-y divide-stone-100">
                {queue.map((item) => {
                  const running = item.status === "in-progress";
                  return (
                    <li key={item.id} className="flex items-center gap-3 py-2.5">
                      <span aria-hidden className={`grid size-10 shrink-0 place-items-center rounded-[12px] ${running ? "bg-amber-50 text-amber-700" : "bg-stone-100 text-stone-600"}`}>
                        {running ? <Flame size={18} /> : <Coffee size={18} />}
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-[14px] font-bold">{item.blend}</p>
                        <p className="text-[12.5px] text-stone-500">{running ? "torrando agora · " : ""}{item.code} · {kilos.format(item.plannedKg)} kg</p>
                      </div>
                      <Link href="/producao" className={`rounded-[10px] px-3 py-1.5 text-[12.5px] font-extrabold ${running ? "bg-stone-900 text-white" : "border border-stone-200 hover:bg-stone-50"}`}>
                        {running ? "Concluir" : "Iniciar"}
                      </Link>
                    </li>
                  );
                })}
              </ul>
            )}
          </Panel>
        </div>
        <Panel className="mt-3" title="Perda de torra por lote" subtitle={`cada ponto é um lote · a faixa verde é o normal (${LOSS_BAND.min}–${LOSS_BAND.max}%)`}>
          {data ? <LossDots batches={data.batchLosses ?? []} /> : <Skeleton h={170} />}
        </Panel>
      </Band>

      <Band color="#9a5b06" name="Matéria-prima e capacidade" question="Temos café e espaço para torrar?" when="agora">
        <KpiCards
          items={[
            { label: "Café verde", value: data ? `${kilos.format(data.inventory.greenAvailableKg)} kg` : "…", note: sacks >= 1 ? `≈ ${pct.format(sacks)} sacas de 60 kg` : "menos de 1 saca", tone: data && sacks < 1 ? "attention" : "neutral", href: "/estoque" },
            { label: "Valor do café verde", value: data ? money.format(data.inventory.greenStockValue) : "…", note: "lotes disponíveis", href: "/estoque" },
            {
              label: "Capacidade usada",
              value: capacity ? `${pct.format(capacity.utilization)}%` : "…",
              note: capacity ? `${kilos.format(capacity.usedKg)} kg de ${kilos.format(capacity.totalKg)} kg` : undefined,
              bar: capacity ? { percent: capacity.utilization, tone: capacity.utilization > 85 ? "attention" : "ok" } : undefined,
            },
            { label: "Livre para pedidos", value: capacity ? `${kilos.format(Math.max(0, capacity.totalKg - capacity.usedKg))} kg` : "…", note: "de capacidade de torra" },
          ]}
        />
      </Band>
    </div>
  );
}

function WeeklyBars({ weeks }: { weeks: Array<{ label: string; plannedKg: number; actualKg: number }> }) {
  if (!weeks.length) return <p className="py-10 text-center text-sm text-stone-500">Nenhuma ordem de torra no período.</p>;
  const width = 640;
  const height = 230;
  const base = 196;
  const top = 18;
  const left = 40;
  const raw = Math.max(1, ...weeks.map((week) => Math.max(week.plannedKg, week.actualKg)));
  const p = 10 ** Math.floor(Math.log10(raw));
  const max = Math.ceil(raw / p) * p;
  const slot = (width - left - 10) / weeks.length;
  const barW = Math.min(34, slot / 3);
  const y = (value: number) => base - (value / max) * (base - top);
  return (
    <figure>
      <svg viewBox={`0 0 ${width} ${height}`} role="img" aria-label="Plano e realizado por semana" className="h-auto w-full">
        {[0, max / 2, max].map((t) => (
          <g key={t}>
            <line x1={left} x2={width - 10} y1={y(t)} y2={y(t)} stroke={t === 0 ? "#d6d3d1" : "#f0efed"} />
            <text x={left - 8} y={y(t) + 4} fontSize={11} fill="#78716c" textAnchor="end">{kilos.format(t)}</text>
          </g>
        ))}
        {weeks.map((week, index) => {
          const x = left + index * slot + slot / 2;
          const behind = week.plannedKg > 0 && week.actualKg < week.plannedKg * 0.8;
          return (
            <g key={week.label}>
              <rect x={x - barW - 2} y={y(week.plannedKg)} width={barW} height={base - y(week.plannedKg)} rx={4} fill="#e7e5e4"><title>{`Planejado: ${kilos.format(week.plannedKg)} kg`}</title></rect>
              <rect x={x + 2} y={y(week.actualKg)} width={barW} height={Math.max(0, base - y(week.actualKg))} rx={4} fill={behind ? "#d9a91a" : "#1f6b4f"}><title>{`Torrado: ${kilos.format(week.actualKg)} kg`}</title></rect>
              {week.actualKg > 0 && <text x={x + 2 + barW / 2} y={y(week.actualKg) - 5} fontSize={11} fontWeight={700} fill="#1c1917" textAnchor="middle">{kilos.format(week.actualKg)}</text>}
              <text x={x} y={height - 12} textAnchor="middle" fontSize={11} fill="#78716c">sem. {week.label}</text>
            </g>
          );
        })}
      </svg>
      <figcaption className="mt-1 flex flex-wrap gap-4 text-[12.5px] text-stone-500">
        <span><i className="mr-1.5 inline-block size-2.5 rounded-sm bg-[#e7e5e4] align-middle" />planejado</span>
        <span><i className="mr-1.5 inline-block size-2.5 rounded-sm bg-[#1f6b4f] align-middle" />torrado</span>
        <span><i className="mr-1.5 inline-block size-2.5 rounded-sm bg-[#d9a91a] align-middle" />abaixo de 80% do plano</span>
      </figcaption>
    </figure>
  );
}

function LossDots({ batches }: { batches: Array<{ id: string; code: string; completedAt: string; lossPercent: number }> }) {
  if (!batches.length) return <p className="py-8 text-center text-sm text-stone-500">Nenhum lote concluído no período.</p>;
  const width = 1000;
  const height = 170;
  const top = 22;
  const base = 140;
  const left = 44;
  const max = Math.max(LOSS_BAND.max + 5, ...batches.map((batch) => batch.lossPercent + 2));
  const y = (value: number) => base - (value / max) * (base - top);
  const x = (index: number) => left + 20 + (batches.length === 1 ? (width - left - 40) / 2 : (index / (batches.length - 1)) * (width - left - 40));
  return (
    <svg viewBox={`0 0 ${width} ${height}`} role="img" aria-label="Perda de torra de cada lote" className="h-auto w-full">
      <rect x={left} y={y(LOSS_BAND.max)} width={width - left} height={y(LOSS_BAND.min) - y(LOSS_BAND.max)} fill="#e5f2eb" />
      {[0, LOSS_BAND.min, LOSS_BAND.max].map((t) => (
        <text key={t} x={left - 8} y={y(t) + 4} fontSize={12} fill="#78716c" textAnchor="end">{t}%</text>
      ))}
      <line x1={left} x2={width} y1={base} y2={base} stroke="#d6d3d1" />
      {batches.map((batch, index) => {
        const out = batch.lossPercent < LOSS_BAND.min || batch.lossPercent > LOSS_BAND.max;
        return (
          <g key={batch.id}>
            <circle cx={x(index)} cy={y(batch.lossPercent)} r={out ? 8 : 6.5} fill={out ? "#d9a91a" : "#1f6b4f"} stroke="#fff" strokeWidth={2}>
              <title>{`${batch.code}: ${pct.format(batch.lossPercent)}% em ${new Date(batch.completedAt).toLocaleDateString("pt-BR")}`}</title>
            </circle>
            <text x={x(index)} y={y(batch.lossPercent) - 12} fontSize={12} fontWeight={700} fill={out ? "#a16207" : "#1c1917"} textAnchor="middle">{pct.format(batch.lossPercent)}%</text>
            {batches.length <= 16 && <text x={x(index)} y={base + 18} fontSize={11} fill="#78716c" textAnchor="middle">{new Date(batch.completedAt).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" })}</text>}
          </g>
        );
      })}
    </svg>
  );
}
