"use client";

import { PlanCard } from "@/components/plan-chart";
import * as React from "react";
import Link from "next/link";
import { getApiBaseUrl } from "@/lib/api-url";
import type { SnoozeAction } from "@/lib/command-center-v6";
import type { ForecastWeek } from "@/lib/cash-forecast";
import {
  GROUP_SHORT,
  cashScenario,
  compact,
  founderPhotos,
  goalProgress,
  groupBars,
  journeyStations,
  monthProjection,
  trendLine,
  type Bar,
  type DayGroups,
} from "@/lib/central-clean";
import { DayRing, Decisions, Journey, TodaySales, type CleanToday } from "./central-clean";
import type { CenterTask } from "./command-center-v4";
import type { TodayTask } from "./command-center-today";

type MonthGroups = { key: string; total: number; groups: Array<{ name: string; revenue: number; orders: number }> };
export type GroupsData = {
  since: string;
  days: DayGroups[];
  month: { key: string; total: number; orders: number; previousTotal: number; groups: Array<{ name: string; revenue: number; orders: number }>; volumeKg?: number; volumeUnknownItems?: number };
  months: MonthGroups[];
  year: { key: string; total: number; months: Array<{ key: string; total: number }>; volumeKg?: number; volumeMonths?: Array<{ key: string; kg: number; marketplaceKg: number; unknownItems: number }> };
  roast: Array<{ key: string; kg: number; green: number; batches: number }>;
};
type Level = "all" | "E" | "T" | "O";

const brl = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 0 });
const brl2 = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
const kg = (v: number) => `${Math.round(v).toLocaleString("pt-BR")} kg`;
const k = (v: number) => (Math.abs(v) >= 1000 ? `${(v / 1000).toLocaleString("pt-BR", { maximumFractionDigits: 1 })}k` : String(Math.round(v)));
const card = "rounded-[20px] border border-stone-200 bg-white";
const label = "text-[12px] font-extrabold uppercase tracking-[.07em] text-stone-500";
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
const brlFull = (n: number) => n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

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
  cash: { balance: number | null; asOf: string | null; weeks: ForecastWeek[] | null; minimum: number };
  week: { green: { days: number | null | undefined; freeKg: number }; receive7: { amount: number; count: number }; pay14: { amount: number; count: number }; overdue: { amount: number; count: number } };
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
  const stations = journeyStations({ ...props.journey, toShip: props.today?.shipping?.toShip ?? 0 });
  const levels: Array<[Level, string]> = canSeeBi ? [["all", "Tudo"], ["E", "Estratégico"], ["T", "Tático"], ["O", "Operacional"]] : [["all", "Tudo"], ["T", "Tático"], ["O", "Operacional"]];

  return (
    <div className="-mx-1 pb-10 text-stone-900">
      {/* A foto fica numa camada própria (com o corte arredondado) para que o
          menu "+ Novo" possa abrir por cima da página sem ser cortado. */}
      <header className="relative z-20 rounded-[22px] text-white">
        <div aria-hidden className="absolute inset-0 overflow-hidden rounded-[22px] bg-[#2a3a2f] bg-cover bg-[center_62%]" style={{ backgroundImage: "url(/brand/story/parana-dia-amanhecer.webp)" }}>
          <div className="absolute inset-0 bg-gradient-to-r from-black/70 via-black/35 to-black/10" />
        </div>
        <div className="relative flex min-h-[124px] flex-wrap items-end justify-between gap-3 px-5 pb-4 pt-6 sm:px-7">
          <div className="flex items-center gap-3.5">
            {photos.me && <img src={photos.me.src} alt="" className="size-[52px] rounded-full border-2 border-white/80 object-cover object-[50%_25%]" />}
            <div>
              <h1 className="text-[25px] font-bold tracking-tight">{props.greeting}{props.firstName ? `, ${props.firstName}` : ""}</h1>
              <p className="text-[13.5px] text-white/85">Central de comando da Bispo · {props.dateLabel}</p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex rounded-[14px] bg-white/15 p-1 backdrop-blur" role="tablist" aria-label="Nível da Central">
              {levels.map(([key, text]) => (
                <button key={key} type="button" role="tab" aria-selected={level === key} onClick={() => choose(key)} className={`rounded-[10px] px-3 py-1.5 text-[13.5px] font-bold ${level === key ? "bg-white text-stone-900" : "text-white/85 hover:text-white"}`}>{text}</button>
              ))}
            </div>
            <div className="hidden rounded-[14px] bg-white/95 px-2 py-1 text-stone-900 sm:block"><DayRing tasks={props.tasks} /></div>
            {props.newMenu}
          </div>
        </div>
      </header>

      {canSeeBi && show("E") && (
        <Band color="#1f6b4f" name="Estratégico" question="Como está a empresa?" when="mês e ano">
          <Strategic {...props} groups={groups} />
          <div className="mt-3"><PlanCard /></div>
        </Band>
      )}
      {show("T") && (
        <Band color="#d9a91a" name="Tático" question="O que precisa da minha atenção?" when="esta semana">
          <div className={`grid gap-3 ${canSeeBi && groups ? "xl:grid-cols-[1.55fr_1fr]" : ""}`}>
            {canSeeBi && groups && <Commercial data={groups} />}
            <ThisWeek week={props.week} />
          </div>
        </Band>
      )}
      {show("O") && (
        <Band color="#c2410c" name="Operacional" question="O que preciso fazer agora?" when="hoje">
          <div className="grid items-stretch gap-3 lg:grid-cols-[1.2fr_1fr]">
            <Decisions tasks={props.tasks} onAct={props.onAct} />
            <TodaySales today={props.today} partner={photos.partner} />
          </div>
          <OnlineShip />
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
function OnlineShip() {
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
  if (!queue) return null;
  const ship = queue.filter((q) => q.level !== "check");
  const late = ship.filter((q) => q.level === "late").length;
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
          <b className="text-[34px] font-extrabold leading-none tracking-tight">{ship.length}</b>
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

function Band({ color, name, question, when, children }: { color: string; name: string; question: string; when: string; children: React.ReactNode }) {
  return (
    <section className="mt-5">
      <div className="mb-2.5 flex flex-wrap items-baseline gap-x-3 gap-y-1 px-1">
        <p className="flex items-center gap-2 text-[18px] font-extrabold tracking-tight"><i className="size-2.5 rounded-[3px]" style={{ background: color }} />{name}</p>
        <p className="text-[14px] text-stone-500">{question}</p>
        <span className="rounded-full border border-stone-200 bg-white px-2 py-0.5 text-[11px] font-extrabold uppercase tracking-[.06em] text-stone-500">{when}</span>
      </div>
      <div className="min-w-0">{children}</div>
    </section>
  );
}

function Kpi({ href, title, value, note, extra, tag }: { href: string; title: string; value: string; note: React.ReactNode; extra?: React.ReactNode; tag?: string }) {
  return (
    <Link href={href} className={`${card} block p-4 transition hover:border-stone-300 hover:shadow-sm`}>
      <p className={label}>{title}{tag && <span className="ml-1.5 rounded-full bg-stone-100 px-1.5 py-px text-[10.5px] normal-case tracking-normal text-stone-500">{tag}</span>}</p>
      <p className="mt-1 text-[29px] font-extrabold leading-tight tracking-tight">{value}</p>
      <p className="mt-0.5 text-[12.5px] text-stone-500">{note}</p>
      {extra}
    </Link>
  );
}

function times(a: number, b: number) {
  if (b <= 0) return null;
  const r = a / b;
  return r >= 1.95 ? <><b className="text-[#1f6b4f]">{r.toLocaleString("pt-BR", { maximumFractionDigits: 1 })}×</b> </> : <><b className={r >= 1 ? "text-[#1f6b4f]" : "text-amber-700"}>{r >= 1 ? "▲" : "▼"} {Math.abs(Math.round((r - 1) * 100))}%</b> </>;
}

function Strategic(props: Parameters<typeof CentralLevels>[0] & { groups: GroupsData | null }) {
  const { month, groups, margin, cash } = props;
  const revenue = groups && groups.month.key === month.key ? groups.month.total : month.revenue;
  const previous = groups && groups.month.key === month.key ? groups.month.previousTotal : month.previousRevenue;
  const roastNow = groups?.roast.find((r) => r.key === month.key);
  const prevKey = groups?.months.length && groups.months.length >= 2 ? groups.months[groups.months.length - 2]!.key : null;
  const roastPrev = prevKey ? groups?.roast.find((r) => r.key === prevKey) : undefined;
  const monthName = new Date(`${month.key}-15T12:00:00Z`).toLocaleDateString("pt-BR", { month: "long" });
  return (
    <>
      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        <Kpi href="/vendas/visao-geral" title={`Faturamento · ${monthName}`} value={compact(revenue)} note={previous > 0 ? <>{times(revenue, previous)}o mês passado no mesmo período</> : "sem o mês anterior para comparar"} />
        <Kpi href="/bi" title="Margem de contribuição" tag="estimada" value={margin.percent === null ? "—" : `${Math.round(margin.percent)}%`}
          note={margin.percent === null ? "sem torra com custo para estas vendas"
            : margin.full ? <span title={margin.full.parts.map((p) => `${p.label}: ${p.amount === null ? (p.note ?? "sem dado") : brlFull(p.amount)}`).join("\n")}>
                {compact(margin.full.contribution)} depois de café, embalagem, torra, frete, tarifas, comissão e imposto{margin.full.missing.length ? <> · <b className="text-amber-700">falta {margin.full.missing.join(", ").toLowerCase()}</b></> : null}
              </span>
            : `depois do café e da embalagem · ${margin.coverage}% das vendas com custo`} />
        <Kpi href="/producao" title={`Café torrado · ${monthName}`} value={roastNow ? kg(roastNow.kg) : "—"} note={roastNow ? <>{roastPrev && roastPrev.kg > 0 ? <>{times(roastNow.kg, roastPrev.kg)}{monthShort(roastPrev.key)} ({kg(roastPrev.kg)}) · </> : null}{roastNow.batches} torras</> : "nenhuma torra no mês"} />
        <Kpi href="/financeiro/visao-geral" title="Caixa hoje" value={cash.balance === null ? "—" : brl.format(cash.balance)} note={cash.asOf ? `extrato de ${ddmm(cash.asOf)} + o que foi lançado depois` : "importe o extrato do Itaú"} />
      </div>
      <Goals {...props} revenue={revenue} />
      <div className="mt-3 grid gap-3 xl:grid-cols-[1.55fr_1fr]">
        <CashFlow cash={cash} weeklySales={revenue / Math.max(1, month.dayOfMonth) * 7} marginPercent={margin.percent} />
        {groups && <WhereFrom months={groups.months} />}
      </div>
    </>
  );
}

const GOAL_SLOTS = ["Margem de contribuição", "Pontos de consumo", "Clientes novos"];
const kgFmt = (n: number) => `${n.toLocaleString("pt-BR", { maximumFractionDigits: n < 100 ? 1 : 0 })} kg`;

/** Uma meta do mês: feito até hoje, tendência, barra com a linha de onde deveria estar e edição. */
function GoalTile({ name, done, target, fmt, short, dayOfMonth, daysInMonth, canEdit, placeholder, ariaLabel, onSave, note }: {
  name: string; done: number; target: number | null; fmt: (n: number) => string; short: (n: number) => string;
  dayOfMonth: number; daysInMonth: number; canEdit: boolean; placeholder: string; ariaLabel: string;
  onSave: (value: number | null) => Promise<string | null>; note?: string;
}) {
  const [editing, setEditing] = React.useState(false);
  const [value, setValue] = React.useState("");
  const [error, setError] = React.useState("");
  const goal = goalProgress(done, target, dayOfMonth, daysInMonth);
  const projection = monthProjection(done, dayOfMonth, daysInMonth);
  const hit = target !== null && projection >= target;
  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    const n = Number(value.replace(/\./g, "").replace(",", ".").replace(/[^\d.]/g, ""));
    if (!n) return setError(`Digite um valor, por exemplo ${placeholder.replace("ex.: ", "")}.`);
    const problem = await onSave(n);
    if (problem) return setError(problem);
    setEditing(false); setError("");
  };
  return (
    <div className={`flex min-h-[110px] flex-col rounded-[14px] border p-3 ${goal ? "border-stone-200" : "border-dashed border-stone-300 bg-stone-50/60"}`}>
      <b className="text-[13px]">{name}</b>
      <span className="text-[12.5px] text-stone-500">{goal ? `${short(done)} de ${fmt(target!)}` : `até hoje: ${short(done)}`}</span>
      <span className="text-[12.5px] text-stone-500">tendência: fecha em <b className="text-stone-700">{short(projection)}</b></span>
      {note && <span className="text-[11.5px] text-stone-400">{note}</span>}
      {goal ? (<>
        <div className="relative mt-auto h-2 rounded-full bg-stone-100"><i className="block h-full rounded-full" style={{ width: `${Math.min(100, goal.percent)}%`, background: hit ? "#1f6b4f" : "#d9a91a" }} /><u className="absolute -bottom-[3px] -top-[3px] w-0.5 bg-stone-900" style={{ left: `${goal.expected}%` }} /></div>
        <span className="mt-1 flex justify-between text-[12px]"><b className={hit ? "text-[#1f6b4f]" : "text-amber-700"}>{goal.percent}%</b>{canEdit && !editing && <button type="button" onClick={() => { setValue(String(target)); setEditing(true); }} className="font-bold text-[#1f6b4f]">mudar</button>}</span>
      </>) : canEdit && !editing && <button type="button" onClick={() => setEditing(true)} className="mt-auto self-start rounded-[9px] border border-stone-200 bg-white px-2.5 py-1 text-[12.5px] font-extrabold text-[#1f6b4f]">definir meta</button>}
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

function Goals(props: Parameters<typeof CentralLevels>[0] & { groups: GroupsData | null; revenue: number }) {
  const { month, groups, revenue, canSetGoal, onSaveGoal } = props;
  const [period, setPeriod] = React.useState<"m" | "y">("m");
  const projection = monthProjection(revenue, month.dayOfMonth, month.daysInMonth);
  const yearTotal = groups?.year.total ?? null;
  const yearMonths = groups?.year.months ?? [];
  const yTrend = trendLine(yearMonths.map((m) => m.total));
  const monthsLeft = 12 - Number(month.key.slice(5, 7));
  const yearProjection = yearTotal === null ? null : yearTotal + (projection - revenue) + Array.from({ length: monthsLeft }, (_, i) => Math.max(0, yTrend.at(yearMonths.length + i))).reduce((a, b) => a + b, 0);
  const kgMonth = groups?.month.volumeKg ?? 0;
  const kgUnknown = groups?.month.volumeUnknownItems ?? 0;
  const kgYear = groups?.year.volumeKg ?? null;
  const kgMonths = groups?.year.volumeMonths ?? [];
  const kgTrend = trendLine(kgMonths.map((m) => m.kg));
  const kgYearProjection = kgYear === null ? null : kgYear + (monthProjection(kgMonth, month.dayOfMonth, month.daysInMonth) - kgMonth) + Array.from({ length: monthsLeft }, (_, i) => Math.max(0, kgTrend.at(kgMonths.length + i))).reduce((a, b) => a + b, 0);
  const monthName = new Date(`${month.key}-15T12:00:00Z`).toLocaleDateString("pt-BR", { month: "long" });
  const yearTile = (name: string, total: number | null, proj: number | null, fmt: (n: number) => string) => (
    <div className="flex min-h-[110px] flex-col rounded-[14px] border border-dashed border-stone-300 bg-stone-50/60 p-3">
      <b className="text-[13px]">{name}</b>
      <span className="text-[12.5px] text-stone-500">até hoje: {total === null ? "—" : fmt(total)}</span>
      {proj !== null && <span className="text-[12.5px] text-stone-500">tendência: fecha em <b className="text-stone-700">{fmt(proj)}</b></span>}
      <span className="mt-auto text-[12px] text-stone-400">meta do ano: em breve</span>
    </div>
  );
  return (
    <div className={`${card} mt-3 p-4`}>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <p><span className={label}>Metas</span><span className="ml-2.5 text-[12.5px] text-stone-500">{period === "m" ? `${monthName} · a linha preta é onde deveria estar hoje (dia ${month.dayOfMonth} de ${month.daysInMonth})` : `${month.key.slice(0, 4)} · tendência pelos meses do ano`}</span></p>
        <div className="inline-flex rounded-[10px] bg-stone-100 p-[3px]" role="tablist">
          {(["m", "y"] as const).map((p) => <button key={p} type="button" role="tab" aria-selected={period === p} onClick={() => setPeriod(p)} className={`rounded-lg px-2.5 py-1 text-[12.5px] font-bold ${period === p ? "bg-white shadow-sm" : "text-stone-500"}`}>{p === "m" ? `Mês · ${monthName}` : `Ano · ${month.key.slice(0, 4)}`}</button>)}
        </div>
      </div>
      <div className="mt-2.5 grid gap-3 lg:grid-cols-[1.25fr_1fr]">
        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
          {period === "m" ? (<>
            <GoalTile name="Faturamento" done={revenue} target={month.goal} fmt={(n) => brl.format(n)} short={compact} dayOfMonth={month.dayOfMonth} daysInMonth={month.daysInMonth} canEdit={canSetGoal} placeholder="ex.: 35000" ariaLabel="Meta de faturamento do mês" onSave={(v) => onSaveGoal(month.key, { salesTarget: v })} />
            <GoalTile name="Volume de café" done={kgMonth} target={month.volumeGoalKg} fmt={kgFmt} short={kgFmt} dayOfMonth={month.dayOfMonth} daysInMonth={month.daysInMonth} canEdit={canSetGoal} placeholder="ex.: 400" ariaLabel="Meta de volume do mês em kg" onSave={(v) => onSaveGoal(month.key, { volumeTargetKg: v })} note={kgUnknown ? `${kgUnknown} item(ns) sem peso cadastrado` : "kg vendidos, com Mercado Livre"} />
          </>) : (<>
            {yearTile("Faturamento", yearTotal, yearProjection, compact)}
            {yearTile("Volume de café", kgYear, kgYearProjection, kgFmt)}
          </>)}
          {GOAL_SLOTS.map((name) => (
            <div key={name} className="flex min-h-[110px] flex-col rounded-[14px] border border-dashed border-stone-300 bg-stone-50/60 p-3">
              <b className="text-[13px]">{name}</b>
              <span className="mt-auto text-[12px] text-stone-400">meta: em breve</span>
            </div>
          ))}
          <div className="grid min-h-[110px] place-items-center rounded-[14px] border border-dashed border-stone-300 bg-stone-50/60 p-3 text-center text-[13px] font-bold text-stone-400">+ nova meta<br /><span className="text-[11.5px] font-medium">em breve</span></div>
        </div>
        <GoalChart period={period} groups={groups} month={month} goal={period === "m" ? month.goal : null} projection={period === "m" ? projection : yearProjection} />
      </div>
    </div>
  );
}

function GoalChart({ period, groups, month, goal, projection }: { period: "m" | "y"; groups: GroupsData | null; month: { key: string; dayOfMonth: number; daysInMonth: number }; goal: number | null; projection: number | null }) {
  if (!groups || projection === null) return <div className="rounded-[14px] border border-stone-200 p-3 text-[13px] text-stone-400">carregando…</div>;
  let pts: Array<[number, number]> = [];
  let xs: [number, number];
  let labels: Array<[number, string]>;
  if (period === "m") {
    let acc = 0;
    for (let d = 1; d <= month.dayOfMonth; d++) {
      const iso = `${month.key}-${String(d).padStart(2, "0")}`;
      acc += Object.values(groups.days.find((x) => x.day === iso)?.groups ?? {}).reduce((a, b) => a + b, 0);
      pts.push([d, acc]);
    }
    xs = [1, month.daysInMonth];
    labels = [[1, "01"], [10, "10"], [20, "20"], [month.daysInMonth, String(month.daysInMonth)]];
  } else {
    let acc = 0;
    pts = groups.year.months.map((m) => [Number(m.key.slice(5, 7)), (acc += m.total)] as [number, number]);
    xs = [Math.max(1, (pts[0]?.[0] ?? 1)), 12];
    labels = [[xs[0], monthShort(`${month.key.slice(0, 4)}-${String(xs[0]).padStart(2, "0")}`)], [12, "dez"]];
  }
  if (!pts.length) pts = [[xs[0], 0]];
  const last = pts[pts.length - 1]!;
  const W = 420, H = 170, L = 40, B = 20, T = 14;
  const top = Math.max(projection, goal ?? 0, last[1]) * 1.12 || 1;
  const X = (x: number) => L + ((x - xs[0]) / Math.max(1, xs[1] - xs[0])) * (W - L - 14);
  const Y = (v: number) => T + ((top - v) / top) * (H - B - T);
  const step = top > 60000 ? 20000 : top > 30000 ? 10000 : top > 10000 ? 5000 : 2000;
  const ticks: number[] = [];
  for (let t = 0; t <= top; t += step) ticks.push(t);
  const text = period === "m"
    ? <>No ritmo atual, {month.key.slice(5, 7) === "12" ? "dezembro" : "o mês"} fecha em <b>{brl.format(projection)}</b>{goal ? (projection >= goal ? " e bate a meta." : ` · faltariam ${brl.format(goal - projection)} para a meta.`) : "."}</>
    : <>Pela tendência dos meses, o ano fecha em <b>{brl.format(projection)}</b>.</>;
  return (
    <div className="rounded-[14px] border border-stone-200 p-3">
      <p className="text-[13px] text-stone-700"><b>Faturamento acumulado.</b> {text}</p>
      <svg viewBox={`0 0 ${W} ${H}`} className="mt-1 block h-auto w-full" role="img" aria-label="Faturamento acumulado, tendência e meta">
        {ticks.map((t) => <g key={t}><line x1={L} x2={W} y1={Y(t)} y2={Y(t)} stroke="#eceeed" /><text x={L - 5} y={Y(t) + 4} textAnchor="end" fontSize="10" fill="#8a908d">{k(t)}</text></g>)}
        {labels.map(([x, t]) => <text key={t} x={X(x)} y={H - 5} textAnchor="middle" fontSize="10" fill="#8a908d">{t}</text>)}
        {goal ? <><line x1={L} x2={W - 10} y1={Y(goal)} y2={Y(goal)} stroke="#d9a91a" strokeWidth="2" strokeDasharray="3 2" /><text x={L + 4} y={Y(goal) - 5} fontSize="10.5" fontWeight="800" fill="#92400e">meta {brl.format(goal)}</text></> : <text x={L + 6} y={T + 10} fontSize="10.5" fill="#8a908d">meta a definir</text>}
        <path d={`M${pts.map((p) => `${X(p[0])},${Y(p[1])}`).join(" L")} L${X(last[0])},${Y(0)} L${X(pts[0]![0])},${Y(0)} Z`} fill="#1f6b4f" opacity=".08" />
        <polyline points={pts.map((p) => `${X(p[0])},${Y(p[1])}`).join(" ")} fill="none" stroke="#1f6b4f" strokeWidth="2.2" />
        <line x1={X(last[0])} y1={Y(last[1])} x2={X(xs[1])} y2={Y(projection)} stroke="#111413" strokeWidth="2" strokeDasharray="5 3" />
        <circle cx={X(xs[1])} cy={Y(projection)} r="3.5" fill="#111413" />
      </svg>
      <div className="flex flex-wrap gap-x-3.5 text-[12px] text-stone-600">
        <span><i className="mr-1.5 inline-block h-[3px] w-4 rounded align-middle" style={{ background: "#1f6b4f" }} />realizado</span>
        <span><i className="mr-1.5 inline-block h-[3px] w-4 rounded align-middle" style={{ background: "repeating-linear-gradient(90deg,#111413 0 5px,transparent 5px 8px)" }} />tendência</span>
        <span><i className="mr-1.5 inline-block h-[3px] w-4 rounded align-middle" style={{ background: "repeating-linear-gradient(90deg,#d9a91a 0 3px,transparent 3px 5px)" }} />meta</span>
      </div>
    </div>
  );
}

function CashFlow({ cash, weeklySales, marginPercent }: { cash: Parameters<typeof CentralLevels>[0]["cash"]; weeklySales: number; marginPercent: number | null }) {
  const [n, setN] = React.useState(8);
  const [hover, setHover] = React.useState<{ i: number; x: number; y: number } | null>(null);
  const box = React.useRef<HTMLDivElement>(null);
  if (!cash.weeks || cash.balance === null) {
    return <Link href="/financeiro/conciliacao/importar" className={`${card} block p-4`}><h3 className="text-[16px] font-bold">Fluxo de caixa</h3><p className="mt-2 text-[13px] text-stone-500">Importe o extrato do Itaú para ver o saldo previsto semana a semana.</p></Link>;
  }
  const S = cash.weeks.slice(0, n);
  const ends = S.map((w) => w.end);
  const tr = trendLine(ends);
  const scen = cashScenario(cash.weeks.map((w) => w.end), weeklySales, marginPercent);
  const sc = scen?.values.slice(0, n) ?? null;
  const W = 720, H = 260, L = 44, B = 24, T = 16, bw = (W - L - 10) / S.length;
  const vals = S.flatMap((w, i) => [w.inflow, -w.outflow, w.end, tr.at(i), sc?.[i] ?? 0]);
  const mx = Math.max(...vals) * 1.12, mn = Math.min(0, ...vals) * 1.15;
  const yy = (v: number) => T + ((mx - v) / (mx - mn || 1)) * (H - B - T);
  const xAt = (i: number) => L + i * bw + bw / 2;
  const step = (mx - mn) > 40000 ? 10000 : (mx - mn) > 16000 ? 4000 : 2000;
  const ticks: number[] = [];
  for (let t = Math.ceil(mn / step) * step; t <= mx; t += step) ticks.push(t);
  const low = S.reduce((a, w, i) => (w.end < S[a]!.end ? i : a), 0);
  const firstNeg = S.findIndex((w) => w.end < 0);
  const peak = S.reduce((a, w, i) => (w.end > S[a]!.end ? i : a), 0);
  return (
    <div ref={box} className={`${card} relative p-4`}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div><h3 className="text-[16px] font-bold">Fluxo de caixa</h3><p className="text-[13px] text-stone-500">saldo previsto semana a semana, com o que já está lançado e as despesas fixas</p></div>
        <div className="inline-flex rounded-[10px] bg-stone-100 p-[3px]">{[8, 5].map((v) => <button key={v} type="button" onClick={() => setN(v)} className={`rounded-lg px-2.5 py-1 text-[12.5px] font-bold ${n === v ? "bg-white shadow-sm" : "text-stone-500"}`}>{v} semanas</button>)}</div>
      </div>
      <div className="mt-2 flex flex-wrap gap-x-3.5 gap-y-1 text-[12.5px] text-stone-700">
        <span><i className="mr-1.5 inline-block size-2.5 rounded-[3px] align-[-1px] bg-[#1f8a5c]" />entra</span>
        <span><i className="mr-1.5 inline-block size-2.5 rounded-[3px] align-[-1px] bg-[#c2410c]" />sai</span>
        <span><i className="mr-1.5 inline-block h-[3px] w-4 rounded align-middle bg-stone-900" />saldo previsto</span>
        <span><i className="mr-1.5 inline-block h-[3px] w-4 rounded align-middle" style={{ background: "repeating-linear-gradient(90deg,#8a908d 0 4px,transparent 4px 7px)" }} />tendência do saldo</span>
        {sc && <span><i className="mr-1.5 inline-block h-[3px] w-4 rounded align-middle" style={{ background: "repeating-linear-gradient(90deg,#1f6b4f 0 6px,transparent 6px 9px)" }} />cenário: vendas no ritmo do mês</span>}
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} className="mt-1 block h-auto w-full" onMouseLeave={() => setHover(null)} role="img" aria-label="Fluxo de caixa semana a semana">
        {ticks.map((t) => <g key={t}><line x1={L} x2={W} y1={yy(t)} y2={yy(t)} stroke={t === 0 ? "#9aa09d" : "#eceeed"} /><text x={L - 6} y={yy(t) + 4} textAnchor="end" fontSize="11" fill="#8a908d">{k(t)}</text></g>)}
        {S.map((w, i) => {
          const cx = xAt(i), bwid = bw * 0.26;
          return (
            <g key={w.from}>
              {w.inflow > 0 && <rect x={cx - bwid - 1} y={yy(w.inflow)} width={bwid} height={Math.max(1, yy(0) - yy(w.inflow))} rx="3" fill="#1f8a5c" />}
              {w.outflow > 0 && <rect x={cx + 1} y={yy(0)} width={bwid} height={Math.max(1, yy(-w.outflow) - yy(0))} rx="3" fill="#c2410c" />}
              <text x={cx} y={H - 6} textAnchor="middle" fontSize="10.5" fill="#8a908d">{ddmm(w.from)}</text>
            </g>
          );
        })}
        <line x1={xAt(0)} y1={yy(tr.at(0))} x2={xAt(S.length - 1)} y2={yy(tr.at(S.length - 1))} stroke="#8a908d" strokeWidth="1.6" strokeDasharray="4 3" />
        {sc && <><polyline points={sc.map((v, i) => `${xAt(i)},${yy(v)}`).join(" ")} fill="none" stroke="#1f6b4f" strokeWidth="2" strokeDasharray="6 3" /><text x={xAt(sc.length - 1) - 4} y={yy(sc[sc.length - 1]!) - 8} textAnchor="end" fontSize="11" fontWeight="800" fill="#1f6b4f">{brl.format(sc[sc.length - 1]!)}</text></>}
        <polyline points={S.map((w, i) => `${xAt(i)},${yy(w.end)}`).join(" ")} fill="none" stroke="#111413" strokeWidth="2.2" strokeLinejoin="round" />
        {S.map((w, i) => <circle key={i} cx={xAt(i)} cy={yy(w.end)} r={w.end < 0 ? 5 : 3.5} fill={w.end < 0 ? "#c62828" : "#111413"} stroke="#fff" strokeWidth="2" />)}
        {S[low]!.end < 0 && <text x={xAt(low) - 12} y={yy(S[low]!.end) - 10} textAnchor="end" fontSize="11.5" fontWeight="800" fill="#c62828">{brl.format(S[low]!.end)}</text>}
        {S.map((w, i) => <rect key={`h${i}`} x={L + i * bw} y={T} width={bw} height={H - B - T} fill="transparent" onMouseMove={(e) => { const r = box.current!.getBoundingClientRect(); setHover({ i, x: e.clientX - r.left, y: e.clientY - r.top }); }} />)}
      </svg>
      {hover && S[hover.i] && (
        <div className="pointer-events-none absolute z-10 max-w-[320px] rounded-[10px] bg-stone-900 px-2.5 py-2 text-[12.5px] text-white" style={{ left: hover.x > (box.current?.clientWidth ?? 600) - 330 ? hover.x - 320 : hover.x + 14, top: hover.y - 30 }}>
          <b className="block">semana de {ddmm(S[hover.i]!.from)}</b>
          {S[hover.i]!.events.length ? S[hover.i]!.events.slice(0, 8).map((e) => <div key={e.id} className="flex justify-between gap-3"><span className="truncate">{ddmm(e.date)} · {e.label}</span><span>{e.amount > 0 ? "+" : "−"}{brl2.format(Math.abs(e.amount))}</span></div>) : <div>nada lançado</div>}
          <div className="mt-1 flex justify-between gap-3 border-t border-stone-700 pt-1 font-bold"><span>Saldo previsto</span><span>{brl2.format(S[hover.i]!.end)}</span></div>
          {sc && <div className="flex justify-between gap-3"><span>no cenário de vendas</span><span>{brl2.format(sc[hover.i]!)}</span></div>}
        </div>
      )}
      <p className={`mt-2.5 rounded-xl px-3 py-2 text-[13px] ${firstNeg >= 0 ? "bg-red-50 text-red-900" : "bg-stone-50 text-stone-700"}`}>
        {firstNeg >= 0
          ? <><b>Atenção:</b> com o que está lançado, o saldo chega a <b>{brl.format(S[peak]!.end)}</b> na semana de {ddmm(S[peak]!.from)} e <b>fica negativo na semana de {ddmm(S[firstNeg]!.from)}</b> ({brl.format(S[firstNeg]!.end)}).</>
          : <>O saldo previsto fica positivo nas próximas {S.length} semanas; o menor é {brl.format(S[low]!.end)} na semana de {ddmm(S[low]!.from)}.</>}
        {sc && <> No <b className="text-[#1f6b4f]">cenário com vendas no ritmo do mês</b> ({brl.format(weeklySales)} por semana × margem de {Math.round(marginPercent!)}%), chega a <b>{brl.format(sc[sc.length - 1]!)}</b>.</>}
        {" "}<Link href="/financeiro/fluxo-caixa" className="font-bold text-[#1f6b4f]">Abrir o fluxo de caixa ›</Link>
      </p>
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
    if (!(before > 0)) return <span className="rounded-full bg-[#e5f2eb] px-1.5 text-[11px] font-extrabold text-[#1f6b4f]">novo</span>;
    const r = now / before;
    return r >= 2 ? <b className="text-[#1f6b4f]">{r.toLocaleString("pt-BR", { maximumFractionDigits: r >= 10 ? 0 : 1 })}×</b> : <b className={r >= 1 ? "text-[#1f6b4f]" : "text-amber-700"}>{r >= 1 ? "▲" : "▼"} {Math.round(Math.abs(r - 1) * 100)}%</b>;
  };
  return (
    <div className={`${card} p-4`}>
      <h3 className="text-[16px] font-bold">De onde vem o faturamento</h3>
      <p className="text-[13px] text-stone-500">{new Date(`${current.key}-15T12:00:00Z`).toLocaleDateString("pt-BR", { month: "long" })} por grupo · a linha mostra {months.map((m) => monthShort(m.key)).join(" → ")}</p>
      <div className="mt-2.5 grid grid-cols-[1fr_88px_52px_64px] gap-2.5 border-b border-stone-200 pb-1 text-[11px] font-extrabold uppercase tracking-[.06em] text-stone-500"><span>grupo</span><span className="text-right">valor</span><span className="text-right">{prev ? `vs ${monthShort(prev.key)}` : ""}</span><span className="text-right">tendência</span></div>
      {rows.map((g, i) => {
        const s = series(g.name);
        const mx = Math.max(...s, 1);
        const y = (v: number) => 18 - (v / mx) * 15;
        const pct = (g.revenue / total) * 100;
        return (
          <Link key={g.name} href={`/vendas/visao-geral?grupo=${encodeURIComponent(g.name)}`} className="grid grid-cols-[1fr_88px_52px_64px] items-center gap-2.5 border-b border-stone-100 py-2 hover:bg-stone-50">
            <div><p className="text-[13.5px] font-semibold">{GROUP_SHORT[g.name] ?? g.name}</p><div className="mt-1 h-[5px] rounded-full bg-stone-100"><i className="block h-full rounded-full" style={{ width: `${(g.revenue / top) * 100}%`, background: i === 0 ? "#1f6b4f" : "#6b716e" }} /></div></div>
            <div className="text-right text-[13.5px] font-extrabold">{brl.format(g.revenue)}<small className="block text-[11.5px] font-medium text-stone-500">{pct < 1 ? pct.toLocaleString("pt-BR", { maximumFractionDigits: 1 }) : Math.round(pct)}%</small></div>
            <div className="text-right text-[12.5px]">{delta(g.name, g.revenue)}</div>
            <svg viewBox="0 0 64 22" className="h-[22px] w-16" aria-hidden><polyline points={s.map((v, j) => `${4 + j * (56 / Math.max(1, s.length - 1))},${y(v)}`).join(" ")} fill="none" stroke="#9aa09d" strokeWidth="1.6" /><circle cx="60" cy={y(s[s.length - 1]!)} r="2.8" fill="#1f6b4f" /></svg>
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
  const tr = trendLine(tot);
  const W = 720, H = 250, L = 36, B = 22, T = 18, n = bars.length, bw = (W - L - 8) / n;
  const max = Math.max(1, ...tot, tr.at(n - 1)) * 1.1;
  const yy = (v: number) => H - B - (Math.max(0, v) / max) * (H - B - T);
  const step = max > 12000 ? 5000 : max > 6000 ? 2000 : max > 2500 ? 1000 : 500;
  const ticks: number[] = [];
  for (let t = 0; t <= max; t += step) ticks.push(t);
  const cx = (i: number) => L + i * bw + bw / 2;
  return (
    <div ref={box} className={`${card} relative p-4`}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div><h3 className="text-[16px] font-bold">Desempenho comercial</h3><p className="text-[13px] text-stone-500">{mode === "weeks" ? "as últimas 8 semanas" : "os últimos 14 dias"} · passe o mouse para ver por grupo</p></div>
        <div className="inline-flex rounded-[10px] bg-stone-100 p-[3px]">{(["weeks", "days"] as const).map((m) => <button key={m} type="button" onClick={() => setMode(m)} className={`rounded-lg px-2.5 py-1 text-[12.5px] font-bold ${mode === m ? "bg-white shadow-sm" : "text-stone-500"}`}>{m === "weeks" ? "8 semanas" : "14 dias"}</button>)}</div>
      </div>
      <p className="mt-2 rounded-xl bg-stone-50 px-3 py-2 text-[13px] text-stone-700"><b>Tendência:</b> {tr.slope >= 0 ? "alta" : "queda"} média de <b>{brl.format(Math.abs(tr.slope))} por {mode === "weeks" ? "semana" : "dia"}</b> {mode === "weeks" ? "nas últimas 8 semanas" : "nos últimos 14 dias"}.</p>
      <svg viewBox={`0 0 ${W} ${H}`} className="mt-1.5 block h-auto w-full" onMouseLeave={() => setHover(null)} role="img" aria-label="Vendas por período com tendência">
        {ticks.map((t) => <g key={t}><line x1={L} x2={W} y1={yy(t)} y2={yy(t)} stroke="#eceeed" /><text x={L - 6} y={yy(t) + 4} textAnchor="end" fontSize="11" fill="#8a908d">{k(t)}</text></g>)}
        {bars.map((b, i) => {
          const x = L + i * bw + bw * 0.18, w = bw * 0.64, h = yy(0) - yy(b.total);
          return (
            <g key={b.label}>
              {b.total > 0 && (h > 4 ? <path d={`M${x} ${yy(0)} V${yy(b.total) + 4} q0 -4 4 -4 H${x + w - 4} q4 0 4 4 V${yy(0)} Z`} fill={i === n - 1 ? "#6b4226" : "#c9b3a0"} /> : <rect x={x} y={yy(0) - Math.max(1, h)} width={w} height={Math.max(1, h)} fill="#c9b3a0" />)}
              {b.total > 0 && <text x={x + w / 2} y={yy(b.total) - 5} textAnchor="middle" fontSize="11" fontWeight="700" fill="#3d4441">{k(b.total)}</text>}
              <text x={x + w / 2} y={H - 6} textAnchor="middle" fontSize="10.5" fill="#8a908d">{b.label}</text>
              <rect x={L + i * bw} y={T} width={bw} height={H - B - T} fill="transparent" onMouseMove={(e) => { const r = box.current!.getBoundingClientRect(); setHover({ i, x: e.clientX - r.left, y: e.clientY - r.top }); }} />
            </g>
          );
        })}
        <line x1={cx(0)} y1={yy(tr.at(0))} x2={cx(n - 1)} y2={yy(tr.at(n - 1))} stroke="#111413" strokeWidth="2" strokeDasharray="6 4" opacity=".75" />
      </svg>
      {hover && bars[hover.i] && (
        <div className="pointer-events-none absolute z-10 rounded-[10px] bg-stone-900 px-2.5 py-2 text-[12.5px] text-white" style={{ left: hover.x > (box.current?.clientWidth ?? 600) - 240 ? hover.x - 240 : hover.x + 14, top: hover.y - 20 }}>
          <b className="block">{bars[hover.i]!.title}</b>
          {Object.entries(bars[hover.i]!.values).filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]).map(([g, v]) => <div key={g} className="flex justify-between gap-3.5"><span>{GROUP_SHORT[g] ?? g}</span><span>{brl2.format(v)}</span></div>)}
          <div className="mt-1 flex justify-between gap-3 border-t border-stone-700 pt-1 font-bold"><span>Total</span><span>{brl2.format(bars[hover.i]!.total)}</span></div>
        </div>
      )}
      <div className="mt-1 flex flex-wrap gap-x-3.5 text-[12.5px] text-stone-600">
        <span><i className="mr-1.5 inline-block size-2.5 rounded-[3px] align-[-1px] bg-[#c9b3a0]" />vendas do período</span>
        <span><i className="mr-1.5 inline-block size-2.5 rounded-[3px] align-[-1px] bg-[#6b4226]" />período atual</span>
        <span><i className="mr-1.5 inline-block h-[3px] w-4 rounded align-middle" style={{ background: "repeating-linear-gradient(90deg,#111413 0 6px,transparent 6px 10px)" }} />tendência</span>
        <Link href="/vendas/visao-geral" className="ml-auto font-bold text-[#1f6b4f]">Visão geral de vendas ›</Link>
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
      pill: g === null || g === undefined ? "—" : `~${g} dias`, tone: g === null || g === undefined ? "gray" : g < 15 ? "red" : g < 45 ? "amb" : "ok",
    },
    { href: "/financeiro/receber", title: "A receber nos próximos 7 dias", detail: `${week.receive7.count} ${week.receive7.count === 1 ? "título" : "títulos"}`, pill: brl.format(week.receive7.amount), tone: "gray" },
    { href: "/financeiro/pagar", title: "A pagar nos próximos 14 dias", detail: `${week.pay14.count} ${week.pay14.count === 1 ? "conta" : "contas"}, com as despesas fixas`, pill: brl.format(week.pay14.amount), tone: week.pay14.amount > 0 ? "amb" : "ok" },
    { href: "/financeiro/receber", title: "Vencidos a receber", detail: week.overdue.count ? `${week.overdue.count} ${week.overdue.count === 1 ? "título" : "títulos"} em atraso` : "nenhum título em atraso", pill: week.overdue.count ? brl.format(week.overdue.amount) : "nada", tone: week.overdue.count ? "red" : "ok" },
  ];
  const TONE = { amb: "bg-amber-50 text-amber-800", ok: "bg-[#e5f2eb] text-[#1f6b4f]", gray: "bg-stone-100 text-stone-700", red: "bg-red-50 text-red-700" };
  return (
    <div className={`${card} px-4 py-1.5`}>
      <p className={`${label} pb-1 pt-3`}>Na semana</p>
      {items.map((it, i) => (
        <Link key={it.title} href={it.href} className={`grid grid-cols-[1fr_auto_12px] items-center gap-3 py-3 hover:bg-stone-50 ${i ? "border-t border-stone-100" : ""}`}>
          <div><b className="text-[14.5px]">{it.title}</b><p className="text-[12.5px] text-stone-500">{it.detail}</p></div>
          <span className={`whitespace-nowrap rounded-full px-2.5 py-0.5 text-[12.5px] font-extrabold ${TONE[it.tone]}`}>{it.pill}</span>
          <span className="text-stone-400" aria-hidden>›</span>
        </Link>
      ))}
    </div>
  );
}
