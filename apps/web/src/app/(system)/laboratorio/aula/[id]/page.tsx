"use client";

import { useCallback, useEffect, useState } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { useParams } from "next/navigation";
import { ChevronLeft, ChevronRight, Eye, EyeOff, Maximize2, X } from "lucide-react";
import { StageIllustration } from "@/components/cupping-class-illustrations";
import { CityBoard, CoffeeDot, LearningCurve, MiniHistogram, NoteChip, NoteImage, coffeeColor, type LearningPoint } from "@/components/cupping-class-ui";
import { STAGES, coffeeLabel, noteOf } from "@/lib/cupping-class";
import { INTRO_PARTS, IntroPart, IntroSlide } from "@/components/cupping-class-intro";

type CoffeeAnswer = { intensity?: number; descriptors?: string[] };
type Coffee = { code: string; name?: string; origin?: string; process?: string; notes?: string; reference?: Record<string, CoffeeAnswer> };
type StageRes = { code: string; n: number; mean: number | null; histogram: number[]; divided: boolean; descriptors: Array<{ key: string; count: number; pct: number }> };
type RankRes = { code: string; firsts: number; firstPct: number; meanRank: number | null };
type Live = {
  id: string; code: string; status: string; title: string; coffees: Coffee[];
  live: { stage: number; reveal: boolean; revealCoffees: boolean; stageStartedAt?: string };
  publicUrl: string; qrCodeDataUrl: string | null; participants: number; answeredByStage: number[];
  cities: Array<{ label: string; count: number }>; learning: LearningPoint[];
  result: { stage: string; answered: number; coffees: Array<StageRes | RankRes> } | null;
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
  // Introdução (os 5 gostos etc.) é só da tela do instrutor: a turma já tem a versão completa na sala de espera.
  const [intro, setIntro] = useState<number | null>(null);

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
      <button disabled={busy || stage >= FINAL || !open} onClick={() => void setState({ stage: stage + 1 })} className="inline-flex items-center gap-1 rounded-xl bg-[#1d2d3e] px-4 py-2.5 text-sm font-bold text-white disabled:opacity-40">{stage < 0 ? "Começar a aula" : stage === FINAL - 1 ? "Encerrar e mostrar relatórios" : "Próxima etapa"}<ChevronRight size={16} /></button>
      <button disabled={busy || !open} onClick={() => void setState({ revealCoffees: !data.live.revealCoffees })} className="rounded-xl border border-stone-200 px-3 py-2.5 text-sm font-bold disabled:opacity-40">{data.live.revealCoffees ? "Esconder ficha dos cafés" : "Revelar ficha dos cafés"}</button>
    </div>
  );

  const introControls = stage < 0 && (
    <div className="flex flex-wrap items-center gap-2">
      <span className="text-sm font-bold text-stone-600">Introdução:</span>
      {INTRO_PARTS.map((label, i) => <button key={label} onClick={() => setIntro(i)} className={`rounded-xl px-3 py-2 text-sm font-bold ${intro === i ? "bg-[#e76500] text-white" : "border border-stone-200"}`}>{i + 1}. {label}</button>)}
      {intro !== null && <button onClick={() => setIntro(null)} className="rounded-xl border border-stone-200 px-3 py-2 text-sm">Voltar ao QR</button>}
    </div>
  );

  const body = (big: boolean) => (
    <>
      {stage < 0 && intro !== null && (big ? <IntroSlide part={intro} /> : <div><p className="text-[12px] font-bold uppercase tracking-[.12em] text-[#e76500]">Introdução · {intro + 1}/{INTRO_PARTS.length}</p><h2 className="mb-3 text-2xl font-bold">{INTRO_PARTS[intro]}</h2><IntroPart part={intro} /></div>)}
      {stage < 0 && intro === null && (
        <div className={`grid items-center gap-6 ${big ? "md:grid-cols-[420px_1fr]" : "md:grid-cols-[260px_1fr]"}`}>
          {data.qrCodeDataUrl && <img src={data.qrCodeDataUrl} alt="QR da aula" className="w-full rounded-2xl border border-stone-200 bg-white p-2" />}
          <div>
            <p className={`font-bold ${big ? "text-5xl" : "text-2xl"}`}>Aponte a câmera para entrar</p>
            <p className={`mt-2 break-all text-[#0a6ed1] ${big ? "text-2xl" : "text-sm"}`}>{data.publicUrl}</p>
            <p className={`mt-4 ${big ? "text-3xl" : "text-lg"}`}><b>{data.participants}</b> {data.participants === 1 ? "pessoa na sala" : "pessoas na sala"}</p>
            {!big && <button onClick={() => void navigator.clipboard?.writeText(data.publicUrl)} className="mt-3 rounded-xl border border-stone-200 px-3 py-2 text-sm font-bold">Copiar link para o chat</button>}
            <CityBoard cities={data.cities} big={big} />
          </div>
        </div>
      )}
      {content && (
        <div>
          <p className={`font-bold uppercase tracking-[.12em] text-[#e76500] ${big ? "text-lg" : "text-[12px]"}`}>{content.subtitle}</p>
          <h2 className={`font-bold ${big ? "text-5xl" : "text-2xl"}`}>{content.title}</h2>
          <p className={`mt-2 rounded-xl bg-[#fff4e5] text-[#5c3300] ${big ? "p-4 text-2xl" : "p-3 text-sm"}`}><b>Em palavras simples:</b> {content.simple}</p>
          {content.image ? <div className={`mt-3 rounded-2xl bg-cover bg-center ${big ? "h-64" : "h-36"}`} style={{ backgroundImage: `url(${content.image})` }} /> : <div className={`mt-3 ${big ? "max-w-3xl" : "max-w-xl"}`}><StageIllustration stage={content.key} /></div>}
          <div className={`mt-3 grid gap-2 ${big ? "grid-cols-3 text-2xl" : "grid-cols-3 text-sm"}`}>{content.steps.map((s, i) => <div key={s} className="rounded-xl bg-stone-50 p-3"><b className="block">{i + 1}</b>{s}</div>)}</div>
          {!big && <p className="mt-3 rounded-xl bg-[#fff4e5] p-3 text-sm text-[#8a4b00]"><b>Sua dica:</b> {content.hostTip}</p>}
          {content.key === "acidity" && (data.live.reveal || big) && (
            <div className={`mt-3 grid gap-2 ${big ? "grid-cols-3" : "grid-cols-2 lg:grid-cols-3"}`}>{content.notes.map((n) => <div key={n.key} className="flex items-center gap-2 rounded-xl border border-stone-200 p-2"><NoteImage note={n} size={big ? 56 : 34} /><p className={big ? "text-lg" : "text-[12.5px]"}><b>{n.label}.</b> {n.hint}</p></div>)}</div>
          )}
          {(!big || data.live.reveal) && data.result && <Results data={data} big={big} />}
        </div>
      )}
      {((big && (data.live.reveal || stage >= FINAL)) || (!big && stage >= 0)) && data.learning.some((p) => p.pct !== null) && (
        <div className={big ? "mt-8" : "mt-5 rounded-2xl border border-stone-200 p-3"}>
          <p className={`font-bold ${big ? "text-2xl" : "text-sm"}`}>A turma aprendendo · concordância com a referência</p>
          <LearningCurve points={data.learning} big={big} />
        </div>
      )}
      {stage >= FINAL && <p className={big ? "text-4xl font-bold" : "text-lg"}>A turma está vendo o perfil e pode abrir o <b>relatório de experiência sensorial</b>. {data.answeredByStage[FINAL - 1] ?? 0} de {data.participants} montaram o ranking.</p>}
    </>
  );

  if (screen) {
    // Portal no <body>: o telão cobre todo o sistema, sem nada aparecendo por trás.
    return createPortal(
      <div className="fixed inset-0 z-[1000] overflow-auto p-8 text-[#1d2d3e]" style={{ background: "#ffffff" }}>
        <div className="mb-6 flex items-center justify-between">
          <img src="/brand/logo/bispo-logo-official-transparent.png" alt="Bispo Coffees" className="w-48" />
          <div className="flex items-center gap-4 text-xl"><span className="font-bold text-[#bb0000]">● AO VIVO</span><span>{data.participants} na sala</span>{stage >= 0 && stage < FINAL && <span>{answered} responderam</span>}
            <button onClick={() => setScreen(false)} className="rounded-xl border border-stone-200 p-2" aria-label="Sair do telão"><X /></button></div>
        </div>
        {body(true)}
        <div className="fixed bottom-4 right-4 space-y-2 rounded-2xl bg-white/90 p-2 opacity-40 shadow transition hover:opacity-100">{introControls}{controls}</div>
      </div>,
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
          <button onClick={() => setEditing((v) => !v)} className="rounded-xl border border-stone-200 px-3 py-2 text-sm font-bold">Cafés e referência</button>
          {open && <button onClick={() => { if (window.confirm("Encerrar a aula? Ninguém mais poderá responder.")) void fetch(`/api/cupping-class/sessions/${id}/close`, { method: "POST", credentials: "include" }).then(load); }} className="rounded-xl border border-stone-200 px-3 py-2 text-sm text-stone-600">Encerrar</button>}
        </div>
      </div>
      {error && <p className="mt-3 rounded-xl bg-amber-50 p-2 text-sm text-amber-800">{error}</p>}
      {editing && <CoffeeEditor data={data} onSaved={() => { setEditing(false); void load(); }} />}

      <div className="mt-4 grid gap-4 lg:grid-cols-[240px_1fr]">
        <aside className="rounded-2xl border border-stone-200 bg-stone-50 p-3">
          <p className="px-2 text-[11px] font-bold uppercase tracking-wide text-stone-500">Roteiro</p>
          {[-1, ...STAGES.map((_, i) => i), FINAL].map((i) => (
            <button key={i} disabled={busy || !open} onClick={() => void setState({ stage: i })} className={`mt-1 flex w-full items-center rounded-xl px-3 py-2 text-left text-sm ${i === stage ? "bg-[#1d2d3e] font-bold text-white" : i < stage ? "text-stone-500" : "text-stone-800 hover:bg-white"}`}>
              {stageName(i)}{i >= 0 && i < FINAL && <small className="ml-auto text-[11px] opacity-80">{data.answeredByStage[i] ?? 0}/{data.participants}</small>}
            </button>
          ))}
        </aside>
        <section className="rounded-2xl border border-stone-200 bg-white p-4">
          <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-4">
            <Kpi value={data.participants} label="entraram" />
            <Kpi value={stage >= 0 && stage < FINAL ? answered : "—"} label="responderam esta etapa" />
            <Kpi value={elapsed} label="tempo da etapa" />
            <Kpi value={data.live.reveal ? "revelado" : "oculto"} label="resultado para a turma" />
          </div>
          {introControls && <div className="mb-4">{introControls}</div>}
          {body(false)}
          <div className="mt-5 border-t border-stone-100 pt-4">{controls}</div>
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
  const content = STAGES[data.live.stage]!;
  if (r.stage === "favorite") {
    const rows = (r.coffees as RankRes[]).slice().sort((a, b) => b.firsts - a.firsts);
    return (
      <div className="mt-4 space-y-2">{rows.map((c) => <div key={c.code} className={`flex items-center gap-3 ${big ? "text-2xl" : "text-sm"}`}><CoffeeDot code={c.code} size={big ? 44 : 26} /><span className={big ? "w-48 truncate" : "w-28 truncate"}>{coffeeLabel(data.coffees, c.code)}</span><span className="h-4 flex-1 rounded bg-stone-100"><span className="block h-4 rounded" style={{ width: `${c.firstPct}%`, background: coffeeColor(c.code) }} /></span><b className="w-16 text-right">{c.firstPct}%</b><span className="w-32 text-stone-500">posição média {c.meanRank ?? "—"}</span></div>)}</div>
    );
  }
  return (
    <div className={`mt-4 grid gap-3 ${data.coffees.length > 4 ? "md:grid-cols-3" : "md:grid-cols-4"} sm:grid-cols-2`}>
      {(r.coffees as StageRes[]).map((c) => {
        const ref = data.coffees.find((x) => x.code === c.code)?.reference?.[content.key];
        return (
          <div key={c.code} className="rounded-xl border border-stone-200 p-3">
            <div className={`flex items-center gap-2 font-bold ${big ? "text-2xl" : ""}`}><CoffeeDot code={c.code} size={big ? 36 : 24} />{coffeeLabel(data.coffees, c.code)}</div>
            <p className={`mt-1 text-stone-500 ${big ? "text-lg" : "text-xs"}`}>média {c.mean ?? "—"} · {c.n} respostas</p>
            <div className="mt-2"><MiniHistogram histogram={c.histogram} color={coffeeColor(c.code)} labels={content.scale} /></div>
            <div className="mt-2 space-y-1">{c.descriptors.slice(0, big ? 3 : 4).map((d) => <div key={d.key} className={`flex items-center gap-2 ${big ? "text-lg" : "text-[12.5px]"}`}><NoteImage note={noteOf(d.key)} size={big ? 30 : 20} /><span className="flex-1 truncate">{noteOf(d.key).label}{ref?.descriptors?.includes(d.key) ? " ✓" : ""}</span><b>{d.pct}%</b></div>)}</div>
            {c.divided && <p className={`mt-2 text-[#e76500] ${big ? "text-lg" : "text-xs"}`}>⚠ turma dividida: bom momento para explicar</p>}
          </div>
        );
      })}
    </div>
  );
}

/** Nome, origem e referência de cada café. A referência alimenta a calibração da turma. */
function CoffeeEditor({ data, onSaved }: { data: Live; onSaved: () => void }) {
  const [title, setTitle] = useState(data.title);
  const [coffees, setCoffees] = useState<Coffee[]>(() => data.coffees.map((c) => ({ ...c, reference: { ...(c.reference ?? {}) } })));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const patch = (i: number, p: Partial<Coffee>) => setCoffees((list) => list.map((c, j) => (j === i ? { ...c, ...p } : c)));
  const setRef = (i: number, stage: string, value: CoffeeAnswer) => setCoffees((list) => list.map((c, j) => (j === i ? { ...c, reference: { ...(c.reference ?? {}), [stage]: value } } : c)));
  const save = async () => {
    setBusy(true); setError("");
    try {
      const r = await fetch(`/api/cupping-class/sessions/${data.id}/coffees`, { method: "PATCH", credentials: "include", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ title, coffees }) });
      if (!r.ok) throw new Error((await r.json()).message ?? "Não foi possível salvar.");
      onSaved();
    } catch (e) { setError(e instanceof Error ? e.message : "Erro."); } finally { setBusy(false); }
  };
  return (
    <section className="mt-4 rounded-2xl border border-stone-200 bg-white p-4">
      <h2 className="font-bold">Cafés e referência</h2>
      <p className="text-sm text-stone-500">Use o mesmo nome do pacote que a pessoa recebeu (ex.: Clássico, Frutado): ele aparece para a turma desde o começo. Origem, processo e notas só aparecem quando você tocar em “Revelar ficha dos cafés”. A referência (intensidade e notas por etapa) é o gabarito: gera o ✓ no relatório, a calibração e a curva de aprendizado.</p>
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
            <details className="mt-2">
              <summary className="cursor-pointer text-sm font-semibold text-[#0a6ed1]">Referência por etapa</summary>
              <div className="mt-2 space-y-3">
                {STAGES.filter((s) => s.key !== "favorite").map((s) => {
                  const ref = c.reference?.[s.key] ?? {};
                  return (
                    <div key={s.key} className="grid gap-2 md:grid-cols-[120px_160px_1fr]">
                      <b className="text-sm">{s.short}</b>
                      <select value={ref.intensity ?? ""} onChange={(e) => setRef(i, s.key, { ...ref, intensity: e.target.value ? Number(e.target.value) : undefined })} className="rounded-lg border border-stone-200 p-1.5 text-sm"><option value="">intensidade —</option>{[1, 2, 3, 4, 5].map((n) => <option key={n} value={n}>{n} ({n === 1 ? s.scale[0] : n === 5 ? s.scale[1] : "·"})</option>)}</select>
                      <div className="flex flex-wrap gap-1">{s.notes.map((n) => <NoteChip key={n.key} noteKey={n.key} selected={ref.descriptors?.includes(n.key)} color={coffeeColor(c.code)} onClick={() => { const list = ref.descriptors ?? []; setRef(i, s.key, { ...ref, descriptors: list.includes(n.key) ? list.filter((k) => k !== n.key) : [...list, n.key] }); }} />)}</div>
                    </div>
                  );
                })}
              </div>
            </details>
          </div>
        ))}
      </div>
      {error && <p className="mt-2 rounded-xl bg-red-50 p-2 text-sm text-red-700">{error}</p>}
      <button onClick={() => void save()} disabled={busy} className="mt-3 rounded-xl bg-[#1d2d3e] px-4 py-2.5 text-sm font-bold text-white disabled:opacity-50">{busy ? "Salvando..." : "Salvar cafés"}</button>
    </section>
  );
}
