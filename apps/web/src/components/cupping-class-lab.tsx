"use client";

/**
 * Laboratório dos gostos (celular, Parte 2): a pessoa escolhe dois copinhos,
 * o app diz como misturar, ela marca o que sentiu e vê o que acontece, com
 * exemplos na cozinha e no café. Fica só no aparelho (não vai para a turma).
 */
import { useEffect, useState } from "react";
import { CUPS } from "@/lib/cupping-class";

type Mix = { base: number; add: number; question: string; options: [string, string, string]; result: string; why: string; kitchen: string; coffee: string };

/** Chave: os dois copinhos em ordem. base = onde se prova; add = o que entra em pouca quantidade. */
export const LAB_MIXES: Record<string, Mix> = {
  "1-3": { base: 1, add: 3, question: "O doce ficou…", options: ["Mais doce", "Igual", "Menos doce"], result: "Um pouquinho de sal realça o doce.", why: "O sal em pequena quantidade aumenta a percepção do doce e tira a sensação “chapada” da água com açúcar.", kitchen: "Caramelo salgado, melancia com sal, pitada de sal no bolo.", coffee: "Por isso alguns cafés parecem mais doces ao lado de algo levemente salgado, como pão de queijo." },
  "3-4": { base: 4, add: 3, question: "O amargo ficou…", options: ["Mais fraco", "Igual", "Mais forte"], result: "O sal diminui o amargo.", why: "O sal “abafa” parte do sinal do amargo na língua. É um dos efeitos mais fortes entre os gostos.", kitchen: "Pitada de sal no jiló, na berinjela, na cerveja amarga.", coffee: "É o truque de quem coloca uma pitadinha de sal no café amargo demais." },
  "1-2": { base: 2, add: 1, question: "A acidez ficou…", options: ["Mais suave", "Igual", "Mais forte"], result: "O açúcar suaviza a acidez.", why: "Doce e ácido se equilibram: um esconde parte do outro, e o resultado fica mais agradável que cada um sozinho.", kitchen: "Limonada: sem açúcar é ácida demais; com açúcar fica equilibrada.", coffee: "Num café bom, a doçura natural do grão equilibra a acidez de fruta. É o café equilibrado." },
  "1-4": { base: 4, add: 1, question: "O amargo ficou…", options: ["Mais fraco", "Igual", "Mais forte"], result: "O doce disfarça o amargo.", why: "O doce esconde parte do amargo, mas não apaga: ele continua lá, só fica menos aparente.", kitchen: "Chocolate ao leite parece bem menos amargo que o 70%.", coffee: "Quem adoça o café sente menos o amargor. Num café especial, a doçura vem do próprio grão." },
  "2-3": { base: 3, add: 2, question: "O salgado ficou…", options: ["Mais forte", "Igual", "Mais fraco"], result: "Para muita gente, o ácido aumenta a sensação de sal.", why: "Um pouco de acidez deixa o salgado mais evidente. O efeito varia de pessoa para pessoa.", kitchen: "Limão na salada e no peixe: dá para usar menos sal.", coffee: "No café quase não há sal, mas é um bom exemplo de como um gosto acende o outro." },
  "2-4": { base: 4, add: 2, question: "O chá ficou…", options: ["Mais leve e refrescante", "Igual", "Mais pesado"], result: "O ácido deixa o amargo mais leve.", why: "Ácido e amargo se escondem um pouco um ao outro: o amargo perde o peso e a bebida fica mais refrescante.", kitchen: "Chá preto com limão, tônica com limão.", coffee: "É o papel da acidez no café: dar brilho e tirar a sensação pesada do amargor da torra." },
};

const TASTE: Record<string, string> = { doce: "Doce", acido: "Ácido", salgado: "Salgado", amargo: "Amargo" };
const cup = (n: number) => CUPS.find((c) => c.n === n)!;
const keyOf = (a: number, b: number) => [a, b].sort().join("-");
const TOTAL = Object.keys(LAB_MIXES).length;

type Screen = "home" | "pick" | "how" | "ask" | "result";

export function TasteLab({ storeKey }: { storeKey: string }) {
  const [screen, setScreen] = useState<Screen>("home");
  const [pick, setPick] = useState<number[]>([]);
  const [mix, setMix] = useState<string | null>(null);
  const [answer, setAnswer] = useState<number | null>(null);
  const [done, setDone] = useState<string[]>([]);
  const k = `${storeKey}:lab`;

  useEffect(() => { try { setDone(JSON.parse(localStorage.getItem(k) ?? "[]")); } catch { /* sem armazenamento */ } }, [k]);
  const finish = (m: string) => {
    const next = done.includes(m) ? done : [...done, m];
    setDone(next);
    try { localStorage.setItem(k, JSON.stringify(next)); } catch { /* sem armazenamento */ }
    setScreen("result");
  };
  const toggle = (n: number) => setPick((p) => (p.includes(n) ? p.filter((x) => x !== n) : [...p, n].slice(-2)));
  const btn = "mt-3 block w-full rounded-2xl bg-[#1d2d3e] p-3.5 text-base font-bold text-white disabled:opacity-35";
  const btn2 = "mt-2 block w-full rounded-2xl border border-[#d9d4cc] bg-[#fff] p-3.5 text-base font-bold";
  const m = mix ? LAB_MIXES[mix]! : null;

  return (
    <section className="mx-4 mt-4 rounded-3xl bg-[#faf7f2] p-4 text-[#1d2d3e] ring-1 ring-stone-200">
      {screen === "home" && (
        <>
          <p className="text-[11px] font-extrabold uppercase tracking-[.12em] text-[#e76500]">Exercício · laboratório dos gostos</p>
          <h2 className="mt-1 text-xl font-bold">Misture dois copinhos</h2>
          <p className="mt-1 text-sm text-stone-500">Descubra o que acontece quando os gostos se encontram.</p>
          <div className="mt-3 rounded-2xl bg-[#fff] p-3">
            <b>{done.length} de {TOTAL} misturas feitas</b>
            <div className="mt-2 h-2 overflow-hidden rounded-full bg-[#ece6dc]"><i className="block h-full bg-[#e76500]" style={{ width: `${(done.length / TOTAL) * 100}%` }} /></div>
            {done.length > 0 && <div className="mt-2 flex flex-wrap gap-1.5">{done.map((d) => <span key={d} className="rounded-full bg-[#eef7f0] px-2.5 py-1 text-xs font-bold text-[#256f3a]">{d.split("-").map((n) => cup(+n).emoji).join(" + ")} ✓</span>)}</div>}
          </div>
          <button className={btn} onClick={() => { setPick([]); setScreen("pick"); }}>{done.length ? "Fazer outro exercício" : "Fazer exercício"}</button>
          <p className="mt-3 text-center text-xs text-stone-500">Guarde um pouco de cada copinho: você vai usar nas misturas.</p>
        </>
      )}

      {screen === "pick" && (
        <>
          <p className="text-[11px] font-extrabold uppercase tracking-[.12em] text-[#e76500]">Exercício · passo 1 de 3</p>
          <h2 className="mt-1 text-xl font-bold">Escolha 2 copinhos</h2>
          <div className="mt-3 grid grid-cols-2 gap-2.5">
            {CUPS.map((c) => (
              <button key={c.n} onClick={() => toggle(c.n)} className={`relative rounded-2xl border-2 bg-[#fff] p-3 text-left ${pick.includes(c.n) ? "border-[#e76500] bg-[#fff6ee]" : "border-[#e6e0d6]"}`}>
                <span className="absolute right-2.5 top-2 text-xs font-extrabold text-stone-400">{c.n}</span>
                <span className="text-3xl">{c.emoji}</span>
                <b className="mt-1 block">{TASTE[c.taste]}</b>
                <small className="text-xs text-stone-500">Copinho {c.n} · {c.label}</small>
              </button>
            ))}
          </div>
          {pick.length === 2 && <p className="mt-3 rounded-2xl bg-[#fff] p-3 text-center"><span className="text-3xl">{cup(pick[0]!).emoji} + {cup(pick[1]!).emoji}</span><b className="block">{TASTE[cup(pick[0]!).taste]} + {TASTE[cup(pick[1]!).taste]}</b>{done.includes(keyOf(pick[0]!, pick[1]!)) && <small className="text-stone-500">Você já fez essa. Pode repetir!</small>}</p>}
          <button className={btn} disabled={pick.length < 2} onClick={() => { setMix(keyOf(pick[0]!, pick[1]!)); setAnswer(null); setScreen("how"); }}>Misturar</button>
          <button className={btn2} onClick={() => setScreen("home")}>Voltar</button>
        </>
      )}

      {screen === "how" && m && (
        <>
          <p className="text-[11px] font-extrabold uppercase tracking-[.12em] text-[#e76500]">Exercício · passo 2 de 3</p>
          <h2 className="mt-1 text-xl font-bold">Como misturar</h2>
          <div className="mt-3 rounded-2xl bg-[#fff] p-4">
            <p className="text-center text-4xl">{cup(m.add).emoji} <span className="text-2xl text-stone-300">→</span> {cup(m.base).emoji}</p>
            {[<>Prove um golinho do <b>copinho {m.base}</b> ({TASTE[cup(m.base).taste]!.toLowerCase()}) sozinho. Guarde o gosto na memória.</>,
              <>Despeje <b>umas gotas do copinho {m.add}</b> ({TASTE[cup(m.add).taste]!.toLowerCase()}) dentro do copinho {m.base}. Pouquinho mesmo.</>,
              <>Mexa e prove de novo. Compare com o primeiro gole.</>].map((t, i) => (
              <div key={i} className="mt-3 flex gap-2.5 text-[15px] leading-snug"><i className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-[#1d2d3e] text-xs font-extrabold not-italic text-white">{i + 1}</i><div>{t}</div></div>
            ))}
          </div>
          <button className={btn} onClick={() => setScreen("ask")}>Já provei</button>
          <button className={btn2} onClick={() => setScreen("pick")}>Escolher outros copinhos</button>
        </>
      )}

      {screen === "ask" && m && mix && (
        <>
          <p className="text-[11px] font-extrabold uppercase tracking-[.12em] text-[#e76500]">Exercício · passo 3 de 3</p>
          <h2 className="mt-1 text-xl font-bold">{m.question}</h2>
          <p className="text-sm text-stone-500">Não existe certo ou errado: marque o que você sentiu.</p>
          {m.options.map((o, i) => <button key={o} onClick={() => setAnswer(i)} className={`mt-2 block w-full rounded-2xl border-2 bg-[#fff] p-3 text-left ${answer === i ? "border-[#e76500] bg-[#fff6ee]" : "border-[#e6e0d6]"}`}>{o}</button>)}
          <button className={btn} disabled={answer === null} onClick={() => finish(mix)}>Ver o que acontece</button>
        </>
      )}

      {screen === "result" && m && answer !== null && (
        <>
          <p className="text-[11px] font-extrabold uppercase tracking-[.12em] text-[#e76500]">{cup(m.add).emoji} + {cup(m.base).emoji} · resultado</p>
          <h2 className="mt-1 text-xl font-bold">{m.result}</h2>
          <div className={`mt-3 rounded-2xl p-3 ${answer === 0 ? "bg-[#eef7f0]" : "bg-[#fff4d6]"}`}>
            <span className="inline-block rounded-full bg-[#fff] px-2.5 py-0.5 text-xs font-bold">Você marcou: {m.options[answer]}</span>
            <p className="mt-1.5 text-sm">{answer === 0 ? <><b>Isso mesmo!</b> É o que a maioria das pessoas sente.</> : <><b>Normal sentir diferente.</b> Cada língua tem sua sensibilidade, e a quantidade da mistura muda o efeito.</>}</p>
          </div>
          <div className="mt-3 rounded-2xl bg-[#fff] p-3">
            <b>Por que acontece</b>
            <p className="mt-1 text-sm text-stone-600">{m.why}</p>
            <p className="mt-2 rounded-xl bg-[#faf7f2] p-2.5 text-sm">🍳 <b>Na cozinha:</b> {m.kitchen}</p>
            <p className="mt-2 rounded-xl bg-[#faf7f2] p-2.5 text-sm">☕ <b>No café:</b> {m.coffee}</p>
          </div>
          <button className={btn} onClick={() => { setPick([]); setScreen("pick"); }}>{done.length < TOTAL ? "Fazer outro exercício" : "Repetir um exercício"}</button>
          <button className={btn2} onClick={() => setScreen("home")}>Ver minhas misturas ({done.length} de {TOTAL})</button>
        </>
      )}
    </section>
  );
}
