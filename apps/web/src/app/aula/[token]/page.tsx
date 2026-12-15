"use client";

import { PhoneReactBar } from "@/components/cupping-class-feed";
import { useCallback, useEffect, useRef, useState } from "react";
import { useParams } from "next/navigation";
import { getApiBaseUrl } from "@/lib/api-url";
import { FAMILY_LABEL, NOTE_ACIDS, STAGES, coffeeLabel, roundCodes, type StageContent } from "@/lib/cupping-class";
import { FlavorWheel, NotesInput, NotesResult, SlideView, type NotesAgg, type NotesAnswers } from "@/components/cupping-class-notes";
import { CoffeeDot } from "@/components/cupping-class-ui";
import { TasteLab } from "@/components/cupping-class-lab";
import { MatchReport, type ProfileMatch, type ResultCoffee } from "@/components/cupping-class-result";
import { KitChecklist, Welcome, MixesInput, MixesResult, TastesInput, TastesResult, type MixesAgg, type MixesAnswer, type TastesAgg, type TastesAnswer } from "@/components/cupping-class-appreciation";

type CoffeeAnswer = { intensity?: number; descriptors?: string[]; text?: string };
type Answers = { [stage: string]: unknown; tastes?: TastesAnswer; mixes?: MixesAnswer };
type Coffee = ResultCoffee;
type State = { title: string; open: boolean; live: { stage: number; reveal: boolean; revealCoffees: boolean }; coffees: Coffee[]; participants: number; chatPaused?: boolean };
type Result =
  | { kind: "hidden" }
  | { kind: "stage"; stage: string; result: { answered: number }; mine: unknown }
  | { kind: "final"; summary: Summary; coffees: Coffee[]; revealed?: boolean; match?: ProfileMatch | null };
export type Wheel = { flavor: Record<string, string[]>; acidity: Record<string, string[]>; aftertaste: Record<string, string[]>; families: Array<{ family: string; count: number }>; total: number };
type Summary = { family: string | null; wheel?: Wheel; recommendations?: Array<{ code: string; name: string | null; matched: string[] }> };
type StageOf<K extends string> = Extract<Result, { kind: "stage" }> & { stage: K };

const INK = "#1d2d3e";
const FINAL = STAGES.length;

async function call<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, { ...init, credentials: "omit", cache: "no-store", headers: init?.body ? { "Content-Type": "application/json" } : undefined });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error((body as { message?: string }).message ?? "Sem conexão. Tentando de novo...");
  return body as T;
}

export default function AulaPage() {
  const { token } = useParams<{ token: string }>();
  const API = `${getApiBaseUrl()}/cupping-class/public/${token}`;
  const storeKey = `bbos-aula:${token}`;
  const [state, setState] = useState<State | null>(null);
  const [error, setError] = useState("");
  const [participantId, setParticipantId] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [answers, setAnswers] = useState<Answers>({});
  const [saved, setSaved] = useState<"idle" | "saving" | "saved" | "error">("idle");
  const [result, setResult] = useState<Result | null>(null);
  const dirty = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Estado da aula: o celular segue o instrutor (consulta a cada 3 s).
  useEffect(() => {
    let stop = false;
    const tick = async () => {
      try { const next = await call<State>(`${API}/state`); if (!stop) { setState(next); setError(""); } } catch (e) { if (!stop) setError(e instanceof Error ? e.message : "Sem conexão."); }
    };
    void tick();
    const id = setInterval(tick, 3000);
    return () => { stop = true; clearInterval(id); };
  }, [API]);

  // Volta para a aula no mesmo aparelho (sem novo cadastro).
  useEffect(() => {
    try {
      const saved = JSON.parse(window.localStorage.getItem(storeKey) ?? "null") as { participantId?: string } | null;
      if (!saved?.participantId) return;
      void call<{ name: string; answers: Answers }>(`${API}/me?participantId=${encodeURIComponent(saved.participantId)}`)
        .then((me) => { setParticipantId(saved.participantId!); setName(me.name); setAnswers(me.answers ?? {}); })
        .catch(() => window.localStorage.removeItem(storeKey));
    } catch { /* armazenamento indisponível: segue sem lembrar */ }
  }, [API, storeKey]);

  const save = useCallback(async (next: Answers) => {
    if (!participantId) return;
    setSaved("saving");
    try { await call(`${API}/answers`, { method: "PATCH", body: JSON.stringify({ participantId, answers: next }) }); dirty.current = false; setSaved("saved"); } catch { setSaved("error"); }
  }, [API, participantId]);

  const update = (fn: (a: Answers) => Answers) => {
    setAnswers((current) => {
      const next = fn(current);
      dirty.current = true;
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => void save(next), 600);
      return next;
    });
  };

  // Se a conexão falhar, tenta salvar de novo.
  useEffect(() => {
    if (saved !== "error") return;
    const id = setTimeout(() => { if (dirty.current) void save(answers); }, 4000);
    return () => clearTimeout(id);
  }, [saved, answers, save]);

  const stage = state?.live.stage ?? -1;
  const reveal = state?.live.reveal ?? false;
  const revealCoffees = state?.live.revealCoffees ?? false;
  useEffect(() => {
    if (!participantId || (!reveal && stage !== FINAL)) { setResult(null); return; }
    let stop = false;
    const load = async () => { try { const r = await call<Result>(`${API}/result?participantId=${encodeURIComponent(participantId)}`); if (!stop) setResult(r); } catch { /* tenta no próximo ciclo */ } };
    void load();
    const id = setInterval(load, 6000);
    return () => { stop = true; clearInterval(id); };
  }, [API, participantId, stage, reveal, revealCoffees]);

  if (!state) return <Shell><p className="py-24 text-center text-stone-500">{error || "Abrindo a aula..."}</p></Shell>;

  if (!participantId) return <Join state={state} api={API} onJoined={(id, n) => { setParticipantId(id); setName(n); try { window.localStorage.setItem(storeKey, JSON.stringify({ participantId: id })); } catch { /* ok */ } }} />;

  const codes = state.coffees.map((c) => c.code);
  const label = (code: string) => coffeeLabel(state.coffees, code);
  const content = STAGES[stage];

  return (
    <Shell>
      <TopBar left={stage < 0 ? "Sala de espera" : stage >= FINAL ? "Aula concluída" : `Etapa ${stage + 1} de ${STAGES.length}`} live={state.open} />
      {stage >= 0 && stage < FINAL && <Progress stage={stage} />}
      {error && <p className="mx-4 mt-3 rounded-xl bg-amber-50 p-2 text-center text-xs text-amber-800">{error}</p>}
      {stage < 0 && <Lobby state={state} name={name} />}
      {content?.kind === "slide" && <StageHeader content={content} />}
      {content?.kind === "notes" && (
        <>
          <div className="px-4 pt-4">
            <p className="text-[11px] font-bold uppercase tracking-[.12em] text-[#e76500]">{content.subtitle}</p>
            <h1 className="mt-1 text-[23px] font-bold leading-tight">{content.title}</h1>
          </div>
          {stageResult(result, content.key) && <ResultBox answered={stageResult(result, content.key)!.result.answered}><NotesResult agg={stageResult(result, content.key)!.result as unknown as NotesAgg} label={label} mine={answers as NotesAnswers} /></ResultBox>}
          <NotesInput key={content.key} round={content.key === "notes1" ? 1 : 2} codes={roundCodes(content.key, codes)} label={label} value={answers as NotesAnswers} onChange={(group, code, descriptors) => update((a) => ({ ...a, [group]: { ...((a[group] as Record<string, CoffeeAnswer>) ?? {}), [code]: { descriptors } } }))} />
        </>
      )}
      {content?.kind === "tastes" && (
        <>
          <StageHeader content={content} />
          {stageResult(result, "tastes") && <ResultBox answered={stageResult(result, "tastes")!.result.answered}><TastesResult agg={stageResult(result, "tastes")!.result as unknown as TastesAgg} mine={answers.tastes} /></ResultBox>}
          <TastesInput value={answers.tastes ?? {}} onChange={(tastes) => update((a) => ({ ...a, tastes }))} />
          <TasteLab storeKey={storeKey} />
        </>
      )}
      {content?.kind === "mixes" && (
        <>
          <StageHeader content={content} />
          {stageResult(result, "mixes") && <ResultBox answered={stageResult(result, "mixes")!.result.answered}><MixesResult agg={stageResult(result, "mixes")!.result as unknown as MixesAgg} mine={answers.mixes} /></ResultBox>}
          <MixesInput value={answers.mixes ?? {}} onChange={(mixes) => update((a) => ({ ...a, mixes }))} />
        </>
      )}
      {stage >= FINAL && <Final token={token} participantId={participantId} result={result?.kind === "final" ? result : null} />}
      <div className="sticky bottom-0 z-20 mt-auto pt-4">
      {stage >= 0 && stage < FINAL && (
        <div className="border-t border-stone-100 bg-white/95 px-4 py-2.5 text-center text-[13px] backdrop-blur">
          {reveal ? <span className="font-semibold text-[#e76500]">O instrutor revelou o resultado da turma ↑</span> : saved === "saving" ? <span className="text-stone-500">Salvando...</span> : saved === "error" ? <span className="text-red-700">Sem conexão, vamos tentar de novo</span> : saved === "saved" ? <span className="text-[#256f3a]">✓ Respostas salvas · aguarde a turma</span> : <span className="text-stone-500">Responda no seu ritmo; o instrutor avança.</span>}
        </div>
      )}
      {state.open && <PhoneReactBar api={API} participantId={participantId} paused={!!state.chatPaused} />}
      </div>
    </Shell>
  );
}

function stageResult<K extends string>(result: Result | null, stage: K): StageOf<K> | null {
  return result?.kind === "stage" && result.stage === stage ? (result as StageOf<K>) : null;
}

function ResultBox({ answered, children }: { answered: number; children: React.ReactNode }) {
  return (
    <section className="mx-4 mt-4 rounded-2xl border-2 border-[#e76500] p-3">
      <p className="mb-2 text-[11px] font-bold uppercase tracking-[.12em] text-[#e76500]">Resultado da turma · {answered} responderam</p>
      {children}
    </section>
  );
}

function Shell({ children }: { children: React.ReactNode }) {
  return <main className="mx-auto flex min-h-screen max-w-md flex-col text-[#1d2d3e] md:max-w-4xl" style={{ background: "#ffffff" }}>{children}</main>;
}

function TopBar({ left, live }: { left: string; live: boolean }) {
  return (
    <div className="flex items-center justify-between gap-3 border-b border-stone-100 px-4 py-2.5 text-xs text-stone-500">
      <span className="flex items-center gap-3"><img src="/brand/logo/bispo-logo-official-transparent.png" alt="Bispo Coffees" className="h-5 w-auto" /><span className="border-l border-stone-200 pl-3">{left}</span></span>
      {live ? <span className="flex items-center gap-1.5 font-bold text-[#bb0000]"><i className="h-2 w-2 animate-pulse rounded-full bg-[#bb0000]" />AO VIVO</span> : <span>Encerrada</span>}
    </div>
  );
}

function Progress({ stage }: { stage: number }) {
  return <div className="flex gap-1 px-4 pt-3">{STAGES.map((s, i) => <i key={s.key} className="h-1 flex-1 rounded" style={{ background: i < stage ? INK : i === stage ? "#e76500" : "#e3e7eb" }} />)}</div>;
}

function Kit({ coffees }: { coffees: Coffee[] }) {
  return <div className="my-4 flex justify-between gap-2">{coffees.map((c) => <div key={c.code} className="flex flex-1 flex-col items-center gap-1 text-center text-[12px] font-semibold text-stone-700"><CoffeeDot code={c.code} size={50} />{c.name || `Café ${c.code}`}</div>)}</div>;
}

function Join({ state, api, onJoined }: { state: State; api: string; onJoined: (id: string, name: string) => void }) {
  const [name, setName] = useState("");
  const [city, setCity] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true); setErr("");
    try { const r = await call<{ participantId: string }>(`${api}/join`, { method: "POST", body: JSON.stringify({ name, city }) }); onJoined(r.participantId, name.trim()); } catch (x) { setErr(x instanceof Error ? x.message : "Não foi possível entrar."); } finally { setBusy(false); }
  };
  return (
    <Shell>
      <TopBar left="Aula ao vivo" live={state.open} />
      <form onSubmit={submit} className="px-5 pb-8 pt-5">
        <img src="/brand/logo/bispo-logo-official-transparent.png" alt="Bispo Coffees" className="mb-4 w-40" />
        <p className="text-[11px] font-bold uppercase tracking-[.12em] text-[#e76500]">{state.title}</p>
        <h1 className="mt-1 text-[24px] font-bold leading-tight">Antes de escolher cafés, aprendemos a entender de onde eles vêm.</h1>
        <p className="mt-2 text-sm text-stone-600">Não precisa saber nada de café. Eu vou guiar cada passo, e você só conta o que sentiu. Não existe resposta errada.</p>
        <Kit coffees={state.coffees} />
        {!state.open ? <p className="rounded-xl bg-stone-100 p-4 text-center text-sm">Esta aula já foi encerrada.</p> : (
          <>
            <label className="block text-sm font-bold">Seu nome<input required maxLength={80} value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" className="mt-1.5 w-full rounded-xl border border-stone-200 p-3 text-base font-normal" /></label>
            <label className="mt-3 block text-sm font-bold">De onde você está provando?<input maxLength={80} value={city} onChange={(e) => setCity(e.target.value)} placeholder="Cidade · UF" className="mt-1.5 w-full rounded-xl border border-stone-200 p-3 text-base font-normal" /></label>
            <p className="mt-2 text-xs text-stone-500">Usamos só para a aula de hoje. Sem senha, sem cadastro.</p>
            {err && <p className="mt-3 rounded-xl bg-red-50 p-3 text-sm text-red-700">{err}</p>}
            <button disabled={busy} className="mt-5 w-full rounded-2xl p-4 text-base font-bold text-white disabled:opacity-60" style={{ background: INK }}>{busy ? "Entrando..." : "Entrar na aula"}</button>
          </>
        )}
      </form>
    </Shell>
  );
}

function Lobby({ state, name }: { state: State; name: string }) {
  return (
    <section className="px-5 py-6">
      <p className="text-[11px] font-bold uppercase tracking-[.12em] text-[#e76500]">{state.title}</p>
      <h1 className="mt-1 text-2xl font-bold">Oi, {name.split(" ")[0]}! Você está na sala.</h1>
      <p className="mt-2 text-sm text-stone-600"><b className="text-[#1d2d3e]">{state.participants}</b> {state.participants === 1 ? "pessoa já entrou" : "pessoas já entraram"}. O instrutor vai começar em instantes.</p>
      <div className="mt-4"><Welcome /></div>
      <Kit coffees={state.coffees} />
      <KitChecklist coffees={state.coffees} />
      <p className="mt-3 rounded-2xl bg-[#fff4e5] p-3 text-[13px] text-[#5c3300]">Marque o que já está na mesa. A aula começa pelos <b>copinhos</b>: vamos provar os gostos antes do café.</p>
    </section>
  );
}

function StageHeader({ content }: { content: StageContent }) {
  return (
    <div className="px-4 pt-4">
      <p className="text-[11px] font-bold uppercase tracking-[.12em] text-[#e76500]">{content.subtitle}</p>
      <h1 className="mt-1 text-[23px] font-bold leading-tight">{content.title}</h1>
      {content.slide && <div className="mt-3"><a href={content.slide} target="_blank" rel="noreferrer"><SlideView src={content.slide} alt={content.title} /></a><p className="mt-1 text-center text-[11px] text-stone-400">Toque na imagem para ampliar</p></div>}
      <p className="mt-3 rounded-xl bg-[#fff4e5] p-3 text-[13.5px] leading-snug text-[#5c3300]"><b>Em palavras simples:</b> {content.simple}</p>
      {!content.slide && <div className="mt-3 grid grid-cols-3 gap-2">{content.steps.map((step, i) => <div key={step} className="rounded-xl bg-stone-50 p-2 text-[12px] leading-snug"><b className="block text-base">{i + 1}</b>{step}</div>)}</div>}
      <p className="mt-3 rounded-xl bg-[#eef4fb] p-3 text-[12.5px] text-[#0a4f94]"><b>Você sabia?</b> {content.fact}</p>
    </div>
  );
}

function Final({ token, participantId, result }: { token: string; participantId: string; result: Extract<Result, { kind: "final" }> | null }) {
  if (!result) return <p className="py-20 text-center text-stone-500">Preparando sua roda dos sabores...</p>;
  const s = result.summary;
  const wheel = s.wheel ?? { flavor: {}, acidity: {}, aftertaste: {}, families: [], total: 0 };
  const label = (code: string) => coffeeLabel(result.coffees, code);
  const acids = NOTE_ACIDS.filter((a) => a.key !== "nao-senti");
  const top = wheel.families.slice(0, 2).map((f) => FAMILY_LABEL[f.family] ?? f.family);
  return (
    <section className="px-5 py-5">
      <p className="text-xs font-bold uppercase tracking-[.12em] text-[#e76500]">Sua roda dos sabores</p>
      <h1 className="mt-1 text-[24px] font-bold leading-tight">{wheel.total ? `Você encontrou ${wheel.total} ${wheel.total === 1 ? "sabor" : "sabores"}` : "Obrigado por provar com a gente!"}</h1>
      {top.length > 0 && <p className="mt-1 text-sm text-stone-600">Sua roda puxa para <b>{top.join(" e para ")}</b>.</p>}
      <div className="mt-3 flex justify-center"><FlavorWheel found={wheel.flavor} total={wheel.total} size={340} /></div>
      <div className="mt-3 rounded-2xl border border-stone-200 p-3">
        <p className="text-sm font-bold">Acidez que você sentiu</p>
        <div className="mt-2 flex flex-wrap gap-1.5">{acids.map((a) => { const found = wheel.acidity[a.key]; return <span key={a.key} className="rounded-full px-3 py-1 text-[13px] font-semibold" style={found ? { background: "#e9b949", color: "#1d2d3e" } : { background: "#f1efeb", color: "#9a9fa4" }}>{a.label}{found && <b className="ml-1 tracking-[2px]">{found.join("")}</b>}</span>; })}</div>
      </div>
      {s.recommendations && s.recommendations.length > 0 && <p className="mt-3 rounded-2xl bg-[#1d2d3e] p-3 text-[14px] text-white">Cafés da Bispo com esse perfil: {s.recommendations.map((r, i) => <span key={r.code}>{i > 0 ? " e " : ""}<b className="text-[#ffd27a]">{label(r.code)}</b></span>)}.</p>}
      {result.revealed && result.match && <MatchReport coffees={result.coffees} match={result.match} />}
      {result.revealed && (
        <div className="mt-5">
          <p className="text-sm font-bold">A ficha de cada café</p>
          <div className="mt-2 space-y-2">{result.coffees.map((c) => <div key={c.code} className="flex gap-2 rounded-xl bg-stone-50 p-2.5 text-[13px]"><CoffeeDot code={c.code} size={24} /><div><b>{c.name ?? `Café ${c.code}`}</b><p className="text-stone-600">{[c.origin, c.process, c.score ? `${c.score} pts` : ""].filter(Boolean).join(" · ")}</p>{c.notes && <p className="mt-0.5 text-stone-500">{c.notes}</p>}</div></div>)}</div>
        </div>
      )}
      <a href={`/aula/${token}/relatorio?p=${encodeURIComponent(participantId)}`} className="mt-6 block w-full rounded-2xl p-4 text-center text-base font-bold text-white" style={{ background: INK }}>Ver meu relatório da aula</a>
      <p className="mt-2 text-center text-xs text-stone-500">Dá para salvar em PDF e compartilhar.</p>
    </section>
  );
}
