"use client";

/**
 * Prova guiada no telão, com os cafés lado a lado: quem conduz passa os passos (os cafés,
 * aroma, sabor, acidez, final e comparar) e a tela mostra o que fazer, com
 * imagens que ajudam a lembrar. O nome dos cafés fica sempre no topo.
 */
import { useEffect, useState } from "react";
import { AROMA_NOTES, COFFEE_COLORS, NOTE_ACIDS, WHEEL, noteOf, type Descriptor } from "@/lib/cupping-class";

type Coffee = { code: string; name?: string; origin?: string; process?: string };

const STEP_NAMES = ["Os cafés", "1 · Aroma", "2 · Sabor", "3 · Acidez", "4 · Final", "Comparar"] as const;
const FINALS = [
  ["🍯", "Doce", "Fica uma lembrança doce, como depois de um caramelo."],
  ["✨", "Limpo", "A boca fica leve, sem nada estranho."],
  ["⏱️", "Longo", "O sabor continua por bastante tempo."],
  ["💨", "Curto", "Some rápido, logo depois de engolir."],
  ["🍫", "Amargo", "Fica um amargor, como chocolate amargo."],
  ["🌵", "Seco", "A boca “amarra”, como casca de uva ou banana verde."],
] as const;
const TIPS = [
  ["🥄", "Sorva com barulho", "Puxe o café com um pouco de ar. Espalha na boca e leva o aroma ao nariz."],
  ["⏳", "Segure 3 segundos", "Deixe o café passear pela língua toda antes de engolir."],
  ["👃", "Solte o ar pelo nariz", "Depois de engolir, expire pelo nariz: é aí que o sabor aparece."],
  ["🌡️", "Prove de novo morno", "Quando esfria um pouco, o doce e a fruta ficam mais fáceis."],
] as const;

const COMPARE = [
  ["🍯", "Qual é o mais doce?", "Doce que lembra caramelo, mel ou fruta madura."],
  ["🍋", "Qual tem mais acidez?", "O que mais dá água na boca, com brilho de fruta."],
  ["⏱️", "Qual tem o final mais longo?", "O sabor que fica mais tempo depois de engolir."],
] as const;

const colorOf = (code: string) => COFFEE_COLORS[code] ?? "#1d2d3e";
const nameOf = (c: Coffee) => c.name || `Café ${c.code}`;
const originOf = (c: Coffee) => [c.origin, c.process].filter(Boolean).join(" · ");

function Badge({ code, size }: { code: string; size: string }) {
  return <span className="inline-grid shrink-0 place-items-center rounded-full font-extrabold text-white" style={{ width: size, height: size, fontSize: `calc(${size} * .5)`, background: colorOf(code) }}>{code}</span>;
}

function NoteCard({ note, hint }: { note: Descriptor; hint?: string }) {
  return (
    <div className="overflow-hidden rounded-[1cqw] bg-[#faf7f2] text-center">
      {note.image ? <img src={note.image} alt="" className="block w-full object-cover" style={{ aspectRatio: "16/10" }} /> : <div className="grid place-items-center" style={{ aspectRatio: "16/10", fontSize: "3.6cqw" }}>🫧</div>}
      <b className="block" style={{ fontSize: "1.15cqw", padding: ".45cqw .3cqw .1cqw" }}>{note.label}</b>
      {hint && <small className="block text-stone-500" style={{ fontSize: ".85cqw", padding: "0 .5cqw .6cqw", lineHeight: 1.3 }}>{hint}</small>}
    </div>
  );
}

export function GuidedRound({ coffees, answered, participants }: { coffees: Coffee[]; answered: number; participants: number }) {
  const [step, setStep] = useState(0);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (e.key === "PageDown") setStep((s) => Math.min(STEP_NAMES.length - 1, s + 1));
      if (e.key === "PageUp") setStep((s) => Math.max(0, s - 1));
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  const acids = NOTE_ACIDS.filter((a) => a.key !== "nao-senti");

  return (
    <div className="relative bg-[#fff] text-[#1d2d3e]" style={{ containerType: "inline-size" }}>
      <div style={{ padding: "1.2cqw 1.6cqw 1.6cqw" }}>
        <div className="flex flex-wrap items-center justify-between" style={{ gap: "1cqw" }}>
          <div className="flex flex-wrap" style={{ gap: ".5cqw" }}>
            {STEP_NAMES.map((s, i) => (
              <button key={s} type="button" onClick={() => setStep(i)} className={`rounded-full font-bold ${i === step ? "bg-[#1d2d3e] text-white" : i < step ? "bg-[#f3efe8] text-[#2f7d4f]" : "bg-[#f3efe8] text-[#8a8170]"}`} style={{ fontSize: "1cqw", padding: ".4cqw 1cqw" }}>{i < step ? "✓ " : ""}{s}</button>
            ))}
          </div>
          <div className="flex" style={{ gap: coffees.length > 2 ? ".5cqw" : "1cqw" }}>
            {coffees.map((c) => (
              <div key={c.code} className="flex items-center rounded-full border-2 border-stone-100" style={{ gap: ".6cqw", padding: ".3cqw 1.1cqw .3cqw .3cqw" }}>
                <Badge code={c.code} size={coffees.length > 2 ? "2.2cqw" : "2.8cqw"} />
                <div className="leading-tight"><b className="block" style={{ fontSize: coffees.length > 2 ? "1cqw" : "1.2cqw" }}>{nameOf(c)}</b>{coffees.length <= 2 && originOf(c) && <small className="text-stone-500" style={{ fontSize: ".85cqw" }}>{originOf(c)}</small>}</div>
              </div>
            ))}
          </div>
        </div>

        {step === 0 && (
          <>
            <p className="font-extrabold uppercase tracking-[.12em] text-[#e76500]" style={{ fontSize: "1cqw", marginTop: "1.4cqw" }}>Parte 8 · a prova</p>
            <h2 className="font-bold" style={{ fontSize: "3.2cqw" }}>Agora vamos provar {coffees.length === 2 ? "estes dois cafés" : `os ${coffees.length} cafés lado a lado`}</h2>
            <p className="text-stone-600" style={{ fontSize: "1.5cqw" }}>Cada um na sua caneca, com a letra. Prove de A até D, um de cada vez, e tome água entre eles.</p>
            <div className="grid" style={{ gridTemplateColumns: `repeat(${Math.max(1, coffees.length)}, 1fr)`, gap: "1.4cqw", marginTop: "1.4cqw" }}>
              {coffees.map((c) => (
                <div key={c.code} className="rounded-[1.4cqw] border-[3px]" style={{ borderColor: `${colorOf(c.code)}55`, padding: "1.4cqw" }}>
                  <h3 className="flex items-center font-bold" style={{ fontSize: "2cqw", gap: ".8cqw" }}><Badge code={c.code} size="4.2cqw" />{nameOf(c)}</h3>
                  {originOf(c) && <p className="text-stone-500" style={{ fontSize: "1.3cqw", marginTop: ".6cqw" }}>{originOf(c)}</p>}
                </div>
              ))}
            </div>
            <p className="rounded-[1.2cqw] bg-[#fff4e5] text-[#5c3300]" style={{ fontSize: "1.4cqw", padding: "1cqw 1.4cqw", marginTop: "1.2cqw" }}>☕ Vamos em 4 passos: <b>aroma</b>, <b>sabor</b>, <b>acidez</b> e <b>final</b>. O telão guia; você marca no celular.</p>
          </>
        )}

        {step === 1 && (
          <>
            <p className="font-extrabold uppercase tracking-[.12em] text-[#e76500]" style={{ fontSize: "1cqw", marginTop: "1.4cqw" }}>Passo 1 · aroma</p>
            <h2 className="font-bold" style={{ fontSize: "3.2cqw" }}>Agora sinta o aroma 👃</h2>
            <p className="text-stone-600" style={{ fontSize: "1.5cqw" }}>Antes de beber. O cheiro é a maior parte do sabor.</p>
            <div className="flex" style={{ gap: "1cqw", marginTop: "1.1cqw" }}>
              {["Aproxime o nariz da caneca, de boca fechada.", "Dê 3 cheiradas curtas, como quem fareja.", "Pergunte-se: isso me lembra o quê? Use as imagens."].map((t, i) => (
                <div key={t} className="flex-1 rounded-[1.2cqw] bg-[#faf7f2]" style={{ padding: ".9cqw 1.2cqw", fontSize: "1.3cqw" }}><b className="mr-[.5cqw] inline-grid place-items-center rounded-full bg-[#1d2d3e] text-white" style={{ width: "2cqw", height: "2cqw", fontSize: "1cqw" }}>{i + 1}</b>{t}</div>
              ))}
            </div>
            <div className="grid" style={{ gridTemplateColumns: "repeat(7, 1fr)", gap: ".8cqw", marginTop: "1.1cqw" }}>
              {AROMA_NOTES.slice(0, 7).map((n) => <NoteCard key={n.key} note={n} />)}
            </div>
            <div className="grid" style={{ gridTemplateColumns: "repeat(6, 1fr)", gap: ".8cqw", marginTop: ".8cqw" }}>
              {AROMA_NOTES.slice(7).map((n) => <NoteCard key={n.key} note={n} />)}
            </div>
          </>
        )}

        {step === 2 && (
          <>
            <p className="font-extrabold uppercase tracking-[.12em] text-[#e76500]" style={{ fontSize: "1cqw", marginTop: "1.4cqw" }}>Passo 2 · sabor</p>
            <h2 className="font-bold" style={{ fontSize: "3.2cqw" }}>Sabor: o que é mesmo?</h2>
            <p className="text-stone-600" style={{ fontSize: "1.5cqw" }}>Lembra da Parte 1? Sabor é a soma de três coisas.</p>
            <div className="flex items-center" style={{ gap: "1cqw", marginTop: "1.2cqw" }}>
              {[["👅", "Gosto", "doce, ácido, amargo"], ["👃", "Aroma por dentro", "sobe da boca ao nariz"], ["🤲", "Toque", "corpo, textura"]].map(([e, t, s], i) => (
                <div key={t} className="contents">
                  {i > 0 && <span className="font-extrabold text-stone-300" style={{ fontSize: "2.4cqw" }}>+</span>}
                  <div className="flex-1 rounded-[1.2cqw] bg-[#faf7f2] text-center" style={{ padding: "1.1cqw" }}><div style={{ fontSize: "3cqw" }}>{e}</div><b className="block" style={{ fontSize: "1.5cqw" }}>{t}</b><small className="text-stone-600" style={{ fontSize: "1cqw" }}>{s}</small></div>
                </div>
              ))}
              <span className="font-extrabold text-stone-300" style={{ fontSize: "2.4cqw" }}>=</span>
              <div className="flex-1 rounded-[1.2cqw] bg-[#1d2d3e] text-center text-white" style={{ padding: "1.1cqw" }}><div style={{ fontSize: "3cqw" }}>☕</div><b className="block" style={{ fontSize: "1.5cqw" }}>Sabor</b><small className="text-stone-300" style={{ fontSize: "1cqw" }}>“lembra chocolate, caramelo...”</small></div>
            </div>
            <div className="grid" style={{ gridTemplateColumns: "repeat(4, 1fr)", gap: ".8cqw", marginTop: "1.1cqw" }}>
              {TIPS.map(([e, t, s]) => <div key={t} className="rounded-[1.2cqw] border-2 border-[#f0e6d8]" style={{ padding: "1cqw", fontSize: "1.1cqw", lineHeight: 1.35 }}><b className="block" style={{ fontSize: "1.3cqw", marginBottom: ".3cqw" }}>{e} {t}</b>{s}</div>)}
            </div>
            <div className="grid" style={{ gridTemplateColumns: `repeat(${WHEEL.length}, 1fr)`, gap: ".8cqw", marginTop: "1cqw" }}>
              {WHEEL.map((f) => <div key={f.family}><p className="font-extrabold uppercase tracking-[.08em]" style={{ fontSize: ".9cqw", color: f.color }}>{f.family}</p><p style={{ fontSize: "1.05cqw" }}>{f.notes.map((k) => noteOf(k).label).join(" · ")}</p></div>)}
            </div>
          </>
        )}

        {step === 3 && (
          <>
            <p className="font-extrabold uppercase tracking-[.12em] text-[#e76500]" style={{ fontSize: "1cqw", marginTop: "1.4cqw" }}>Passo 3 · acidez</p>
            <h2 className="font-bold" style={{ fontSize: "3.2cqw" }}>Dá água na boca? Lembra qual fruta?</h2>
            <p className="text-stone-600" style={{ fontSize: "1.5cqw" }}>Acidez boa é brilho, não azedo. Repare nas laterais da língua logo no primeiro gole.</p>
            <div className="grid" style={{ gridTemplateColumns: `repeat(${acids.length}, 1fr)`, gap: ".8cqw", marginTop: "1.2cqw" }}>
              {acids.map((n) => <NoteCard key={n.key} note={n} hint={n.hint} />)}
            </div>
            <p className="rounded-[1.2cqw] bg-[#fff4e5] text-[#5c3300]" style={{ fontSize: "1.4cqw", padding: "1cqw 1.4cqw", marginTop: "1.2cqw" }}>🤔 Não sentiu nenhuma? Tudo bem: marque <b>“Não senti”</b>. Cafés de torra mais escura têm menos acidez.</p>
          </>
        )}

        {step === 4 && (
          <>
            <p className="font-extrabold uppercase tracking-[.12em] text-[#e76500]" style={{ fontSize: "1cqw", marginTop: "1.4cqw" }}>Passo 4 · final</p>
            <h2 className="font-bold" style={{ fontSize: "3.2cqw" }}>Engula e espere 5 segundos</h2>
            <p className="text-stone-600" style={{ fontSize: "1.5cqw" }}>O que fica na boca depois? É o “final” do café.</p>
            <div className="grid" style={{ gridTemplateColumns: "repeat(3, 1fr)", gap: ".8cqw", marginTop: "1.2cqw" }}>
              {FINALS.map(([e, t, s]) => <div key={t} className="rounded-[1.2cqw] bg-[#faf7f2]" style={{ padding: "1.1cqw 1.3cqw", fontSize: "1.2cqw", lineHeight: 1.35 }}><b className="block" style={{ fontSize: "1.7cqw" }}>{e} {t}</b>{s}</div>)}
            </div>
          </>
        )}

        {step === 5 && (
          <>
            <p className="font-extrabold uppercase tracking-[.12em] text-[#e76500]" style={{ fontSize: "1cqw", marginTop: "1.4cqw" }}>Agora compare</p>
            <h2 className="font-bold" style={{ fontSize: "3.2cqw" }}>Os {coffees.length} lado a lado: um ajuda a entender o outro</h2>
            <p className="text-stone-600" style={{ fontSize: "1.5cqw" }}>Volte a cada caneca, de A até D, e responda de cabeça. Depois conte para a turma.</p>
            <div className="grid" style={{ gridTemplateColumns: "repeat(3, 1fr)", gap: "1.2cqw", marginTop: "1.3cqw" }}>
              {COMPARE.map(([e, q, tip]) => (
                <div key={q} className="flex flex-col rounded-[1.4cqw] border-2 border-[#f0e6d8]" style={{ padding: "1.3cqw" }}>
                  <b className="block" style={{ fontSize: "1.9cqw", lineHeight: 1.2 }}>{e} {q}</b>
                  <p className="text-stone-600" style={{ fontSize: "1.1cqw", marginTop: ".4cqw" }}>{tip}</p>
                  <div className="mt-auto flex" style={{ gap: ".6cqw", paddingTop: "1cqw" }}>{coffees.map((c) => <Badge key={c.code} code={c.code} size="3.2cqw" />)}</div>
                </div>
              ))}
            </div>
            <p className="rounded-[1.2cqw] bg-[#fff4e5] text-[#5c3300]" style={{ fontSize: "1.4cqw", padding: "1cqw 1.4cqw", marginTop: "1.2cqw" }}>📱 No celular, toque em <b>“Ver os {coffees.length} lado a lado”</b> para comparar o que você marcou. Quando todos terminarem, revelamos o que a turma sentiu.</p>
          </>
        )}

        <div className="flex items-center justify-between" style={{ marginTop: "1.4cqw" }}>
          <p className="rounded-[1cqw] bg-[#1d2d3e] text-white" style={{ fontSize: "1.15cqw", padding: ".7cqw 1.2cqw" }}>📱 <b className="text-[#ffd27a]">No celular:</b> marque o que sentiu em cada café · {answered} de {participants} já marcaram</p>
          <div className="flex" style={{ gap: ".5cqw" }}>
            <button type="button" disabled={step === 0} onClick={() => setStep(step - 1)} className="rounded-[.8cqw] border border-stone-300 bg-[#fff] font-bold disabled:opacity-40" style={{ fontSize: "1.1cqw", padding: ".6cqw 1.2cqw" }}>‹ Voltar</button>
            <button type="button" disabled={step === STEP_NAMES.length - 1} onClick={() => setStep(step + 1)} className="rounded-[.8cqw] bg-[#e76500] font-bold text-white disabled:opacity-40" style={{ fontSize: "1.1cqw", padding: ".6cqw 1.2cqw" }}>Próximo passo ›</button>
          </div>
        </div>
      </div>
    </div>
  );
}
