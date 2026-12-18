"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { ClassMapSlide, type ClassMapData } from "@/components/cupping-class-map";
import { useParams } from "next/navigation";
import { ChevronLeft, ChevronRight, Eye, EyeOff, Maximize2, Power, X } from "lucide-react";
import { NotesResult, SlideView, type NotesAgg } from "@/components/cupping-class-notes";
import { ClickableSlide } from "@/components/cupping-class-slide";
import { GuidedRound } from "@/components/cupping-class-round";
import { CameraBubble } from "@/components/cupping-class-camera";
import { HostChatPanel, TelaoFeed, type Feed } from "@/components/cupping-class-feed";
import { SLIDE_SPOTS } from "@/lib/cupping-class-slide-spots";
import { CountUp, ProfileEditor, ResultReveal, type ProfileResult, type ResultCoffee } from "@/components/cupping-class-result";
import { CityBoard, CoffeeDot } from "@/components/cupping-class-ui";
import { CUPS, MIX_EXPERIMENTS, STAGES, TASTE_LABEL, coffeeLabel, roundCodes, SIGNA_CLASS_COFFEES } from "@/lib/cupping-class";
import { MixesResult, ModulationCards, TastesResult, UmamiCard, type MixesAgg, type TastesAgg } from "@/components/cupping-class-appreciation";

type Coffee = ResultCoffee;
type Live = {
  id: string; code: string; status: string; title: string; coffees: Coffee[];
  live: { stage: number; reveal: boolean; revealCoffees: boolean; stageStartedAt?: string };
  publicUrl: string; qrCodeDataUrl: string | null; participants: number; answeredByStage: number[];
  cities: Array<{ label: string; count: number }>;
  map?: ClassMapData | null;
  result: { stage: string; answered: number } | null;
  profileResult: ProfileResult | null;
  feed?: Feed;
};

const FINAL = STAGES.length;
const stageName = (i: number) => (i < 0 ? "Sala de espera" : i >= FINAL ? "Encerramento e relatório" : `${i + 1} ${STAGES[i]!.short}`);

function useElapsed(since?: string) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => { const id = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(id); }, []);
  if (!since) return "—";
  const s = Math.max(0, Math.floor((now - new Date(since).getTime()) / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

export default function ConduzirAulaPage() {
  const { id } = useParams<{ id: string }>();
  const [data, setData] = useState<Live | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [screen, setScreen] = useState(false);
  const [editing, setEditing] = useState(false);

  const load = useCallback(async () => {
    try {
      const r = await fetch(`/api/cupping-class/sessions/${id}/live`, { credentials: "include", cache: "no-store" });
      const body = await r.json();
      if (!r.ok) throw new Error(body.message ?? "Aula indisponível.");
      setData(body as Live); setError("");
    } catch (e) { setError(e instanceof Error ? e.message : "Sem conexão."); }
  }, [id]);
  useEffect(() => { void load(); const t = setInterval(load, 2500); return () => clearInterval(t); }, [load]);

  const setState = async (patch: { stage?: number; reveal?: boolean; revealCoffees?: boolean }) => {
    setBusy(true);
    try {
      const r = await fetch(`/api/cupping-class/sessions/${id}/state`, { method: "PATCH", credentials: "include", headers: { "Content-Type": "application/json" }, body: JSON.stringify(patch) });
      if (!r.ok) throw new Error((await r.json()).message ?? "Não foi possível mudar a etapa.");
      await load();
    } catch (e) { setError(e instanceof Error ? e.message : "Erro."); } finally { setBusy(false); }
  };

  const closeClass = async () => {
    if (!window.confirm("Encerrar a aula? Ninguém mais poderá responder. Cada pessoa continua vendo o próprio relatório.")) return;
    setBusy(true);
    try {
      const r = await fetch(`/api/cupping-class/sessions/${id}/close`, { method: "POST", credentials: "include" });
      if (!r.ok) throw new Error((await r.json()).message ?? "Não foi possível encerrar a aula.");
      await load();
    } catch (e) { setError(e instanceof Error ? e.message : "Erro."); } finally { setBusy(false); }
  };

  const elapsed = useElapsed(data?.live.stageStartedAt);
  if (!data) return <main className="p-6 text-stone-500">{error || "Carregando a aula..."}</main>;
  const stage = data.live.stage;
  const content = STAGES[stage];
  const answered = stage >= 0 && stage < FINAL ? data.answeredByStage[stage] ?? 0 : 0;
  const open = data.status === "OPEN";

  const controls = (
    <div className="flex flex-wrap gap-2">
      <button disabled={busy || stage <= -1 || !open} onClick={() => void setState({ stage: stage - 1 })} className="inline-flex items-center gap-1 rounded-xl border border-stone-200 px-3 py-2.5 text-sm font-bold disabled:opacity-40"><ChevronLeft size={16} />Voltar</button>
      {stage >= 0 && stage < FINAL && <button disabled={busy || !open} onClick={() => void setState({ reveal: !data.live.reveal })} className="inline-flex items-center gap-1.5 rounded-xl bg-[#e76500] px-4 py-2.5 text-sm font-bold text-white disabled:opacity-40">{data.live.reveal ? <><EyeOff size={16} />Ocultar resultado</> : <><Eye size={16} />Revelar resultado para a turma</>}</button>}
      {stage >= FINAL
        ? <button disabled={busy || !open} onClick={() => void closeClass()} className="inline-flex items-center gap-1.5 rounded-xl bg-[#aa0808] px-4 py-2.5 text-sm font-bold text-white disabled:opacity-40"><Power size={15} />{open ? "Encerrar a aula" : "Aula encerrada"}</button>
        : <button disabled={busy || !open} onClick={() => void setState({ stage: stage + 1 })} className="inline-flex items-center gap-1 rounded-xl bg-[#1d2d3e] px-4 py-2.5 text-sm font-bold text-white disabled:opacity-40">{stage < 0 ? "Começar a aula" : stage === FINAL - 1 ? "Ir para o encerramento" : "Próxima etapa"}<ChevronRight size={16} /></button>}
      <button disabled={busy || !open} onClick={() => void setState({ revealCoffees: !data.live.revealCoffees })} className="rounded-xl border border-stone-200 px-3 py-2.5 text-sm font-bold disabled:opacity-40">{data.live.revealCoffees ? "Esconder ficha dos cafés" : "Revelar ficha dos cafés"}</button>
    </div>
  );

  const body = (big: boolean) => (
    <>
      {stage < 0 && <LobbyScreen data={data} big={big} onStart={open ? () => void setState({ stage: 0 }) : undefined} />}
      {content && (
        <div>
          {!(big && (content.slide || (content.kind === "notes" && !data.live.reveal))) && (
            <>
              <p className={`font-bold uppercase tracking-[.12em] text-[#e76500] ${big ? "text-lg" : "text-[12px]"}`}>{content.subtitle}</p>
              <h2 className={`font-bold ${big ? "text-5xl" : "text-2xl"}`}>{content.title}</h2>
              <p className={`mt-2 rounded-xl bg-[#fff4e5] text-[#5c3300] ${big ? "p-4 text-2xl" : "p-3 text-sm"}`}><b>Em palavras simples:</b> {content.simple}</p>
            </>
          )}
          {content.slide && <div className={big ? "mx-auto max-w-[calc((100vh-140px)*16/9)]" : "mt-3"}>{SLIDE_SPOTS[content.key] ? <ClickableSlide src={content.slide} alt={content.title} spots={SLIDE_SPOTS[content.key]!} /> : <SlideView src={content.slide} alt={content.title} />}</div>}
          {content.kind === "tastes" && !(big && data.live.reveal) && (
            <div className={`mt-3 grid items-start gap-3 ${big ? "grid-cols-[3fr_2fr]" : "lg:grid-cols-[2fr_1fr]"}`}>
              <div className="grid grid-cols-4 items-start gap-2">{CUPS.map((cup) => <div key={cup.n} className={`rounded-2xl border-2 text-center ${big ? "p-4" : "p-2"}`} style={{ borderColor: `${cup.color}66` }}><span className={`mx-auto grid place-items-center rounded-full font-extrabold text-white ${big ? "h-16 w-16 text-3xl" : "h-9 w-9"}`} style={{ background: cup.color }}>{cup.n}</span><b className={`mt-1 block ${big ? "text-2xl" : "text-sm"}`}>{TASTE_LABEL[cup.taste]} {cup.emoji}</b><span className={`block text-stone-500 ${big ? "text-lg" : "text-[11px]"}`}>{cup.label}</span></div>)}</div>
              <UmamiCard big={big} />
            </div>
          )}
          {content.kind === "mixes" && (
            <>
            <div className={`mt-3 grid gap-3 ${big ? "grid-cols-3" : "md:grid-cols-3"}`}>{MIX_EXPERIMENTS.map((exp) => <div key={exp.key} className={`rounded-2xl bg-stone-50 ${big ? "p-5" : "p-3"}`}><p className={`font-bold text-[#e76500] ${big ? "text-xl" : "text-[12px]"}`}>{exp.title}</p><p className={big ? "mt-1 text-2xl" : "mt-1 text-sm"}><span className="mr-2">{exp.emojis}</span>{exp.doIt}</p></div>)}</div>
            <p className={`mt-5 font-bold ${big ? "text-3xl" : "text-sm"}`}>O que acontece se…? {!data.live.reveal && <span className={`font-normal text-stone-500 ${big ? "text-xl" : "text-xs"}`}>(as respostas aparecem quando você revelar)</span>}</p>
            <div className="mt-2"><ModulationCards big={big} revealAll={data.live.reveal} /></div>
            </>
          )}
          {content.kind === "notes" && !data.live.reveal && (
            <div className={big ? "mx-auto max-w-[calc((100vh-140px)*16/9)]" : "mt-3 overflow-hidden rounded-2xl border border-stone-200"}>
              <GuidedRound round={content.key === "notes2" ? 2 : 1} coffees={data.coffees.filter((c) => roundCodes(content.key, data.coffees.map((x) => x.code)).includes(c.code))} answered={answered} participants={data.participants} />
            </div>
          )}
          {!content.slide && content.kind !== "notes" && !(big && data.live.reveal) && <div className={`mt-3 grid gap-2 ${big ? "grid-cols-3 text-2xl" : "grid-cols-3 text-sm"}`}>{content.steps.map((s, i) => <div key={s} className="rounded-xl bg-stone-50 p-3"><b className="block">{i + 1}</b>{s}</div>)}</div>}
          {!big && <p className="mt-3 rounded-xl bg-[#fff4e5] p-3 text-sm text-[#8a4b00]">{content.host && <b>Conduz: {content.host}. </b>}<b>Sua dica:</b> {content.hostTip}</p>}
          {(!big || data.live.reveal) && data.result && <Results data={data} big={big} />}
        </div>
      )}
      {stage >= FINAL && (open && data.live.revealCoffees && data.profileResult ? (
        <>
          <ResultReveal coffees={data.coffees} result={data.profileResult} big={big} />
          {!big && <p className="mt-3 rounded-xl bg-[#fff4e5] p-3 text-sm text-[#8a4b00]"><b>Para terminar:</b> responda as últimas perguntas e toque em “Encerrar a aula”. O telão mostra o agradecimento e cada celular continua com o próprio relatório.</p>}
        </>
      ) : (
        <ClosingScreen data={data} big={big} closed={!open} />
      ))}
    </>
  );

  if (screen) {
    // Portal no <body>: o telão cobre todo o sistema, sem nada aparecendo por trás.
    // A câmera fica fora das duas telas para não desligar ao começar a aula.
    return createPortal(
      <>
        {stage < 0 ? (
          <div className="fixed inset-0 z-[1000] grid place-items-center" style={{ background: "#faf7f2" }}>
            <LobbyScreen data={data} big onStart={open ? () => void setState({ stage: 0 }) : undefined} />
            <button onClick={() => setScreen(false)} className="fixed right-3 top-3 rounded-xl bg-white/80 p-2 opacity-30 hover:opacity-100" aria-label="Sair do telão"><X /></button>
          </div>
        ) : (
          <div className="fixed inset-0 z-[1000] overflow-auto p-8 text-[#1d2d3e]" style={{ background: "#ffffff" }}>
            <div className="mb-6 flex items-center justify-between">
              <img src="/brand/logo/bispo-logo-official-transparent.png" alt="Bispo Coffees" className="w-48" />
              <div className="flex items-center gap-4 text-xl">{open ? <><span className="font-bold text-[#bb0000]">● AO VIVO</span><span>{data.participants} na sala</span></> : <span className="font-bold text-[#556b82]">Aula encerrada</span>}{stage >= 0 && stage < FINAL && <span>{answered} responderam</span>}
                <button onClick={() => setScreen(false)} className="rounded-xl border border-stone-200 p-2" aria-label="Sair do telão"><X /></button></div>
            </div>
            {body(true)}
            <div className="fixed bottom-4 right-4 rounded-2xl bg-white/90 p-2 opacity-40 shadow transition hover:opacity-100">{controls}</div>
          </div>
        )}
        <CameraBubble host={content?.host} />
        <TelaoFeed feed={data.feed} onHide={(m) => void fetch(`/api/cupping-class/sessions/${id}/chat`, { method: "PATCH", credentials: "include", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ hide: m }) }).then(load)} />
      </>,
      document.body,
    );
  }

  return (
    <main className="mx-auto max-w-7xl p-4 sm:p-6">
      <Link href="/laboratorio/aula" className="text-sm text-[#0a6ed1]">‹ Aulas</Link>
      <div className="mt-1 flex flex-wrap items-center justify-between gap-3">
        <div><h1 className="text-2xl font-bold text-[#1d2d3e]">{data.title}</h1><p className="text-sm text-stone-500">{data.code} · {open ? "aberta" : "encerrada"}</p></div>
        <div className="flex items-center gap-2">
          {open && <span className="font-bold text-[#bb0000]">● AO VIVO · {data.participants} na sala</span>}
          <button onClick={() => setScreen(true)} className="inline-flex items-center gap-1.5 rounded-xl border border-stone-200 px-3 py-2 text-sm font-bold"><Maximize2 size={15} />Modo telão</button>
          <button onClick={() => setEditing((v) => !v)} className="rounded-xl border border-stone-200 px-3 py-2 text-sm font-bold">Cafés</button>
          {open && <button onClick={() => void closeClass()} className="rounded-xl border border-stone-200 px-3 py-2 text-sm text-stone-600">Encerrar</button>}
        </div>
      </div>
      {error && <p className="mt-3 rounded-xl bg-amber-50 p-2 text-sm text-amber-800">{error}</p>}
      {editing && <CoffeeEditor data={data} onSaved={() => { setEditing(false); void load(); }} />}

      <div className="mt-4 grid gap-4 lg:grid-cols-[240px_1fr]">
        <aside className="rounded-2xl border border-stone-200 bg-stone-50 p-3">
          <p className="px-2 text-[11px] font-bold uppercase tracking-wide text-stone-500">Roteiro</p>
          {[-1, ...STAGES.map((_, i) => i), FINAL].map((i) => (
            <button key={i} disabled={busy || !open} onClick={() => void setState({ stage: i })} className={`mt-1 flex w-full items-center rounded-xl px-3 py-2 text-left text-sm ${i === stage ? "bg-[#1d2d3e] font-bold text-white" : i < stage ? "text-stone-500" : "text-stone-800 hover:bg-[#fff]"}`}>
              {stageName(i)}{i >= 0 && i < FINAL && <small className="ml-auto text-[11px] opacity-80">{data.answeredByStage[i] ?? 0}/{data.participants}</small>}
            </button>
          ))}
        </aside>
        <section className="rounded-2xl border border-stone-200 bg-[#fff] p-4">
          <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-4">
            <Kpi value={data.participants} label="entraram" />
            <Kpi value={stage >= 0 && stage < FINAL ? answered : "—"} label="responderam esta etapa" />
            <Kpi value={elapsed} label="tempo da etapa" />
            <Kpi value={data.live.reveal ? "revelado" : "oculto"} label="resultado para a turma" />
          </div>
          {body(false)}
          <div className="mt-5 border-t border-stone-100 pt-4">{controls}</div>
          {open && <HostChatPanel sessionId={id} feed={data.feed} onChange={() => void load()} />}
        </section>
      </div>
    </main>
  );
}

function Kpi({ value, label }: { value: string | number; label: string }) {
  return <div className="rounded-xl border border-stone-200 px-3 py-2"><b className="block text-2xl tabular-nums">{value}</b><span className="text-xs text-stone-500">{label}</span></div>;
}

function Results({ data, big }: { data: Live; big: boolean }) {
  const r = data.result!;
  const label = (code: string) => coffeeLabel(data.coffees, code);
  const ref = useRef<HTMLDivElement>(null);
  // No telão o resultado entra embaixo da explicação: rola até ele para a turma ver sem ninguém mexer.
  useEffect(() => { if (big) ref.current?.scrollIntoView({ behavior: "smooth", block: "start" }); }, [big, r.stage]);
  const box = (node: React.ReactNode) => <div ref={ref} className={big ? "mt-6 scroll-mt-24" : "mt-4 rounded-2xl border-2 border-[#e76500] p-3"}>{node}</div>;
  if (r.stage === "tastes") return box(<TastesResult agg={r as unknown as TastesAgg} big={big} />);
  if (r.stage === "mixes") return box(<MixesResult agg={r as unknown as MixesAgg} big={big} />);
  if (r.stage === "notes1" || r.stage === "notes2") return box(<><p className={`mb-3 font-bold ${big ? "text-4xl" : "text-sm"}`}>O que a turma sentiu · {r.answered} anotaram</p><NotesResult agg={r as unknown as NotesAgg} label={label} big={big} /></>);
  return null;
}

/** Encerramento: agradecimento, o que cada um leva no celular e o QR para voltar ao relatório. */
function ClosingScreen({ data, big, closed }: { data: Live; big: boolean; closed: boolean }) {
  const noted = data.answeredByStage[FINAL - 1] ?? 0;
  const cities = data.map?.cities.length ?? data.cities.length;
  // Dezembro e começo de janeiro: a despedida leva os votos de fim de ano.
  const now = new Date();
  const holidays = now.getMonth() === 11 || (now.getMonth() === 0 && now.getDate() <= 6);
  const wishes = holidays ? `Desejamos a você e à sua família um Feliz Natal e um ${now.getMonth() === 11 ? now.getFullYear() + 1 : now.getFullYear()} de muita saúde, paz e bons cafés.` : "Desejamos a você e à sua família muitos bons cafés pela frente.";
  const steps = closed
    ? ["Sua roda dos sabores e o relatório continuam no seu celular.", "Os cafés que você mais gostou estão indicados no relatório."]
    : ["Sua roda dos sabores e o relatório da aula já estão no seu celular.", "A seguir, a ficha de cada café: origem, processo e notas.", "Se ficou alguma dúvida, envie sua pergunta pelo chat."];
  if (!big) {
    return (
      <div>
        <p className="text-[12px] font-bold uppercase tracking-[.12em] text-[#e76500]">{closed ? "Aula encerrada" : "Encerramento"}</p>
        <h2 className="text-2xl font-bold">Muito obrigado pela presença.</h2>
        <p className="mt-1 text-sm text-[#1d2d3e]">{wishes}</p>
        <p className="mt-1 text-sm text-[#556b82]">Parceiro: <b className="text-[#1d2d3e]">Signa Coffee · Glaucia e Rodrigo</b>. Obrigado pela parceria neste encontro.</p>
        <p className="mt-1 text-sm text-[#556b82]">{data.participants} na sala · {noted} anotaram a rodada 2{cities ? ` · ${cities} cidades` : ""}</p>
        <ol className="mt-3 grid gap-2 md:grid-cols-3">{steps.map((s, i) => <li key={s} className="rounded-xl border border-[#d9e1e8] p-3 text-sm"><b className="mr-1 text-[#556b82]">{String(i + 1).padStart(2, "0")}</b>{s}</li>)}</ol>
        {!closed && <p className="mt-3 rounded-xl bg-[#fff4e5] p-3 text-sm text-[#8a4b00]"><b>Próximo passo:</b> toque em “Revelar ficha dos cafés”. Depois das perguntas, toque em “Encerrar a aula”.</p>}
      </div>
    );
  }
  return (
    <div key={closed ? "fim" : "encerramento"} className="mx-auto grid w-full max-w-[1500px] grid-cols-[1fr_auto] items-center gap-20 pt-6">
      <div>
        <p className="aula-up text-lg font-bold uppercase tracking-[.22em] text-[#e76500]">{closed ? "Aula encerrada" : "Encerramento"}</p>
        <h2 className="aula-up mt-4 text-7xl font-bold leading-[1.06] tracking-tight text-[#1d2d3e]" style={{ animationDelay: "150ms" }}>Muito obrigado<br />pela presença.</h2>
        <p className="aula-up mt-6 max-w-[900px] text-3xl leading-snug text-[#1d2d3e]" style={{ animationDelay: "450ms" }}>{wishes}</p>
        <div className="aula-up mt-10 h-px w-24 bg-[#e76500]" style={{ animationDelay: "700ms" }} />
        <ol className="mt-8 space-y-4">{steps.map((s, i) => <li key={s} style={{ animationDelay: `${900 + i * 300}ms` }} className="aula-up flex items-baseline gap-6 text-2xl leading-snug text-[#1d2d3e]"><span className="w-10 shrink-0 font-semibold tabular-nums text-[#556b82]">{String(i + 1).padStart(2, "0")}</span><span>{s}</span></li>)}</ol>
        <p className="aula-up mt-8 text-xl text-[#556b82]" style={{ animationDelay: "1800ms" }}><CountUp value={data.participants} ms={1500} /> pessoas na sala · <CountUp value={noted} ms={1500} /> anotaram a rodada 2{cities > 0 && <> · <CountUp value={cities} ms={1500} /> cidades</>}</p>
        <div className="aula-up mt-10 flex items-center gap-4 border-t border-[#d9e1e8] pt-6" style={{ animationDelay: "2100ms" }}>
          <img src="/brand/founders/suzi-ninov.jpg" alt="Suzi Ninov" className="h-16 w-16 rounded-full object-cover" />
          <img src="/brand/founders/jose-rezende.jpg" alt="José Rezende" className="-ml-7 h-16 w-16 rounded-full border-4 border-white object-cover" />
          <p className="text-2xl text-[#556b82]"><span className="font-semibold text-[#1d2d3e]">Suzi Ninov e José Rezende</span><br />Bispo True Coffee</p>
          <div className="ml-auto flex items-center gap-5 border-l border-[#d9e1e8] pl-8">
            <p className="text-xl leading-snug text-[#556b82]">Parceiro<br /><span className="font-semibold text-[#1d2d3e]">Glaucia e Rodrigo</span></p>
            <img src="/brand/partners/signa-coffee-logo.svg" alt="Signa Coffee" className="h-14 w-auto" />
          </div>
        </div>
      </div>
      {data.qrCodeDataUrl && (
        <div className="aula-up flex w-[360px] flex-col items-center rounded-3xl border border-[#d9e1e8] p-6 text-center" style={{ background: "#ffffff", animationDelay: "1200ms" }}>
          <img src={data.qrCodeDataUrl} alt="QR da aula" className="h-[300px] w-[300px]" />
          <b className="mt-3 text-xl font-semibold text-[#1d2d3e]">Seu relatório da aula</b>
          <span className="text-lg text-[#556b82]">Fechou a página? Aponte a câmera para voltar.</span>
        </div>
      )}
    </div>
  );
}

/** Sala de espera: 3 telas aprovadas que se revezam, com QR, link e contagem ao vivo por cima. */
const LOBBY_SLIDES: Array<{ src: string; alt: string; map?: true }> = [
  { src: "/aula/lobby-quem-somos.jpg", alt: "Quem somos: José e Suzi" },
  { src: "map", alt: "De onde a turma está provando", map: true },
  { src: "/aula/lobby-jose.jpg", alt: "José Rezende, o instrutor" },
  { src: "/aula/lobby-mesa.jpg", alt: "Prepare sua mesa" },
]

function LobbyScreen({ data, big, onStart }: { data: Live; big: boolean; onStart?: () => void }) {
  const [i, setI] = useState(0);
  // Gira sozinho a cada 12 s; tocar numa bolinha fixa a tela escolhida por 1 minuto.
  const [pausedUntil, setPausedUntil] = useState(0);
  useEffect(() => { const t = setInterval(() => { if (Date.now() >= pausedUntil) setI((v) => (v + 1) % LOBBY_SLIDES.length); }, 12000); return () => clearInterval(t); }, [pausedUntil]);
  const slide = LOBBY_SLIDES[i]!;
  const qrCenter = i === 0;
  // A faixa de baixo ocupa 96 de 1080 px do slide; a barra ao vivo é desenhada por cima dela.
  return (
    <div className={big ? "mx-auto w-full max-w-[calc(100vh*16/9)]" : ""}>
      <div className={`relative overflow-hidden ${big ? "" : "rounded-2xl border border-stone-200"}`} style={{ containerType: "inline-size" }}>
        {slide.map ? <div className="relative aspect-video w-full"><ClassMapSlide map={data.map} participants={data.participants} /></div> : <img src={slide.src} alt={slide.alt} className="block aspect-video w-full object-cover" />}
        {qrCenter && data.qrCodeDataUrl && (
          // Primeira tela: QR grande no centro, entre as fotos, para ler do fundo da sala.
          <div className="absolute left-1/2 top-[43%] flex -translate-x-1/2 -translate-y-1/2 flex-col items-center rounded-[1.2cqw] text-center shadow-2xl" style={{ background: "#ffffff", padding: "1.1cqw 1.1cqw .9cqw" }}>
            <img src={data.qrCodeDataUrl} alt="QR da aula" style={{ width: "15.5cqw", height: "15.5cqw" }} />
            <b className="text-[#1d2d3e]" style={{ fontSize: "1.45cqw", marginTop: ".5cqw" }}>📱 Aponte a câmera</b>
            <span className="text-[#556b82]" style={{ fontSize: "1cqw" }}>e entre na aula</span>
          </div>
        )}
        <div className="absolute inset-x-0 bottom-0 flex items-center" style={{ background: "#ffffff", height: "5cqw", gap: "1.15cqw", padding: "0 2.1cqw", borderTop: "1px solid #eee" }}>
          {!qrCenter && data.qrCodeDataUrl && <img src={data.qrCodeDataUrl} alt="QR da aula" style={{ width: "3.75cqw", height: "3.75cqw" }} />}
          <div className="min-w-0 flex-1 leading-tight" style={{ fontSize: "1.15cqw" }}>
            <p>{qrCenter ? "Ou entre em" : "Aponte a câmera ou entre em"} <b className="text-[#0a6ed1]">{data.publicUrl.replace(/^https?:\/\//, "")}</b></p>
            <p className="text-stone-500" style={{ fontSize: "0.95cqw" }}>Confira seu kit: {data.coffees.length} cafés moídos, filtros drip, copinhos e sachês</p>
          </div>
          <div className="flex" style={{ gap: "0.5cqw" }}>{LOBBY_SLIDES.map((s, j) => <button key={s.src} type="button" onClick={() => { setI(j); setPausedUntil(Date.now() + 60_000); }} aria-label={`Tela ${j + 1}: ${s.alt}`} title={s.alt} className="rounded-full" style={{ width: "0.7cqw", height: "0.7cqw", background: j === i ? "#1d2d3e" : "#d6d0c6" }} />)}</div>
          <span className="whitespace-nowrap font-bold text-[#bb0000]" style={{ fontSize: "1.15cqw" }}>● AO VIVO · {data.participants} na sala</span>
          {onStart && <button type="button" onClick={onStart} className="whitespace-nowrap rounded-xl font-bold text-white" style={{ background: "#0b3d2e", fontSize: "1.15cqw", padding: "0.6cqw 1.4cqw" }}>Começar a aula ›</button>}
        </div>
      </div>
      {!big && (
        <div className="mt-3 flex flex-wrap items-start gap-4">
          <button onClick={() => void navigator.clipboard?.writeText(data.publicUrl)} className="rounded-xl border border-stone-200 px-3 py-2 text-sm font-bold">Copiar link para o chat</button>
          <div className="min-w-[240px] flex-1"><CityBoard cities={data.cities} /></div>
        </div>
      )}
    </div>
  );
}

/** Nome, origem, processo e notas de cada café (revelados no fim). */
function CoffeeEditor({ data, onSaved }: { data: Live; onSaved: () => void }) {
  const [title, setTitle] = useState(data.title);
  const [coffees, setCoffees] = useState<Coffee[]>(() => data.coffees.map((c) => ({ ...c })));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const patch = (i: number, p: Partial<Coffee>) => setCoffees((list) => list.map((c, j) => (j === i ? { ...c, ...p } : c)));
  const save = async () => {
    setBusy(true); setError("");
    try {
      const r = await fetch(`/api/cupping-class/sessions/${data.id}/coffees`, { method: "PATCH", credentials: "include", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ title, coffees }) });
      if (!r.ok) throw new Error((await r.json()).message ?? "Não foi possível salvar.");
      onSaved();
    } catch (e) { setError(e instanceof Error ? e.message : "Erro."); } finally { setBusy(false); }
  };
  return (
    <section className="mt-4 rounded-2xl border border-stone-200 bg-[#fff] p-4">
      <h2 className="font-bold">Cafés</h2>
      <p className="text-sm text-stone-500">Use o mesmo nome do pacote que a pessoa recebeu (ex.: Clássico, Frutado): ele aparece para a turma desde o começo. Origem, processo, pontuação, notas e perfil só aparecem quando você tocar em “Revelar ficha dos cafés”.</p>
      {coffees.length === SIGNA_CLASS_COFFEES.length && (
        <button type="button" onClick={() => setCoffees((list) => list.map((c, i) => ({ ...c, ...SIGNA_CLASS_COFFEES[i]!, profile: { ...SIGNA_CLASS_COFFEES[i]!.profile } })))}
          className="mt-3 rounded-xl border border-[#0a6ed1] px-3 py-2 text-sm font-bold text-[#0a6ed1] hover:bg-[#eef5fc]">
          Preencher com os 4 cafés da Signa
        </button>
      )}
      <label className="mt-3 block text-sm font-semibold">Nome da aula<input value={title} onChange={(e) => setTitle(e.target.value)} className="mt-1 w-full rounded-xl border border-stone-200 p-2 font-normal" /></label>
      <div className="mt-3 space-y-4">
        {coffees.map((c, i) => (
          <div key={c.code} className="rounded-xl border border-stone-200 p-3">
            <div className="flex items-center gap-2 font-bold"><CoffeeDot code={c.code} />{c.name || `Café ${c.code}`}</div>
            <div className="mt-2 grid gap-2 md:grid-cols-4">
              <input placeholder="Nome no pacote (ex.: Clássico)" value={c.name ?? ""} onChange={(e) => patch(i, { name: e.target.value })} className="rounded-xl border border-stone-200 p-2 text-sm" />
              <input placeholder="Origem (região, altitude)" value={c.origin ?? ""} onChange={(e) => patch(i, { origin: e.target.value })} className="rounded-xl border border-stone-200 p-2 text-sm" />
              <input placeholder="Processo (natural, lavado...)" value={c.process ?? ""} onChange={(e) => patch(i, { process: e.target.value })} className="rounded-xl border border-stone-200 p-2 text-sm" />
              <input placeholder="Notas para a revelação" value={c.notes ?? ""} onChange={(e) => patch(i, { notes: e.target.value })} className="rounded-xl border border-stone-200 p-2 text-sm" />
            </div>
            <label className="mt-2 flex items-center gap-2 text-sm font-semibold">Pontuação<input type="number" min={60} max={100} step={0.25} placeholder="ex.: 84" value={c.score ?? ""} onChange={(e) => patch(i, { score: e.target.value === "" ? undefined : Number(e.target.value) })} className="w-28 rounded-xl border border-stone-200 p-2 font-normal" /></label>
            <p className="mt-3 text-sm font-semibold">Perfil do café <span className="font-normal text-stone-500">(o que ele realmente tem)</span></p>
            <ProfileEditor value={c.profile ?? {}} onChange={(profile) => patch(i, { profile })} />
          </div>
        ))}
      </div>
      {error && <p className="mt-2 rounded-xl bg-red-50 p-2 text-sm text-red-700">{error}</p>}
      <button onClick={() => void save()} disabled={busy} className="mt-3 rounded-xl bg-[#1d2d3e] px-4 py-2.5 text-sm font-bold text-white disabled:opacity-50">{busy ? "Salvando..." : "Salvar cafés"}</button>
    </section>
  );
}
