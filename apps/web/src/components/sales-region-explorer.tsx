"use client";

import { useEffect, useMemo, useState } from "react";
import brazilMap from "@svg-maps/brazil";
import { X as Close } from "lucide-react";
import type { SalesSummaryData } from "@bbos/shared";
import { cityKey, formatMetric, metricLabel, type SalesMetric } from "@/components/sales-geo-map";

/**
 * Mapa de vendas no padrão SAP: números no topo, estados em escala de azul,
 * área atendida contornada, cidades em bolinhas (tamanho = valor), saídas de
 * Londrina e um painel ao lado. Clicar num estado, cidade, bolinha ou linha
 * do ranking abre na hora de quais canais, linhas, produtos e clientes vem a
 * venda daquele lugar, contra o período anterior.
 */

type Point = { state: string; city: string; lat: number; lng: number };
type Slice = { label: string; revenue: number; share: number };
type Detail = {
  state: string;
  city: string | null;
  totals: { revenue: number; orders: number; customers: number; volumeKg: number; ticket: number };
  change: { revenue: number | null; orders: number | null; customers: number | null; ticket: number | null };
  byChannel: Slice[];
  byLine: Slice[];
  byProduct: Slice[];
  bySegment: Slice[];
  customers: { total: number; new: number; returning: number };
  trend: Array<{ key: string; revenue: number }>;
};

const STEPS = ["#dbe9f9", "#a9cdf2", "#6aa8e6", "#2f7fd6", "#0a5cb3", "#073e7d"];
const PALETTE = ["#257de0", "#f47230", "#00b894", "#f2a600", "#ee7fac", "#6a4ce2"];
const OTHER = "#a8a29e";
const HQ = { city: "Londrina", lat: -23.31, lng: -51.16 };
const MONTHS = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
const brl = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 0 });
const brlK = (v: number) => (Math.abs(v) >= 1000 ? `R$ ${Math.round(v / 1000).toLocaleString("pt-BR")} mil` : brl(v));
// Projeção aproximada para o desenho do @svg-maps/brazil (viewBox 0 0 613 639).
const X = (lng: number) => ((lng + 73.99) / (73.99 - 34.79)) * 613;
const Y = (lat: number) => ((5.27 - lat) / (5.27 + 33.75)) * 639;
const LABEL_AT: Record<string, [number, number]> = { PR: [-51.6, -24.6], SP: [-48.6, -22.0], SC: [-50.5, -27.2], RS: [-53.5, -29.6], MG: [-44.6, -18.3], RJ: [-42.6, -22.2], ES: [-40.6, -19.6], GO: [-49.6, -15.9], DF: [-47.8, -15.6], BA: [-41.7, -12.2], MS: [-54.6, -20.6], MT: [-55.9, -13.0], PA: [-52.5, -4.5], CE: [-39.5, -5.2], PE: [-37.8, -8.4], AM: [-64.0, -4.0], TO: [-48.2, -10.2], MA: [-45.3, -5.2], PI: [-42.9, -7.6], RO: [-62.8, -10.9], AC: [-70.5, -9.0], RR: [-61.4, 2.0], AP: [-51.8, 1.4], RN: [-36.6, -5.8], PB: [-36.7, -7.1], AL: [-36.6, -9.6], SE: [-37.4, -10.6] };

export function SalesRegionExplorer({ summary, metric, onMetric, period }: { summary: SalesSummaryData; metric: SalesMetric; onMetric: (m: SalesMetric) => void; period: string }) {
  const [points, setPoints] = useState<Point[]>([]);
  const [selected, setSelected] = useState<{ state: string; city?: string } | null>(null);
  const [detail, setDetail] = useState<Detail | null>(null);
  const [detailError, setDetailError] = useState("");
  const [tab, setTab] = useState<"canais" | "linhas" | "produtos" | "clientes" | "tendencia">("canais");
  const [hover, setHover] = useState<string | null>(null);

  useEffect(() => {
    void fetch("/api/dashboard/sales-geography/points", { credentials: "include", cache: "no-store" })
      .then((r) => (r.ok ? r.json() : []))
      .then((rows) => setPoints(Array.isArray(rows) ? rows : []))
      .catch(() => setPoints([]));
  }, []);

  useEffect(() => {
    if (!selected) { setDetail(null); return; }
    const controller = new AbortController();
    setDetail(null); setDetailError("");
    const qs = new URLSearchParams({ period, state: selected.state, ...(selected.city ? { city: selected.city } : {}) });
    void fetch(`/api/dashboard/sales-geography/detail?${qs}`, { credentials: "include", cache: "no-store", signal: controller.signal })
      .then(async (r) => {
        if (r.status === 403) throw new Error("O detalhe por canal, linha e cliente fica disponível para a gestão.");
        if (!r.ok) throw new Error("Não foi possível abrir o detalhe agora.");
        return (await r.json()) as Detail;
      })
      .then((d) => !controller.signal.aborted && setDetail(d))
      .catch((e: Error) => !controller.signal.aborted && e.name !== "AbortError" && setDetailError(e.message));
    return () => controller.abort();
  }, [selected, period]);

  const byState = useMemo(() => new Map(summary.byState.map((s) => [s.state, s])), [summary.byState]);
  const max = Math.max(1, ...summary.byState.map((s) => s[metric]));
  const total = summary.byState.reduce((t, s) => t + s[metric], 0);
  const color = (v: number) => (!v ? "#eef1f4" : STEPS[Math.min(5, Math.floor(Math.sqrt(v / max) * 6 - 1e-9))]!);
  const pointOf = useMemo(() => new Map(points.map((p) => [`${p.state}|${cityKey(p.city)}`, p])), [points]);
  const cities = useMemo(() => [...summary.byCity].sort((a, b) => b[metric] - a[metric]), [summary.byCity, metric]);
  const cityMax = Math.max(1, ...cities.map((c) => c[metric]));
  const located = cities.map((c) => ({ c, p: pointOf.get(`${c.state}|${cityKey(c.city)}`) })).filter((x): x is { c: (typeof cities)[number]; p: Point } => Boolean(x.p));
  const ranking = [...summary.byState].sort((a, b) => b[metric] - a[metric]);
  const outsidePr = total > 0 ? Math.round(((total - (byState.get("PR")?.[metric] ?? 0)) / total) * 100) : 0;
  const top3 = total > 0 ? Math.round((ranking.slice(0, 3).reduce((t, s) => t + s[metric], 0) / total) * 100) : 0;
  const best = cities[0];
  const stateCities = selected ? cities.filter((c) => c.state === selected.state) : [];

  const kpis = [
    { label: "Estados atendidos", value: `${summary.byState.length} de 27`, note: "com venda no período" },
    { label: "Cidades atendidas", value: String(summary.byCity.length), note: summary.unlocated.orders ? `${summary.unlocated.orders} pedido(s) sem cidade` : "todas com cidade" },
    { label: "Fora do Paraná", value: `${outsidePr}%`, note: `de ${metricLabel[metric].toLowerCase()}` },
    { label: "Maior praça", value: best ? best.city : "—", note: best ? `${formatMetric(metric, best[metric])} · ${total ? Math.round((best[metric] / total) * 100) : 0}%` : "" },
    { label: "Concentração", value: ranking.length < 3 ? `${top3}% em ${ranking.length === 1 ? "1 estado" : `${ranking.length} estados`}` : `Top 3 = ${top3}%`, note: ranking.slice(0, 3).map((s) => s.state).join(", "), warn: top3 >= 70 },
  ];

  return (
    <section className="overflow-hidden rounded-xl border border-[#d9e1e8] bg-white text-[#1d2d3e]">
      <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-5">
        <h2 className="text-[17px] font-bold">Vendas por região</h2>
        <div className="inline-flex overflow-hidden rounded-lg border border-[#d9e1e8]" role="group" aria-label="O que o mapa mostra">
          {(["revenue", "volumeKg", "orders", "customers"] as SalesMetric[]).map((m) => (
            <button key={m} type="button" onClick={() => onMetric(m)} aria-pressed={metric === m} className={`border-r border-[#d9e1e8] px-3 py-1.5 text-[12.5px] font-semibold last:border-r-0 ${metric === m ? "bg-[#e8f1fb] text-[#0a6ed1]" : "text-[#556b82] hover:bg-[#f7f9fb]"}`}>{metricLabel[m]}</button>
          ))}
        </div>
      </div>
      <dl className="grid grid-cols-2 border-t border-[#d9e1e8] sm:grid-cols-3 lg:grid-cols-5">
        {kpis.map((k) => (
          <div key={k.label} className="border-b border-r border-[#d9e1e8] px-4 py-2.5 lg:border-b-0 lg:last:border-r-0 sm:px-5">
            <dt className="text-[10.5px] font-bold uppercase tracking-[.06em] text-[#556b82]">{k.label}</dt>
            <dd className={`mt-0.5 truncate text-[17px] font-bold ${k.warn ? "text-[#e76500]" : ""}`}>{k.value}</dd>
            <dd className="truncate text-[11.5px] text-[#556b82]">{k.note}</dd>
          </div>
        ))}
      </dl>
      <div className="grid border-t border-[#d9e1e8] lg:grid-cols-[1.2fr_1fr]">
        <div className="relative border-b border-[#d9e1e8] bg-gradient-to-b from-[#f7f9fb] to-white p-3 lg:border-b-0 lg:border-r">
          <svg viewBox={brazilMap.viewBox} role="img" aria-label="Mapa do Brasil com as vendas por estado" className="mx-auto block h-auto w-full max-w-[620px]">
            {(brazilMap.locations as Array<{ id: string; name: string; path: string }>).map((l) => {
              const uf = l.id.toUpperCase();
              const s = byState.get(uf);
              const v = s?.[metric] ?? 0;
              const active = selected?.state === uf;
              return (
                <path key={l.id} d={l.path} fill={color(v)} stroke={active ? "#1d2d3e" : v ? "#f2a600" : "#ffffff"} strokeWidth={active ? 2.4 : v ? 1.3 : 1}
                  className="cursor-pointer outline-none transition-[filter] hover:brightness-95 focus-visible:brightness-90" tabIndex={0} role="button"
                  aria-label={`${l.name}: ${v ? formatMetric(metric, v) : "sem venda"}`}
                  onClick={() => { setSelected({ state: uf }); setTab("canais"); }}
                  onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); setSelected({ state: uf }); } }}
                  onMouseEnter={() => setHover(`${l.name}: ${v ? formatMetric(metric, v) : "sem venda"}`)} onMouseLeave={() => setHover(null)} />
              );
            })}
            {located.slice(0, 8).filter(({ c }) => cityKey(c.city) !== cityKey(HQ.city)).map(({ p }) => (
              <line key={`l-${p.state}-${p.city}`} x1={X(HQ.lng)} y1={Y(HQ.lat)} x2={X(p.lng)} y2={Y(p.lat)} stroke="#f2a600" strokeWidth={1.3} strokeDasharray="3 3" opacity={0.85} pointerEvents="none" />
            ))}
            {Object.entries(LABEL_AT).map(([uf, [lng, lat]]) => {
              const v = byState.get(uf)?.[metric] ?? 0;
              return <text key={uf} x={X(lng)} y={Y(lat)} textAnchor="middle" fontSize={10} fontWeight={800} fill={v && Math.sqrt(v / max) > 0.5 ? "#fff" : "#556b82"} pointerEvents="none">{uf}</text>;
            })}
            {located.slice(0, 40).map(({ c, p }) => {
              const r = 3 + Math.sqrt(c[metric] / cityMax) * 11;
              const active = selected?.city && cityKey(selected.city) === cityKey(c.city) && selected.state === c.state;
              return (
                <g key={`${c.state}-${c.city}`} className="cursor-pointer" onClick={(e) => { e.stopPropagation(); setSelected({ state: c.state, city: c.city }); setTab("canais"); }}
                  onMouseEnter={() => setHover(`${c.city} · ${c.state}: ${formatMetric(metric, c[metric])}`)} onMouseLeave={() => setHover(null)}>
                  <circle cx={X(p.lng)} cy={Y(p.lat)} r={r + 4} fill="#f2a600" opacity={0.2} />
                  <circle cx={X(p.lng)} cy={Y(p.lat)} r={r} fill={active ? "#1d2d3e" : "#f2a600"} stroke="#fff" strokeWidth={1.5}><title>{`${c.city}: ${formatMetric(metric, c[metric])}`}</title></circle>
                </g>
              );
            })}
          </svg>
          {hover && <p className="pointer-events-none absolute left-4 top-4 rounded-lg bg-[#1d2d3e] px-2.5 py-1 text-[12px] font-semibold text-white shadow">{hover}</p>}
          <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px] text-[#556b82]">
            sem venda <i className="inline-block h-2.5 w-5 rounded-sm bg-[#eef1f4]" />{STEPS.map((s) => <i key={s} className="inline-block h-2.5 w-5 rounded-sm" style={{ background: s }} />)} mais {metricLabel[metric].toLowerCase()}
            <span className="ml-2"><i className="mr-1 inline-block size-2.5 rounded-full bg-[#f2a600] align-[-1px]" />cidades (tamanho = valor)</span>
            <span className="ml-2"><i className="mr-1 inline-block w-5 border-t-2 border-dashed border-[#f2a600] align-middle" />saídas de Londrina</span>
            <span className="ml-2">contorno amarelo = área atendida</span>
          </div>
        </div>
        <div className="px-4 py-3 sm:px-5">
          {!selected ? (
            <>
              <h3 className="text-[13.5px] font-bold">Onde vendemos <span className="font-normal text-[#556b82]">· clique num estado ou cidade para abrir</span></h3>
              <table className="mt-2 w-full text-[12.5px]">
                <thead><tr className="bg-[#f5f6f7] text-left text-[10.5px] uppercase tracking-[.05em] text-[#556b82]"><th className="px-2 py-1.5 font-bold">Estado</th><th className="px-2 py-1.5 text-right font-bold">{metricLabel[metric]}</th><th className="px-2 py-1.5 font-bold">Participação</th><th className="px-2 py-1.5 text-right font-bold">%</th></tr></thead>
                <tbody>{ranking.slice(0, 8).map((s) => (
                  <tr key={s.state} className="cursor-pointer border-t border-[#eef1f4] hover:bg-[#f7f9fb]" onClick={() => setSelected({ state: s.state })}>
                    <td className="px-2 py-1.5"><b>{s.state}</b> <span className="text-[#556b82]">{s.name}</span></td>
                    <td className="px-2 py-1.5 text-right">{formatMetric(metric, s[metric])}</td>
                    <td className="w-[34%] px-2 py-1.5"><span className="block h-2 rounded-sm bg-[#eef1f4]"><i className="block h-full rounded-sm bg-[#0a6ed1]" style={{ width: `${(s[metric] / max) * 100}%` }} /></span></td>
                    <td className="px-2 py-1.5 text-right">{total ? Math.round((s[metric] / total) * 100) : 0}%</td>
                  </tr>
                ))}</tbody>
              </table>
              <h3 className="mt-3 text-[13.5px] font-bold">Maiores cidades</h3>
              {cities.slice(0, 6).map((c, i) => (
                <button key={`${c.state}-${c.city}`} type="button" onClick={() => setSelected({ state: c.state, city: c.city })} className="flex w-full items-center justify-between border-b border-[#eef1f4] py-1.5 text-left text-[12.5px] hover:bg-[#f7f9fb]">
                  <span><b>{i + 1}.</b> {c.city} <span className="text-[#556b82]">{c.state}</span></span><b>{formatMetric(metric, c[metric])}</b>
                </button>
              ))}
              {top3 >= 70 && <p className="mt-3 rounded-lg border border-[#f5c48a] bg-[#fff8ef] px-3 py-2 text-[12px]"><b className="text-[#e76500]">Atenção: </b>{ranking.length === 1 ? `Todas as vendas vêm de 1 estado (${ranking[0]!.state}).` : `${top3}% vem de ${Math.min(3, ranking.length)} estados (${ranking.slice(0, 3).map((s) => s.state).join(", ")}).`} Crescer em estados vizinhos reduz o risco.</p>}
            </>
          ) : (
            <div>
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="text-[11.5px] text-[#556b82]"><button type="button" onClick={() => setSelected(null)} className="hover:text-[#0a6ed1]">Brasil</button> › <button type="button" onClick={() => setSelected({ state: selected.state })} className="hover:text-[#0a6ed1]">{byState.get(selected.state)?.name ?? selected.state}</button>{selected.city ? <> › <b className="text-[#1d2d3e]">{selected.city}</b></> : null}</p>
                  <h3 className="text-[17px] font-bold">{selected.city ?? byState.get(selected.state)?.name ?? selected.state}</h3>
                </div>
                <button type="button" onClick={() => setSelected(null)} className="inline-flex items-center gap-1 text-[12px] font-bold text-[#0a6ed1]"><Close size={13} />limpar</button>
              </div>
              {detailError && <p className="mt-2 rounded-lg bg-[#fff8ef] px-3 py-2 text-[12.5px] text-[#8a4b00]">{detailError}</p>}
              {!detail && !detailError && <div className="mt-2 h-40 animate-pulse rounded-lg bg-[#f5f6f7]" aria-hidden />}
              {detail && (
                <>
                  <dl className="mt-2 grid grid-cols-4 overflow-hidden rounded-lg border border-[#d9e1e8]">
                    {[["Valor", brlK(detail.totals.revenue), detail.change.revenue], ["Pedidos", String(detail.totals.orders), detail.change.orders], ["Clientes", String(detail.totals.customers), null], ["Ticket", brl(detail.totals.ticket), detail.change.ticket]].map(([label, value, change]) => (
                      <div key={String(label)} className="border-r border-[#d9e1e8] px-2.5 py-1.5 last:border-r-0">
                        <dt className="text-[10px] font-bold uppercase text-[#556b82]">{label}</dt>
                        <dd className="text-[15px] font-bold">{value}</dd>
                        <dd className={`text-[11px] font-bold ${change == null ? "text-[#556b82]" : Number(change) >= 0 ? "text-[#256f3a]" : "text-[#aa0808]"}`}>{label === "Clientes" ? `${detail.customers.new} novo(s)` : change == null ? "sem base anterior" : `${Number(change) >= 0 ? "▲" : "▼"} ${Math.abs(Number(change)).toLocaleString("pt-BR")}%`}</dd>
                      </div>
                    ))}
                  </dl>
                  <nav className="mt-2 flex gap-3 overflow-x-auto border-b border-[#d9e1e8]" aria-label="Detalhe do lugar">
                    {([["canais", "Canais"], ["linhas", "Linhas"], ["produtos", "Produtos"], ["clientes", "Clientes"], ["tendencia", "Tendência"]] as const).map(([k, l]) => (
                      <button key={k} type="button" onClick={() => setTab(k)} aria-pressed={tab === k} className={`whitespace-nowrap border-b-[3px] py-1.5 text-[12.5px] font-semibold ${tab === k ? "border-[#0a6ed1] text-[#0a6ed1]" : "border-transparent text-[#556b82]"}`}>{l}</button>
                    ))}
                  </nav>
                  <div className="pt-2">
                    {tab === "canais" && <DonutList rows={detail.byChannel} />}
                    {tab === "linhas" && <BarList rows={detail.byLine} />}
                    {tab === "produtos" && <BarList rows={detail.byProduct} numbered />}
                    {tab === "clientes" && (
                      <>
                        <BarList rows={detail.bySegment} />
                        <div className="mt-2 flex justify-between border-t border-[#eef1f4] pt-1.5 text-[12.5px]"><span>Clientes recorrentes</span><b>{detail.customers.returning} de {detail.customers.total}{detail.customers.total ? ` · ${Math.round((detail.customers.returning / detail.customers.total) * 100)}%` : ""}</b></div>
                        <div className="flex justify-between text-[12.5px]"><span>Clientes novos no período</span><b>{detail.customers.new}</b></div>
                      </>
                    )}
                    {tab === "tendencia" && <Trend rows={detail.trend} />}
                  </div>
                  {!selected.city && stateCities.length > 0 && (
                    <>
                      <h4 className="mt-3 text-[12.5px] font-bold">Cidades de {byState.get(selected.state)?.name ?? selected.state}</h4>
                      <div className="mt-1 flex flex-wrap gap-1.5">{stateCities.slice(0, 18).map((c) => <button key={c.city} type="button" onClick={() => setSelected({ state: c.state, city: c.city })} className="rounded-full border border-[#d9e1e8] px-2.5 py-0.5 text-[11.5px] hover:border-[#9cc3ea] hover:text-[#0a6ed1]">{c.city} · {formatMetric(metric, c[metric])}</button>)}</div>
                    </>
                  )}
                </>
              )}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}

function DonutList({ rows }: { rows: Slice[] }) {
  if (!rows.length) return <p className="py-4 text-center text-[12.5px] text-[#556b82]">Sem vendas neste lugar no período.</p>;
  let offset = 25;
  return (
    <div className="flex items-center gap-3">
      <svg viewBox="0 0 42 42" className="w-[104px] shrink-0" role="img" aria-label="Participação por canal">
        <circle cx="21" cy="21" r="15.9" fill="none" stroke="#eef1f4" strokeWidth="6" />
        {rows.map((r, i) => { const len = Math.max(0, r.share - 1); const el = <circle key={r.label} cx="21" cy="21" r="15.9" fill="none" stroke={PALETTE[i] ?? OTHER} strokeWidth="6" strokeDasharray={`${len} ${100 - len}`} strokeDashoffset={offset} />; offset -= r.share; return el; })}
        <text x="21" y="23.5" textAnchor="middle" fontSize="7" fontWeight="800" fill="#1d2d3e">{rows.length}</text>
      </svg>
      <div className="min-w-0 flex-1 text-[12.5px]">
        {rows.map((r, i) => <div key={r.label} className="flex items-center justify-between gap-2 border-b border-[#eef1f4] py-1 last:border-b-0"><span className="min-w-0 truncate"><i className="mr-1.5 inline-block size-2.5 rounded-sm align-[-1px]" style={{ background: PALETTE[i] ?? OTHER }} />{r.label}</span><span className="shrink-0"><b>{brlK(r.revenue)}</b> <span className="text-[#556b82]">{r.share.toLocaleString("pt-BR")}%</span></span></div>)}
      </div>
    </div>
  );
}

function BarList({ rows, numbered }: { rows: Slice[]; numbered?: boolean }) {
  if (!rows.length) return <p className="py-4 text-center text-[12.5px] text-[#556b82]">Sem vendas neste lugar no período.</p>;
  const max = Math.max(1, ...rows.map((r) => r.share));
  return <div className="space-y-1">{rows.map((r, i) => <div key={r.label} className="grid grid-cols-[minmax(0,1fr)_38%_70px] items-center gap-2 text-[12.5px]"><span className="truncate">{numbered ? <b>{i + 1}. </b> : null}{r.label}</span><span className="block h-2 rounded-sm bg-[#eef1f4]"><i className="block h-full rounded-sm bg-[#0a6ed1]" style={{ width: `${(r.share / max) * 100}%` }} /></span><span className="text-right"><b>{brlK(r.revenue)}</b></span></div>)}</div>;
}

function Trend({ rows }: { rows: Array<{ key: string; revenue: number }> }) {
  const max = Math.max(1, ...rows.map((r) => r.revenue));
  return (
    <div>
      <div className="flex h-28 items-end gap-2 border-b border-[#d9e1e8]">{rows.map((r, i) => <div key={r.key} className="flex h-full flex-1 flex-col justify-end" title={`${r.key}: ${brl(r.revenue)}`}><span className="text-center text-[10px] font-bold">{r.revenue ? brlK(r.revenue).replace("R$ ", "") : ""}</span><i className="block w-full rounded-t" style={{ height: `${(r.revenue / max) * 80}%`, background: i === rows.length - 1 ? "#6aa8e6" : "#0a6ed1" }} /></div>)}</div>
      <div className="flex gap-2 pt-1 text-center text-[10.5px] text-[#556b82]">{rows.map((r, i) => <span key={r.key} className="flex-1">{MONTHS[Number(r.key.slice(5, 7)) - 1]}{i === rows.length - 1 ? "*" : ""}</span>)}</div>
      <p className="mt-1 text-[11px] text-[#556b82]">* mês atual, ainda em andamento.</p>
    </div>
  );
}
