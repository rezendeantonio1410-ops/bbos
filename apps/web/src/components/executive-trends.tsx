"use client";

import type { ReactNode } from "react";

/**
 * Gráficos do Painel executivo no padrão de leitura do SAP (IBCS):
 * real em tinta escura e cheia, período anterior em cinza, meta tracejada,
 * verde só para bom, vermelho só para ruim (sempre com ícone ou sinal),
 * valor escrito em cada marca e um único eixo por gráfico.
 */

export type TrendMonth = {
  month: string;
  revenue: number;
  invoices: number;
  operating: number;
  rent: number;
  finance: number;
  expenses: number;
  result: number;
  rentExpected: boolean;
  partial: boolean;
};
export type ExecutiveTrends = {
  today: string;
  source: string;
  firstInvoiceDay: string | null;
  months: TrendMonth[];
  mix: Array<{ month: string; total: number; groups: Array<{ name: string; value: number }> }>;
  pareto: { total: number; customers: number; for80: number; hhi: number; rows: Array<{ name: string; value: number; invoices: number; cumulative: number }>; rest: { count: number; value: number } | null };
  weekdays: number[];
  aging: { overdue: number; today: number; next7: number; later: number; overdueCount: number };
  cash: number | null;
  weeks: Array<{ from: string; to: string; inflow: number; outflow: number; balance: number | null }>;
};

const C = { act: "#1d2d3e", prev: "#a9b4be", pos: "#256f3a", neg: "#bb0000", warn: "#e76500", info: "#0a6ed1", soon: "#7fa7c9", later: "#c9d3dc", rent: "#7d8a97", grid: "#eef1f4", mut: "#556b82" };
/** Cores dos grupos de venda: testadas para daltonismo (ver PR). Nunca verde/vermelho, que são de status. */
export const GROUP_COLORS: Record<string, string> = {
  "Signa · parceira B2B": "#0a6ed1",
  Distribuidores: "#8e5ea2",
  "White Label (Bispo)": "#2a9d8f",
  "Pontos de consumo": "#e9a23b",
  "Loja online": "#b5651d",
  "Mercado Livre": "#d4b106",
  "Outros / sem segmento": "#9aa6b2",
};
const MONTHS = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
export const monthLabel = (key: string) => MONTHS[Number(key.slice(5, 7)) - 1] ?? key;
const brl = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 0 });
export const short = (v: number) => {
  const a = Math.abs(v);
  return a >= 1000 ? `${(v / 1000).toLocaleString("pt-BR", { maximumFractionDigits: 1, minimumFractionDigits: 1 })} mil` : Math.round(v).toLocaleString("pt-BR");
};
const ddmm = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;
const axis = { fontSize: 11, fill: C.mut } as const;

function Legend({ items }: { items: Array<{ label: string; color: string; dashed?: boolean }> }) {
  return (
    <div className="mb-1 flex flex-wrap gap-x-4 gap-y-1 text-[12px] text-stone-600">
      {items.map((i) => (
        <span key={i.label} className="inline-flex items-center gap-1.5">
          <i className="inline-block h-2.5 w-3 rounded-[2px]" style={i.dashed ? { border: `1.5px dashed ${i.color}` } : { background: i.color }} />
          {i.label}
        </span>
      ))}
    </div>
  );
}

function Empty({ children }: { children: ReactNode }) {
  return <p className="py-8 text-center text-sm text-stone-500">{children}</p>;
}

/** Faixa do a receber: vencido, vence hoje, próximos 7 dias, depois. */
export function AgingBar({ aging }: { aging: ExecutiveTrends["aging"] }) {
  const parts = [
    { key: "overdue", label: "⚠ vencido", value: aging.overdue, color: C.neg },
    { key: "today", label: "vence hoje", value: aging.today, color: C.warn },
    { key: "next7", label: "próximos 7 dias", value: aging.next7, color: C.soon },
    { key: "later", label: "depois", value: aging.later, color: C.later },
  ];
  const total = parts.reduce((s, p) => s + p.value, 0);
  if (!total) return <span>nada em aberto</span>;
  return (
    <span className="block">
      <span className="mb-1.5 mt-1 flex h-2.5 gap-[2px] overflow-hidden rounded-full" aria-hidden>
        {parts.filter((p) => p.value > 0).map((p) => <i key={p.key} style={{ flex: p.value, background: p.color }} />)}
      </span>
      <span className="grid grid-cols-[1fr_auto] gap-x-3 text-[12px] text-stone-600">
        {parts.map((p) => (
          <span key={p.key} className="contents">
            <span className="inline-flex items-center gap-1.5"><i className="inline-block h-2 w-2 rounded-[2px]" style={{ background: p.color }} />{p.label}</span>
            <b className={`text-right tabular-nums ${p.key === "overdue" && p.value > 0 ? "text-red-700" : "text-stone-800"}`}>{brl.format(p.value)}</b>
          </span>
        ))}
      </span>
    </span>
  );
}

/** Receita por mês (colunas) com a diferença contra o mês anterior embaixo. */
export function MonthlyRevenueChart({ months }: { months: TrendMonth[] }) {
  if (!months.length) return <Empty>Sem notas fiscais de venda.</Empty>;
  const W = 560, H = 270, L = 40, T = 22, base = 190;
  const max = Math.max(...months.map((m) => m.revenue), 1) * 1.12;
  const y = (v: number) => base - ((base - T) * v) / max;
  const slot = (W - L - 10) / months.length;
  const bw = Math.min(58, slot * 0.6);
  const prev = months.length > 1 ? months[months.length - 2]! : null;
  const ticks = niceTicks(max);
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label="Receita por mês">
      {ticks.map((v) => (
        <g key={v}><line x1={L} x2={W - 6} y1={y(v)} y2={y(v)} stroke={C.grid} /><text x={L - 6} y={y(v) + 4} textAnchor="end" style={axis}>{short(v).replace(" mil", "")}</text></g>
      ))}
      <text x={L - 6} y={T - 8} textAnchor="end" style={axis}>mil</text>
      {months.map((m, i) => {
        const x = L + i * slot + (slot - bw) / 2;
        const d = i > 0 ? m.revenue - months[i - 1]!.revenue : null;
        return (
          <g key={m.month}>
            {m.partial && prev && <rect x={x} y={y(prev.revenue)} width={bw} height={base - y(prev.revenue)} fill="none" stroke={C.act} strokeDasharray="3 3" rx={2} />}
            <rect x={x} y={y(m.revenue)} width={bw} height={Math.max(0, base - y(m.revenue))} fill={C.act} rx={2}><title>{`${monthLabel(m.month)}: ${brl.format(m.revenue)} · ${m.invoices} notas`}</title></rect>
            <text x={x + bw / 2} y={y(m.revenue) - 5} textAnchor="middle" style={{ ...axis, fill: C.act, fontWeight: 700 }}>{short(m.revenue)}</text>
            <text x={x + bw / 2} y={base + 15} textAnchor="middle" style={axis}>{monthLabel(m.month)}{m.partial ? "*" : ""}</text>
            {d !== null && !m.partial && (
              <g>
                <rect x={x + bw / 2 - 12} y={d >= 0 ? 238 - Math.min(26, Math.abs(d) / max * 120) : 238} width={24} height={Math.max(2, Math.min(26, (Math.abs(d) / max) * 120))} fill={d >= 0 ? C.pos : C.neg} rx={1} />
                <text x={x + bw / 2} y={258} textAnchor="middle" style={{ ...axis, fill: d >= 0 ? C.pos : C.neg, fontWeight: 700 }}>{d >= 0 ? "+" : "−"}{short(Math.abs(d))}</text>
              </g>
            )}
          </g>
        );
      })}
      <line x1={L} x2={W - 6} y1={238} y2={238} stroke={C.grid} />
    </svg>
  );
}

/** Mix por grupo de venda: cada coluna = 100% do mês. */
export function MixChart({ mix }: { mix: ExecutiveTrends["mix"] }) {
  const months = mix.filter((m) => m.total > 0);
  if (!months.length) return <Empty>Sem vendas no período.</Empty>;
  const names = Object.keys(GROUP_COLORS).filter((n) => months.some((m) => m.groups.some((g) => g.name === n)));
  const W = 560, H = 250, L = 10, T = 8, ph = 210;
  const slot = (W - L) / months.length, bw = Math.min(70, slot * 0.62);
  return (
    <>
      <Legend items={names.map((n) => ({ label: n.replace(" · parceira B2B", "").replace(" (Bispo)", ""), color: GROUP_COLORS[n]! }))} />
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label="Mix por grupo de venda">
        {months.map((m, i) => {
          const x = L + i * slot + (slot - bw) / 2;
          let yy = T;
          return (
            <g key={m.month}>
              {names.map((n) => {
                const v = m.groups.find((g) => g.name === n)?.value ?? 0;
                if (!v) return null;
                const h = (ph * v) / m.total;
                const top = yy;
                yy += h;
                const pct = Math.round((100 * v) / m.total);
                return (
                  <g key={n}>
                    <rect x={x} y={top} width={bw} height={Math.max(0.5, h - 2)} fill={GROUP_COLORS[n]}><title>{`${n}: ${brl.format(v)} (${pct}%)`}</title></rect>
                    {pct >= 10 && <text x={x + bw / 2} y={top + h / 2 + 4} textAnchor="middle" style={{ fontSize: 11, fontWeight: 700, fill: "#fff" }}>{pct}%</text>}
                  </g>
                );
              })}
              <text x={x + bw / 2} y={T + ph + 16} textAnchor="middle" style={axis}>{monthLabel(m.month)}</text>
            </g>
          );
        })}
      </svg>
    </>
  );
}

/** Curva ABC: os clientes que fazem 80% da receita ficam escuros. */
export function ParetoChart({ data }: { data: ExecutiveTrends["pareto"] }) {
  if (!data.rows.length) return <Empty>Sem vendas nos últimos 90 dias.</Empty>;
  const top = data.rows[0]!.value || 1;
  const rows = [...data.rows.map((r, i) => ({ ...r, key: `${i}`, strong: i < data.for80 })), ...(data.rest ? [{ name: `outros ${data.rest.count} clientes`, value: data.rest.value, invoices: 0, cumulative: 100, key: "rest", strong: false }] : [])];
  const share = Math.round((100 * data.rows[0]!.value) / (data.total || 1));
  return (
    <div>
      <div className="grid gap-1.5">
        {rows.map((r) => (
          <div key={r.key} className={`grid grid-cols-[minmax(0,140px)_1fr_86px_40px] items-center gap-2 text-[12.5px] ${r.strong ? "text-stone-900" : "text-stone-500"}`}>
            <span className="truncate" title={r.name}>{r.name}</span>
            <span className="h-2.5 rounded-r-full bg-stone-100"><i className="block h-full rounded-r-full" style={{ width: `${Math.min(100, (100 * r.value) / top)}%`, background: r.strong ? C.act : C.prev }} /></span>
            <b className="text-right tabular-nums">{brl.format(r.value)}</b>
            <span className="text-right tabular-nums">{Math.round(r.cumulative)}%</span>
          </div>
        ))}
      </div>
      <p className="mt-2 text-[12px] text-stone-500"><b className="text-stone-800">{data.for80} de {data.customers}</b> clientes fazem 80% da receita · o maior sozinho faz {share}%.</p>
      {data.hhi >= 0.25 && <p className="mt-2 rounded-lg bg-[#fff4e5] px-2.5 py-1.5 text-[12.5px] text-stone-800">⚠ <b>Concentração alta</b> (índice HHI {data.hhi.toLocaleString("pt-BR")}). Acima de 0,25 a receita depende de poucos clientes.</p>}
    </div>
  );
}

/** Caixa das próximas 4 semanas: entra (azul, para cima), sai (laranja, para baixo), saldo embaixo. */
export function CashWeeksChart({ weeks }: { weeks: ExecutiveTrends["weeks"] }) {
  const W = 560, H = 250, mid = 104;
  const max = Math.max(...weeks.flatMap((w) => [w.inflow, w.outflow]), 1);
  const sc = 72 / max;
  const slot = (W - 50) / weeks.length, bw = Math.min(72, slot * 0.6);
  return (
    <>
      <Legend items={[{ label: "Entra (a receber)", color: C.info }, { label: "Sai (a pagar e fixas)", color: C.warn }]} />
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label="Caixa nas próximas 4 semanas">
        <line x1={40} x2={W - 6} y1={mid} y2={mid} stroke={C.act} />
        {weeks.map((w, i) => {
          const x = 46 + i * slot + (slot - bw) / 2;
          return (
            <g key={w.from}>
              {w.inflow > 0 && <><rect x={x} y={mid - w.inflow * sc - 1} width={bw} height={w.inflow * sc} fill={C.info} rx={2} /><text x={x + bw / 2} y={mid - w.inflow * sc - 6} textAnchor="middle" style={{ ...axis, fill: C.act, fontWeight: 700 }}>+{short(w.inflow)}</text></>}
              {w.outflow > 0 && <><rect x={x} y={mid + 1} width={bw} height={w.outflow * sc} fill={C.warn} rx={2} /><text x={x + bw / 2} y={mid + w.outflow * sc + 14} textAnchor="middle" style={{ ...axis, fill: C.warn, fontWeight: 700 }}>−{short(w.outflow)}</text></>}
              <text x={x + bw / 2} y={H - 26} textAnchor="middle" style={axis}>{ddmm(w.from)}–{ddmm(w.to)}</text>
              {w.balance !== null && <text x={x + bw / 2} y={H - 8} textAnchor="middle" style={{ fontSize: 12, fontWeight: 700, fill: w.balance < 0 ? C.neg : C.act }}>{brl.format(w.balance)}</text>}
            </g>
          );
        })}
        <text x={0} y={H - 8} style={axis}>caixa</text>
      </svg>
    </>
  );
}

/** Linha pequena com o valor escrito em cada ponto (para comparar meses lado a lado). */
export function SmallLine({ points, format }: { points: Array<{ label: string; value: number }>; format: (v: number) => string }) {
  if (points.length < 2) return <Empty>Poucos meses para comparar.</Empty>;
  const W = 300, H = 130, L = 26, R = 26;
  const max = Math.max(...points.map((p) => p.value), 1);
  const x = (i: number) => L + (i * (W - L - R)) / (points.length - 1);
  const y = (v: number) => 98 - (70 * v) / max;
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img">
      <path d={points.map((p, i) => `${i ? "L" : "M"}${x(i)},${y(p.value)}`).join(" ")} fill="none" stroke={C.act} strokeWidth={2} />
      {points.map((p, i) => (
        <g key={p.label}>
          <circle cx={x(i)} cy={y(p.value)} r={4} fill={C.act} stroke="#fff" strokeWidth={2} />
          <text x={x(i)} y={y(p.value) - 9} textAnchor="middle" style={{ fontSize: 11, fontWeight: 700, fill: C.act }}>{format(p.value)}</text>
          <text x={x(i)} y={H - 6} textAnchor="middle" style={axis}>{p.label}</text>
        </g>
      ))}
    </svg>
  );
}

/** Notas por dia da semana; os dois maiores em tinta escura. */
export function WeekdayBars({ counts }: { counts: number[] }) {
  const labels = ["seg", "ter", "qua", "qui", "sex", "sáb", "dom"];
  const max = Math.max(...counts, 1);
  const top = [...counts].sort((a, b) => b - a)[1] ?? max;
  return (
    <svg viewBox="0 0 340 150" className="w-full" role="img" aria-label="Vendas por dia da semana">
      {counts.map((v, i) => {
        const h = (90 * v) / max;
        return (
          <g key={labels[i]}>
            <rect x={14 + i * 46} y={118 - h} width={32} height={h} fill={v >= top && v > 0 ? C.act : C.prev} rx={2} />
            <text x={30 + i * 46} y={112 - h} textAnchor="middle" style={{ fontSize: 11, fontWeight: 700, fill: C.act }}>{v}</text>
            <text x={30 + i * 46} y={136} textAnchor="middle" style={axis}>{labels[i]}</text>
          </g>
        );
      })}
    </svg>
  );
}

/** Receita × despesas por mês (competência) e a sobra antes do custo do café. */
export function ResultChart({ months }: { months: TrendMonth[] }) {
  if (!months.length) return <Empty>Sem dados.</Empty>;
  const W = 820, H = 290, L = 40, T = 20, base = 220;
  const max = Math.max(...months.flatMap((m) => [m.revenue, m.expenses]), 1) * 1.1;
  const min = Math.min(0, ...months.map((m) => m.result));
  const span = max - min;
  const y = (v: number) => T + ((base - T) * (max - v)) / span;
  const slot = (W - L) / months.length, bw = Math.min(40, slot * 0.26);
  return (
    <>
      <Legend items={[{ label: "Receita (NF)", color: C.act }, { label: "Despesas operacionais", color: C.prev }, { label: "Aluguel", color: C.rent }, { label: "Juros e tarifas", color: C.warn }, { label: "Sobra", color: C.pos }, { label: "Falta", color: C.neg }]} />
      <svg viewBox={`0 0 ${W} ${H}`} className="mx-auto block max-h-[320px] w-full" role="img" aria-label="Receita e despesas por mês">
        {niceTicks(max).map((v) => <g key={v}><line x1={L} x2={W - 6} y1={y(v)} y2={y(v)} stroke={v === 0 ? C.act : C.grid} /><text x={L - 6} y={y(v) + 4} textAnchor="end" style={axis}>{short(v).replace(" mil", "")}</text></g>)}
        {months.map((m, i) => {
          const x0 = L + i * slot + (slot - (3 * bw + 12)) / 2;
          let top = y(0);
          const stack = [{ v: m.operating, c: C.prev }, { v: m.rent, c: C.rent }, { v: m.finance, c: C.warn }].filter((s) => s.v > 0).map((s) => {
            const h = y(0) - y(s.v);
            top -= h;
            return <rect key={s.c} x={x0 + bw + 4} y={top} width={bw} height={Math.max(1, h - 1.5)} fill={s.c} />;
          });
          const r = m.result;
          return (
            <g key={m.month}>
              <rect x={x0} y={y(m.revenue)} width={bw} height={y(0) - y(m.revenue)} fill={C.act} rx={2}><title>{`Receita ${brl.format(m.revenue)}`}</title></rect>
              <text x={x0 + bw / 2} y={y(m.revenue) - 5} textAnchor="middle" style={{ ...axis, fill: C.act, fontWeight: 700 }}>{short(m.revenue)}</text>
              {stack}
              <title>{`Despesas ${brl.format(m.expenses)}: operacionais ${brl.format(m.operating)}, aluguel ${brl.format(m.rent)}${m.rentExpected ? " (previsto)" : ""}, juros e tarifas ${brl.format(m.finance)}`}</title>
              <text x={x0 + bw * 1.5 + 4} y={top - 5} textAnchor="middle" style={{ ...axis, fill: C.act, fontWeight: 600 }}>{short(m.expenses)}</text>
              <rect x={x0 + 2 * bw + 10} y={r >= 0 ? y(r) : y(0)} width={bw * 0.6} height={Math.abs(y(r) - y(0))} fill={r >= 0 ? C.pos : C.neg} rx={2} />
              <text x={x0 + 2 * bw + 10 + bw * 0.3} y={r >= 0 ? y(r) - 5 : y(r) + 13} textAnchor="middle" style={{ ...axis, fill: r >= 0 ? C.pos : C.neg, fontWeight: 700 }}>{r >= 0 ? "+" : "−"}{short(Math.abs(r))}</text>
              <text x={x0 + (3 * bw + 12) / 2} y={H - 30} textAnchor="middle" style={{ ...axis, fontSize: 12.5 }}>{monthLabel(m.month)}{m.partial ? "*" : ""}</text>
            </g>
          );
        })}
      </svg>
    </>
  );
}

function niceTicks(max: number) {
  const step = max > 60000 ? 20000 : max > 30000 ? 10000 : max > 12000 ? 5000 : max > 6000 ? 2000 : 1000;
  const out: number[] = [];
  for (let v = 0; v <= max; v += step) out.push(v);
  return out;
}
