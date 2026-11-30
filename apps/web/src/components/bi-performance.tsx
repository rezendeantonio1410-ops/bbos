"use client";

import * as React from "react";
import Link from "next/link";
import { RefreshCw } from "lucide-react";
import { getApiBaseUrl } from "@/lib/api-url";

/**
 * Inteligência · Performance (padrão SAP Analytics Cloud + Oracle Fusion):
 * real × meta × previsão em cada indicador do mês e a ponte da receita
 * (volume, mix de grupos e preço por kg), com valor ao passar o mouse.
 */
type Facet = { value: string; revenue: number; kg: number; available: boolean; selected: boolean };
type Sel = { grupo: string | null; cidade: string | null; produto: string | null; periodo: 30 | 90 | 365 };
type Plan = { actual: number; target: number | null; forecast: number; expectedToday: number | null; gap: number | null; percent: number | null; status: "OK" | "ATTENTION" | "NO_TARGET" };
type BridgeGroup = { group: string; kgBefore: number; kgNow: number; priceBefore: number | null; priceNow: number | null; mix: number; price: number };
type Performance = {
  window: { days: number };
  month: { key: string; dayOfMonth: number; daysInMonth: number };
  unit: { kg: number; pricePerKg: number; materialPerKg: number; otherPerKg: number; marginPerKg: number; greenCostPerKg: number; lossPercent: number; profit: number };
  bottleneck: { key: string; title: string; impact: number; text: string; action: string; href: string } | null;
  filter: { group: string | null; city: string | null; product: string | null; groups: string[]; facets: Record<"group" | "city" | "product", Facet[]> };
  actions: Array<{ key: string; title: string; why: string; how: string; who: string; when: string; impact: number | null; impactLabel: string; link: string; status: string }>;
  bridge: { start: number; end: number; volume: number; mix: number; price: number; other: number; kgBefore: number; kgNow: number; priceBefore: number; priceNow: number; groups: BridgeGroup[] };
  plan: {
    revenue: Plan; volumeKg: Plan;
    marginPercent: { actual: number | null; previous: number | null };
    lossPercent: { actual: number | null; previous: number | null; reference: number };
    green: { days: number | null; runOutAt: string | null; buyBy: string | null; availableKg: number; healthyDays: number };
  };
};

const brl = (n: number) => `R$ ${Math.round(n).toLocaleString("pt-BR")}`;
const brlK = (n: number) => (Math.abs(n) >= 1000 ? `R$ ${(n / 1000).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} mil` : brl(n));
const kg = (n: number) => `${Math.round(n).toLocaleString("pt-BR")} kg`;
const pct = (n: number | null) => (n === null ? "—" : `${n.toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%`);
const ddmm = (iso: string | null) => (iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}` : "—");
const signed = (n: number) => `${n >= 0 ? "+" : "−"}${brlK(Math.abs(n))}`;

export function BiPerformance() {
  const [data, setData] = React.useState<Performance | null>(null);
  const [error, setError] = React.useState("");
  const [sel, setSel] = React.useState<Sel>({ grupo: null, cidade: null, produto: null, periodo: 30 });
  const group = sel.grupo;
  const setGroup = (g: string | null) => setSel((x) => ({ ...x, grupo: g }));
  React.useEffect(() => {
    const params = new URLSearchParams();
    if (sel.grupo) params.set("grupo", sel.grupo);
    if (sel.cidade) params.set("cidade", sel.cidade);
    if (sel.produto) params.set("produto", sel.produto);
    if (sel.periodo !== 30) params.set("periodo", String(sel.periodo));
    const q = params.toString() ? `?${params}` : "";
    void fetch(`${getApiBaseUrl()}/bi/performance${q}`, { credentials: "include", cache: "no-store" })
      .then(async (r) => { if (!r.ok) throw new Error(); setData((await r.json()) as Performance); })
      .catch(() => setError("Não foi possível carregar a performance agora."));
  }, [sel]);
  if (error) return <p role="alert" className="mt-5 rounded-xl bg-red-50 p-4 text-sm text-red-700">{error}</p>;
  if (!data) return <p className="mt-6 flex items-center gap-2 text-sm text-stone-500"><RefreshCw size={15} className="animate-spin" /> Calculando a performance…</p>;

  const { plan, bridge, month } = data;
  const growth = bridge.kgBefore > 0 ? bridge.kgNow / bridge.kgBefore : null;
  const priceChange = bridge.priceBefore > 0 ? Math.round(((bridge.priceNow - bridge.priceBefore) / bridge.priceBefore) * 100) : null;
  const steps = [
    { key: "volume", label: "Mais volume", value: bridge.volume, note: `${kg(bridge.kgBefore)} → ${kg(bridge.kgNow)}` },
    { key: "mix", label: "Mix de clientes", value: bridge.mix, note: "grupos que pagam mais ou menos por kg" },
    { key: "price", label: "Preço por kg", value: bridge.price, note: `R$ ${bridge.priceBefore.toLocaleString("pt-BR")} → R$ ${bridge.priceNow.toLocaleString("pt-BR")}` },
    ...(Math.abs(bridge.other) >= 50 ? [{ key: "other", label: "Itens sem peso", value: bridge.other, note: "acessórios, frete e itens sem kg" }] : []),
  ];
  const biggest = [...steps].sort((a, b) => Math.abs(b.value) - Math.abs(a.value));
  const up = biggest.find((s) => s.value > 0), down = biggest.find((s) => s.value < 0);
  const monthName = new Date(`${month.key}-15T12:00:00Z`).toLocaleDateString("pt-BR", { month: "long" });

  return (
    <section className="mt-5 space-y-3">
      <FilterBar data={data} sel={sel} setSel={setSel} />
      <div className="grid gap-3 xl:grid-cols-[1.3fr_1fr]">
      <div className="rounded-2xl border border-stone-200 bg-white p-5">
        <div className="flex items-start justify-between gap-2"><p className="text-[11.5px] font-extrabold uppercase tracking-[.08em] text-stone-500">Últimos {data.window.days} dias em uma frase</p><Why q={`Por que a receita${describe(sel)} mudou nos últimos ${data.window.days} dias? Explique volume, mix e preço por kg e o que fazer.`} /></div>
        <h2 className="mt-1.5 text-[21px] font-bold leading-snug tracking-tight">
          {growth && growth >= 1.1 ? `Vendemos ${growth.toLocaleString("pt-BR", { maximumFractionDigits: 1 })}× mais café que nos 30 dias anteriores` : growth && growth < 0.9 ? `Vendemos ${Math.round((1 - growth) * 100)}% menos café que nos 30 dias anteriores` : "O volume ficou parecido com os 30 dias anteriores"}
          {priceChange !== null && Math.abs(priceChange) >= 3 ? `, e cada kg saiu ${Math.abs(priceChange)}% ${priceChange < 0 ? "mais barato" : "mais caro"}.` : "."}
        </h2>
        <p className="mt-1 text-[14px] text-stone-600">
          {up && <>O que mais puxou: <b>{up.label.toLowerCase()} ({signed(up.value)})</b>. </>}
          {down && <>O que mais segurou: <b>{down.label.toLowerCase()} ({signed(down.value)})</b>. </>}
          {plan.revenue.target ? <>No ritmo atual, {monthName} fecha em <b>{brlK(plan.revenue.forecast)}</b>{plan.revenue.gap ? <>, {brlK(plan.revenue.gap)} abaixo da meta.</> : <> e bate a meta.</>}</> : null}
        </p>
      </div>
      {data.bottleneck ? (
        <div className="rounded-2xl border border-l-[5px] border-stone-200 border-l-amber-600 bg-white p-5">
          <p className="text-[11.5px] font-extrabold uppercase tracking-[.08em] text-stone-500">Gargalo do mês · o que mais limita o lucro</p>
          <p className="mt-1 text-[21px] font-bold">{data.bottleneck.title}</p>
          <p className="mt-1 text-[14px] text-stone-600">{data.bottleneck.text}</p>
          <div className="mt-3 flex flex-wrap gap-2"><Link href={data.bottleneck.href} className="inline-flex min-h-10 items-center rounded-xl bg-stone-900 px-4 text-[13px] font-bold text-white">{data.bottleneck.action}</Link><Why q={`O gargalo do mês é "${data.bottleneck.title}". Por quê, quanto custa e qual o plano para resolver esta semana?`} /></div>
        </div>
      ) : (
        <div className="rounded-2xl border border-l-[5px] border-stone-200 border-l-[#1f6b4f] bg-white p-5">
          <p className="text-[11.5px] font-extrabold uppercase tracking-[.08em] text-stone-500">Gargalo do mês</p>
          <p className="mt-1 text-[19px] font-bold">Nenhum fator segurando o lucro agora</p>
          <p className="mt-1 text-[14px] text-stone-600">Volume, preço, perda de torra e café verde estão dentro do esperado. Use o simulador para testar o próximo passo.</p>
        </div>
      )}
      </div>

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
        <Bullet title="Faturamento do mês" value={brlK(plan.revenue.actual)} sub={plan.revenue.target ? `meta ${brlK(plan.revenue.target)} · fecha em ${brlK(plan.revenue.forecast)}` : `fecha em ${brlK(plan.revenue.forecast)} · sem meta`}
          fill={plan.revenue.target ? plan.revenue.actual / plan.revenue.target : 0} today={plan.revenue.target && plan.revenue.expectedToday ? plan.revenue.expectedToday / plan.revenue.target : null} forecast={plan.revenue.target ? plan.revenue.forecast / plan.revenue.target : null}
          left={plan.revenue.percent !== null ? `${plan.revenue.percent}% feito` : "defina a meta na Central"} chip={plan.revenue.status === "OK" ? ["bate a meta", "ok"] : plan.revenue.gap ? [`falta ${brlK(plan.revenue.gap)}`, "am"] : null} href="/vendas/visao-geral" />
        <Bullet title="Volume do mês" value={kg(plan.volumeKg.actual)} sub={plan.volumeKg.target ? `meta ${kg(plan.volumeKg.target)} · fecha em ${kg(plan.volumeKg.forecast)}` : `fecha em ${kg(plan.volumeKg.forecast)} · sem meta`}
          fill={plan.volumeKg.target ? plan.volumeKg.actual / plan.volumeKg.target : 0} today={plan.volumeKg.target && plan.volumeKg.expectedToday ? plan.volumeKg.expectedToday / plan.volumeKg.target : null} forecast={plan.volumeKg.target ? plan.volumeKg.forecast / plan.volumeKg.target : null}
          left={plan.volumeKg.percent !== null ? `${plan.volumeKg.percent}% feito` : "defina a meta na Central"} chip={plan.volumeKg.status === "OK" ? ["bate a meta", "ok"] : plan.volumeKg.gap ? [`falta ${kg(plan.volumeKg.gap)}`, "am"] : null} href="/vendas/online" />
        <Bullet title="Margem bruta · 30 dias" value={pct(plan.marginPercent.actual)} sub={`antes ${pct(plan.marginPercent.previous)} · sem meta definida`}
          fill={(plan.marginPercent.actual ?? 0) / 100} today={plan.marginPercent.previous !== null ? plan.marginPercent.previous / 100 : null} forecast={null}
          left={plan.marginPercent.actual !== null && plan.marginPercent.previous !== null ? `${plan.marginPercent.actual >= plan.marginPercent.previous ? "▲" : "▼"} ${Math.abs(plan.marginPercent.actual - plan.marginPercent.previous).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} pts` : ""} chip={null} href="/bi?aba=margem" />
        <Bullet title="Perda de torra · 30 dias" value={pct(plan.lossPercent.actual)} sub={`referência até ${plan.lossPercent.reference}%`}
          fill={(plan.lossPercent.actual ?? 0) / 30} today={plan.lossPercent.reference / 30} forecast={null}
          left="escala 0–30%" chip={plan.lossPercent.actual === null ? null : plan.lossPercent.actual <= plan.lossPercent.reference ? ["dentro", "ok"] : ["acima", "rd"]} href="/producao/visao-geral" />
        <Bullet title="Café verde" value={plan.green.days === null ? "—" : `~${plan.green.days} dias`} sub={`${kg(plan.green.availableKg)} livres · saudável ${plan.green.healthyDays} dias`}
          fill={plan.green.days === null ? 0 : Math.min(1, plan.green.days / 60)} today={plan.green.healthyDays / 60} forecast={null} tone={plan.green.days !== null && plan.green.days < plan.green.healthyDays ? "am" : "g"}
          left={plan.green.runOutAt ? `até ~${ddmm(plan.green.runOutAt)}` : ""} chip={plan.green.days === null ? null : plan.green.days < 15 ? ["comprar já", "rd"] : plan.green.days < plan.green.healthyDays ? [`comprar até ${ddmm(plan.green.buyBy)}`, "am"] : ["em dia", "ok"]} href="/cafe-verde/visao-geral" />
      </div>
      <p className="-mt-1 text-[12px] text-stone-500">Barra = feito · traço preto = onde deveria estar hoje (meta) ou referência · traço tracejado = onde o mês fecha no ritmo atual. Clique para ver o detalhe.</p>

      <div className="grid gap-3 xl:grid-cols-[1.4fr_1fr]">
        <div className="rounded-2xl border border-stone-200 bg-white p-5">
          <div className="flex items-start justify-between gap-2"><h3 className="text-[17px] font-bold">Ponte do resultado · receita</h3><Why q={`Explique a ponte da receita${describe(sel)} nos últimos ${data.window.days} dias: quanto veio de volume, de mix de clientes e de preço por kg, e quais clientes puxaram cada efeito.`} /></div>
          <p className="text-[12.5px] text-stone-500">Últimos {data.window.days} dias contra os {data.window.days} anteriores, com Mercado Livre. Cada degrau é quanto aquele fator somou ou tirou. Passe o mouse.</p>
          <Waterfall start={bridge.start} end={bridge.end} steps={steps} target={plan.revenue.target} />
        </div>
        <div className="rounded-2xl border border-stone-200 bg-white p-5">
          <h3 className="text-[17px] font-bold">De onde veio · por grupo</h3>
          <p className="text-[12.5px] text-stone-500">Kg e preço por kg de cada grupo. Clique num grupo para ver a página só dele.</p>
          <table className="mt-3 w-full text-[13px]">
            <thead><tr className="text-left text-[11px] uppercase tracking-wider text-stone-500"><th className="pb-2">Grupo</th><th className="pb-2 text-right">Kg</th><th className="pb-2 text-right">R$/kg</th><th className="pb-2 text-right">Efeito</th></tr></thead>
            <tbody>
              {bridge.groups.map((g) => (
                <tr key={g.group} onClick={() => setGroup(group === g.group ? null : g.group)} className={`cursor-pointer border-t border-stone-100 hover:bg-stone-50 ${group === g.group ? "bg-[#eef4f1]" : ""}`} title="Clique para ver a página só deste grupo">
                  <td className="py-2 pr-2 font-semibold text-[#1f6b4f] underline decoration-dotted underline-offset-2">{g.group}</td>
                  <td className="py-2 text-right tabular-nums text-stone-600">{Math.round(g.kgBefore)} → <b className="text-stone-900">{Math.round(g.kgNow)}</b></td>
                  <td className="py-2 text-right tabular-nums text-stone-600">{g.priceBefore === null ? "novo" : g.priceBefore.toLocaleString("pt-BR", { maximumFractionDigits: 1 })} → <b className="text-stone-900">{g.priceNow === null ? "—" : g.priceNow.toLocaleString("pt-BR", { maximumFractionDigits: 1 })}</b></td>
                  <td className={`py-2 text-right font-bold tabular-nums ${g.mix + g.price >= 0 ? "text-[#1f6b4f]" : "text-red-700"}`}>{signed(g.mix + g.price)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <Link href="/vendas/online" className="mt-3 inline-block text-[13px] font-bold text-[#1f6b4f]">Ver vendas por canal →</Link>
        </div>
      </div>

      <UnitStrip unit={data.unit} gapKg={plan.revenue.gap && data.unit.pricePerKg ? plan.revenue.gap / data.unit.pricePerKg : null} />
      <Simulator unit={data.unit} target={plan.revenue.target} />
      <Actions actions={data.actions} />
    </section>
  );
}

function Bullet({ title, value, sub, fill, today, forecast, left, chip, href, tone = "g" }: {
  title: string; value: string; sub: string; fill: number; today: number | null; forecast: number | null; left: string;
  chip: [string, "ok" | "am" | "rd"] | null; href: string; tone?: "g" | "am";
}) {
  const clamp = (n: number) => `${Math.max(0, Math.min(100, n * 100))}%`;
  const CHIP = { ok: "bg-[#e5f2eb] text-[#1f6b4f]", am: "bg-amber-50 text-amber-800", rd: "bg-red-50 text-red-700" };
  return (
    <Link href={href} className="block rounded-2xl border border-stone-200 bg-white p-4 transition hover:border-stone-300 hover:shadow-sm">
      <div className="flex items-start justify-between gap-1"><p className="text-[11px] font-extrabold uppercase tracking-[.08em] text-stone-500">{title}</p><Why small q={`${title}: está em ${value} (${sub}). Por quê, e o que fazer para melhorar?`} /></div>
      <p className="mt-1 text-[24px] font-extrabold tracking-tight">{value}</p>
      <p className="text-[12px] text-stone-500">{sub}</p>
      <div className="relative mb-1.5 mt-3 h-3 rounded-md bg-stone-100">
        <i className="absolute inset-y-0 left-0 rounded-md" style={{ width: clamp(fill), background: tone === "am" ? "#b7791f" : "#1f6b4f" }} />
        {forecast !== null && <em className="absolute inset-y-0.5 border-l-2 border-dashed border-amber-600" style={{ left: clamp(forecast) }} />}
        {today !== null && <u className="absolute -inset-y-1 w-0.5 bg-stone-900" style={{ left: clamp(today) }} />}
      </div>
      <div className="flex items-center justify-between gap-2 text-[11.5px] text-stone-500"><span>{left}</span>{chip && <span className={`rounded-full px-2 py-0.5 font-bold ${CHIP[chip[1]]}`}>{chip[0]}</span>}</div>
    </Link>
  );
}

function Waterfall({ start, end, steps, target }: { start: number; end: number; steps: Array<{ key: string; label: string; value: number; note: string }>; target: number | null }) {
  const [tip, setTip] = React.useState<{ x: number; y: number; text: string } | null>(null);
  const bars = [{ key: "start", label: "Período anterior", value: start, note: "", base: true }, ...steps.map((s) => ({ ...s, base: false })), { key: "end", label: "Período atual", value: end, note: "", base: true }];
  let acc = 0;
  const geo = bars.map((b) => {
    let from = 0, to = b.value;
    if (b.base) acc = b.value; else { from = acc; to = acc + b.value; acc = to; }
    return { ...b, from, to };
  });
  const top = Math.max(...geo.map((g) => Math.max(g.from, g.to)), target ?? 0) * 1.12 || 1;
  const W = 680, H = 300, L = 52, B = 240, T = 22, n = geo.length, gap = 18, bw = (W - L - 12 - gap * (n - 1)) / n;
  const y = (v: number) => B - (Math.max(0, v) / top) * (B - T);
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((f) => Math.round((top / 1.12) * f / 1000) * 1000);
  return (
    <div className="relative mt-2" onMouseLeave={() => setTip(null)}>
      <svg viewBox={`0 0 ${W} ${H}`} className="block h-auto w-full" role="img" aria-label="Ponte da receita">
        {[...new Set(ticks)].map((t) => <g key={t}><line x1={L} x2={W - 8} y1={y(t)} y2={y(t)} stroke="#eef0ef" /><text x={L - 8} y={y(t) + 4} textAnchor="end" fontSize="11" fill="#8a908d">{t >= 1000 ? `${t / 1000}k` : t}</text></g>)}
        {target ? <><line x1={L} x2={W - 8} y1={y(target)} y2={y(target)} stroke="#b7791f" strokeDasharray="4 3" strokeWidth="1.6" /><text x={L + 4} y={y(target) - 6} fontSize="11" fontWeight="700" fill="#8a5a00">meta do mês {brlK(target)}</text></> : null}
        {geo.map((g, i) => {
          const x = L + i * (bw + gap);
          const y1 = y(Math.max(g.from, g.to)), h = Math.max(2, Math.abs(y(g.from) - y(g.to)));
          const fill = g.base ? "#1f6b4f" : g.value >= 0 ? "#7fb39a" : "#c9534a";
          const text = g.base ? `${g.label}: ${brl(g.value)}` : `${g.label}: ${signed(g.value)}${g.note ? ` · ${g.note}` : ""}`;
          return (
            <g key={g.key} onMouseMove={(e) => { const r = (e.currentTarget.ownerSVGElement as SVGSVGElement).getBoundingClientRect(); setTip({ x: e.clientX - r.left, y: e.clientY - r.top, text }); }} onClick={(e) => { const r = (e.currentTarget.ownerSVGElement as SVGSVGElement).getBoundingClientRect(); setTip({ x: e.clientX - r.left, y: e.clientY - r.top, text }); }}>
              <rect x={x} y={0} width={bw} height={H} fill="transparent" />
              <rect x={x} y={y1} width={bw} height={h} rx="5" fill={fill} />
              <text x={x + bw / 2} y={y1 - 7} textAnchor="middle" fontSize="12.5" fontWeight="800" fill="#111413">{g.base ? brlK(g.value) : signed(g.value)}</text>
              <text x={x + bw / 2} y={B + 18} textAnchor="middle" fontSize="11.5" fill="#3d4441">{g.label}</text>
              {g.note && <text x={x + bw / 2} y={B + 33} textAnchor="middle" fontSize="10" fill="#8a908d">{g.note.length > 26 ? `${g.note.slice(0, 25)}…` : g.note}</text>}
              {i < geo.length - 1 && <line x1={x + bw} x2={x + bw + gap} y1={y(g.to)} y2={y(g.to)} stroke="#9aa09d" strokeDasharray="3 3" />}
            </g>
          );
        })}
      </svg>
      {tip && <div className="pointer-events-none absolute z-10 -translate-x-1/2 -translate-y-full whitespace-nowrap rounded-lg bg-stone-900 px-2.5 py-1.5 text-[12px] font-bold text-white shadow" style={{ left: tip.x, top: tip.y - 8 }}>{tip.text}</div>}
    </div>
  );
}

function UnitStrip({ unit, gapKg }: { unit: Performance["unit"]; gapKg: number | null }) {
  const money = (n: number) => `R$ ${n.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  const cells: Array<[string, string, string, boolean?]> = [
    ["Receita por kg", money(unit.pricePerKg), "média dos últimos 30 dias"],
    ["Matéria-prima por kg", money(unit.materialPerKg), `verde ${money(unit.greenCostPerKg)} ÷ ${100 - unit.lossPercent}% que sobra`],
    ["Outros custos por kg", money(unit.otherPerKg), "embalagem e demais custos do produto"],
    ["Margem por kg", money(unit.marginPerKg), "o que cada kg vendido deixa", true],
    ["Kg para bater a meta", gapKg && gapKg > 0 ? `+${Math.ceil(gapKg)} kg` : "meta no ritmo", gapKg && gapKg > 0 ? "no preço médio atual" : "nada a recuperar"],
  ];
  return (
    <div className="grid overflow-hidden rounded-2xl border border-stone-200 bg-white sm:grid-cols-2 xl:grid-cols-5">
      {cells.map(([label, value, note, good]) => (
        <div key={label} className="border-b border-stone-100 p-4 xl:border-b-0 xl:border-r last:border-r-0">
          <p className="text-[11px] font-extrabold uppercase tracking-[.08em] text-stone-500">{label}</p>
          <p className={`mt-1 text-[22px] font-extrabold tracking-tight ${good ? "text-[#1f6b4f]" : ""}`}>{value}</p>
          <p className="text-[12px] text-stone-500">{note}</p>
        </div>
      ))}
    </div>
  );
}

/** Simulador "e se?" (SAP/Power BI): lucro de 30 dias = kg × (preço − verde ÷ (1 − perda) − outros). */
function Simulator({ unit, target }: { unit: Performance["unit"]; target: number | null }) {
  const [kgV, setKg] = React.useState(Math.round(unit.kg));
  const [price, setPrice] = React.useState(unit.pricePerKg);
  const [loss, setLoss] = React.useState(unit.lossPercent);
  const [green, setGreen] = React.useState(unit.greenCostPerKg);
  const calc = (k: number, p: number, l: number, g: number) => k * (p - g / (1 - l / 100) - unit.otherPerKg);
  const base = calc(Math.round(unit.kg), unit.pricePerKg, unit.lossPercent, unit.greenCostPerKg);
  const profit = calc(kgV, price, loss, green);
  const revenue = kgV * price;
  const margin = revenue > 0 ? (profit / revenue) * 100 : 0;
  const baseMargin = Math.round(unit.kg) * unit.pricePerKg > 0 ? (base / (Math.round(unit.kg) * unit.pricePerKg)) * 100 : 0;
  const d = profit - base, dm = margin - baseMargin;
  const reset = () => { setKg(Math.round(unit.kg)); setPrice(unit.pricePerKg); setLoss(unit.lossPercent); setGreen(unit.greenCostPerKg); };
  const fmt = (n: number, dec = 2) => n.toLocaleString("pt-BR", { minimumFractionDigits: dec, maximumFractionDigits: dec });
  const sliders: Array<[string, number, (n: number) => void, number, number, number, string]> = [
    ["Volume vendido (30 dias)", kgV, setKg, Math.max(50, Math.round(unit.kg * 0.4)), Math.round(unit.kg * 2.2) + 50, 1, `${kgV} kg`],
    ["Preço médio por kg", price, setPrice, Math.max(30, Math.round(unit.pricePerKg * 0.6)), Math.round(unit.pricePerKg * 1.6), 0.1, `R$ ${fmt(price)}`],
    ["Perda de torra", loss, setLoss, 8, 25, 0.5, `${fmt(loss, 1)}%`],
    ["Café verde por kg", green, setGreen, Math.max(10, Math.round(unit.greenCostPerKg * 0.6)), Math.round(unit.greenCostPerKg * 1.6), 0.05, `R$ ${fmt(green)}`],
  ];
  if (!unit.kg || !unit.pricePerKg) return null;
  return (
    <div className="rounded-2xl border border-stone-200 bg-white p-5">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="text-[17px] font-bold">Simulador · e se?</h3>
        <button type="button" onClick={reset} className="rounded-lg border border-stone-200 px-3 py-1 text-[12.5px] font-bold text-stone-600">Voltar ao real</button>
      </div>
      <p className="text-[12.5px] text-stone-500">Arraste e veja o lucro bruto de 30 dias mudar. Parte do real: {Math.round(unit.kg)} kg × R$ {fmt(unit.pricePerKg)} − matéria-prima − outros R$ {fmt(unit.otherPerKg)}/kg.</p>
      <div className="mt-3 grid gap-5 lg:grid-cols-[1.3fr_1fr]">
        <div className="space-y-4">
          {sliders.map(([label, value, set, min, max, step, shown]) => (
            <label key={label} className="block">
              <span className="flex justify-between text-[13.5px] font-semibold"><span>{label}</span><b className="tabular-nums">{shown}</b></span>
              <input type="range" min={min} max={max} step={step} value={value} onChange={(e) => set(Number(e.target.value))} className="mt-1 w-full accent-[#1f6b4f]" />
            </label>
          ))}
        </div>
        <div className="grid content-start gap-3">
          <div className="rounded-2xl bg-stone-50 p-4"><p className="text-[11px] font-extrabold uppercase tracking-[.08em] text-stone-500">Lucro bruto · 30 dias</p><p className="text-[30px] font-extrabold tracking-tight">{brl(profit)}</p><p className={`text-[13px] font-bold ${d >= 0 ? "text-[#1f6b4f]" : "text-red-700"}`}>{Math.abs(d) < 1 ? "igual ao real" : `${d > 0 ? "▲ +" : "▼ −"}${brl(Math.abs(d)).slice(3)} vs real`}</p></div>
          <div className="rounded-2xl bg-stone-50 p-4"><p className="text-[11px] font-extrabold uppercase tracking-[.08em] text-stone-500">Margem</p><p className="text-[30px] font-extrabold tracking-tight">{Math.round(margin)}%</p><p className={`text-[13px] font-bold ${dm >= 0 ? "text-[#1f6b4f]" : "text-red-700"}`}>{Math.abs(dm) < 0.05 ? "igual ao real" : `${dm > 0 ? "▲ +" : "▼ "}${fmt(dm, 1)} pts`}</p></div>
          <p className="text-[12.5px] text-stone-600">Receita de 30 dias simulada: {brl(revenue)}{target ? (revenue >= target ? " · acima da meta mensal." : ` · ${brl(target - revenue)} abaixo da meta mensal.`) : "."}</p>
        </div>
      </div>
    </div>
  );
}

/** "Por que isso?" (Power BI): abre a BISU já com a pergunta sobre o número. */
function Why({ q, small }: { q: string; small?: boolean }) {
  return (
    <button type="button" onClick={(e) => { e.preventDefault(); e.stopPropagation(); window.dispatchEvent(new CustomEvent("bisu:ask", { detail: q })); }}
      className={`shrink-0 rounded-full border border-stone-200 bg-white font-bold text-[#1f6b4f] hover:bg-[#eef4f1] ${small ? "px-2 py-0.5 text-[11px]" : "px-3 py-1 text-[12px]"}`} title="Perguntar à BISU">
      {small ? "Por quê?" : "Por que isso?"}
    </button>
  );
}

/** Alertas com dono (Oracle): o que fazer, quem faz, quando e quanto vale, em ordem de impacto. */
function Actions({ actions }: { actions: Performance["actions"] }) {
  if (!actions.length) return null;
  return (
    <div className="rounded-2xl border border-stone-200 bg-white p-5">
      <div className="flex flex-wrap items-baseline justify-between gap-2"><h3 className="text-[17px] font-bold">Alertas com dono · o que fazer para chegar ao máximo</h3><span className="text-[11px] font-extrabold uppercase tracking-[.08em] text-stone-500">em ordem de impacto</span></div>
      <ul className="mt-2">
        {actions.map((a) => (
          <li key={a.key} className="grid grid-cols-[6px_1fr] gap-3 border-t border-stone-100 py-3 first:border-t-0 sm:grid-cols-[6px_1fr_auto] sm:items-center">
            <i className="self-stretch rounded" style={{ background: a.status === "DONE" ? "#1f6b4f" : (a.impact ?? 0) >= 3000 ? "#b42318" : "#b7791f" }} />
            <div>
              <p className="font-bold">{a.title}{a.status === "DONE" && <span className="ml-2 rounded-full bg-[#e5f2eb] px-2 py-0.5 text-[11px] font-bold text-[#1f6b4f]">feito</span>}</p>
              <p className="text-[12.5px] text-stone-500">{a.why} · <b className="text-stone-700">Dono: {a.who}</b> · {a.when} · {a.impactLabel}</p>
            </div>
            <div className="col-start-2 flex flex-wrap gap-2 sm:col-start-3">
              <Link href={a.link} className="inline-flex min-h-9 items-center rounded-lg bg-stone-900 px-3 text-[12.5px] font-bold text-white">{a.how.length > 34 ? "Abrir" : a.how.replace(/\.$/, "")}</Link>
              <Why small q={`Sobre a ação "${a.title}": por que ela importa agora, quanto vale e como fazer passo a passo?`} />
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}

const describe = (s: Sel) => [s.grupo && ` de ${s.grupo}`, s.cidade && ` em ${s.cidade}`, s.produto && ` do ${s.produto}`].filter(Boolean).join("") || "";

/**
 * Barra de filtros associativa (padrão Qlik): período, grupo, cidade e produto.
 * Em cada lista, o que não tem venda com os outros filtros aparece apagado.
 */
function FilterBar({ data, sel, setSel }: { data: Performance; sel: Sel; setSel: React.Dispatch<React.SetStateAction<Sel>> }) {
  const f = data.filter.facets;
  const [showLists, setShowLists] = React.useState(false);
  const active = [sel.grupo && ["grupo", sel.grupo], sel.cidade && ["cidade", sel.cidade], sel.produto && ["produto", sel.produto]].filter(Boolean) as Array<[keyof Sel, string]>;
  const pick = (key: keyof Sel, list: Facet[], label: string) => (
    <label className="flex flex-col gap-0.5 text-[11px] font-bold text-stone-500">
      {label}
      <select value={(sel[key] as string | null) ?? ""} onChange={(e) => setSel((x) => ({ ...x, [key]: e.target.value || null }))}
        className={`min-w-[170px] rounded-lg border px-2.5 py-1.5 text-[13px] font-semibold ${sel[key] ? "border-stone-900 bg-stone-900 text-white" : "border-stone-300 bg-white text-stone-800"}`}>
        <option value="">Todos</option>
        {list.map((o) => <option key={o.value} value={o.value} disabled={!o.available && !o.selected} style={{ color: o.available ? undefined : "#a8adab" }}>{o.value}{o.available ? ` · ${brlK(o.revenue)}` : " · sem venda"}</option>)}
      </select>
    </label>
  );
  return (
    <div className="rounded-2xl border border-stone-200 bg-white p-3.5">
      <div className="flex flex-wrap items-end gap-3">
        <div className="flex flex-col gap-0.5 text-[11px] font-bold text-stone-500">
          Período
          <div className="inline-flex rounded-lg bg-stone-100 p-[3px]" role="group" aria-label="Período">
            {([30, 90, 365] as const).map((d) => <button key={d} type="button" aria-pressed={sel.periodo === d} onClick={() => setSel((x) => ({ ...x, periodo: d }))} className={`rounded-md px-3 py-1 text-[12.5px] font-bold ${sel.periodo === d ? "bg-white text-stone-900 shadow-sm" : "text-stone-500"}`}>{d === 365 ? "Ano" : `${d} dias`}</button>)}
          </div>
        </div>
        {pick("grupo", f.group, "Grupo")}
        {pick("cidade", f.city, "Cidade")}
        {pick("produto", f.product, "Produto")}
        {active.length > 0 && <button type="button" onClick={() => setSel((x) => ({ ...x, grupo: null, cidade: null, produto: null }))} className="mb-0.5 text-[12.5px] font-bold text-[#1f6b4f]">Limpar tudo</button>}
      </div>
      {active.length > 0 && (
        <div className="mt-2.5 flex flex-wrap items-center gap-2">
          {active.map(([k, v]) => <button key={k} type="button" onClick={() => setSel((x) => ({ ...x, [k]: null }))} className="inline-flex items-center gap-1.5 rounded-full bg-[#e5f2eb] px-3 py-1 text-[12.5px] font-bold text-[#1f6b4f]">{v} <span aria-hidden>×</span><span className="sr-only">remover filtro</span></button>)}
          <span className="text-[12px] text-stone-500">Ponte, faturamento, volume e as listas seguem o filtro. Margem, perda, café verde, números por kg e simulador são da empresa toda nos últimos 30 dias.</span>
        </div>
      )}
      {/* Listas rápidas ficam recolhidas para a tela não poluir; abrem num clique. */}
      <button type="button" aria-expanded={showLists} onClick={() => setShowLists((v) => !v)} className="mt-2.5 text-[12.5px] font-bold text-[#1f6b4f]">
        {showLists ? "Esconder cidades e produtos ▴" : "Ver cidades e produtos ▾"}
      </button>
      {showLists && (
        <div className="mt-2 grid gap-2 md:grid-cols-2">
          <QuickList title="Cidades" items={f.city} onPick={(v) => setSel((x) => ({ ...x, cidade: x.cidade === v ? null : v }))} />
          <QuickList title="Produtos" items={f.product} onPick={(v) => setSel((x) => ({ ...x, produto: x.produto === v ? null : v }))} />
        </div>
      )}
    </div>
  );
}

/** Lista clicável (padrão Qlik): clicar filtra a página; o que não tem venda fica apagado. */
function QuickList({ title, items, onPick }: { title: string; items: Facet[]; onPick: (v: string) => void }) {
  const max = Math.max(...items.map((i) => i.revenue), 1);
  return (
    <div>
      <p className="text-[11px] font-extrabold uppercase tracking-[.08em] text-stone-500">{title} · clique para filtrar</p>
      <div className="mt-1 flex max-h-[132px] flex-wrap gap-1.5 overflow-y-auto">
        {items.slice(0, 16).map((i) => (
          <button key={i.value} type="button" onClick={() => onPick(i.value)} disabled={!i.available && !i.selected} title={i.available ? brl(i.revenue) : "sem venda com os filtros atuais"}
            className={`relative overflow-hidden rounded-lg border px-2.5 py-1 text-[12px] font-semibold ${i.selected ? "border-stone-900 bg-stone-900 text-white" : i.available ? "border-stone-200 bg-white text-stone-800 hover:border-stone-400" : "border-stone-100 bg-stone-50 text-stone-300"}`}>
            {!i.selected && i.available && <i className="absolute inset-y-0 left-0 bg-[#e5f2eb]" style={{ width: `${(i.revenue / max) * 100}%` }} />}
            <span className="relative">{i.value}</span>
          </button>
        ))}
      </div>
    </div>
  );
}
