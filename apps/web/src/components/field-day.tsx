"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { CheckCircle2, Navigation, Play, RefreshCw, Square, UtensilsCrossed } from "lucide-react";
import { WhatsButton } from "@/components/whatsapp-sheet";
import { VisitOutcome } from "@/components/visit-outcome";
import { ActionBar, BisuStrip, FieldButton, FieldCard, FieldHeader, FieldRow, Pill, Strip } from "@/components/field-ui";
import { FieldDayMap } from "@/components/field-day-map";
import { getApiBaseUrl } from "@/lib/api-url";
import { fieldNative, fieldNotices, reminderTime } from "@/lib/field-native";

type Stop = { start: string; end: string; lat?: number; lng?: number; minutes: number; place: { id: string; name: string; kind: string } | null; kmFromPrevious: number | null; sold: number };
export type Reminder = { kind: "CUSTOMER" | "PROSPECT"; id: string; name: string; nextAction: string; date: string; status: "OVERDUE" | "TODAY" | "SOON"; daysLate: number; district: string | null };
export type DayReview = {
  districts: Array<{ district: string; visits: number; sold: number; minutes: number }>;
  districtOf?: Record<string, string | null>;
  congrats: string[];
  kaizen: string[];
  tomorrow: { district: string; text: string; customers: Array<{ id: string; name: string; daysSince: number | null }> } | null;
};
type Today = {
  consent: { version: number; accepted: boolean };
  day: { id: string; status: "ACTIVE" | "PAUSED" | "ENDED"; startedAt: string; endedAt: string | null; pauseKind?: string | null; lunchAt?: string | null } | null;
  lunch?: { activeMinutes: number; taken: boolean; due: boolean; dueAt: string | null } | null;
  reminders?: Reminder[];
  review?: DayReview | null;
  track?: Array<[number, number]> | null;
  summary: { km: number; totalMinutes: number; customerMinutes: number; drivingMinutes: number; stoppedMinutes: number; pauseMinutes: number; visits: number; visitsWithOrder: number; revenue: number; revenuePerKm: number | null; kmPerVisit: number | null; stops: Stop[] } | null;
  insights: string[];
  here: { id: string; name: string; kind: string; since: string | null } | null;
  route: Array<{ customerId: string; name: string; reason: string; value: number | null; distanceKm: number | null; visited: boolean }>;
};

const brl = (v: number) => `R$ ${Math.round(v).toLocaleString("pt-BR")}`;
const km = (v: number) => `${v.toLocaleString("pt-BR", { maximumFractionDigits: 1 })} km`;
const hm = (min: number) => `${Math.floor(min / 60)}h${String(Math.round(min % 60)).padStart(2, "0")}`;
const time = (iso: string) => new Date(iso).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo" });
const SEND_EVERY_MS = 60_000;
const ddmm = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;
const SNOOZE_KEY = "bbos.campo.almoco";
const LUNCH_ID = 1;
const REMINDER_IDS = Array.from({ length: 20 }, (_, i) => 100 + i);

/** "Daqui a 30 min": guarda até quando o aviso de almoço fica escondido (e quantas vezes adiou). */
function readSnooze(dayId: string): { until: number; count: number; off: boolean } {
  try {
    const v = JSON.parse(window.localStorage.getItem(SNOOZE_KEY) ?? "null") as { dayId: string; until: number; count: number; off?: boolean } | null;
    return v && v.dayId === dayId ? { until: v.until, count: v.count, off: Boolean(v.off) } : { until: 0, count: 0, off: false };
  } catch { return { until: 0, count: 0, off: false }; }
}
function writeSnooze(dayId: string, value: { until: number; count: number; off?: boolean }) {
  try { window.localStorage.setItem(SNOOZE_KEY, JSON.stringify({ dayId, ...value })); } catch { /* sem armazenamento */ }
}

export const REMINDER_PILL: Record<Reminder["status"], { tone: "bad" | "warn" | "blue"; label: (r: Reminder) => string }> = {
  OVERDUE: { tone: "bad", label: (r) => `atrasado ${r.daysLate} ${r.daysLate === 1 ? "dia" : "dias"}` },
  TODAY: { tone: "warn", label: () => "hoje" },
  SOON: { tone: "blue", label: (r) => ddmm(r.date) },
};

export function FieldDay({ firstName }: { firstName: string }) {
  const [data, setData] = useState<Today | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [consentOpen, setConsentOpen] = useState(false);
  const [agree, setAgree] = useState(false);
  const [arrived, setArrived] = useState<{ id: string; name: string } | null>(null);
  const [phones, setPhones] = useState<Record<string, string | null>>({});
  const [blocked, setBlocked] = useState(false);
  const [snooze, setSnooze] = useState({ until: 0, count: 0, off: false });
  const [clock, setClock] = useState(() => Date.now());
  const buffer = useRef<Array<{ at: string; lat: number; lng: number; accuracy: number | null; speed: number | null }>>([]);
  const api = getApiBaseUrl();

  const load = useCallback(async () => {
    const r = await fetch(`${api}/field/today`, { credentials: "include", cache: "no-store" }).catch(() => null);
    if (!r?.ok) return setError("Não foi possível carregar o seu dia agora.");
    setError("");
    setData((await r.json()) as Today);
  }, [api]);

  // Celular dos clientes da carteira, para o WhatsApp em 1 toque.
  useEffect(() => {
    void fetch(`${api}/seller-portfolio`, { credentials: "include", cache: "no-store" })
      .then(async (r) => r.ok && setPhones(Object.fromEntries(((await r.json()) as { customers: Array<{ id: string; phone: string | null }> }).customers.map((c) => [c.id, c.phone]))))
      .catch(() => undefined);
  }, [api]);

  useEffect(() => { void load(); const t = window.setInterval(() => { void load(); setClock(Date.now()); }, 60_000); return () => window.clearInterval(t); }, [load]);
  useEffect(() => { fieldNative.onBlocked(setBlocked); return () => fieldNative.onBlocked(null); }, []);
  const dayId = data?.day?.id ?? "";
  useEffect(() => { if (dayId) setSnooze(readSnooze(dayId)); }, [dayId]);

  // Avisos do Android: almoço (4 h em rota) e lembretes das próximas ações.
  const lunchAt = data?.day?.status === "ACTIVE" && data.lunch && !data.lunch.taken && !snooze.off
    ? new Date(Math.max(new Date(data.lunch.dueAt ?? 0).getTime(), snooze.until))
    : null;
  const lunchKey = lunchAt ? lunchAt.toISOString() : "";
  useEffect(() => {
    if (!fieldNotices.available()) return;
    void fieldNotices.replace(lunchKey ? [{ id: LUNCH_ID, title: "Hora de uma pausa 🍽️", body: "Você está há 4 h em rota. Que tal parar para almoçar? O GPS pausa até você tocar em Retomar.", at: new Date(lunchKey) }] : [], [LUNCH_ID]);
  }, [lunchKey]);
  const reminderKey = JSON.stringify((data?.reminders ?? []).filter((r) => r.status !== "OVERDUE").map((r) => [r.id, r.date, r.nextAction]));
  useEffect(() => {
    if (!fieldNotices.available()) return;
    const list = (JSON.parse(reminderKey) as Array<[string, string, string]>).map(([, date, action], i) => ({ i, date, action }));
    const names = new Map((data?.reminders ?? []).map((r) => [r.date + r.nextAction, r.name]));
    const notices = list.flatMap(({ i, date, action }) => {
      const at = reminderTime(date);
      return at ? [{ id: REMINDER_IDS[i]!, title: `Lembrete: ${names.get(date + action) ?? "cliente"}`, body: action, at }] : [];
    });
    void fieldNotices.replace(notices, REMINDER_IDS);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reminderKey]);

  const flush = useCallback(async () => {
    if (!buffer.current.length) return;
    const points = buffer.current.splice(0, buffer.current.length);
    await fetch(`${api}/field/points`, { method: "POST", credentials: "include", headers: { "content-type": "application/json" }, body: JSON.stringify({ points }) }).catch(() => { buffer.current.unshift(...points); });
  }, [api]);

  // GPS pelo navegador enquanto a tela está aberta (no app nativo, quem registra é o app).
  const active = data?.day?.status === "ACTIVE";
  useEffect(() => {
    if (active && fieldNative.available()) { void fieldNative.start(); return; } // app: GPS em segundo plano
    if (!active || !("geolocation" in navigator)) return;
    const watch = navigator.geolocation.watchPosition(
      (pos) => buffer.current.push({ at: new Date(pos.timestamp).toISOString(), lat: pos.coords.latitude, lng: pos.coords.longitude, accuracy: pos.coords.accuracy ?? null, speed: pos.coords.speed ?? null }),
      (err) => { if (err.code === 1) setBlocked(true); },
      { enableHighAccuracy: true, maximumAge: 15_000, timeout: 30_000 },
    );
    const timer = window.setInterval(() => void flush(), SEND_EVERY_MS);
    return () => { navigator.geolocation.clearWatch(watch); window.clearInterval(timer); void flush(); };
  }, [active, flush]);

  const dayAction = async (action: "START" | "PAUSE" | "LUNCH" | "RESUME" | "END") => {
    setBusy(true);
    setError("");
    if (action !== "START") await Promise.all([flush(), fieldNative.flush()]);
    const r = await fetch(`${api}/field/day`, { method: "POST", credentials: "include", headers: { "content-type": "application/json" }, body: JSON.stringify({ action }) }).catch(() => null);
    setBusy(false);
    if (!r?.ok) {
      const b = r ? ((await r.json().catch(() => ({}))) as { message?: string }) : {};
      if (r?.status === 403) setConsentOpen(true);
      return setError(b.message ?? "Não foi possível atualizar o dia.");
    }
    if (action === "PAUSE" || action === "LUNCH" || action === "END") await fieldNative.stop();
    await load();
  };

  const start = async () => {
    if (!data?.consent.accepted) return setConsentOpen(true);
    await dayAction("START");
  };

  const acceptAndStart = async () => {
    setBusy(true);
    const r = await fetch(`${api}/field/consent`, { method: "POST", credentials: "include", headers: { "content-type": "application/json" }, body: JSON.stringify({ version: data?.consent.version ?? 1 }) }).catch(() => null);
    setBusy(false);
    if (!r?.ok) return setError("Não foi possível registrar a concordância.");
    setConsentOpen(false);
    await load();
    await dayAction("START");
  };

  if (!data) return <p className="flex items-center gap-2 p-6 text-sm text-[#556b82]">{error || <><RefreshCw size={15} className="animate-spin" /> Preparando o seu dia…</>}</p>;

  const s = data.summary;
  const status = data.day?.status ?? null;
  const pending = data.route.filter((r) => !r.visited);
  const potential = pending.reduce((t, r) => t + (r.value ?? 0), 0);
  const hour = Number(new Date().toLocaleString("en-US", { hour: "numeric", hour12: false, timeZone: "America/Sao_Paulo" }));
  const greet = hour < 12 ? "Bom dia" : hour < 18 ? "Boa tarde" : "Boa noite";
  const here = data.here?.kind === "CUSTOMER" && status === "ACTIVE" ? { id: data.here.id, name: data.here.name } : null;
  const visiting = arrived ?? here;
  const reminders = data.reminders ?? [];
  const review = data.review ?? null;
  const lunching = status === "PAUSED" && data.day?.pauseKind === "LUNCH";
  const lunchTaken = Boolean(data.lunch?.taken || data.day?.lunchAt);
  const showLunch = status === "ACTIVE" && Boolean(data.lunch?.due) && !snooze.off && clock >= snooze.until;
  const nextStop = pending[0] ?? null;
  const plan = nextStop
    ? `Comece por ${nextStop.name}: ${nextStop.reason.charAt(0).toLowerCase()}${nextStop.reason.slice(1)}.${pending[1] ? ` Depois, ${pending[1].name}.` : ""}`
    : "Nenhum cliente da carteira pede visita hoje. Bom dia para prospectar.";
  const gpsPill = blocked && status === "ACTIVE"
    ? <Pill tone="bad">● Localização bloqueada</Pill>
    : status === "ACTIVE" ? <Pill tone="ok">● GPS ativo · desde {time(data.day!.startedAt)}</Pill>
    : lunching ? <Pill tone="warn">🍽️ Almoço · GPS pausado</Pill>
    : status === "PAUSED" ? <Pill tone="warn">GPS pausado</Pill>
    : <Pill tone="gray">GPS desligado</Pill>;
  const kpis = status === "ENDED" && s
    ? [
        { label: "Visitas", value: `${s.visits}`, hint: `${s.visitsWithOrder} com pedido` },
        { label: "Vendido", value: s.revenue ? brl(s.revenue) : "—" },
        { label: "Km", value: km(s.km), hint: s.revenuePerKm !== null ? `${brl(s.revenuePerKm)}/km` : undefined },
        { label: "Com clientes", value: hm(s.customerMinutes), hint: `de ${hm(s.totalMinutes)}` },
      ]
    : [
        { label: "Visitas", value: `${s?.visits ?? 0} de ${s ? s.visits + pending.length : pending.length}`, hint: "planejadas hoje" },
        { label: "Vendido hoje", value: s?.revenue ? brl(s.revenue) : "—", hint: s ? `${s.visitsWithOrder} com pedido` : undefined },
        { label: "Em rota", value: s ? hm(Math.max(0, s.totalMinutes - s.pauseMinutes)) : "—", hint: s ? undefined : "ao iniciar o dia" },
        { label: "Km", value: s ? km(s.km) : "—", hint: potential ? `~${brl(potential)} em jogo` : undefined },
      ];

  const snoozeLunch = () => {
    const next = { until: Date.now() + 30 * 60_000, count: snooze.count + 1, off: false };
    setSnooze(next);
    if (dayId) writeSnooze(dayId, next);
  };
  const lunchOff = () => {
    const next = { ...snooze, off: true };
    setSnooze(next);
    if (dayId) writeSnooze(dayId, next);
  };
  const arriveNext = () => {
    if (nextStop) setArrived({ id: nextStop.customerId, name: nextStop.name });
  };

  return (
    <div className="mx-auto max-w-[820px] space-y-2.5 pb-6">
      <FieldHeader
        crumb={`Campo › Meu dia · ${new Date().toLocaleDateString("pt-BR", { weekday: "long", day: "2-digit", month: "2-digit", timeZone: "America/Sao_Paulo" })}`}
        title={status === "ENDED" && s ? `Seu dia${firstName ? `, ${firstName}` : ""}` : `${greet}${firstName ? `, ${firstName}` : ""}`}
        aside={gpsPill}
        kpis={kpis}
      />

      {/* Estado do GPS */}
      {!status && (
        <Strip tone="gray" icon="📍">
          <b>GPS desligado.</b> Ele só liga quando você toca em <b>Iniciar dia</b> e desliga em Encerrar dia.
        </Strip>
      )}
      {blocked && status === "ACTIVE" && (
        <Strip tone="bad" icon="⚠️" actions={fieldNative.available()
          ? <FieldButton kind="primary" className="flex-none" onClick={() => void fieldNative.openSettings()}>Permitir localização</FieldButton>
          : undefined}>
          <b>Localização bloqueada.</b> Sem ela os km e as visitas não são contados. {fieldNative.available() ? "Toque em Permitir localização e escolha “Permitir o tempo todo”." : "Permita a localização para este site nas configurações do navegador."}
        </Strip>
      )}
      {lunching && (
        <Strip tone="warn" icon="🍽️" actions={<FieldButton kind="primary" className="flex-none" disabled={busy} onClick={() => void dayAction("RESUME")}><Play size={16} /> Voltar da pausa</FieldButton>}>
          <b>Bom almoço!</b> O GPS está pausado{data.day?.lunchAt ? ` desde ${time(data.day.lunchAt)}` : ""} e o tempo não conta como rota.
        </Strip>
      )}
      {showLunch && (
        <Strip tone="warn" icon="🍽️" actions={<>
          <FieldButton kind="primary" className="flex-none" disabled={busy} onClick={() => void dayAction("LUNCH")}>Parar para almoço</FieldButton>
          {snooze.count < 1
            ? <FieldButton className="flex-none" onClick={snoozeLunch}>Daqui a 30 min</FieldButton>
            : <FieldButton className="flex-none" onClick={lunchOff}>Hoje não</FieldButton>}
        </>}>
          <b>Você está há {hm(data.lunch?.activeMinutes ?? 240)} em rota.</b> Que tal parar para almoçar? O GPS pausa e volta quando você tocar em Voltar da pausa.
        </Strip>
      )}

      {error && <p role="alert" className="rounded-xl border border-[#f1b3b3] bg-[#fdecec] p-3 text-sm text-[#aa0808]">{error}</p>}

      {/* Chegou no cliente: "Como foi?" */}
      {visiting && <VisitOutcome key={visiting.id} customer={visiting} phone={phones[visiting.id] ?? null} onDone={() => { setArrived(null); void load(); }} />}

      {status !== "ENDED" && <BisuStrip title="BISU · plano do dia">{plan}</BisuStrip>}

      {/* Fim do dia: mapa, bairros e leitura da BISU */}
      {status === "ENDED" && s && (<>
        {(data.track?.length ?? 0) > 1 || s.stops.length > 0
          ? <FieldDayMap track={data.track ?? []} stops={s.stops} districts={review?.districts ?? []} districtOf={review?.districtOf ?? {}} />
          : <Strip tone="gray" icon="🗺️">O GPS não registrou trajeto hoje, então o mapa fica vazio. Confira se a localização está permitida antes de iniciar o próximo dia.</Strip>}
        {review && review.congrats.length > 0 && <BisuStrip title="BISU · Parabéns">{review.congrats.join(" ")}</BisuStrip>}
        {review && review.kaizen.length > 0 && (
          <FieldCard title="Kaizen · o que melhorar amanhã" aside="melhoria contínua">
            <ul className="space-y-1.5 px-3.5 py-2.5 text-[13px] text-[#1d2d3e]">{review.kaizen.map((k) => <li key={k} className="flex gap-2"><span className="text-[#e76500]">▸</span><span>{k}</span></li>)}</ul>
          </FieldCard>
        )}
        {!review?.congrats.length && !review?.kaizen.length && data.insights.map((i) => <BisuStrip key={i}>{i}</BisuStrip>)}
        {review?.tomorrow && (
          <FieldCard title="Roteiro sugerido para amanhã" aside={review.tomorrow.district}>
            <p className="px-3.5 pt-2.5 text-[13px] text-[#1d2d3e]">{review.tomorrow.text}</p>
            <div className="pt-1">
              {review.tomorrow.customers.map((c, i) => (
                <FieldRow key={c.id} dot={i + 1} title={c.name} sub={c.daysSince !== null ? `sem compra há ${c.daysSince} dias` : undefined}
                  right={<WhatsButton compact target={{ customerId: c.id, customerName: c.name, phone: phones[c.id] ?? null, kinds: ["VISIT", "RESTOCK", "FREE"] }} />} />
              ))}
            </div>
          </FieldCard>
        )}
      </>)}

      {/* Lembretes das próximas ações */}
      {reminders.length > 0 && (
        <FieldCard title="Lembretes" aside="próximas ações combinadas">
          {reminders.map((r) => {
            const pill = REMINDER_PILL[r.status];
            return (
              <FieldRow key={r.kind + r.id} dot={r.status === "OVERDUE" ? "!" : "⏰"} dotTone={r.status === "OVERDUE" ? "bad" : r.status === "TODAY" ? "warn" : "blue"}
                title={r.name} sub={`${r.nextAction}${r.kind === "PROSPECT" ? " · prospect" : ""}`} right={<Pill tone={pill.tone}>{pill.label(r)}</Pill>}>
                <div className="flex gap-1.5">
                  {r.kind === "CUSTOMER" && <WhatsButton compact target={{ customerId: r.id, customerName: r.name, phone: phones[r.id] ?? null, kinds: ["FOLLOW_UP", "VISIT", "FREE"], topic: r.nextAction }} />}
                  <Link href={r.kind === "CUSTOMER" ? `/atendimento?cliente=${encodeURIComponent(r.id)}` : `/prospeccao?id=${encodeURIComponent(r.id)}`} className="inline-flex min-h-11 flex-1 items-center justify-center rounded-[10px] border border-[#d9e1e8] text-[13px] font-extrabold text-[#0a6ed1]">Registrar ou remarcar</Link>
                </div>
              </FieldRow>
            );
          })}
        </FieldCard>
      )}

      {/* Rota de hoje */}
      {data.route.length > 0 && status !== "ENDED" && (
        <FieldCard title="Rota de hoje" aside={`${data.route.filter((r) => r.visited).length} de ${data.route.length} feitas · ordem pela distância`}>
          {data.route.map((r) => {
            const idx = pending.findIndex((x) => x.customerId === r.customerId);
            const next = !r.visited && idx === 0;
            return (
              <FieldRow key={r.customerId} dot={r.visited ? "✓" : idx + 1} dotTone={r.visited ? "ok" : next ? "warn" : "blue"}
                title={`${r.name}${r.value ? ` · ~${brl(r.value)}` : ""}`}
                sub={`${r.distanceKm !== null ? `${km(r.distanceKm)} · ` : ""}${r.reason}`}
                right={<Pill tone={r.visited ? "ok" : next ? "warn" : "blue"}>{r.visited ? "feita" : next ? "próxima" : "pendente"}</Pill>}>
                {!r.visited && (
                  <div className="flex gap-1.5">
                    <WhatsButton compact target={{ customerId: r.customerId, customerName: r.name, phone: phones[r.customerId] ?? null, kinds: ["VISIT", "RESTOCK", "FREE"] }} />
                    <a href={`https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(r.name)}`} target="_blank" rel="noreferrer" aria-label={`Navegar até ${r.name}`} className="inline-flex min-h-11 flex-1 items-center justify-center gap-1 rounded-[10px] border border-[#d9e1e8] text-[13px] font-extrabold text-[#0a6ed1]"><Navigation size={15} /> Ir</a>
                    {status === "ACTIVE"
                      ? <button type="button" onClick={() => setArrived({ id: r.customerId, name: r.name })} className="inline-flex min-h-11 flex-1 items-center justify-center gap-1 rounded-[10px] bg-[#0a6ed1] text-[13px] font-extrabold text-white"><CheckCircle2 size={15} /> Cheguei</button>
                      : <Link href={`/pedidos?novo=1&cliente=${encodeURIComponent(r.customerId)}`} className="inline-flex min-h-11 flex-1 items-center justify-center gap-1 rounded-[10px] bg-[#0a6ed1] text-[13px] font-extrabold text-white">+ Pedido</Link>}
                  </div>
                )}
              </FieldRow>
            );
          })}
        </FieldCard>
      )}

      {/* Paradas do dia */}
      {s && s.stops.length > 0 && (
        <FieldCard title="Suas paradas" aside={`${s.stops.length} · pelo GPS`}>
          {s.stops.map((stop, i) => (
            <FieldRow key={stop.start} dot={i + 1} dotTone={stop.sold > 0 ? "ok" : stop.place ? "blue" : "gray"}
              title={stop.place?.name ?? "Parada fora de cliente"}
              sub={`${time(stop.start)} · ${stop.minutes} min${stop.kmFromPrevious !== null ? ` · ${km(stop.kmFromPrevious)} da anterior` : ""}`}
              right={stop.sold > 0 ? <b className="text-[13px] text-[#256f3a]">{brl(stop.sold)}</b> : undefined} />
          ))}
        </FieldCard>
      )}

      {/* Ação principal sempre embaixo */}
      <ActionBar>
        {!status || status === "ENDED" ? (<>
          {status === "ENDED" && <FieldButton href="/campo/mensagens">Mensagens de hoje</FieldButton>}
          <FieldButton kind="primary" disabled={busy} onClick={() => void start()}><Play size={17} fill="currentColor" /> {status === "ENDED" ? "Iniciar outro dia" : "Iniciar dia · liga o GPS"}</FieldButton>
        </>) : status === "PAUSED" ? (<>
          <FieldButton disabled={busy} onClick={() => void dayAction("END")}><Square size={15} /> Encerrar dia</FieldButton>
          <FieldButton kind="primary" disabled={busy} onClick={() => void dayAction("RESUME")}><Play size={17} /> {lunching ? "Voltar do almoço" : "Retomar"}</FieldButton>
        </>) : (<>
          <FieldButton disabled={busy} onClick={() => void dayAction("END")}><Square size={15} /> Encerrar</FieldButton>
          {lunchTaken
            ? <FieldButton disabled={busy} onClick={() => void dayAction("PAUSE")}>Pausar</FieldButton>
            : <FieldButton disabled={busy} onClick={() => void dayAction("LUNCH")}><UtensilsCrossed size={15} /> Almoço</FieldButton>}
          {nextStop
            ? <FieldButton kind="primary" onClick={arriveNext}><CheckCircle2 size={16} /> Cheguei: {nextStop.name.split(" ").slice(0, 2).join(" ")}</FieldButton>
            : <FieldButton kind="primary" href="/atendimento"><CheckCircle2 size={16} /> Registrar visita</FieldButton>}
        </>)}
      </ActionBar>

      {consentOpen && typeof document !== "undefined" && createPortal(
        // Portal no <body>: fica por cima da barra inferior do BBOS em qualquer tela.
        <div role="dialog" aria-modal="true" aria-labelledby="consent-title" className="fixed inset-0 z-[200] flex items-end justify-center bg-black/45 sm:items-center sm:p-4">
          <div className="flex max-h-[100dvh] w-full max-w-[640px] flex-col overflow-hidden rounded-t-[28px] bg-white sm:max-h-[92dvh] sm:rounded-[28px]">
            <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-6 pb-3">
            <div className="grid size-12 place-items-center rounded-2xl bg-emerald-50 text-2xl">📍</div>
            <h2 id="consent-title" className="mt-3 text-2xl font-bold">Antes de começar o seu dia</h2>
            <p className="mt-1 text-[15px] text-stone-700">Para ajudar você a vender mais com menos tempo na estrada, o BBOS Campo registra a localização do tablet <b>somente entre &quot;Iniciar dia&quot; e &quot;Encerrar dia&quot;</b>.</p>
            <h3 className="mt-4 text-xs font-bold uppercase tracking-[.1em] text-emerald-700">Para que usamos</h3>
            <ul className="mt-1 list-disc space-y-0.5 pl-5 text-sm"><li>Calcular os km rodados e o tempo em cada cliente.</li><li>Sugerir a melhor rota e a ordem das visitas.</li><li>Gerar relatórios para melhorar o desempenho e deixar o dia mais eficiente.</li></ul>
            <h3 className="mt-3 text-xs font-bold uppercase tracking-[.1em] text-emerald-700">O que não fazemos</h3>
            <ul className="mt-1 list-disc space-y-0.5 pl-5 text-sm"><li>Não registramos nada fora do dia iniciado nem durante a pausa.</li><li>Não usamos a localização para nenhuma outra finalidade.</li></ul>
            <h3 className="mt-3 text-xs font-bold uppercase tracking-[.1em] text-emerald-700">Quem vê e por quanto tempo</h3>
            <ul className="mt-1 list-disc space-y-0.5 pl-5 text-sm"><li>Você vê o seu dia e o seu histórico; José e Suzi veem os relatórios de desempenho.</li><li>O trajeto fica guardado por 12 meses; os totais de km e visitas ficam no histórico.</li></ul>
            <h3 className="mt-3 text-xs font-bold uppercase tracking-[.1em] text-emerald-700">Seus direitos</h3>
            <ul className="mt-1 list-disc space-y-0.5 pl-5 text-sm"><li>Pausar ou encerrar o registro a qualquer momento.</li><li>Ver os seus dados e retirar a concordância. Depois disso, o trajeto deixa de ser registrado.</li></ul>
            <label className="mt-4 flex cursor-pointer items-start gap-3 rounded-2xl bg-stone-50 p-3 text-sm font-semibold">
              <input type="checkbox" checked={agree} onChange={(e) => setAgree(e.target.checked)} className="mt-0.5 size-5 accent-emerald-600" />
              Li e concordo com o registro da localização do tablet durante o meu dia de trabalho, para as finalidades acima.
            </label>
            </div>
            <div className="border-t border-stone-100 bg-white px-6 pb-[max(1rem,env(safe-area-inset-bottom))] pt-3">
              <button type="button" disabled={!agree || busy} onClick={() => void acceptAndStart()} className="w-full rounded-2xl bg-emerald-500 py-4 text-base font-extrabold text-emerald-950 disabled:opacity-40">{agree ? "Concordo e iniciar dia" : "Marque \"Li e concordo\" para continuar"}</button>
              <button type="button" onClick={() => setConsentOpen(false)} className="mt-1 w-full py-2 text-sm font-bold text-stone-500">Agora não</button>
              <p className="text-center text-[11px] text-stone-400">Versão {data.consent.version} · Bispo Coffees</p>
            </div>
          </div>
        </div>,
        document.body,
      )}
      <p className="mt-2 text-center text-xs text-[#8396a8]">Para retirar a concordância, fale com José ou Suzi ou use Configurações no app.</p>
    </div>
  );
}
