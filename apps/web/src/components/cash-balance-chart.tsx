"use client";

import * as React from "react";
import type { ForecastDay } from "@/lib/cash-forecast";

/**
 * Gráfico do saldo previsto dia a dia (rascunho aprovado em 16/12): linha do
 * saldo, cenários "se cobrar os vencidos" e "se ninguém pagar", caixa mínimo
 * com zona de atenção, menor saldo marcado e, embaixo, barras do que entra e
 * do que sai. Passe o mouse (ou o dedo) num dia para ver os lançamentos.
 * Usado na tela Fluxo de caixa e na Central de comando.
 */

export const CASH = { ink: "#1d2d3e", mute: "#556b82", rule: "#d9e1e8", rule2: "#eef1f4", blue: "#0a6ed1", green: "#256f3a", red: "#aa0808", orange: "#e76500" } as const;

const brl = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 0 });
const WD = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"];
const wd = (iso: string) => WD[new Date(`${iso}T12:00:00Z`).getUTCDay()]!;
const dm = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;
/** "R$ 23,7 mil" — valores do gráfico arredondados para leitura rápida. */
export const milBrl = (v: number) => (Math.abs(v) >= 1000 ? `${v < 0 ? "−" : ""}R$ ${(Math.abs(v) / 1000).toLocaleString("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 1 })} mil` : brl.format(v));

export function CashBalanceChart({
  days,
  minimum,
  scenarios,
  height = 330,
  bars = true,
  onPick,
  ariaLabel = "Saldo previsto dia a dia",
}: {
  days: ForecastDay[];
  minimum: number;
  scenarios?: { collect: number[]; none: number[] } | null;
  height?: number;
  bars?: boolean;
  onPick?: (date: string) => void;
  ariaLabel?: string;
}) {
  const box = React.useRef<HTMLDivElement>(null);
  const [width, setWidth] = React.useState(1000);
  const [hover, setHover] = React.useState<number | null>(null);
  React.useEffect(() => {
    const el = box.current;
    if (!el) return;
    const update = () => setWidth(Math.max(320, Math.round(el.clientWidth)));
    update();
    const observer = new ResizeObserver(update);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  if (!days.length) return null;
  const narrow = width < 640;
  const W = width;
  const H = narrow ? Math.round(height * 0.82) : height;
  const L = narrow ? 46 : 64, R = 14, T = 22;
  const barZone = bars ? (narrow ? 64 : 80) : 0;
  const B = H - 24 - barZone; // base da área do saldo
  const balances = days.map((d) => d.balance);
  const all = [...balances, ...(scenarios ? [...scenarios.collect, ...scenarios.none] : []), minimum];
  const top = niceCeil(Math.max(...all) * 1.08);
  const bottom = Math.min(0, Math.floor(Math.min(...all) * 1.1));
  const n = days.length;
  const step = (W - L - R - 20) / Math.max(1, n - 1);
  const x = (i: number) => L + 10 + i * step;
  const y = (v: number) => T + ((top - v) / (top - bottom || 1)) * (B - T);
  const line = (vals: number[]) => vals.map((v, i) => `${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(" ");
  const ticks = niceTicks(bottom, top);
  const low = balances.reduce((m, v, i) => (v < balances[m]! ? i : m), 0);
  const last = n - 1;
  const maxFlow = Math.max(1, ...days.map((d) => Math.max(d.inflow, d.outflow)));
  const half = (barZone - 22) / 2;
  const baseBars = B + 14 + half;
  const fh = (v: number) => Math.max(v > 0 ? 2 : 0, (v / maxFlow) * half);
  const bw = Math.max(3, Math.min(22, step * 0.55));
  const labelEvery = Math.max(1, Math.ceil(n / (narrow ? 5 : n <= 16 ? n : 12)));
  const pick = (clientX: number, rect: DOMRect) => Math.max(0, Math.min(n - 1, Math.round(((((clientX - rect.left) / rect.width) * W) - L - 10) / step)));
  const h = hover !== null ? days[hover]! : null;
  const band = scenarios ? `${line(scenarios.collect)} ${scenarios.none.map((v, i) => [x(i), y(v)] as const).reverse().map(([a, b]) => `${a.toFixed(1)},${b.toFixed(1)}`).join(" ")}` : "";
  const endLabels: Array<{ v: number; color: string; dy: number }> = [{ v: balances[last]!, color: CASH.blue, dy: -9 }];
  if (scenarios) {
    endLabels.push({ v: scenarios.collect[last]!, color: CASH.green, dy: -9 }, { v: scenarios.none[last]!, color: CASH.red, dy: 17 });
    // Rótulos finais não se sobrepõem: afasta os que ficam a menos de 14 px.
    endLabels.sort((a, b) => y(a.v) - y(b.v));
    for (let i = 1; i < endLabels.length; i++) {
      const prev = y(endLabels[i - 1]!.v) + endLabels[i - 1]!.dy;
      const cur = y(endLabels[i]!.v) + endLabels[i]!.dy;
      if (cur - prev < 14) endLabels[i]!.dy += 14 - (cur - prev);
    }
  }
  return (
    <div ref={box} className="relative select-none">
      <svg
        viewBox={`0 0 ${W} ${H}`}
        width={W}
        height={H}
        className="block w-full touch-pan-y"
        role="img"
        aria-label={ariaLabel}
        style={{ fontFamily: "inherit" }}
        onMouseMove={(e) => setHover(pick(e.clientX, e.currentTarget.getBoundingClientRect()))}
        onMouseLeave={() => setHover(null)}
        onTouchMove={(e) => setHover(pick(e.touches[0]!.clientX, e.currentTarget.getBoundingClientRect()))}
        onClick={(e) => onPick?.(days[pick(e.clientX, e.currentTarget.getBoundingClientRect())]!.date)}
      >
        {n <= 35 && days.map((d, i) => (["sáb", "dom"].includes(wd(d.date)) ? <rect key={`w${d.date}`} x={x(i) - step / 2} y={T} width={step} height={B - T} fill="#f7f9fb" /> : null))}
        {ticks.map((t) => (
          <g key={t}>
            <line x1={L} x2={W - R} y1={y(t)} y2={y(t)} stroke={t === 0 ? CASH.rule : CASH.rule2} />
            <text x={L - 8} y={y(t) + 4} textAnchor="end" fontSize="11" fill={CASH.mute}>{t === 0 ? "0" : `${(t / 1000).toLocaleString("pt-BR")} mil`}</text>
          </g>
        ))}
        {minimum > 0 && (
          <>
            <rect x={L} y={y(minimum)} width={W - L - R} height={Math.max(0, y(Math.max(bottom, 0)) - y(minimum))} fill="#fdf3ec" />
            <line x1={L} x2={W - R} y1={y(minimum)} y2={y(minimum)} stroke={CASH.orange} strokeDasharray="5 4" />
            <text x={W - R - 4} y={y(minimum) + 15} textAnchor="end" fontSize="11" fontWeight="600" fill="#b04f00">{narrow ? `mínimo ${milBrl(minimum)}` : `zona de atenção · abaixo do caixa mínimo de ${milBrl(minimum)}`}</text>
          </>
        )}
        {scenarios && (
          <>
            <polygon points={band} fill={CASH.blue} fillOpacity=".06" />
            <polyline points={line(scenarios.collect)} fill="none" stroke={CASH.green} strokeWidth="2" strokeDasharray="6 4" />
            <polyline points={line(scenarios.none)} fill="none" stroke={CASH.red} strokeWidth="2" strokeDasharray="2 4" strokeLinecap="round" />
          </>
        )}
        <polyline points={line(balances)} fill="none" stroke={CASH.blue} strokeWidth="2.6" strokeLinejoin="round" />
        {days.map((d, i) => (d.events.length ? <circle key={`c${d.date}`} cx={x(i)} cy={y(d.balance)} r={hover === i ? 5.5 : 4} fill={CASH.blue} stroke="#fff" strokeWidth="2" /> : null))}
        <line x1={x(0)} x2={x(0)} y1={T - 10} y2={H - 6} stroke={CASH.ink} strokeWidth="1.2" />
        <text x={x(0) + 6} y={T - 6} fontSize="11" fontWeight="700" fill={CASH.ink}>HOJE</text>
        <text x={x(0) + 8} y={y(balances[0]!) - 10} fontSize="12" fontWeight="600" fill={CASH.ink}>{milBrl(balances[0]!)}</text>
        {low > 0 && low < last && (
          <>
            <circle cx={x(low)} cy={y(balances[low]!)} r="5" fill="#fff" stroke={CASH.ink} strokeWidth="2" />
            <text x={Math.min(Math.max(x(low), L + 80), W - R - 80)} y={y(balances[low]!) + 22} textAnchor="middle" fontSize="12" fontWeight="600" fill={balances[low]! < minimum ? CASH.red : CASH.ink}>menor saldo {milBrl(balances[low]!)}</text>
          </>
        )}
        {endLabels.map((l) => <text key={l.color} x={x(last) - 6} y={y(l.v) + l.dy} textAnchor="end" fontSize="12" fontWeight="600" fill={l.color}>{milBrl(l.v)}</text>)}
        {hover !== null && <line x1={x(hover)} x2={x(hover)} y1={T} y2={bars ? H - 20 : B} stroke="#8396a8" strokeDasharray="3 3" />}
        {bars && (
          <>
            <line x1={L} x2={W - R} y1={baseBars} y2={baseBars} stroke={CASH.rule} />
            <text x={L - 8} y={baseBars - half + 10} textAnchor="end" fontSize="11" fill={CASH.green}>entra</text>
            <text x={L - 8} y={baseBars + half} textAnchor="end" fontSize="11" fill={CASH.red}>sai</text>
            {days.map((d, i) => (
              <g key={`b${d.date}`}>
                {d.inflow > 0 && <rect x={x(i) - bw / 2} y={baseBars - 1 - fh(d.inflow)} width={bw} height={fh(d.inflow)} rx="2.5" fill={CASH.green} />}
                {d.outflow > 0 && <rect x={x(i) - bw / 2} y={baseBars + 1} width={bw} height={fh(d.outflow)} rx="2.5" fill={CASH.red} fillOpacity=".82" />}
              </g>
            ))}
          </>
        )}
        {days.map((d, i) => (i % labelEvery === 0 || i === last ? (
          <text key={`l${d.date}`} x={x(i)} y={H - 4} textAnchor="middle" fontSize="11" fill={i === 0 ? CASH.blue : CASH.mute} fontWeight={i === 0 ? 600 : 400}>{i === 0 ? "hoje" : n <= 16 ? `${wd(d.date)} ${d.date.slice(8, 10)}` : dm(d.date)}</text>
        ) : null))}
      </svg>
      {h && (
        <div
          className="pointer-events-none absolute top-1 z-10 w-[260px] rounded-lg bg-[#1d2d3e] px-3 py-2.5 text-[12px] leading-[1.5] text-white shadow-lg"
          style={{ left: `clamp(0px, calc(${(x(hover!) / W) * 100}% + 14px), calc(100% - 260px))` }}
        >
          <b className="text-[12.5px]">{wd(h.date)} {dm(h.date)}{hover === 0 ? " · hoje" : ""}</b>
          <p>Saldo previsto <b>{brl.format(h.balance)}</b></p>
          {scenarios && <p className="text-white/70">se cobrar os vencidos {brl.format(scenarios.collect[hover!]!)} · se ninguém pagar {brl.format(scenarios.none[hover!]!)}</p>}
          {h.events.slice(0, 5).map((e) => (
            <p key={e.id} className="flex justify-between gap-2">
              <span className="truncate">{e.title ?? e.label}</span>
              <span className="shrink-0 tabular-nums" style={{ color: e.amount > 0 ? "#9fd7ad" : "#f3a9a9" }}>{e.amount > 0 ? "+" : "−"} {brl.format(Math.abs(e.amount))}</span>
            </p>
          ))}
          {h.events.length > 5 && <p className="text-white/70">+ {h.events.length - 5} lançamentos</p>}
          {!h.events.length && <p className="text-white/70">sem movimento previsto</p>}
          {onPick && h.events.length > 0 && <p className="mt-0.5 text-white/60">clique para ver os lançamentos</p>}
        </div>
      )}
    </div>
  );
}

/** Legenda dos cenários (linha cheia, tracejada e pontilhada). */
export function CashLegend({ scenarios }: { scenarios: boolean }) {
  const item = (color: string, style: string, text: string) => (
    <span className="inline-flex items-center gap-1.5 rounded-full border border-[#d9e1e8] px-2.5 py-0.5 text-[12px] font-semibold text-[#1d2d3e]">
      <i className="inline-block w-3.5" style={{ borderTop: `2.5px ${style} ${color}` }} />
      {text}
    </span>
  );
  return (
    <span className="flex flex-wrap gap-1.5">
      {item(CASH.blue, "solid", "Esperado")}
      {scenarios && item(CASH.green, "dashed", "Se cobrar os vencidos")}
      {scenarios && item(CASH.red, "dotted", "Se ninguém pagar")}
    </span>
  );
}

function niceCeil(v: number) {
  if (v <= 0) return 1000;
  const pow = 10 ** Math.floor(Math.log10(v));
  return Math.ceil(v / (pow / 2)) * (pow / 2);
}

function niceTicks(min: number, max: number) {
  const span = max - min || 1;
  const raw = span / 4;
  const pow = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * pow).find((s) => s >= raw) ?? raw;
  const out: number[] = [];
  for (let v = Math.ceil(min / step) * step; v <= max; v += step) out.push(Math.round(v));
  return out;
}
