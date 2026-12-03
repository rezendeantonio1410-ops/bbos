"use client";

import dynamic from "next/dynamic";
import { Band, KpiCards, Panel, card } from "@/components/analytics-ui";
import { controlChart, fieldPlan, fieldSwot, fieldWaste, pareto, totals, type FieldAnalytics } from "@/lib/field-analytics";

const FieldMap = dynamic(() => import("@/components/field-map").then((m) => m.FieldMap), { ssr: false, loading: () => <div className="h-[460px] animate-pulse rounded-[14px] bg-stone-100" /> });

const brl = (v: number) => `R$ ${Math.round(v).toLocaleString("pt-BR")}`;
const hm = (min: number) => `${Math.floor(min / 60)}h${String(Math.round(min % 60)).padStart(2, "0")}`;
const n1 = (v: number) => v.toLocaleString("pt-BR", { maximumFractionDigits: 1 });
const spanTag = (n: number) => (n === 1 ? "hoje" : `${n} dias`);
const ddmm = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}`;

/** Painel de análise do campo: mapa, território, eficiência e ferramentas de melhoria. */
export function FieldAnalyticsPanel({ data }: { data: FieldAnalytics }) {
  const t = totals(data.days);
  const seller = data.seller?.name ?? "vendedor";
  const swot = fieldSwot(data.days, data.cities, data.stops);
  const waste = fieldWaste(data.days, data.stops);
  const plan = fieldPlan(data.days, data.cities, data.stops, seller);
  return (
    <>
      <Band color="#1f6b4f" name="Território" question="Onde estamos atuando e vendendo?" when={spanTag(data.span)}>
        <div className="grid gap-3 xl:grid-cols-[1.6fr_1fr]">
          <Panel title="Mapa do campo" subtitle="trajeto do GPS, paradas, clientes e prospects">
            <FieldMap tracks={data.tracks} stops={data.stops} places={data.places} />
          </Panel>
          <Panel title="Cobertura por cidade" subtitle="quantos foram visitados no período">
            <Coverage cities={data.cities} />
          </Panel>
        </div>
      </Band>

      <Band color="#d9a91a" name="Eficiência" question="Quanto o campo rendeu?" when={spanTag(data.span)}>
        <KpiCards
          items={[
            { label: "Venda por km", value: t.revenuePerKm === null ? "—" : brl(t.revenuePerKm), note: `${n1(t.km)} km rodados · ${brl(t.revenue)} vendidos` },
            { label: "Venda por hora", value: t.revenuePerHour === null ? "—" : brl(t.revenuePerHour), note: `${hm(t.totalMinutes)} em campo em ${t.days} ${t.days === 1 ? "dia" : "dias"}` },
            { label: "Visitas por dia", value: n1(t.visitsPerDay), note: t.kmPerVisit === null ? "sem visitas" : `${n1(t.kmPerVisit)} km por visita` },
            { label: "Conversão", value: t.conversion === null ? "—" : `${Math.round(t.conversion)}%`, note: `${t.withOrder} de ${t.visits} visitas com pedido`, tone: t.conversion !== null && t.conversion < 20 ? "attention" : "neutral", bar: t.conversion !== null ? { percent: t.conversion, tone: t.conversion < 20 ? "attention" : "ok" } : undefined },
          ]}
        />
        <div className="mt-3 grid gap-3 xl:grid-cols-[1.4fr_1fr]">
          <Panel title="Para onde vai o tempo" subtitle="estudo de tempos de cada dia (Taylor e Gilbreth)">
            <TimeBars days={data.days} />
          </Panel>
          <Panel title="Funil da visita" subtitle="da parada ao pedido">
            <Funnel steps={[["Paradas do GPS", t.stops], ["Em cliente ou prospect", t.visits], ["Com pedido", t.withOrder]]} />
          </Panel>
        </div>
        <div className="mt-3 grid gap-3 xl:grid-cols-2">
          <Panel title="Controle diário · venda por km" subtitle="média e limites de ±2 desvios (gráfico de Shewhart)">
            <ControlChart days={data.days} />
          </Panel>
          <Panel title="Pareto · vendas do campo por cidade" subtitle="poucas cidades fazem a maior parte (80/20)">
            <ParetoChart items={data.cities.map((c) => ({ name: c.city, value: c.revenue }))} />
          </Panel>
        </div>
      </Band>

      <Band color="#c2410c" name="Melhoria" question="O que fazer para render mais?" when="sugestões">
        <div className="grid gap-3 xl:grid-cols-[1.2fr_1fr]">
          <Panel title="SWOT do campo" subtitle="montada com os números do período · cada frase mostra a prova">
            <Swot swot={swot} />
          </Panel>
          <Panel title="Desperdícios do campo" subtitle="os desperdícios do Lean (Toyota) medidos no período">
            <ul className="space-y-2.5">
              {waste.map((w) => (
                <li key={w.key} className="rounded-[14px] border border-stone-200 p-3">
                  <div className="flex items-baseline justify-between gap-2">
                    <b className="text-[14px]">{w.name} <span className="text-[11.5px] font-normal text-stone-400">{w.japanese}</span></b>
                    <b className="text-[15px] tabular-nums">{w.unit === "min" ? hm(w.value) : `${w.value} ${w.unit}`}</b>
                  </div>
                  {w.share !== null && <span className="mt-1.5 block h-1.5 rounded-full bg-stone-100"><i className="block h-full rounded-full bg-[#c2410c]" style={{ width: `${Math.min(100, w.share)}%` }} /></span>}
                  <p className="mt-1 text-[12.5px] text-stone-500">{w.share !== null ? `${Math.round(w.share)}% do tempo · ` : ""}{w.hint}</p>
                </li>
              ))}
            </ul>
          </Panel>
        </div>
        <Panel className="mt-3" title="Plano de ação 5W2H" subtitle="o quê, por quê, onde, quando, quem, como e quanto custa">
          {plan.length ? (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[860px] text-[13px]">
                <thead className="border-b border-stone-200 text-left text-[11px] font-extrabold uppercase tracking-[.06em] text-stone-500">
                  <tr><th className="py-2 pr-3">O quê</th><th className="pr-3">Por quê</th><th className="pr-3">Onde</th><th className="pr-3">Quando</th><th className="pr-3">Quem</th><th className="pr-3">Como</th><th>Quanto</th></tr>
                </thead>
                <tbody className="divide-y divide-stone-100 align-top">
                  {plan.map((p) => (
                    <tr key={p.what}><td className="py-2.5 pr-3 font-bold">{p.what}</td><td className="pr-3 py-2.5 text-stone-600">{p.why}</td><td className="pr-3 py-2.5">{p.where}</td><td className="pr-3 py-2.5">{p.when}</td><td className="pr-3 py-2.5">{p.who}</td><td className="pr-3 py-2.5 text-stone-600">{p.how}</td><td className="py-2.5 text-stone-600">{p.howMuch}</td></tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : <p className="py-6 text-center text-sm text-stone-500">Nada a corrigir no período. Continue assim.</p>}
        </Panel>
      </Band>
    </>
  );
}

function Coverage({ cities }: { cities: FieldAnalytics["cities"] }) {
  if (!cities.length) return <p className="py-8 text-center text-sm text-stone-500">Sem clientes ou prospects com cidade.</p>;
  const rows = [...cities].sort((a, b) => b.customers + b.prospects - (a.customers + a.prospects)).slice(0, 10);
  return (
    <div>
      <div className="grid grid-cols-[minmax(0,1fr)_86px_86px_76px] gap-2 border-b border-stone-200 pb-1 text-[11px] font-extrabold uppercase tracking-[.06em] text-stone-500"><span>cidade</span><span className="text-right">clientes</span><span className="text-right">prospects</span><span className="text-right">vendido</span></div>
      {rows.map((c) => (
        <div key={c.city} className="grid grid-cols-[minmax(0,1fr)_86px_86px_76px] items-center gap-2 border-b border-stone-100 py-2 text-[13px]">
          <span className="truncate font-semibold">{c.city}</span>
          <Cover done={c.customersVisited} total={c.customers} color="#1f6b4f" />
          <Cover done={c.prospectsVisited} total={c.prospects} color="#d9a91a" />
          <b className="text-right tabular-nums">{c.revenue ? brl(c.revenue) : "—"}</b>
        </div>
      ))}
      <p className="mt-2 text-[12px] text-stone-500">Número = visitados / total. A barra mostra a cobertura.</p>
    </div>
  );
}
function Cover({ done, total, color }: { done: number; total: number; color: string }) {
  return (
    <span className="text-right">
      <span className="text-[12.5px] tabular-nums">{done}/{total}</span>
      <span className="mt-0.5 block h-1.5 rounded-full bg-stone-100"><i className="ml-auto block h-full rounded-full" style={{ width: `${total ? (done / total) * 100 : 0}%`, background: color }} /></span>
    </span>
  );
}

const TIME = [
  ["customerMinutes", "com cliente", "#1f6b4f"],
  ["drivingMinutes", "dirigindo", "#1f5f8b"],
  ["stoppedMinutes", "parado fora", "#c2410c"],
  ["pauseMinutes", "pausa", "#d6d3d1"],
] as const;
function TimeBars({ days }: { days: FieldAnalytics["days"] }) {
  if (!days.length) return <p className="py-8 text-center text-sm text-stone-500">Nenhum dia no período.</p>;
  return (
    <div>
      <ul className="space-y-2">
        {days.map((d) => (
          <li key={d.date} className="grid grid-cols-[46px_1fr_52px] items-center gap-2 text-[12.5px]">
            <span className="text-stone-500">{ddmm(d.date)}</span>
            <span className="flex h-5 overflow-hidden rounded-[6px] bg-stone-100">
              {TIME.map(([key, label, color]) => (d[key] > 0 ? <i key={key} title={`${label}: ${hm(d[key])}`} style={{ width: `${(d[key] / Math.max(1, d.totalMinutes)) * 100}%`, background: color }} className="block h-full border-r border-white last:border-r-0" /> : null))}
            </span>
            <span className="text-right tabular-nums text-stone-600">{hm(d.totalMinutes)}</span>
          </li>
        ))}
      </ul>
      <p className="mt-2.5 flex flex-wrap gap-x-4 gap-y-1 text-[12px] text-stone-500">
        {TIME.map(([, label, color]) => <span key={label}><i className="mr-1 inline-block size-2.5 rounded-sm align-middle" style={{ background: color }} />{label}</span>)}
      </p>
    </div>
  );
}

function Funnel({ steps }: { steps: Array<[string, number]> }) {
  const top = steps[0]?.[1] || 1;
  return (
    <ol className="space-y-2.5">
      {steps.map(([label, value], i) => {
        const prev = i ? steps[i - 1]![1] : null;
        return (
          <li key={label}>
            <div className="flex items-baseline justify-between text-[13.5px]"><b>{label}</b><span className="tabular-nums"><b>{value}</b>{prev ? <span className="ml-1.5 text-[12px] text-stone-500">{Math.round((value / prev) * 100)}% da etapa anterior</span> : null}</span></div>
            <span className="mt-1 block h-6 rounded-[8px] bg-stone-100"><i className="block h-full rounded-[8px]" style={{ width: `${Math.max(2, (value / top) * 100)}%`, background: ["#1f5f8b", "#5fa57f", "#1f6b4f"][i] }} /></span>
          </li>
        );
      })}
    </ol>
  );
}

function ControlChart({ days }: { days: FieldAnalytics["days"] }) {
  const values = days.map((d) => (d.km ? d.revenue / d.km : 0));
  if (values.length < 2) return <p className="py-8 text-center text-sm text-stone-500">Precisa de pelo menos 2 dias para comparar.</p>;
  if (values.every((v) => v === 0)) return <p className="py-8 text-center text-sm text-stone-500">Nenhum pedido de cliente visitado no período. O gráfico aparece quando as visitas virarem pedido.</p>;
  const c = controlChart(values);
  const width = 560, height = 210, left = 44, base = 176, top = 14;
  const max = Math.max(1, c.upper, ...values) * 1.1;
  const x = (i: number) => left + 14 + (i / (values.length - 1)) * (width - left - 28);
  const y = (v: number) => base - (v / max) * (base - top);
  return (
    <figure>
      <svg viewBox={`0 0 ${width} ${height}`} role="img" aria-label={`Venda por km de cada dia; média R$ ${c.mean}`} className="h-auto w-full">
        <rect x={left} y={y(c.upper)} width={width - left} height={Math.max(0, y(c.lower) - y(c.upper))} fill="#e5f2eb" />
        <line x1={left} x2={width} y1={y(c.mean)} y2={y(c.mean)} stroke="#1f6b4f" strokeDasharray="5 4" />
        <line x1={left} x2={width} y1={base} y2={base} stroke="#d6d3d1" />
        {[["média", c.mean], ["+2σ", c.upper]].map(([l, v]) => <text key={String(l)} x={left - 6} y={y(Number(v)) + 4} fontSize={11} fill="#78716c" textAnchor="end">{Math.round(Number(v))}</text>)}
        <polyline points={values.map((v, i) => `${x(i)},${y(v)}`).join(" ")} fill="none" stroke="#1c1917" strokeWidth={1.8} />
        {values.map((v, i) => (
          <g key={i}>
            <circle cx={x(i)} cy={y(v)} r={c.out.includes(i) ? 6.5 : 4.5} fill={c.out.includes(i) ? "#c2410c" : "#1c1917"} stroke="#fff" strokeWidth={2}><title>{`${ddmm(days[i]!.date)}: R$ ${n1(v)} por km`}</title></circle>
            <text x={x(i)} y={height - 10} fontSize={11} fill="#78716c" textAnchor="middle">{ddmm(days[i]!.date)}</text>
          </g>
        ))}
      </svg>
      <figcaption className="text-[12.5px] text-stone-500">Média <b className="text-stone-900">R$ {n1(c.mean)}</b> por km. Faixa verde = dia normal (R$ {n1(c.lower)} a R$ {n1(c.upper)}). {c.out.length ? <b className="text-[#c2410c]">{c.out.length} {c.out.length === 1 ? "dia fora" : "dias fora"} do normal — vale entender o porquê.</b> : "Nenhum dia fora do normal."}</figcaption>
    </figure>
  );
}

function ParetoChart({ items }: { items: Array<{ name: string; value: number }> }) {
  const p = pareto(items);
  if (!p.rows.length) return <p className="py-8 text-center text-sm text-stone-500">Sem vendas no campo no período.</p>;
  const rows = p.rows.slice(0, 8);
  const width = 560, height = 210, left = 10, base = 170, top = 14;
  const slot = (width - left - 10) / rows.length;
  const max = rows[0]!.value;
  const y = (v: number) => base - (v / max) * (base - top);
  const yc = (pc: number) => base - (pc / 100) * (base - top);
  return (
    <figure>
      <svg viewBox={`0 0 ${width} ${height}`} role="img" aria-label="Pareto das vendas por cidade" className="h-auto w-full">
        <line x1={left} x2={width - 10} y1={yc(80)} y2={yc(80)} stroke="#c2410c" strokeDasharray="4 4" opacity={0.6} />
        <text x={width - 12} y={yc(80) - 4} fontSize={10.5} fill="#c2410c" textAnchor="end">80%</text>
        {rows.map((r, i) => {
          const cx = left + i * slot + slot / 2;
          return (
            <g key={r.name}>
              <rect x={cx - slot * 0.32} y={y(r.value)} width={slot * 0.64} height={base - y(r.value)} rx={4} fill={i < p.vital ? "#1f6b4f" : "#a8a29e"}><title>{`${r.name}: ${brl(r.value)} (${Math.round(r.share)}%)`}</title></rect>
              <text x={cx} y={height - 22} fontSize={11} fill="#44403c" textAnchor="middle">{r.name.length > 11 ? `${r.name.slice(0, 10)}…` : r.name}</text>
              <text x={cx} y={height - 8} fontSize={10.5} fill="#78716c" textAnchor="middle">{Math.round(r.share)}%</text>
            </g>
          );
        })}
        <polyline points={rows.map((r, i) => `${left + i * slot + slot / 2},${yc(r.cumulative)}`).join(" ")} fill="none" stroke="#c2410c" strokeWidth={2} />
        {rows.map((r, i) => <circle key={r.name} cx={left + i * slot + slot / 2} cy={yc(r.cumulative)} r={3.5} fill="#c2410c" />)}
      </svg>
      <figcaption className="text-[12.5px] text-stone-500"><b className="text-stone-900">{p.vital} de {p.rows.length}</b> {p.rows.length === 1 ? "cidade faz" : "cidades fazem"} 80% da venda do campo. Barras verdes = as poucas que mais importam.</figcaption>
    </figure>
  );
}

function Swot({ swot }: { swot: ReturnType<typeof fieldSwot> }) {
  const boxes: Array<[string, string, string, Array<{ text: string; evidence: string }>]> = [
    ["Forças", "interno · ajuda", "#1f6b4f", swot.strengths],
    ["Fraquezas", "interno · atrapalha", "#c2410c", swot.weaknesses],
    ["Oportunidades", "externo · ajuda", "#1f5f8b", swot.opportunities],
    ["Ameaças", "externo · atrapalha", "#b45309", swot.threats],
  ];
  return (
    <div className="grid gap-2.5 sm:grid-cols-2">
      {boxes.map(([name, hint, color, items]) => (
        <div key={name} className={`${card} p-3`} style={{ borderTop: `4px solid ${color}` }}>
          <p className="flex items-baseline justify-between"><b className="text-[14px]">{name}</b><span className="text-[11px] text-stone-400">{hint}</span></p>
          {items.length ? (
            <ul className="mt-1.5 space-y-1.5">
              {items.map((i) => <li key={i.text} className="text-[13px] leading-snug"><b className="font-semibold">{i.text}</b><span className="block text-[12px] text-stone-500">{i.evidence}</span></li>)}
            </ul>
          ) : <p className="mt-1.5 text-[12.5px] text-stone-400">Nada no período.</p>}
        </div>
      ))}
    </div>
  );
}
