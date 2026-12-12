"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useParams } from "next/navigation";
import { getApiBaseUrl } from "@/lib/api-url";
import { FAMILY_LABEL, STAGES, TASTE_EMOJI, TASTE_LABEL, coffeeLabel, faceOf, howtoLabel, noteOf, type StageContent } from "@/lib/cupping-class";
import { StageIllustration } from "@/components/cupping-class-illustrations";
import { CoffeeDot, CoffeeRadar, MiniHistogram, NoteChip, NoteImage, coffeeColor } from "@/components/cupping-class-ui";
import { HowtoInput, HowtoResult, KitChecklist, LikingInput, Welcome, LikingResult, MixesInput, MixesResult, TastesInput, TastesResult, type HowtoAgg, type HowtoAnswer, type LikingAgg, type MixesAgg, type MixesAnswer, type TastesAgg, type TastesAnswer } from "@/components/cupping-class-appreciation";

type CoffeeAnswer = { intensity?: number; descriptors?: string[]; text?: string };
type Answers = { [stage: string]: unknown; favorite?: string[]; tastes?: TastesAnswer; mixes?: MixesAnswer; liking?: Record<string, number>; howto?: Record<string, HowtoAnswer> };
type Coffee = { code: string; name?: string; origin?: string; process?: string; notes?: string };
type State = { title: string; open: boolean; live: { stage: number; reveal: boolean; revealCoffees: boolean }; coffees: Coffee[]; participants: number };
type StageResult = { code: string; n: number; mean: number | null; histogram: number[]; divided: boolean; descriptors: Array<{ key: string; count: number; pct: number }> };
type RankResult = { code: string; firsts: number; firstPct: number; meanRank: number | null };
type Result =
  | { kind: "hidden" }
  | { kind: "stage"; stage: string; result: { answered: number; coffees: Array<StageResult | RankResult> }; mine: unknown }
  | { kind: "final"; summary: Summary; coffees: Coffee[]; revealed?: boolean };
type Summary = { family: string | null; radarStages: string[]; profile: Array<{ code: string; mine: Array<number | null>; class: Array<number | null> }>; myFavorite: string | null; classFavorite: string | null; myFavoriteLiking: number | null; favoriteTaste: string | null; moment: string | null };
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
      {content && ["aroma", "acidity", "sweetness", "body"].includes(content.kind) && (
        <TasteStage content={content} codes={codes} label={label} answers={(answers[content.key] as Record<string, CoffeeAnswer>) ?? {}} onChange={(code, value) => update((a) => ({ ...a, [content.key]: { ...((a[content.key] as Record<string, CoffeeAnswer>) ?? {}), [code]: value } }))} result={result?.kind === "stage" && result.stage === content.key ? result : null} />
      )}
      {content?.kind === "tastes" && (
        <>
          <StageHeader content={content} />
          {stageResult(result, "tastes") && <ResultBox answered={stageResult(result, "tastes")!.result.answered}><TastesResult agg={stageResult(result, "tastes")!.result as unknown as TastesAgg} mine={answers.tastes} /></ResultBox>}
          <TastesInput value={answers.tastes ?? {}} onChange={(tastes) => update((a) => ({ ...a, tastes }))} />
        </>
      )}
      {content?.kind === "mixes" && (
        <>
          <StageHeader content={content} />
          {stageResult(result, "mixes") && <ResultBox answered={stageResult(result, "mixes")!.result.answered}><MixesResult agg={stageResult(result, "mixes")!.result as unknown as MixesAgg} mine={answers.mixes} /></ResultBox>}
          <MixesInput value={answers.mixes ?? {}} onChange={(mixes) => update((a) => ({ ...a, mixes }))} />
        </>
      )}
      {content?.kind === "liking" && (
        <>
          <StageHeader content={content} />
          {stageResult(result, "liking") && <ResultBox answered={stageResult(result, "liking")!.result.answered}><LikingResult agg={stageResult(result, "liking")!.result as unknown as LikingAgg} label={label} mine={answers.liking} /></ResultBox>}
          <LikingInput codes={codes} label={label} value={answers.liking ?? {}} onChange={(liking) => update((a) => ({ ...a, liking }))} />
        </>
      )}
      {content?.kind === "howto" && (
        <>
          <StageHeader content={content} />
          {stageResult(result, "howto") && <ResultBox answered={stageResult(result, "howto")!.result.answered}><HowtoResult agg={stageResult(result, "howto")!.result as unknown as HowtoAgg} label={label} /></ResultBox>}
          <HowtoInput codes={codes} label={label} value={answers.howto ?? {}} onChange={(howto) => update((a) => ({ ...a, howto }))} />
        </>
      )}
      {content?.key === "favorite" && <Ranking content={content} codes={codes} label={label} ranking={answers.favorite ?? []} onChange={(favorite) => update((a) => ({ ...a, favorite }))} result={result?.kind === "stage" && result.stage === "favorite" ? result : null} />}
      {stage >= FINAL && <Final token={token} participantId={participantId} result={result?.kind === "final" ? result : null} />}
      {stage >= 0 && stage < FINAL && (
        <div className="sticky bottom-0 mt-4 border-t border-stone-100 bg-white/95 px-4 py-3 text-center text-[13px] backdrop-blur">
          {reveal ? <span className="font-semibold text-[#e76500]">O instrutor revelou o resultado da turma ↑</span> : saved === "saving" ? <span className="text-stone-500">Salvando...</span> : saved === "error" ? <span className="text-red-700">Sem conexão, vamos tentar de novo</span> : saved === "saved" ? <span className="text-[#256f3a]">✓ Respostas salvas · aguarde a turma</span> : <span className="text-stone-500">Responda no seu ritmo; o instrutor avança.</span>}
        </div>
      )}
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
  return <main className="mx-auto min-h-screen max-w-md text-[#1d2d3e] md:max-w-4xl" style={{ background: "#ffffff" }}>{children}</main>;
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
      <p className="mt-2 rounded-xl bg-[#fff4e5] p-3 text-[13.5px] leading-snug text-[#5c3300]"><b>Em palavras simples:</b> {content.simple}</p>
      {content.image ? <div className="mt-3 h-32 rounded-2xl bg-cover bg-center md:h-44" style={{ backgroundImage: `url(${content.image})` }} /> : <div className="md:mx-auto md:max-w-xl [&>*]:mt-3"><StageIllustration stage={content.key} /></div>}
      <div className="mt-3 grid grid-cols-3 gap-2">{content.steps.map((step, i) => <div key={step} className="rounded-xl bg-stone-50 p-2 text-[12px] leading-snug"><b className="block text-base">{i + 1}</b>{step}</div>)}</div>
      <p className="mt-3 rounded-xl bg-[#eef4fb] p-3 text-[12.5px] text-[#0a4f94]"><b>Você sabia?</b> {content.fact}</p>
    </div>
  );
}

function TasteStage({ content, codes, label, answers, onChange, result }: { content: StageContent; codes: string[]; label: (code: string) => string; answers: Record<string, CoffeeAnswer>; onChange: (code: string, value: CoffeeAnswer) => void; result: Extract<Result, { kind: "stage" }> | null }) {
  const isAcid = content.key === "acidity";
  return (
    <>
      <StageHeader content={content} />
      {result && <ClassResult content={content} result={result} codes={codes} label={label} />}
      <div className="grid gap-3 px-4 pt-4 md:grid-cols-2">
        {codes.map((code) => {
          const a = answers[code] ?? {};
          const color = coffeeColor(code);
          const toggle = (key: string) => {
            const list = a.descriptors ?? [];
            const next = list.includes(key) ? list.filter((k) => k !== key) : [...list, key].slice(-8);
            onChange(code, { ...a, descriptors: next });
          };
          const picked = (a.descriptors ?? []).map(noteOf).filter((n) => n.hint);
          return (
            <section key={code} className="rounded-2xl border border-stone-200 p-3">
              <div className="flex items-center gap-2 font-bold"><CoffeeDot code={code} />{label(code)}<span className="ml-auto text-xs font-normal text-stone-500">{a.intensity ? `${content.scale[0]} ← ${a.intensity} → ${content.scale[1]}` : "toque na intensidade"}</span></div>
              <div className="mt-2.5 flex gap-1.5">
                {[1, 2, 3, 4, 5].map((n) => (
                  <button key={n} type="button" onClick={() => onChange(code, { ...a, intensity: n })} className="h-10 flex-1 rounded-xl text-sm font-bold" style={a.intensity === n ? { background: color, color: "white" } : { background: "#f5f6f7", color: "#5b6b7a" }} aria-pressed={a.intensity === n}>{n}</button>
                ))}
              </div>
              <div className="mt-1 flex justify-between text-[10px] text-stone-400"><span>{content.scale[0]}</span><span>{content.scale[1]}</span></div>
              <p className="mt-2 text-[12px] font-semibold text-stone-500">{content.notesTitle}</p>
              <div className="mt-1.5 flex flex-wrap gap-1.5">{content.notes.map((note) => <NoteChip key={note.key} noteKey={note.key} selected={a.descriptors?.includes(note.key)} onClick={() => toggle(note.key)} color={color} />)}</div>
              {isAcid && picked.length > 0 && <div className="mt-2 space-y-1">{picked.map((n) => <p key={n.key} className="text-[12px] text-stone-600"><b>{n.label}:</b> {n.hint}</p>)}</div>}
              <label className="mt-3 block text-[12px] font-semibold text-stone-500">
                Com suas palavras <span className="font-normal">(opcional)</span>
                <textarea value={a.text ?? ""} maxLength={280} rows={2} onChange={(e) => onChange(code, { ...a, text: e.target.value })} placeholder="Ex.: lembrou o bolo de laranja da minha avó" className="mt-1 w-full resize-none rounded-xl border border-stone-200 p-2.5 text-[14px] font-normal text-stone-800" />
              </label>
            </section>
          );
        })}
        {isAcid && (
          <details className="rounded-2xl bg-stone-50 p-3 text-[13px] md:col-span-2">
            <summary className="cursor-pointer font-bold">Guia dos 6 tipos de acidez</summary>
            <div className="mt-2 space-y-2">{content.notes.map((n) => <div key={n.key} className="flex items-center gap-2"><NoteImage note={n} size={34} /><p><b>{n.label}.</b> {n.hint}</p></div>)}</div>
          </details>
        )}
      </div>
    </>
  );
}

function ClassResult({ content, result, codes, label }: { content: StageContent; result: Extract<Result, { kind: "stage" }>; codes: string[]; label: (code: string) => string }) {
  const mine = (result.mine ?? {}) as Record<string, CoffeeAnswer>;
  return (
    <section className="mx-4 mt-4 rounded-2xl border-2 border-[#e76500] p-3">
      <p className="text-[11px] font-bold uppercase tracking-[.12em] text-[#e76500]">O que a turma sentiu · {result.result.answered} responderam</p>
      <div className="mt-2 grid gap-4 md:grid-cols-2">
        {codes.map((code) => {
          const r = result.result.coffees.find((c) => c.code === code) as StageResult | undefined;
          if (!r) return null;
          const my = mine[code];
          return (
            <div key={code}>
              <div className="flex items-center gap-2 text-sm font-bold"><CoffeeDot code={code} size={22} />{label(code)}<span className="ml-auto text-xs font-normal text-stone-500">média {r.mean ?? "—"}</span>{r.divided && <span className="rounded-full bg-[#fff4e5] px-2 py-0.5 text-[10px] font-bold text-[#8a4b00]">turma dividida</span>}</div>
              <div className="mt-1.5"><MiniHistogram histogram={r.histogram} mine={my?.intensity} color={coffeeColor(code)} labels={content.scale} /></div>
              <div className="mt-2 space-y-1">
                {r.descriptors.slice(0, 3).map((d) => (
                  <div key={d.key} className="flex items-center gap-2 text-[12.5px]">
                    <NoteImage note={noteOf(d.key)} size={20} />
                    <span className="w-28 truncate">{noteOf(d.key).label}{my?.descriptors?.includes(d.key) ? " ✓" : ""}</span>
                    <span className="h-1.5 flex-1 rounded bg-stone-100"><span className="block h-1.5 rounded" style={{ width: `${d.pct}%`, background: coffeeColor(code) }} /></span>
                    <b className="w-9 text-right">{d.pct}%</b>
                  </div>
                ))}
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}

function Ranking({ content, codes, label, ranking, onChange, result }: { content: StageContent; codes: string[]; label: (code: string) => string; ranking: string[]; onChange: (r: string[]) => void; result: Extract<Result, { kind: "stage" }> | null }) {
  const left = codes.filter((c) => !ranking.includes(c));
  return (
    <>
      <StageHeader content={content} />
      <section className="px-4 pt-4">
        <p className="text-sm font-bold">Toque do favorito ao menos preferido</p>
        <ol className="mt-2 space-y-2">
          {ranking.map((code, i) => <li key={code} className="flex items-center gap-3 rounded-2xl border border-stone-200 p-3 font-bold"><span className="w-6 text-lg">{i + 1}º</span><CoffeeDot code={code} />{label(code)}{i === 0 && <span className="ml-auto text-sm">❤</span>}</li>)}
        </ol>
        <div className="mt-3 flex gap-2">{left.map((code) => <button key={code} type="button" onClick={() => onChange([...ranking, code])} className="flex flex-1 flex-col items-center gap-1 rounded-2xl border border-dashed border-stone-300 p-3 text-xs"><CoffeeDot code={code} size={38} />{label(code)}</button>)}</div>
        {ranking.length > 0 && <button type="button" onClick={() => onChange([])} className="mt-3 text-sm text-stone-500 underline">Recomeçar o ranking</button>}
        {result && (
          <div className="mt-4 rounded-2xl border-2 border-[#e76500] p-3">
            <p className="text-[11px] font-bold uppercase tracking-[.12em] text-[#e76500]">Preferido da turma · {result.result.answered} votos</p>
            {(result.result.coffees as RankResult[]).slice().sort((a, b) => b.firsts - a.firsts).map((r) => (
              <div key={r.code} className="mt-2 flex items-center gap-2 text-[13px]"><CoffeeDot code={r.code} size={22} /><span className="w-24 truncate">{label(r.code)}</span><span className="h-2 flex-1 rounded bg-stone-100"><span className="block h-2 rounded" style={{ width: `${r.firstPct}%`, background: coffeeColor(r.code) }} /></span><b className="w-10 text-right">{r.firstPct}%</b>{ranking[0] === r.code && <span className="text-xs">você</span>}</div>
            ))}
          </div>
        )}
      </section>
    </>
  );
}

function Final({ token, participantId, result }: { token: string; participantId: string; result: Extract<Result, { kind: "final" }> | null }) {
  if (!result) return <p className="py-20 text-center text-stone-500">Preparando seu resumo...</p>;
  const s = result.summary;
  const axes = s.radarStages.map((k) => STAGES.find((x) => x.key === k)?.short ?? k);
  const revealed = result.revealed ?? false;
  const label = (code: string) => coffeeLabel(result.coffees, code);
  return (
    <section className="px-5 py-5">
      <p className="text-xs font-bold uppercase tracking-[.12em] text-[#e76500]">Sua apreciação</p>
      <h1 className="mt-1 text-[24px] font-bold leading-tight">{s.family ? `Seu perfil: ${FAMILY_LABEL[s.family] ?? s.family}` : "Obrigado por provar com a gente!"}</h1>
      <div className="mt-3 grid grid-cols-3 gap-2 text-center">
        <div className="rounded-2xl bg-stone-50 p-2.5"><span className="block text-2xl">{faceOf(s.myFavoriteLiking)?.emoji ?? "❤️"}</span><b className="block truncate text-[13px]">{s.myFavorite ? label(s.myFavorite) : "—"}</b><span className="text-[10.5px] text-stone-500">seu favorito</span></div>
        <div className="rounded-2xl bg-stone-50 p-2.5"><span className="block text-2xl">{s.favoriteTaste ? TASTE_EMOJI[s.favoriteTaste] : "👅"}</span><b className="block text-[13px]">{s.favoriteTaste ? TASTE_LABEL[s.favoriteTaste] : "—"}</b><span className="text-[10.5px] text-stone-500">gosto preferido</span></div>
        <div className="rounded-2xl bg-stone-50 p-2.5"><span className="block text-2xl">{s.moment ? howtoLabel(s.moment)?.emoji : "🕒"}</span><b className="block text-[13px]">{s.moment ? howtoLabel(s.moment)?.label : "—"}</b><span className="text-[10.5px] text-stone-500">seu momento</span></div>
      </div>
      {s.classFavorite && <p className="mt-2 text-center text-[12.5px] text-stone-600">Preferido da turma: <b>{label(s.classFavorite)}</b>{s.myFavorite === s.classFavorite ? " · igual ao seu ❤️" : ""}</p>}
      <div className="mt-3 flex justify-center"><CoffeeRadar axes={axes} series={s.profile.map((p) => ({ code: p.code, values: p.mine }))} /></div>
      <div className="flex flex-wrap justify-center gap-3 text-xs">{s.profile.map((p) => <span key={p.code} className="flex items-center gap-1"><CoffeeDot code={p.code} size={14} />{label(p.code)}</span>)}</div>
      {revealed && (
        <div className="mt-5">
          <p className="text-sm font-bold">A ficha de cada café</p>
          <div className="mt-2 space-y-2">{result.coffees.map((c) => <div key={c.code} className="flex gap-2 rounded-xl bg-stone-50 p-2.5 text-[13px]"><CoffeeDot code={c.code} size={24} /><div><b>{c.name ?? `Café ${c.code}`}</b><p className="text-stone-600">{[c.origin, c.process].filter(Boolean).join(" · ")}</p>{c.notes && <p className="mt-0.5 text-stone-500">{c.notes}</p>}</div></div>)}</div>
        </div>
      )}
      <a href={`/aula/${token}/relatorio?p=${encodeURIComponent(participantId)}`} className="mt-6 block w-full rounded-2xl p-4 text-center text-base font-bold text-white" style={{ background: INK }}>Ver meu relatório da aula</a>
      <p className="mt-2 text-center text-xs text-stone-500">Dá para salvar em PDF e compartilhar.</p>
    </section>
  );
}

