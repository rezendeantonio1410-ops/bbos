"use client";

import { SolutionAlerts } from "./solution-alerts";
import { PlanCard } from "@/components/plan-chart";
import * as React from "react";
import Link from "next/link";
import { getApiBaseUrl } from "@/lib/api-url";
import type { SnoozeAction } from "@/lib/command-center-v6";
import { cashScenarios, type ForecastDay, type ForecastWeek } from "@/lib/cash-forecast";
import type { CashFlowLine } from "@/lib/finance-cashflow";
import { CASH, CashBalanceChart, CashLegend, milBrl } from "./cash-balance-chart";
import {
  GROUP_SHORT,
  cashFreshness,
  cautiousProjection,
  closedAverage,
  dayReference,
  compact,
  founderPhotos,
  goalProgress,
  groupBars,
  journeyStations,
  marginTrust,
  monthProjection,
  pctChange,
  trendLine,
  type Bar,
  type DayGroups,
} from "@/lib/central-clean";
import { DayRing, Decisions, Journey, TodaySales, type CleanToday } from "./central-clean";

const todayIsoSp = () => new Date(Date.now() - 3 * 3_600_000).toISOString().slice(0, 10);
import type { CenterTask } from "./command-center-v4";
import type { TodayTask } from "./command-center-today";

type MonthGroups = { key: string; total: number; groups: Array<{ name: string; revenue: number; orders: number }> };
export type GroupsData = {
  since: string;
  days: DayGroups[];
  month: { key: string; total: number; orders: number; previousTotal: number; groups: Array<{ name: string; revenue: number; orders: number }>; volumeKg?: number; volumeUnknownItems?: number; large?: { threshold: number; count: number; total: number; kg: number }; previousLarge?: { count: number; total: number } };
  months: MonthGroups[];
  year: { key: string; total: number; months: Array<{ key: string; total: number }>; volumeKg?: number; volumeMonths?: Array<{ key: string; kg: number; marketplaceKg: number; unknownItems: number }> };
  roast: Array<{ key: string; kg: number; green: number; batches: number }>;
  roastSamePeriod?: { key: string; until: string; kg: number; batches: number };
};
type Level = "all" | "E" | "T" | "O";

const brl = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 0 });
const brl2 = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
const kg = (v: number) => `${Math.round(v).toLocaleString("pt-BR")} kg`;
/** Valor em R$ mil para eixos e rótulos de gráfico (o título do eixo diz "R$ mil"). */
const mil = (v: number) => (v / 1000).toLocaleString("pt-BR", { maximumFractionDigits: 1 });
const card = "rounded-[8px] border border-[#e6e6e3] bg-white";
/** Direção "Torra": cores da torra nos gráficos (claro → escuro) e cobre nos links. */
const ROAST = ["#2f1d13", "#5e3a24", "#9a6a45", "#cfab86", "#eadbc6"];
const COPPER = "#9a4a22";
const ESPRESSO = "#2f1d13";
const PLEX = { fontFamily: '"IBM Plex Sans", Inter, ui-sans-serif, system-ui, sans-serif' };
const label = "text-[12px] font-semibold uppercase tracking-[.07em] text-stone-500";
const MONTH_SHORT = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
const monthShort = (key: string) => MONTH_SHORT[Number(key.slice(5, 7)) - 1] ?? key;
const ddmm = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;
const LEVEL_KEY = "bbos.center.level";

/**
 * Central de comando em três níveis (SAP / Oracle / Microsoft): Estratégico
 * (como está a empresa), Tático (o que precisa de atenção nesta semana) e
 * Operacional (o que fazer hoje). Cada número aparece uma vez e cada cartão
 * leva ao detalhe.
 */

export function CentralLevels(props: {
  greeting: string;
  firstName: string;
  dateLabel: string;
  tasks: TodayTask[];
  onAct: (task: CenterTask, action: SnoozeAction | "DISMISS") => Promise<boolean>;
  today: CleanToday | null;
  month: { key: string; revenue: number; previousRevenue: number; goal: number | null; volumeGoalKg: number | null; dayOfMonth: number; daysInMonth: number };
  margin: {
    percent: number | null; coverage: number;
    full?: { contribution: number; missing: string[]; parts: Array<{ key: string; label: string; amount: number | null; note?: string }> } | null;
  };
  cash: { balance: number | null; asOf: string | null; statementBalance?: number | null; weeks: ForecastWeek[] | null; minimum: number; /** undefined = sem acesso ao Financeiro; null = sem extrato. */ forecast?: CashForecastView | null };
  week: { green: { days: number | null | undefined; freeKg: number }; receive14: { amount: number; count: number }; pay14: { amount: number; count: number }; overdue: { amount: number; count: number; oldestDays?: number } };
  journey: { greenDays: number | null | undefined; roastBehindKg: number; late: number };
  canSeeBi: boolean;
  canSetGoal: boolean;
  onSaveGoal: (month: string, patch: { salesTarget?: number | null; volumeTargetKg?: number | null }) => Promise<string | null>;
  newMenu: React.ReactNode;
  freshness: string;
}) {
  const { canSeeBi } = props;
  const photos = founderPhotos(props.firstName);
  const [level, setLevel] = React.useState<Level>("all");
  React.useEffect(() => {
    try { const saved = window.localStorage.getItem(LEVEL_KEY) as Level | null; if (saved && ["all", "E", "T", "O"].includes(saved)) setLevel(saved); } catch { /* opcional */ }
  }, []);
  const choose = (next: Level) => { setLevel(next); try { window.localStorage.setItem(LEVEL_KEY, next); } catch { /* opcional */ } };
  const [groups, setGroups] = React.useState<GroupsData | null>(null);
  React.useEffect(() => {
    if (!canSeeBi) return;
    void fetch(`${getApiBaseUrl()}/command-center/sales-groups`, { credentials: "include", cache: "no-store" })
      .then(async (r) => (r.ok ? ((await r.json()) as GroupsData) : null))
      .then(setGroups)
      .catch(() => setGroups(null));
  }, [canSeeBi]);
  const show = (l: Level) => level === "all" || level === l;
  // Fila online (Mercado Livre e loja) vem do mesmo cartão "Vendas online · para despachar".
  const [onlineShip, setOnlineShip] = React.useState<{ count: number; late: number } | null>(null);
  const shipping = props.today?.shipping;
  const stations = journeyStations(onlineShip && shipping?.bbos !== undefined
    ? { ...props.journey, toShip: shipping.bbos, online: onlineShip.count, onlineLate: onlineShip.late }
    : { ...props.journey, toShip: shipping?.toShip ?? 0 });
  const levels: Array<[Level, string]> = canSeeBi ? [["all", "Tudo"], ["E", "Estratégico"], ["T", "Tático"], ["O", "Operacional"]] : [["all", "Tudo"], ["T", "Tático"], ["O", "Operacional"]];

  return (
    <div className="-mx-1 pb-24 text-[#1d1611] tabular-nums" style={PLEX}>
      {/* A foto fica numa camada própria (com o corte arredondado) para que o
          menu "+ Novo" possa abrir por cima da página sem ser cortado. */}
      <header className="relative z-20 rounded-[10px] text-white">
        <div aria-hidden className="absolute inset-0 overflow-hidden rounded-[10px] bg-[#2a2219] bg-cover bg-[center_62%]" style={{ backgroundImage: "url(/brand/story/parana-dia-amanhecer.webp)" }}>
          <div className="absolute inset-0 bg-gradient-to-r from-[#18100a]/85 via-[#18100a]/45 to-[#18100a]/20" />
        </div>
        <div className="relative flex min-h-[104px] flex-wrap items-center justify-between gap-3 px-5 py-4 sm:px-6">
          <div className="flex items-center gap-3.5">
            {photos.me && <img src={photos.me.src} alt="" className="size-[52px] rounded-full border-2 border-white/80 object-cover object-[50%_25%]" />}
            <div>
              <h1 className="text-[24px] font-semibold tracking-tight">{props.greeting}{props.firstName ? `, ${props.firstName}` : ""}</h1>
              <p className="text-[13.5px] text-white/85">Central de comando da Bispo · {props.dateLabel}</p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex rounded-[7px] border border-white/25 bg-white/15 p-[3px] backdrop-blur" role="tablist" aria-label="Nível da Central">
              {levels.map(([key, text]) => (
                <button key={key} type="button" role="tab" aria-selected={level === key} onClick={() => choose(key)} className={`rounded-[5px] px-3 py-1.5 text-[13.5px] ${level === key ? "bg-white font-semibold text-[#1d1611]" : "font-medium text-white/85 hover:text-white"}`}>{text}</button>
              ))}
            </div>
            <div className="hidden rounded-[7px] bg-white px-2 py-1 text-[#1d1611] sm:block"><DayRing tasks={props.tasks} /></div>
            {props.newMenu}
          </div>
        </div>
      </header>

      <CashStrip cash={props.cash} />
      <SolutionAlerts />

      {canSeeBi && show("E") && (
        <Band icon="E" color="#2d7a4c" name="Estratégico" question="Como está a empresa no mês?" when="mês e ano" live>
          <Strategic {...props} groups={groups} />
          <div className="mt-3"><PlanCard /></div>
        </Band>
      )}
      {show("T") && (
        <Band icon="T" color="#c7881b" name="Tático" question="O que precisa da minha atenção?" when="esta semana e os próximos 14 dias">
          {props.cash.forecast !== undefined && (
            <div className={`mb-3 grid gap-3 ${props.cash.forecast ? "xl:grid-cols-[1.75fr_1fr]" : ""}`}>
              <DailyCash cash={props.cash} />
              <OverdueCard cash={props.cash} />
            </div>
          )}
          <div className={`grid gap-3 ${canSeeBi && groups ? "xl:grid-cols-[1.55fr_1fr]" : ""}`}>
            {canSeeBi && groups && <Commercial data={groups} />}
            <ThisWeek week={props.week} />
          </div>
        </Band>
      )}
      {show("O") && (
        <Band icon="O" color={ESPRESSO} name="Operacional" question="O que preciso fazer agora?" when="hoje">
          <div className="grid items-stretch gap-3 lg:grid-cols-[1.2fr_1fr]">
            <Decisions tasks={props.tasks} onAct={props.onAct} />
            <TodaySales today={props.today} partner={photos.partner} reference={groups ? dayReference(groups.days, todayIsoSp()) : null} />
          </div>
          <CashToday cash={props.cash} />
          <OnlineShip onCount={setOnlineShip} />
          <Journey stations={stations} />
        </Band>
      )}
      <p className="mt-4 text-[12px] text-stone-400">{props.freshness}</p>
    </div>
  );
}

type ShipItem = { id: string; channel: string; number: string; hours: number; item: string; level: "today" | "late" | "check"; href: string };

/**
 * Vendas online (Mercado Livre e loja do site): cartão exclusivo com o que
 * falta despachar, aviso piscando e atualização a cada minuto.
 */
function OnlineShip({ onCount }: { onCount?: (value: { count: number; late: number }) => void }) {
  const [queue, setQueue] = React.useState<ShipItem[] | null>(null);
  const [month, setMonth] = React.useState<{ orders: number; gross: number } | null>(null);
  React.useEffect(() => {
    const controller = new AbortController();
    const load = () => fetch(`${getApiBaseUrl()}/command-center/online-overview`, { credentials: "include", cache: "no-store", signal: controller.signal })
      .then(async (r) => {
        if (!r.ok) return;
        const d = (await r.json()) as { queue: ShipItem[]; month: { mercadoLivre: { orders: number; gross: number }; site: { orders: number; gross: number } } };
        setQueue(d.queue);
        setMonth({ orders: d.month.mercadoLivre.orders + d.month.site.orders, gross: d.month.mercadoLivre.gross + d.month.site.gross });
      })
      .catch(() => null);
    void load();
    const timer = window.setInterval(() => { if (document.visibilityState === "visible") void load(); }, 60_000);
    return () => { controller.abort(); window.clearInterval(timer); };
  }, []);
  const ship = (queue ?? []).filter((q) => q.level !== "check");
  const late = ship.filter((q) => q.level === "late").length;
  React.useEffect(() => { if (queue) onCount?.({ count: ship.length, late }); }, [queue, ship.length, late, onCount]);
  if (!queue) return null;
  const ml = ship.filter((q) => q.channel === "Mercado Livre").length;
  const age = (h: number) => (h < 24 ? `há ${h} h` : `há ${Math.floor(h / 24)} d`);
  return (
    <div className={`${card} mt-3 overflow-hidden`}>
      <div className="flex flex-wrap items-center justify-between gap-2 px-4 pt-3">
        <p className="flex items-center gap-2">
          {ship.length > 0 && <span className="relative flex h-2.5 w-2.5"><span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-amber-400 opacity-70" /><span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-amber-500" /></span>}
          <span className={label}>Vendas online · para despachar</span>
        </p>
        <span className="text-[12.5px] text-stone-500">Mercado Livre e loja do site{month ? ` · ${month.orders} pedidos no mês · ${brl.format(month.gross)}` : ""}</span>
      </div>
      <div className="grid gap-3 px-4 pb-3 pt-2 sm:grid-cols-[150px_1fr]">
        <div>
          <b className="text-[34px] font-semibold leading-none tracking-tight">{ship.length}</b>
          <p className="mt-1 text-[12.5px] text-stone-500">{ship.length ? `${ml} do Mercado Livre · ${ship.length - ml} da loja` : "nada esperando envio"}</p>
          {late > 0 && <p className="mt-1 inline-block rounded-full bg-red-50 px-2 py-0.5 text-[12px] font-bold text-red-700">{late} atrasado(s)</p>}
        </div>
        <ul className="divide-y divide-stone-100">
          {ship.slice(0, 3).map((q) => (
            <li key={q.id} className="flex items-center justify-between gap-3 py-1.5 text-[13px]">
              <span className="min-w-0 truncate"><b>{q.item}</b><span className="text-stone-500"> · {q.channel}</span></span>
              <span className={`whitespace-nowrap text-[12px] font-bold ${q.level === "late" ? "text-red-700" : "text-amber-700"}`}>{age(q.hours)}</span>
            </li>
          ))}
          {ship.length > 3 && <li className="py-1.5 text-[12.5px] text-stone-500">e mais {ship.length - 3}…</li>}
        </ul>
      </div>
      <Link href="/vendas/online" className="flex items-center justify-between border-t border-stone-100 bg-stone-50/70 px-4 py-2.5 text-[13px] font-bold text-[#1f6b4f] hover:bg-stone-100">
        <span>{ship.length ? (late ? "Despachar primeiro os atrasados" : "Separar e etiquetar agora") : "Ver vendas online"}</span><span aria-hidden>→</span>
      </Link>
    </div>
  );
}

const BAND_ICON: Record<"E" | "T" | "O", React.ReactNode> = {
  E: <path d="M4 19V11M10 19V5M16 19v-6M21 19H3" />,
  T: <><circle cx="12" cy="12" r="8" /><path d="M12 8v4l3 2" /></>,
  O: <path d="M5 12l4 4 10-10" />,
};

function Band({ icon, color, name, question, when, live, children }: { icon: "E" | "T" | "O"; color: string; name: string; question: string; when: string; live?: boolean; children: React.ReactNode }) {
  return (
    <section className="mt-7">
      <div className="mb-3 flex flex-wrap items-center gap-x-3 gap-y-1 px-1">
        <p className="flex items-center gap-2.5 text-[19px] font-semibold tracking-tight">
          <span className="grid size-7 place-items-center rounded-[7px]" style={{ background: color }} aria-hidden>
            <svg viewBox="0 0 24 24" className="size-4" fill="none" stroke="#fff" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">{BAND_ICON[icon]}</svg>
          </span>{name}
        </p>
        <p className="text-[14px] text-stone-500">{question}</p>
        <span className="ml-auto flex items-center gap-2 text-[12.5px] text-stone-400">
          {live && <span className="flex items-center gap-1.5 font-semibold text-[#2d7a4c]"><i className="size-[7px] rounded-full bg-[#2d7a4c] shadow-[0_0_0_4px_rgba(45,122,76,.15)]" />ao vivo</span>}
          {when}
        </span>
      </div>
      <div className="min-w-0">{children}</div>
    </section>
  );
}

type Trust = { tone: "ok" | "estimate" | "stale" | "missing"; label: string; text: string };
const TRUST_STYLE: Record<Trust["tone"], string> = {
  ok: "bg-[#e7f2ea] text-[#2d7a4c]",
  estimate: "bg-[#fbf0dc] text-[#a86a0c]",
  stale: "bg-[#fbf0dc] text-[#a86a0c]",
  missing: "bg-[#f1f1ef] text-stone-600",
};
const VIOLET = "#6b4fbb";

type Delta = { up: boolean; main: string; vs: string };
type Bullet = { percent: number; mark: number; left: string; right: string; tone: "ok" | "att" };

/** Minigráfico do cartão: linha (com degradê) ou barras; o último ponto em destaque. */
function Spark({ values, kind, color, dashed, title }: { values: number[]; kind: "line" | "bars"; color: string; dashed?: boolean; title: string }) {
  if (values.length < 2) return null;
  const W = 84, H = 30, max = Math.max(...values, 1), min = kind === "bars" ? 0 : Math.min(...values, 0);
  const y = (v: number) => H - 2 - ((v - min) / Math.max(1, max - min)) * (H - 6);
  const x = (i: number) => (i / (values.length - 1)) * (W - 4) + 2;
  const id = `sp-${title.replace(/\W/g, "")}`;
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="absolute right-4 top-4 h-[30px] w-[84px]" role="img" aria-label={title}>
      {kind === "bars"
        ? values.map((v, i) => { const bw = (W - 4) / values.length - 2; return <rect key={i} x={2 + i * (bw + 2)} y={y(v)} width={bw} height={H - y(v)} rx="1" fill={i === values.length - 1 ? color : "#cfab86"} />; })
        : <>
            <defs><linearGradient id={id} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor={color} stopOpacity=".35" /><stop offset="1" stopColor={color} stopOpacity="0" /></linearGradient></defs>
            {!dashed && <path d={`M${values.map((v, i) => `${x(i)},${y(v)}`).join(" L")} L${x(values.length - 1)},${H} L${x(0)},${H} Z`} fill={`url(#${id})`} />}
            <polyline points={values.map((v, i) => `${x(i)},${y(v)}`).join(" ")} fill="none" stroke={color} strokeWidth="1.8" strokeDasharray={dashed ? "4 3" : undefined} strokeLinejoin="round" />
            <circle cx={x(values.length - 1)} cy={y(values[values.length - 1]!)} r="2.6" fill={color} />
          </>}
    </svg>
  );
}

/**
 * Cartão analítico (padrão SAP Fiori / Oracle Redwood / Salesforce), direção
 * "Torra": nome, período, valor, variação em reais e %, barra da meta, até 3
 * linhas de detalhe, selo de confiança e um link. A conta, o "como é
 * calculado" e a fonte ficam recolhidos em "Ver a conta".
 */
function AnalyticKpi({ href, linkLabel, title, period, value, unit, delta, bullet, spark, rows, how, trust, calc, source, dark }: {
  href: string; linkLabel: string; title: string; period: string; value: string; unit?: string;
  delta?: Delta | null; bullet?: Bullet | null; spark?: React.ReactNode; rows: Array<[string, string]>; how: string; trust: Trust;
  calc?: Array<[string, string, boolean?]>; source: string; dark?: boolean;
}) {
  const mute = dark ? "text-[#c9b29a]" : "text-stone-500";
  const strong = dark ? "text-white" : "text-[#1d1611]";
  const up = dark ? "text-[#9ee0b4]" : "text-[#2d7a4c]";
  return (
    <article className={`relative flex min-w-0 flex-col px-[18px] pb-3 pt-4 ${dark ? "bg-[linear-gradient(160deg,#3a2416,#22150d_70%)] text-[#f6ecdf]" : "bg-white"}`}>
      {spark}
      <h3 className="pr-24 text-[13.5px] font-semibold">{title}</h3>
      <p className={`text-[12px] ${mute}`}>{period}</p>
      <p className="mt-2 flex flex-wrap items-baseline gap-x-2 text-[30px] font-semibold leading-tight tracking-tight">{value}{unit && <span className={`text-[13px] font-medium tracking-normal ${mute}`}>{unit}</span>}</p>
      {delta && <p className={`mt-0.5 text-[12.5px] font-semibold ${delta.up ? up : "text-amber-700"}`}>{delta.main} <span className={`font-normal ${mute}`}>{delta.vs}</span></p>}
      {bullet && (<>
        <div className={`relative mt-3 h-2 rounded-[2px] ${dark ? "bg-white/15" : "bg-[#f1f1ef]"}`} role="img" aria-label={`${bullet.left}; ${bullet.right}`}>
          <i className="absolute inset-y-0 left-0 rounded-[2px]" style={{ width: `${Math.min(100, Math.max(0, bullet.percent))}%`, background: dark ? "#f0b98c" : bullet.tone === "ok" ? "#2d7a4c" : "#c7881b" }} />
          <u className={`absolute -bottom-1 -top-1 w-0.5 ${dark ? "bg-white" : "bg-[#1d1611]"}`} style={{ left: `${Math.min(100, Math.max(0, bullet.mark))}%` }} />
        </div>
        <p className={`mt-1 flex justify-between gap-2 text-[11px] ${dark ? "text-[#c9b29a]" : "text-stone-400"}`}><span>{bullet.left}</span><span>{bullet.right}</span></p>
      </>)}
      {rows.length > 0 && (
        <dl className={`mt-2.5 grid grid-cols-[1fr_auto] gap-x-3 gap-y-0.5 border-t pt-2 text-[12.5px] ${dark ? "border-white/10" : "border-[#f1f1ef]"} ${mute}`}>
          {rows.map(([k2, v]) => <React.Fragment key={k2}><dt>{k2}</dt><dd className={`whitespace-nowrap text-right font-medium ${strong}`}>{v}</dd></React.Fragment>)}
        </dl>
      )}
      <details className="mt-1 text-[12.5px]">
        <summary className={`flex min-h-8 cursor-pointer items-center font-semibold ${dark ? "text-[#f0b98c]" : "text-[#9a4a22]"}`}>Ver a conta</summary>
        <p className={`rounded-[6px] px-2.5 py-2 ${dark ? "bg-white/10 text-[#e9dccb]" : "bg-[#f7f7f6] text-stone-600"}`}><b className={strong}>Como é calculado:</b> {how}</p>
        {calc && calc.length > 0 && (
          <table className="mt-1 w-full border-collapse"><tbody>
            {calc.map(([k2, v, total]) => (
              <tr key={k2} className={total ? `font-semibold ${strong}` : `border-b ${dark ? "border-white/10 text-[#e9dccb]" : "border-stone-100 text-stone-600"}`}>
                <td className="py-1">{k2}</td><td className={`whitespace-nowrap py-1 pl-2 text-right font-medium ${strong}`}>{v}</td>
              </tr>
            ))}
          </tbody></table>
        )}
        <p className={`mt-1 ${mute}`}>Fonte: {source}</p>
      </details>
      <div className="mt-auto flex flex-wrap items-center justify-between gap-2 pt-1.5 text-[12px]">
        <span className={`rounded-[3px] px-1.5 py-px text-[11.5px] font-semibold ${dark ? (trust.tone === "ok" ? "bg-[#9ee0b4]/15 text-[#9ee0b4]" : "bg-white/10 text-[#f6ecdf]") : TRUST_STYLE[trust.tone]}`} title={trust.text}>{trust.tone === "ok" ? "✓ " : ""}{trust.label} · {trust.text}</span>
        <Link href={href} className={`font-semibold hover:underline ${dark ? "text-[#f0b98c]" : "text-[#9a4a22]"}`}>{linkLabel} →</Link>
      </div>
    </article>
  );
}

const pctOf = (part: number, total: number) => (total > 0 ? Math.round((part / total) * 100) : 0);

function Strategic(props: Parameters<typeof CentralLevels>[0] & { groups: GroupsData | null }) {
  const { month, groups, margin, cash } = props;
  const revenue = groups && groups.month.key === month.key ? groups.month.total : month.revenue;
  const previous = groups && groups.month.key === month.key ? groups.month.previousTotal : month.previousRevenue;
  const roastNow = groups?.roast.find((r) => r.key === month.key);
  const roastSame = groups?.roastSamePeriod;
  const monthName = new Date(`${month.key}-15T12:00:00Z`).toLocaleDateString("pt-BR", { month: "long" });
  const Month = monthName.charAt(0).toUpperCase() + monthName.slice(1);
  const prevName = roastSame ? new Date(`${roastSame.key}-15T12:00:00Z`).toLocaleDateString("pt-BR", { month: "short" }).replace(".", "") : "mês anterior";
  const period = `${Month} · 1 a ${month.dayOfMonth}`;
  const large = groups?.month.large;
  const orders = groups?.month.orders ?? null;
  const todayIso = `${month.key}-${String(month.dayOfMonth).padStart(2, "0")}`;
  const fresh = cashFreshness(cash.asOf, todayIso);
  const marginParts = margin.full?.parts ?? [];
  const vsPrev = `vs 1 a ${month.dayOfMonth} de ${prevName}`;
  // Faturamento acumulado dia a dia no mês, para o minigráfico do cartão.
  const dailyCum: number[] = [];
  if (groups) {
    let acc = 0;
    for (let d = 1; d <= month.dayOfMonth; d++) {
      const iso = `${month.key}-${String(d).padStart(2, "0")}`;
      acc += Object.values(groups.days.find((x) => x.day === iso)?.groups ?? {}).reduce((a, b) => a + b, 0);
      dailyCum.push(acc);
    }
  }
  const goal = goalProgress(revenue, month.goal, month.dayOfMonth, month.daysInMonth);
  const pay14 = props.week.pay14.amount;
  const cover = cash.balance !== null && pay14 > 0 ? cash.balance / pay14 : null;
  const roastMonths = (groups?.roast ?? []).filter((r) => r.key <= month.key).slice(-6).map((r) => r.kg);
  const cashWeeks = (cash.weeks ?? []).map((w) => w.end);
  return (
    <>
      <p className="-mt-1 mb-2 px-1 text-right text-[12.5px] text-stone-400">{props.freshness} · dia {month.dayOfMonth} de {month.daysInMonth}</p>
      <div className="grid grid-cols-1 gap-px overflow-hidden rounded-[8px] border border-[#e6e6e3] bg-[#e6e6e3] sm:grid-cols-2 xl:grid-cols-4">
        <AnalyticKpi href="/vendas/visao-geral" linkLabel="Ver vendas" title="Faturamento" period={period} value={compact(revenue)}
          spark={<Spark values={dailyCum} kind="line" color="#2d7a4c" title="Faturamento acumulado no mês" />}
          delta={moneyDelta(revenue, previous, vsPrev)}
          bullet={goal ? { percent: goal.percent, mark: goal.expected, left: `${goal.percent}% da meta de ${compact(month.goal!)}`, right: `ritmo de hoje ${goal.expected}%`, tone: goal.percent >= goal.expected ? "ok" : "att" } : null}
          rows={[
            [`Mesmo período de ${prevName}`, previous > 0 ? compact(previous) : "sem dado"],
            ...(large && large.count > 0 ? [
              [`${large.count} ${large.count === 1 ? "pedido grande" : "pedidos grandes"} · ${pctOf(large.total, revenue)}%`, compact(large.total)] as [string, string],
              ["Sem os pedidos grandes", withoutLarge(revenue, large.total, previous, groups?.month.previousLarge?.total ?? 0)] as [string, string],
            ] : []),
          ]}
          how="pedidos do mês (sem cancelados e rascunhos) + Mercado Livre, do dia 1 até hoje."
          trust={groups ? { tone: "ok", label: "Confiável", text: `${orders ?? 0} pedidos somados, um a um` } : { tone: "missing", label: "Carregando", text: "buscando os pedidos do mês" }}
          calc={groups?.month.groups.filter((g) => g.revenue > 0).map((g) => [`${g.name} · ${g.orders} ${g.orders === 1 ? "pedido" : "pedidos"}`, compact(g.revenue)] as [string, string, boolean?]).concat([[`Faturamento 1 a ${month.dayOfMonth}`, compact(revenue), true] as [string, string, boolean]])}
          source="Pedidos e Mercado Livre" />
        <AnalyticKpi href="/bi" linkLabel="Ver margem" title="Margem de contribuição" period={period}
          value={margin.percent === null ? "—" : `${Math.round(margin.percent)}%`}
          unit={margin.full ? compact(margin.full.contribution) : undefined}
          rows={margin.full ? [["Faturamento", compact(revenue)], ["Sobra depois dos custos", compact(margin.full.contribution)]] : []}
          how="faturamento menos café, embalagem, torra, frete, tarifas, comissão e imposto de cada venda, ÷ faturamento."
          trust={marginTrust(margin.percent, margin.coverage, margin.full?.missing ?? [])}
          calc={marginParts.length ? marginParts.map((p) => [p.label, p.amount === null ? (p.note ?? "sem dado") : brl.format(p.amount)] as [string, string, boolean?]).concat(margin.full ? [["Contribuição", `${compact(margin.full.contribution)} · ${Math.round(margin.percent ?? 0)}%`, true] as [string, string, boolean]] : []) : undefined}
          source="custos das torras e das vendas" />
        <AnalyticKpi href="/producao" linkLabel="Ver torras" title="Café torrado" period={period} value={roastNow ? kg(roastNow.kg) : "0 kg"}
          spark={<Spark values={roastMonths} kind="bars" color="#5e3a24" title="Café torrado por mês" />}
          delta={roastNow && roastSame && roastSame.kg > 0 ? kgDelta(roastNow.kg, roastSame.kg, vsPrev) : null}
          rows={[[`Mesmo período de ${prevName}`, roastSame ? kg(roastSame.kg) : "—"], ["Torras concluídas", String(roastNow?.batches ?? 0)]]}
          how="soma do café torrado nas torras concluídas no período."
          trust={roastNow ? { tone: "ok", label: "Confiável", text: `${roastNow.batches} torras registradas na Produção` } : { tone: "missing", label: "Sem torra", text: "nenhuma torra concluída no mês" }}
          calc={roastNow && roastSame ? [[`${Month}, 1 a ${month.dayOfMonth} · ${roastNow.batches} torras`, kg(roastNow.kg)], [`${prevName.charAt(0).toUpperCase()}${prevName.slice(1)}, 1 a ${Number(roastSame.until.slice(8, 10))} · ${roastSame.batches} torras`, kg(roastSame.kg)], ...(roastSame.kg > 0 ? [[`${Math.round(roastNow.kg)} ÷ ${Math.round(roastSame.kg)}`, `${(roastNow.kg / roastSame.kg).toLocaleString("pt-BR", { maximumFractionDigits: 1 })}×`, true] as [string, string, boolean]] : [])] : undefined}
          source="Produção · torras" />
        <AnalyticKpi href="/financeiro/visao-geral" linkLabel="Ver caixa" title="Caixa disponível" period={`Hoje · ${ddmm(todayIso)}`}
          spark={<Spark values={cashWeeks} kind="line" color={VIOLET} dashed title="Saldo previsto nas próximas semanas" />}
          delta={cover !== null ? { up: cover >= 1, main: `cobre ${cover.toLocaleString("pt-BR", { maximumFractionDigits: 1 })}×`, vs: "as contas dos próximos 14 dias" } : null}
          bullet={cover !== null && cash.balance !== null ? { percent: (cash.balance / Math.max(cash.balance, pay14)) * 100, mark: (pay14 / Math.max(cash.balance, pay14)) * 100, left: "caixa", right: `contas de 14 dias ${compact(pay14)}`, tone: cover >= 1 ? "ok" : "att" } : null}
          value={cash.balance === null ? "—" : compact(cash.balance)}
          rows={cash.asOf ? (cash.balance !== null && cash.statementBalance !== null && cash.statementBalance !== undefined
            ? [[`Saldo do extrato Itaú ${ddmm(cash.asOf)}`, compact(cash.statementBalance)], ["Lançamentos depois do extrato", signedCompact(cash.balance - cash.statementBalance)]]
            : [["Saldo do extrato Itaú", ddmm(cash.asOf)]]) : []}
          how="último extrato importado + entradas e saídas lançadas depois dele."
          trust={fresh.tone === "missing" ? { tone: "missing", label: "Sem extrato", text: "importe o extrato do Itaú" }
            : fresh.tone === "stale" ? { tone: "stale", label: "Desatualizado", text: `extrato de ${fresh.days} dias atrás; importe o de hoje` }
            : { tone: "ok", label: "Confiável", text: fresh.days === 0 ? "extrato de hoje" : `extrato de ${fresh.days} ${fresh.days === 1 ? "dia" : "dias"} atrás` }}
          source="extrato Itaú + Financeiro" />
      </div>
      <Goals {...props} revenue={revenue} />
      <div className="mt-3 grid gap-3 xl:grid-cols-[1.55fr_1fr]">
        <DailyCash cash={cash} />
        {groups && <WhereFrom months={groups.months} />}
      </div>
    </>
  );
}

/** "R$ 22,8 mil · +192%": o mês sem os pedidos grandes, comparado com o mesmo período também sem eles. */
function withoutLarge(revenue: number, large: number, previous: number, previousLarge: number) {
  const now = Math.max(0, revenue - large);
  const change = pctChange(now, Math.max(0, previous - previousLarge));
  return change ? `${compact(now)} · ${change}` : compact(now);
}
const signedCompact = (n: number) => (Math.abs(n) < 0.5 ? "R$ 0" : `${n > 0 ? "+" : "−"}${compact(Math.abs(n))}`);

/** "▲ +R$ 34,9 mil · +447%": a diferença em reais primeiro, o % depois. */
function moneyDelta(now: number, before: number, vs: string): Delta | null {
  if (!(before > 0)) return null;
  const diff = now - before;
  return { up: diff >= 0, main: `${diff >= 0 ? "▲ +" : "▼ −"}${compact(Math.abs(diff))} · ${pctChange(now, before)}`, vs };
}
function kgDelta(now: number, before: number, vs: string): Delta | null {
  if (!(before > 0)) return null;
  const diff = now - before;
  return { up: diff >= 0, main: `${diff >= 0 ? "▲ +" : "▼ −"}${kg(Math.abs(diff))} · ${pctChange(now, before)}`, vs };
}

const kgFmt = (n: number) => `${n.toLocaleString("pt-BR", { maximumFractionDigits: n < 100 ? 1 : 0 })} kg`;

/** Uma meta do mês (bullet chart do SAP): realizado, meta, previsão, selo de ritmo e a marca de onde deveria estar hoje. */
function GoalTile({ name, done, target, projection, fmt, short, dayOfMonth, daysInMonth, canEdit, placeholder, ariaLabel, onSave, note }: {
  name: string; done: number; target: number | null; projection: number; fmt: (n: number) => string; short: (n: number) => string;
  dayOfMonth: number; daysInMonth: number; canEdit: boolean; placeholder: string; ariaLabel: string;
  onSave: (value: number | null) => Promise<string | null>; note?: string;
}) {
  const [editing, setEditing] = React.useState(false);
  const [value, setValue] = React.useState("");
  const [error, setError] = React.useState("");
  const goal = goalProgress(done, target, dayOfMonth, daysInMonth);
  const ahead = goal ? goal.percent >= goal.expected : false;
  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    const n = Number(value.replace(/\./g, "").replace(",", ".").replace(/[^\d.]/g, ""));
    if (!n) return setError(`Digite um valor, por exemplo ${placeholder.replace("ex.: ", "")}.`);
    const problem = await onSave(n);
    if (problem) return setError(problem);
    setEditing(false); setError("");
  };
  const row = (k2: string, v: string, color?: string) => <div className="flex justify-between gap-2 text-[13px] text-stone-500"><span>{k2}</span><span className="font-semibold" style={{ color: color ?? "#292524" }}>{v}</span></div>;
  return (
    <div className={`flex min-h-[110px] flex-col gap-0.5 rounded-[8px] border p-3 ${goal ? "border-stone-200" : "border-dashed border-stone-300 bg-stone-50/60"}`}>
      <div className="flex items-center justify-between gap-2">
        <b className="text-[14px]">{name}</b>
        {goal && <span className={`whitespace-nowrap rounded-full px-2 py-0.5 text-[12px] font-bold ${ahead ? "bg-[#e6f2ec] text-[#1f6b4f]" : "bg-amber-50 text-amber-800"}`}>{ahead ? "✓ acima do ritmo" : "abaixo do ritmo"}</span>}
      </div>
      {row("Realizado", short(done))}
      {row("Meta", target === null ? "a definir" : fmt(target))}
      {row("Previsão do mês", short(projection), VIOLET)}
      {note && <span className="text-[11.5px] text-stone-400">{note}</span>}
      {goal ? (<>
        <div className="relative mt-2.5 h-2.5 rounded-full bg-stone-100" role="img" aria-label={`${goal.percent}% da meta; o esperado hoje é ${goal.expected}%`}>
          <i className="block h-full rounded-full" style={{ width: `${Math.min(100, goal.percent)}%`, background: ahead ? "#1f6b4f" : "#d9a91a" }} />
          <u className="absolute -bottom-1 -top-1 w-0.5 bg-stone-900" style={{ left: `${goal.expected}%` }} />
        </div>
        <div className="flex justify-between text-[11.5px] text-stone-400"><span>0</span><span>esperado hoje: {goal.expected}%</span><span>meta</span></div>
        <span className="mt-1 flex justify-between text-[12.5px]"><b className={ahead ? "text-[#1f6b4f]" : "text-amber-700"}>{goal.percent}% da meta</b>{canEdit && !editing && <button type="button" onClick={() => { setValue(String(target)); setEditing(true); }} className="font-semibold text-[#9a4a22]">alterar meta</button>}</span>
      </>) : canEdit && !editing && <button type="button" onClick={() => setEditing(true)} className="mt-auto self-start rounded-[6px] border border-stone-200 bg-white px-2.5 py-1 text-[12.5px] font-semibold text-[#9a4a22]">definir meta</button>}
      {editing && (
        <form onSubmit={save} className="mt-2 flex flex-wrap gap-1.5">
          <input autoFocus inputMode="decimal" value={value} onChange={(e) => setValue(e.target.value)} placeholder={placeholder} aria-label={ariaLabel} className="h-8 w-24 rounded-lg border border-stone-300 px-2 text-sm" />
          <button className="h-8 rounded-lg bg-stone-900 px-2.5 text-[12.5px] font-bold text-white">Salvar</button>
          {target !== null && <button type="button" onClick={async () => { const p = await onSave(null); if (p) setError(p); else setEditing(false); }} className="h-8 px-1 text-[12px] font-bold text-stone-500">tirar meta</button>}
          {error && <span role="alert" className="w-full text-[12px] text-red-700">{error}</span>}
        </form>
      )}
    </div>
  );
}

const NEXT_GOALS = ["Margem de contribuição", "Pontos de consumo", "Clientes novos"];

function Goals(props: Parameters<typeof CentralLevels>[0] & { groups: GroupsData | null; revenue: number }) {
  const { month, groups, revenue, canSetGoal, onSaveGoal } = props;
  const [period, setPeriod] = React.useState<"m" | "y">("m");
  const large = groups?.month.large;
  const simple = monthProjection(revenue, month.dayOfMonth, month.daysInMonth);
  const projection = cautiousProjection(revenue, large?.total ?? 0, month.dayOfMonth, month.daysInMonth);
  const yearTotal = groups?.year.total ?? null;
  const yearMonths = groups?.year.months ?? [];
  const yTrend = trendLine(yearMonths.map((m) => m.total));
  const monthsLeft = 12 - Number(month.key.slice(5, 7));
  const yearProjection = yearTotal === null ? null : yearTotal + (projection - revenue) + Array.from({ length: monthsLeft }, (_, i) => Math.max(0, yTrend.at(yearMonths.length + i))).reduce((a, b) => a + b, 0);
  const kgMonth = groups?.month.volumeKg ?? 0;
  const kgUnknown = groups?.month.volumeUnknownItems ?? 0;
  const kgProjection = cautiousProjection(kgMonth, large?.kg ?? 0, month.dayOfMonth, month.daysInMonth);
  const kgYear = groups?.year.volumeKg ?? null;
  const kgMonths = groups?.year.volumeMonths ?? [];
  const kgTrend = trendLine(kgMonths.map((m) => m.kg));
  const kgYearProjection = kgYear === null ? null : kgYear + (kgProjection - kgMonth) + Array.from({ length: monthsLeft }, (_, i) => Math.max(0, kgTrend.at(kgMonths.length + i))).reduce((a, b) => a + b, 0);
  const monthName = new Date(`${month.key}-15T12:00:00Z`).toLocaleDateString("pt-BR", { month: "long" });
  const daysLeft = Math.max(0, month.daysInMonth - month.dayOfMonth);
  const normal = Math.max(0, revenue - (large?.total ?? 0));
  const perDay = month.dayOfMonth > 0 ? normal / month.dayOfMonth : 0;
  const expectedPct = Math.round((month.dayOfMonth / month.daysInMonth) * 100);
  const yearTile = (name: string, total: number | null, proj: number | null, fmt: (n: number) => string) => (
    <div className="flex min-h-[110px] flex-col gap-0.5 rounded-[8px] border border-dashed border-stone-300 bg-stone-50/60 p-3">
      <b className="text-[14px]">{name}</b>
      <div className="flex justify-between text-[13px] text-stone-500"><span>Realizado no ano</span><span className="font-semibold text-stone-800">{total === null ? "—" : fmt(total)}</span></div>
      {proj !== null && <div className="flex justify-between text-[13px] text-stone-500"><span>Previsão do ano</span><span className="font-semibold" style={{ color: VIOLET }}>{fmt(proj)}</span></div>}
      <span className="mt-auto text-[12px] text-stone-400">meta do ano: ainda não disponível</span>
    </div>
  );
  return (
    <div className={`${card} mt-3 p-4`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p><b className="text-[16px]">Metas do {period === "m" ? "mês" : "ano"}</b><span className="ml-2 text-[12.5px] text-stone-500">{period === "m" ? `${monthName}, dia ${month.dayOfMonth} de ${month.daysInMonth} (${expectedPct}% do mês)` : `${month.key.slice(0, 4)} · tendência pelos meses do ano`}</span></p>
        <div className="inline-flex rounded-[10px] bg-stone-100 p-[3px]" role="tablist">
          {(["m", "y"] as const).map((p) => <button key={p} type="button" role="tab" aria-selected={period === p} onClick={() => setPeriod(p)} className={`rounded-lg px-2.5 py-1 text-[12.5px] font-bold ${period === p ? "bg-white shadow-sm" : "text-stone-500"}`}>{p === "m" ? `Mês · ${monthName}` : `Ano · ${month.key.slice(0, 4)}`}</button>)}
        </div>
      </div>
      <div className="mt-2.5 grid gap-3 lg:grid-cols-[1fr_1.35fr]">
        <div className="grid grid-cols-1 content-start gap-2.5 sm:grid-cols-2">
          {period === "m" ? (<>
            <GoalTile name="Faturamento" done={revenue} target={month.goal} projection={projection} fmt={compact} short={compact} dayOfMonth={month.dayOfMonth} daysInMonth={month.daysInMonth} canEdit={canSetGoal} placeholder="ex.: 35000" ariaLabel="Meta de faturamento do mês" onSave={(v) => onSaveGoal(month.key, { salesTarget: v })} />
            <GoalTile name="Café vendido" done={kgMonth} target={month.volumeGoalKg} projection={kgProjection} fmt={kgFmt} short={kgFmt} dayOfMonth={month.dayOfMonth} daysInMonth={month.daysInMonth} canEdit={canSetGoal} placeholder="ex.: 400" ariaLabel="Meta de volume do mês em kg" onSave={(v) => onSaveGoal(month.key, { volumeTargetKg: v })} note={kgUnknown ? `${kgUnknown} item(ns) sem peso cadastrado` : "kg vendidos, com Mercado Livre"} />
          </>) : (<>
            {yearTile("Faturamento", yearTotal, yearProjection, compact)}
            {yearTile("Café vendido", kgYear, kgYearProjection, kgFmt)}
          </>)}
          <div className="rounded-[8px] border border-dashed border-stone-300 p-3 text-[13px] text-stone-500 sm:col-span-2">
            <p><b className="text-stone-800">Acompanhar outra meta</b> · em breve</p>
            <div className="mt-1.5 flex flex-wrap gap-2">
              {NEXT_GOALS.map((g) => <span key={g} className="rounded-[10px] border border-stone-200 bg-stone-50 px-2.5 py-1.5 text-[12.5px] font-bold text-stone-400">+ {g}</span>)}
            </div>
          </div>
        </div>
        <GoalChart period={period} groups={groups} month={month} goal={period === "m" ? month.goal : null} projection={period === "m" ? projection : yearProjection} simple={period === "m" ? simple : null} />
      </div>
      {period === "m" && groups && (
        <details className="mt-3 border-t border-stone-100 pt-2 text-[13px]">
          <summary className="flex min-h-9 cursor-pointer items-center font-semibold text-[#9a4a22]">Como chegamos na previsão de {compact(projection)}</summary>
          <table className="w-full max-w-[640px] border-collapse"><tbody>
            {([
              [`Realizado até hoje (dia ${month.dayOfMonth})`, compact(revenue)],
              ...(large && large.count > 0 ? [[`${large.count} ${large.count === 1 ? "pedido grande" : "pedidos grandes"} (a partir de ${compact(large.threshold)}), que não se repetem todo dia`, compact(large.total)]] : []),
              [`Pedidos normais: ${compact(normal)} ÷ ${month.dayOfMonth} dias`, `${brl.format(perDay)} por dia`],
              [`Faltam ${daysLeft} dias × ${brl.format(perDay)}`, `+ ${compact(perDay * daysLeft)}`],
              ["Previsão do mês", compact(projection), "total"],
              [`Conta simples (${compact(revenue)} ÷ ${month.dayOfMonth} × ${month.daysInMonth}), só para comparar`, compact(simple)],
            ] as Array<[string, string, string?]>).map(([k2, v, t]) => (
              <tr key={k2} className={t ? "font-semibold" : "border-b border-stone-100 text-stone-600"}>
                <td className="py-1">{k2}</td><td className="whitespace-nowrap py-1 pl-3 text-right font-semibold" style={{ color: t ? VIOLET : "#1c1917" }}>{v}</td>
              </tr>
            ))}
          </tbody></table>
        </details>
      )}
    </div>
  );
}

function GoalChart({ period, groups, month, goal, projection, simple }: { period: "m" | "y"; groups: GroupsData | null; month: { key: string; dayOfMonth: number; daysInMonth: number }; goal: number | null; projection: number | null; simple: number | null }) {
  if (!groups || projection === null) return <div className="rounded-[8px] border border-stone-200 p-3 text-[13px] text-stone-400">carregando…</div>;
  let pts: Array<[number, number]> = [];
  let xs: [number, number];
  let labels: Array<[number, string]>;
  const mm = month.key.slice(5, 7);
  if (period === "m") {
    let acc = 0;
    for (let d = 1; d <= month.dayOfMonth; d++) {
      const iso = `${month.key}-${String(d).padStart(2, "0")}`;
      acc += Object.values(groups.days.find((x) => x.day === iso)?.groups ?? {}).reduce((a, b) => a + b, 0);
      pts.push([d, acc]);
    }
    xs = [1, month.daysInMonth];
    labels = [[1, `01/${mm}`], [10, `10/${mm}`], [20, `20/${mm}`], [month.daysInMonth, `${month.daysInMonth}/${mm}`]];
  } else {
    let acc = 0;
    pts = groups.year.months.map((m) => [Number(m.key.slice(5, 7)), (acc += m.total)] as [number, number]);
    xs = [Math.max(1, (pts[0]?.[0] ?? 1)), 12];
    labels = [[xs[0], monthShort(`${month.key.slice(0, 4)}-${String(xs[0]).padStart(2, "0")}`)], [12, "dez"]];
  }
  if (!pts.length) pts = [[xs[0], 0]];
  const last = pts[pts.length - 1]!;
  const W = 540, H = 230, L = 40, B = 22, T = 24;
  const top = Math.max(projection, simple ?? 0, goal ?? 0, last[1]) * 1.1 || 1;
  const X = (x: number) => L + ((x - xs[0]) / Math.max(1, xs[1] - xs[0])) * (W - L - 14);
  const Y = (v: number) => T + ((top - v) / top) * (H - B - T);
  const step = top > 60000 ? 20000 : top > 30000 ? 10000 : top > 10000 ? 5000 : 2000;
  const ticks: number[] = [];
  for (let t = 0; t <= top; t += step) ticks.push(t);
  const monthWord = new Date(`${month.key}-15T12:00:00Z`).toLocaleDateString("pt-BR", { month: "long" });
  const text = period === "m"
    ? <>No ritmo dos pedidos normais, {monthWord} fecha em <b style={{ color: VIOLET }}>{compact(projection)}</b>{goal ? (projection >= goal ? `, acima da meta de ${compact(goal)}.` : ` · faltariam ${compact(goal - projection)} para a meta de ${compact(goal)}.`) : "."}</>
    : <>Pela tendência dos meses, o ano fecha em <b style={{ color: VIOLET }}>{compact(projection)}</b>.</>;
  return (
    <div className="rounded-[8px] border border-stone-200 p-3">
      <p className="text-[13.5px] text-stone-700"><b>Faturamento acumulado.</b> {text}</p>
      <svg viewBox={`0 0 ${W} ${H}`} className="mt-1 block h-auto w-full" role="img" aria-label="Faturamento acumulado, previsão e meta">
        <text x={L - 5} y={T - 10} textAnchor="end" fontSize="9.5" fill="#8a908d">R$ mil</text>
        {ticks.map((t) => <g key={t}><line x1={L} x2={W - 10} y1={Y(t)} y2={Y(t)} stroke="#eceeed" /><text x={L - 5} y={Y(t) + 4} textAnchor="end" fontSize="10" fill="#8a908d">{Math.round(t / 1000)}</text></g>)}
        {labels.map(([x, t]) => <text key={t} x={X(x)} y={H - 5} textAnchor="middle" fontSize="10" fill="#8a908d">{t}</text>)}
        {period === "m" && <><line x1={X(last[0])} x2={X(last[0])} y1={T - 4} y2={Y(0)} stroke="#a8a29e" strokeDasharray="2 3" /><text x={X(last[0])} y={T - 9} textAnchor="middle" fontSize="9.5" fill="#78716c">hoje</text></>}
        {goal ? <><line x1={L} x2={W - 10} y1={Y(goal)} y2={Y(goal)} stroke={COPPER} strokeWidth="1.5" strokeDasharray="2 4" /><text x={L + 4} y={Y(goal) - 5} fontSize="10.5" fontWeight="600" fill={COPPER}>meta {compact(goal)}</text></> : <text x={L + 6} y={T + 10} fontSize="10.5" fill="#8a908d">meta a definir</text>}
        <defs><linearGradient id="cc-acc" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#9a6a45" stopOpacity=".35" /><stop offset="1" stopColor="#9a6a45" stopOpacity="0" /></linearGradient></defs>
        <path d={`M${pts.map((p) => `${X(p[0])},${Y(p[1])}`).join(" L")} L${X(last[0])},${Y(0)} L${X(pts[0]![0])},${Y(0)} Z`} fill="url(#cc-acc)" />
        <polyline points={pts.map((p) => `${X(p[0])},${Y(p[1])}`).join(" ")} fill="none" stroke={ESPRESSO} strokeWidth="2.2" strokeLinejoin="round" />
        <circle cx={X(last[0])} cy={Y(last[1])} r="4" fill={ESPRESSO} />
        {simple !== null && simple > projection + 1 && <><line x1={X(last[0])} y1={Y(last[1])} x2={X(xs[1])} y2={Y(simple)} stroke="#a8a29e" strokeWidth="1.3" strokeDasharray="2 4" /><text x={X(xs[1]) - 2} y={Y(projection) - Y(simple) < 22 ? Y(projection) + 18 : Y(simple) - 6} textAnchor="end" fontSize="9.5" fill="#78716c">conta simples {compact(simple)}</text></>}
        <line x1={X(last[0])} y1={Y(last[1])} x2={X(xs[1])} y2={Y(projection)} stroke={VIOLET} strokeWidth="2.2" strokeDasharray="6 4" />
        <circle cx={X(xs[1])} cy={Y(projection)} r="4" fill={VIOLET} />
        <text x={X(xs[1]) - 6} y={Y(projection) - 9} textAnchor="end" fontSize="10.5" fontWeight="800" fill={VIOLET}>previsão {compact(projection)}</text>
      </svg>
      <div className="flex flex-wrap gap-x-3.5 text-[12px] text-stone-600">
        <span><i className="mr-1.5 inline-block h-[3px] w-4 rounded align-middle" style={{ background: ESPRESSO }} />realizado</span>
        <span><i className="mr-1.5 inline-block h-[3px] w-4 rounded align-middle" style={{ background: `repeating-linear-gradient(90deg,${VIOLET} 0 5px,transparent 5px 8px)` }} />previsão{period === "m" ? " (pedidos normais)" : ""}</span>
        {period === "m" && <span><i className="mr-1.5 inline-block h-[3px] w-4 rounded align-middle" style={{ background: "repeating-linear-gradient(90deg,#a8a29e 0 2px,transparent 2px 5px)" }} />conta simples</span>}
        <span><i className="mr-1.5 inline-block h-[3px] w-4 rounded align-middle" style={{ background: `repeating-linear-gradient(90deg,${COPPER} 0 2px,transparent 2px 5px)` }} />meta</span>
      </div>
    </div>
  );
}

/** Previsão dia a dia (a mesma do Fluxo de caixa) para os cartões de caixa da Central. */
export type CashForecastView = { days: ForecastDay[]; overdueReceivable: number; overduePayable: number; overdueIn: CashFlowLine[]; overdueOut: CashFlowLine[] };
type CashProp = Parameters<typeof CentralLevels>[0]["cash"];
const lowest = (days: ForecastDay[]) => days.reduce((m, d) => (d.balance < m.balance ? d : m), days[0]!);
const WD3 = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"];
const wd3 = (iso: string) => WD3[new Date(`${iso}T12:00:00Z`).getUTCDay()]!;

/** Atalho fixo do caixa em todas as abas (rascunho de 16/12): caixa agora, menor saldo em 14 dias e o botão do fluxo. */
function CashStrip({ cash }: { cash: CashProp }) {
  const f = cash.forecast;
  // Sem acesso ao Financeiro (undefined): a faixa não aparece.
  if (f === undefined) return null;
  if (cash.balance === null || !f?.days.length) {
    return (
      <div className="mt-3 flex justify-end">
        <Link href="/financeiro/conciliacao/importar" className="inline-flex items-center gap-2 rounded-[10px] border border-[#f3c9a6] bg-[#fdf3ec] px-3 py-1.5 text-[13px] text-[#1d2d3e]">Caixa: importe o extrato do Itaú para ver o saldo aqui <b className="text-[#b04f00]">Importar →</b></Link>
      </div>
    );
  }
  const low = lowest(f.days.slice(0, 15));
  const below = low.balance < cash.minimum;
  return (
    <div className="mt-3 flex justify-end">
      <Link href="/financeiro/fluxo-caixa" aria-label="Abrir o fluxo de caixa"
        className={`group flex flex-wrap items-center gap-x-3 gap-y-1 rounded-[10px] border py-1.5 pl-3 pr-1.5 text-[13px] text-[#1d2d3e] transition hover:shadow-sm ${below ? "border-[#f3c9a6] bg-[#fdf3ec]" : "border-[#b9d7c3] bg-[#f3faf5]"}`}>
        <span>Caixa agora <b className="text-[14px]">{milBrl(cash.balance)}</b></span>
        <span className="text-[#556b82]">menor saldo em 14 dias <b className={`text-[13.5px] ${below ? "text-[#aa0808]" : "text-[#1d2d3e]"}`}>{milBrl(low.balance)}</b> ({ddmm(low.date)}){below ? " · abaixo do mínimo" : ""}</span>
        <span className={`rounded-[7px] px-2.5 py-1 font-semibold text-white transition group-hover:opacity-90 ${below ? "bg-[#b04f00]" : "bg-[#256f3a]"}`}>Fluxo de caixa →</span>
      </Link>
    </div>
  );
}

/** Cartão grande do fluxo de caixa: saldo dia a dia, cenários, menor saldo e maior saída. */
function DailyCash({ cash }: { cash: CashProp }) {
  const [n, setN] = React.useState<14 | 30>(14);
  const f = cash.forecast;
  if (f === undefined) return null;
  if (cash.balance === null || !f?.days.length) {
    return <Link href="/financeiro/conciliacao/importar" className={`${card} block p-4`}><h3 className="text-[15px] font-semibold">Fluxo de caixa</h3><p className="mt-2 text-[13px] text-stone-500">Importe o extrato do Itaú para ver o saldo previsto dia a dia.</p></Link>;
  }
  const days = f.days.slice(0, n + 1);
  const sc = cashScenarios(days, cash.balance, f.overdueReceivable);
  const low = lowest(days);
  const final = days.at(-1)!;
  const inflow = days.reduce((s, d) => s + d.inflow, 0);
  const outflow = days.reduce((s, d) => s + d.outflow, 0);
  const biggest = days.flatMap((d) => d.events).filter((e) => e.amount < 0).sort((a, b) => a.amount - b.amount)[0];
  const below = low.balance < cash.minimum;
  return (
    <div className={`${card} flex flex-col`}>
      <div className="flex flex-wrap items-start justify-between gap-2 px-4 pt-3.5">
        <div><h3 className="text-[15px] font-semibold">Fluxo de caixa · próximos {n} dias</h3><p className="text-[13px] text-stone-500">saldo previsto dia a dia · barras = o que entra e o que sai</p></div>
        <div className="inline-flex rounded-[10px] bg-stone-100 p-[3px]">{([14, 30] as const).map((v) => <button key={v} type="button" onClick={() => setN(v)} className={`rounded-lg px-2.5 py-1 text-[12.5px] font-bold ${n === v ? "bg-white shadow-sm" : "text-stone-500"}`}>{v} dias</button>)}</div>
      </div>
      <div className="flex flex-wrap items-end gap-x-4 gap-y-1 px-4 pt-2">
        <p className="text-[30px] font-semibold leading-none tracking-tight" style={{ color: below ? CASH.red : CASH.ink }}>{milBrl(low.balance)}</p>
        <p className="text-[12px] leading-[1.4]"><b className={below ? "text-[#aa0808]" : "text-[#256f3a]"}>{below ? "abaixo do mínimo" : "acima do mínimo"}</b><br /><span className="text-stone-500">menor saldo previsto · {wd3(low.date)} {ddmm(low.date)}</span></p>
        {biggest && <p className="ml-auto text-right text-[12px] leading-[1.5] text-stone-500">Maior saída: <b className="text-[#1d2d3e]">{ddmm(biggest.date)} · {milBrl(-biggest.amount)}</b><br />{biggest.title ?? biggest.label}</p>}
      </div>
      <div className="px-4 pt-2"><CashLegend scenarios={f.overdueReceivable > 0} /></div>
      <div className="px-2 pt-1 sm:px-3">
        <CashBalanceChart days={days} minimum={cash.minimum} height={300} scenarios={f.overdueReceivable > 0 ? { collect: sc.collect, none: sc.none } : null} ariaLabel={`Fluxo de caixa dos próximos ${n} dias`} />
      </div>
      <div className="mx-4 mt-1 grid grid-cols-2 gap-px overflow-hidden rounded-[8px] border border-[#eef1f4] bg-[#eef1f4] sm:grid-cols-4">
        {([["Caixa agora", milBrl(cash.balance), CASH.ink], [`Entra em ${n} dias`, `+${milBrl(inflow)}`, CASH.green], [`Sai em ${n} dias`, `−${milBrl(outflow)}`, CASH.red], [`Saldo em ${ddmm(final.date)}`, milBrl(final.balance), CASH.ink]] as const).map(([l, v, c]) => (
          <div key={l} className="bg-white px-3 py-2"><p className="text-[11.5px] text-stone-500">{l}</p><p className="text-[18px] font-semibold" style={{ color: c }}>{v}</p></div>
        ))}
      </div>
      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-stone-100 px-4 py-2.5 text-[12.5px] text-stone-500">
        <Link href="/financeiro/fluxo-caixa" className="font-semibold text-[#0a6ed1]">Abrir fluxo de caixa completo →</Link>
        {f.overdueReceivable > 0 && <span>não conta {milBrl(f.overdueReceivable)} vencidos a receber</span>}
      </div>
    </div>
  );
}

/** Vencidos a receber, do mais antigo ao mais novo, com dias de atraso. */
function OverdueCard({ cash }: { cash: CashProp }) {
  const f = cash.forecast;
  if (!f) return null;
  const today = todayIsoSp();
  const late = (due: string) => Math.max(1, Math.round((Date.parse(`${today}T12:00:00Z`) - Date.parse(`${due.slice(0, 10)}T12:00:00Z`)) / 86_400_000));
  const rows = [...f.overdueIn].sort((a, b) => a.dueDate.localeCompare(b.dueDate));
  return (
    <div className={`${card} flex flex-col`}>
      <div className="flex items-start justify-between gap-2 px-4 pt-3.5">
        <div><h3 className="text-[15px] font-semibold">Vencido a receber</h3><p className="text-[13px] text-stone-500">do mais antigo para o mais novo</p></div>
        {rows.length > 0 && <span className="whitespace-nowrap rounded-full bg-[#fff3e6] px-2 py-0.5 text-[12px] font-semibold text-[#b04f00]">{rows.length} · {milBrl(f.overdueReceivable)}</span>}
      </div>
      <div className="flex-1 px-4 pt-2">
        {rows.length === 0 && <p className="py-6 text-center text-[13px] text-stone-500">Nenhum título vencido.</p>}
        {rows.length > 0 && (
          <table className="w-full text-[12.5px]">
            <thead><tr className="border-b border-[#d9e1e8] bg-[#f7f9fb] text-left text-[11px] font-semibold text-[#556b82]"><th className="px-2 py-1.5">Cliente</th><th className="px-2 py-1.5">Atraso</th><th className="px-2 py-1.5 text-right">Valor</th></tr></thead>
            <tbody>
              {rows.slice(0, 8).map((l) => {
                const d = late(l.dueDate);
                return (
                  <tr key={l.id} className="border-b border-[#eef1f4]">
                    <td className="max-w-[160px] truncate px-2 py-2">{l.counterparty}</td>
                    <td className="px-2 py-2"><span className={`rounded-full px-2 py-px text-[11px] font-semibold ${d > 7 ? "bg-[#fbe9e9] text-[#aa0808]" : "bg-[#fff3e6] text-[#b04f00]"}`}>{d} {d === 1 ? "dia" : "dias"}</span></td>
                    <td className="px-2 py-2 text-right">{brl.format(l.amount)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
        {rows.length > 8 && <p className="pt-1.5 text-[12px] text-stone-500">+ {rows.length - 8} títulos · {brl.format(rows.slice(8).reduce((s, l) => s + l.amount, 0))}</p>}
      </div>
      <div className="mt-3 flex items-center justify-between gap-2 border-t border-stone-100 px-4 py-2.5 text-[12.5px] text-stone-500">
        <Link href="/financeiro/receber" className="font-semibold text-[#0a6ed1]">Cobrar vencidos →</Link>
        {f.overduePayable > 0 && <span>a pagar vencido: <b className="text-[#aa0808]">{milBrl(f.overduePayable)}</b></span>}
      </div>
    </div>
  );
}

/** Operacional: quanto tem, o que entra e o que sai até amanhã, e o saldo previsto amanhã à noite. */
function CashToday({ cash }: { cash: CashProp }) {
  const f = cash.forecast;
  if (cash.balance === null || !f || f.days.length < 2) return null;
  const tomorrow = f.days[1]!;
  const inTomorrow = tomorrow.inflow;
  const inCount = tomorrow.events.filter((e) => e.amount > 0).length;
  const outUntil = f.days[0]!.outflow + tomorrow.outflow;
  const outAll = outUntil + f.overduePayable;
  const max = Math.max(1, cash.balance, inTomorrow, outAll);
  const bar = (v: number, color: string) => <span className="h-3 rounded-[3px] bg-[#eef1f4]"><i className="block h-full rounded-[3px]" style={{ width: `${Math.max(v > 0 ? 1.5 : 0, (v / max) * 100)}%`, background: color }} /></span>;
  return (
    <div className={`${card} mt-3 grid gap-x-6 gap-y-3 p-4 lg:grid-cols-[minmax(0,260px)_1fr_auto] lg:items-center`}>
      <div>
        <h3 className="text-[15px] font-semibold">Caixa de hoje e amanhã</h3>
        <p className="text-[13px] text-stone-500">para pagar e receber sem surpresa</p>
        <p className="mt-2 text-[28px] font-semibold leading-none">{milBrl(cash.balance)} <small className="text-[12px] font-medium text-stone-500">saldo agora</small></p>
      </div>
      <div className="grid grid-cols-[110px_1fr_auto] items-center gap-x-3 gap-y-2 text-[12.5px]">
        <span className="text-stone-500">entra amanhã</span>{bar(inTomorrow, CASH.green)}<b className="text-right text-[#256f3a]">+{brl.format(inTomorrow)}{inCount ? ` (${inCount})` : ""}</b>
        <span className="text-stone-500">sai até amanhã</span>{bar(outUntil, CASH.red)}<b className="text-right text-[#aa0808]">−{brl.format(outUntil)}</b>
        {f.overduePayable > 0 && <><span className="text-stone-500">contas vencidas</span>{bar(f.overduePayable, "#d97a7a")}<b className="text-right text-[#aa0808]">−{brl.format(f.overduePayable)}</b></>}
      </div>
      <div className="flex flex-wrap items-center gap-3 lg:flex-col lg:items-end">
        <p className="text-[12.5px] text-stone-500">saldo previsto amanhã à noite <b className="block text-[18px] text-[#1d2d3e] lg:text-right">{milBrl(tomorrow.balance - f.overduePayable)}</b></p>
        <Link href="/financeiro/fluxo-caixa" className="rounded-[7px] border border-[#d9e1e8] px-3 py-1.5 text-[12.5px] font-semibold text-[#0a6ed1] hover:bg-[#f5f9fe]">Abrir fluxo de caixa →</Link>
      </div>
    </div>
  );
}

function WhereFrom({ months }: { months: MonthGroups[] }) {
  const current = months[months.length - 1];
  if (!current) return null;
  const prev = months[months.length - 2];
  const total = current.total || 1;
  const rows = [...current.groups].sort((a, b) => b.revenue - a.revenue);
  const top = rows[0]?.revenue || 1;
  const series = (name: string) => months.map((m) => m.groups.find((g) => g.name === name)?.revenue ?? 0);
  const delta = (name: string, now: number) => {
    const before = prev?.groups.find((g) => g.name === name)?.revenue ?? 0;
    if (!(before > 0)) return <span className="rounded-full bg-[#e5f2eb] px-1.5 text-[11px] font-semibold text-[#1f6b4f]">novo</span>;
    const r = now / before;
    return r >= 2 ? <b className="text-[#1f6b4f]">{r.toLocaleString("pt-BR", { maximumFractionDigits: r >= 10 ? 0 : 1 })}×</b> : <b className={r >= 1 ? "text-[#1f6b4f]" : "text-amber-700"}>{r >= 1 ? "▲" : "▼"} {Math.round(Math.abs(r - 1) * 100)}%</b>;
  };
  return (
    <div className={`${card} p-4`}>
      <h3 className="text-[15px] font-semibold">De onde vem o faturamento</h3>
      <p className="text-[13px] text-stone-500">{new Date(`${current.key}-15T12:00:00Z`).toLocaleDateString("pt-BR", { month: "long" })} por grupo · a linha mostra {months.map((m) => monthShort(m.key)).join(" → ")}</p>
      <div className="mt-3 flex h-3 gap-[2px] overflow-hidden rounded-[3px]" role="img" aria-label="Fatia de cada grupo no faturamento do mês">
        {rows.map((g, i) => <i key={g.name} className="block h-full" style={{ width: `${(g.revenue / total) * 100}%`, background: ROAST[Math.min(i, ROAST.length - 1)] }} />)}
      </div>
      <p className="mt-1 flex justify-between text-[11.5px] text-stone-400"><span>{GROUP_SHORT[rows[0]?.name ?? ""] ?? rows[0]?.name} {Math.round(((rows[0]?.revenue ?? 0) / total) * 100)}%</span><span>{compact(current.total)} no mês</span></p>
      <div className="mt-2 grid grid-cols-[1fr_88px_52px_64px] gap-2.5 border-b border-stone-200 pb-1 text-[11px] font-semibold uppercase tracking-[.06em] text-stone-500"><span>grupo</span><span className="text-right">valor</span><span className="text-right">{prev ? `vs ${monthShort(prev.key)}` : ""}</span><span className="text-right">tendência</span></div>
      {rows.map((g, i) => {
        const s = series(g.name);
        const mx = Math.max(...s, 1);
        const y = (v: number) => 18 - (v / mx) * 15;
        const pct = (g.revenue / total) * 100;
        return (
          <Link key={g.name} href={`/vendas/visao-geral?grupo=${encodeURIComponent(g.name)}`} className="grid grid-cols-[1fr_88px_52px_64px] items-center gap-2.5 border-b border-stone-100 py-2 hover:bg-stone-50">
            <div><p className="flex items-center gap-2 text-[13.5px] font-medium"><i className="size-[9px] shrink-0 rounded-full" style={{ background: ROAST[Math.min(i, ROAST.length - 1)] }} />{GROUP_SHORT[g.name] ?? g.name}</p><div className="mt-1 h-[6px] rounded-[2px] bg-[#f1f1ef]"><i className="block h-full rounded-[2px]" style={{ width: `${(g.revenue / top) * 100}%`, background: ROAST[Math.min(i, ROAST.length - 1)] }} /></div></div>
            <div className="text-right text-[13.5px] font-semibold">{brl.format(g.revenue)}<small className="block text-[11.5px] font-medium text-stone-500">{pct < 1 ? pct.toLocaleString("pt-BR", { maximumFractionDigits: 1 }) : Math.round(pct)}%</small></div>
            <div className="text-right text-[12.5px]">{delta(g.name, g.revenue)}</div>
            <svg viewBox="0 0 64 22" className="h-[22px] w-16" aria-hidden><polyline points={s.map((v, j) => `${4 + j * (56 / Math.max(1, s.length - 1))},${y(v)}`).join(" ")} fill="none" stroke="#cfab86" strokeWidth="1.6" /><circle cx="60" cy={y(s[s.length - 1]!)} r="2.8" fill={ROAST[Math.min(i, 2)]} /></svg>
          </Link>
        );
      })}
    </div>
  );
}

function Commercial({ data }: { data: GroupsData }) {
  const [mode, setMode] = React.useState<"weeks" | "days">("weeks");
  const [hover, setHover] = React.useState<{ i: number; x: number; y: number } | null>(null);
  const box = React.useRef<HTMLDivElement>(null);
  const today = new Date(Date.now() - 3 * 3_600_000).toISOString().slice(0, 10);
  const bars: Bar[] = groupBars(data.days, mode, data.since, today);
  const tot = bars.map((b) => b.total);
  // Referência: média dos períodos fechados (o período em andamento fica de fora e aparece hachurado).
  const ref = closedAverage(bars, mode === "weeks" ? 4 : 13);
  const current = bars[bars.length - 1];
  const W = 720, H = 250, L = 36, B = 22, T = 18, n = bars.length, bw = (W - L - 8) / n;
  const max = Math.max(1, ...tot, ref?.average ?? 0) * 1.1;
  const yy = (v: number) => H - B - (Math.max(0, v) / max) * (H - B - T);
  const step = max > 12000 ? 5000 : max > 6000 ? 2000 : max > 2500 ? 1000 : 500;
  const ticks: number[] = [];
  for (let t = 0; t <= max; t += step) ticks.push(t);
  const unit = mode === "weeks" ? "semana" : "dia";
  return (
    <div ref={box} className={`${card} relative p-4`}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div><h3 className="text-[15px] font-semibold">Desempenho comercial</h3><p className="text-[13px] text-stone-500">{mode === "weeks" ? "as últimas 8 semanas" : "os últimos 14 dias"} · passe o mouse para ver por grupo</p></div>
        <div className="inline-flex rounded-[10px] bg-stone-100 p-[3px]">{(["weeks", "days"] as const).map((m) => <button key={m} type="button" onClick={() => setMode(m)} className={`rounded-lg px-2.5 py-1 text-[12.5px] font-bold ${mode === m ? "bg-white shadow-sm" : "text-stone-500"}`}>{m === "weeks" ? "8 semanas" : "14 dias"}</button>)}</div>
      </div>
      {ref && (
        <p className="mt-2 rounded-xl bg-stone-50 px-3 py-2 text-[13px] text-stone-700">
          Média {mode === "weeks" ? `das últimas ${ref.count} semanas fechadas` : `dos últimos ${ref.count} dias`}: <b>{brl.format(ref.average)} por {unit}</b>.
          {current?.partial && <> {mode === "weeks" ? "A semana atual" : "Hoje"} já tem <b>{brl.format(current.total)}</b>{mode === "weeks" ? ` em ${current.days} ${current.days === 1 ? "dia" : "dias"}` : " até agora"}{current.total >= ref.average ? ", acima da média" : ""}.</>}
        </p>
      )}
      <svg viewBox={`0 0 ${W} ${H}`} className="mt-1.5 block h-auto w-full" onMouseLeave={() => setHover(null)} role="img" aria-label={`Vendas por ${unit}, em R$ mil, com a média dos períodos fechados`}>
        <defs><linearGradient id="cc-bar" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#c39a72" /><stop offset="1" stopColor="#e3c9ac" /></linearGradient><pattern id="cc-partial" width="7" height="7" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="7" height="7" fill="#a98468" /><rect width="3.5" height="7" fill="#6b4226" /></pattern></defs>
        <text x={L + 2} y={10} fontSize="10.5" fill="#8a908d">R$ mil</text>
        {ticks.map((t) => <g key={t}><line x1={L} x2={W} y1={yy(t)} y2={yy(t)} stroke="#eceeed" /><text x={L - 6} y={yy(t) + 4} textAnchor="end" fontSize="11" fill="#8a908d">{mil(t)}</text></g>)}
        {bars.map((b, i) => {
          const x = L + i * bw + bw * 0.18, w = bw * 0.64, h = yy(0) - yy(b.total);
          return (
            <g key={b.label}>
              {b.total > 0 && (h > 4 ? <path d={`M${x} ${yy(0)} V${yy(b.total) + 4} q0 -4 4 -4 H${x + w - 4} q4 0 4 4 V${yy(0)} Z`} fill={b.partial ? "url(#cc-partial)" : "url(#cc-bar)"} /> : <rect x={x} y={yy(0) - Math.max(1, h)} width={w} height={Math.max(1, h)} fill="#c9b3a0" />)}
              {b.total > 0 && <text x={x + w / 2} y={yy(b.total) - 5} textAnchor="middle" fontSize="11" fontWeight="700" fill="#3d4441">{mil(b.total)}</text>}
              <text x={x + w / 2} y={H - 6} textAnchor="middle" fontSize="10.5" fill="#8a908d">{b.label}</text>
              <rect x={L + i * bw} y={T} width={bw} height={H - B - T} fill="transparent" onMouseMove={(e) => { const r = box.current!.getBoundingClientRect(); setHover({ i, x: e.clientX - r.left, y: e.clientY - r.top }); }} />
            </g>
          );
        })}
        {ref && <line x1={L} y1={yy(ref.average)} x2={W} y2={yy(ref.average)} stroke="#111413" strokeWidth="1.5" strokeDasharray="6 4" opacity=".7" />}
      </svg>
      {hover && bars[hover.i] && (
        <div className="pointer-events-none absolute z-10 rounded-[10px] bg-stone-900 px-2.5 py-2 text-[12.5px] text-white" style={{ left: hover.x > (box.current?.clientWidth ?? 600) - 240 ? hover.x - 240 : hover.x + 14, top: hover.y - 20 }}>
          <b className="block">{bars[hover.i]!.title}</b>
          {Object.entries(bars[hover.i]!.values).filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]).map(([g, v]) => <div key={g} className="flex justify-between gap-3.5"><span>{GROUP_SHORT[g] ?? g}</span><span>{brl2.format(v)}</span></div>)}
          <div className="mt-1 flex justify-between gap-3 border-t border-stone-700 pt-1 font-bold"><span>Total</span><span>{brl2.format(bars[hover.i]!.total)}</span></div>
        </div>
      )}
      <div className="mt-1 flex flex-wrap gap-x-3.5 text-[12.5px] text-stone-600">
        <span><i className="mr-1.5 inline-block size-2.5 rounded-[3px] align-[-1px] bg-[#cfab86]" />{mode === "weeks" ? "semana fechada" : "dia fechado"}</span>
        <span><i className="mr-1.5 inline-block size-2.5 rounded-[3px] align-[-1px]" style={{ background: "repeating-linear-gradient(135deg,#6b4226 0 2.5px,#a98468 2.5px 5px)" }} />{mode === "weeks" ? `semana atual · parcial (${current?.days ?? 0} de 7 dias)` : "hoje · até agora"}</span>
        <span><i className="mr-1.5 inline-block h-[3px] w-4 rounded align-middle" style={{ background: "repeating-linear-gradient(90deg,#111413 0 6px,transparent 6px 10px)" }} />média dos fechados</span>
        <Link href="/vendas/visao-geral" className="ml-auto font-semibold text-[#9a4a22]">Visão geral de vendas ›</Link>
      </div>
    </div>
  );
}

function ThisWeek({ week }: { week: Parameters<typeof CentralLevels>[0]["week"] }) {
  const g = week.green.days;
  const items: Array<{ href: string; title: string; detail: string; pill: string; tone: "amb" | "ok" | "gray" | "red" }> = [
    {
      href: "/cafe-verde/visao-geral", title: "Café verde",
      detail: `${kg(week.green.freeKg)} livres${g !== null && g !== undefined ? ` · dura cerca de ${g} dias no ritmo atual` : ""}`,
      // Vermelho só quando trava a torra (acaba em até 3 dias); antes disso é atenção.
      pill: g === null || g === undefined ? "—" : `~${g} dias`, tone: g === null || g === undefined ? "gray" : g <= 3 ? "red" : g < 45 ? "amb" : "ok",
    },
    { href: "/financeiro/receber", title: "Entra: a receber em 14 dias", detail: `${week.receive14.count} ${week.receive14.count === 1 ? "título" : "títulos"}`, pill: brl.format(week.receive14.amount), tone: "gray" },
    { href: "/financeiro/pagar", title: "Sai: a pagar em 14 dias", detail: `${week.pay14.count} ${week.pay14.count === 1 ? "conta" : "contas"}, com as despesas fixas`, pill: brl.format(week.pay14.amount), tone: "gray" },
    {
      href: "/financeiro/receber", title: "Vencidos a receber",
      detail: week.overdue.count ? `${week.overdue.count} ${week.overdue.count === 1 ? "título" : "títulos"}${week.overdue.oldestDays ? ` · o mais antigo há ${week.overdue.oldestDays} ${week.overdue.oldestDays === 1 ? "dia" : "dias"}` : ""}` : "nenhum título em atraso",
      pill: week.overdue.count ? brl.format(week.overdue.amount) : "nada", tone: week.overdue.count ? "amb" : "ok",
    },
  ];
  const net = week.receive14.amount - week.pay14.amount;
  const flowMax = Math.max(1, week.receive14.amount, week.pay14.amount, week.overdue.amount);
  const flows: Array<[string, number, string, string]> = [
    ["Entra", week.receive14.amount, "#2d7a4c", `+${brl.format(week.receive14.amount)}`],
    ["Sai", week.pay14.amount, COPPER, `−${brl.format(week.pay14.amount)}`],
    ["Vencidos", week.overdue.amount, "#c7881b", brl.format(week.overdue.amount)],
  ];
  const gaugeOn = g === null || g === undefined ? 0 : Math.max(0, Math.min(12, Math.round(g / 5)));
  const TONE = { amb: "bg-amber-50 text-amber-800", ok: "bg-[#e5f2eb] text-[#1f6b4f]", gray: "bg-stone-100 text-stone-700", red: "bg-red-50 text-red-700" };
  return (
    <div className={`${card} px-4 py-1.5`}>
      <h3 className="pt-3 text-[15px] font-semibold">Próximos 14 dias</h3>
      <p className="text-[12.5px] text-stone-500">entra, sai e o que está parado</p>
      <Link href={items[0]!.href} className="mt-2 grid grid-cols-[1fr_auto_12px] items-center gap-3 py-2 hover:bg-stone-50">
        <div><b className="text-[14px] font-semibold">{items[0]!.title}</b><p className="text-[12.5px] text-stone-500">{items[0]!.detail}</p>
          <span className="mt-1.5 flex w-full max-w-[240px] gap-[3px]" role="img" aria-label="Café verde: cada quadrado são 5 dias, até 60 dias">
            {Array.from({ length: 12 }, (_, i) => <i key={i} className="h-1.5 flex-1 rounded-[1px]" style={{ background: i < gaugeOn ? (items[0]!.tone === "ok" ? "#2d7a4c" : items[0]!.tone === "red" ? "#b42318" : "#c7881b") : "#f1f1ef" }} />)}
          </span>
        </div>
        <span className={`whitespace-nowrap rounded-[3px] px-2 py-0.5 text-[12px] font-semibold ${TONE[items[0]!.tone]}`}>{items[0]!.pill}</span>
        <span className="text-stone-400" aria-hidden>›</span>
      </Link>
      <div className="mt-2 border-t border-stone-100 pt-2.5">
        {flows.map(([name, v, color, text], i) => (
          <Link key={name} href={items[i + 1]!.href} className="grid grid-cols-[64px_1fr_96px] items-center gap-2 py-1 text-[12.5px] text-stone-500 hover:bg-stone-50">
            <span>{name}</span>
            <span className="h-2.5 rounded-[2px] bg-[#f1f1ef]"><i className="block h-full rounded-[2px]" style={{ width: `${(v / flowMax) * 100}%`, background: color }} /></span>
            <b className="text-right text-[13px] font-semibold" style={{ color: name === "Sai" ? "#1d1611" : color === "#c7881b" ? "#a86a0c" : color }}>{text}</b>
          </Link>
        ))}
        <p className="mt-1 text-[12px] text-stone-500">{items.slice(1).map((it) => `${it.title.split(":")[0]}: ${it.detail}`).join(" · ")}</p>
      </div>
      <p className="mb-3 mt-2.5 rounded-[6px] border border-[#e6e6e3] px-3 py-2 text-[13px] text-stone-700">
        Saldo dos 14 dias (entra − sai): <b className={net < 0 ? "text-[#a86a0c]" : "text-[#2d7a4c]"}>{net < 0 ? "−" : "+"}{brl.format(Math.abs(net))}</b>.
        {week.overdue.amount > 0 && <> Se os vencidos forem cobrados: <b>{net + week.overdue.amount < 0 ? "−" : "+"}{brl.format(Math.abs(net + week.overdue.amount))}</b>.</>}
      </p>
    </div>
  );
}
