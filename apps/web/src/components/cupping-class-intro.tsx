"use client";

/**
 * Introdução da Aula guiada: como o sabor se forma, os 5 gostos básicos um a
 * um e o que acontece quando eles se juntam. Usada na sala de espera, no
 * telão do instrutor (uma parte por vez) e no guia do relatório.
 */
import { ACID_TYPES, BASIC_TASTES, FLAVOR_PARTS, TASTE_MIXES } from "@/lib/cupping-class";
import { NoteImage } from "@/components/cupping-class-ui";

const tasteOf = (key: string) => BASIC_TASTES.find((t) => t.key === key)!;

export const INTRO_PARTS = ["O que é sabor", "Os 5 gostos", "Quando se juntam", "Acidez boa"] as const;

function FlavorFormula({ big }: { big?: boolean }) {
  return (
    <div className={`grid items-stretch gap-2 ${big ? "grid-cols-[1fr_auto_1fr_auto_1fr] gap-4" : "grid-cols-[1fr_auto_1fr_auto_1fr]"}`}>
      {FLAVOR_PARTS.map((p, i) => (
        <div key={p.label} className="contents">
          {i > 0 && <span className={`self-center font-bold text-stone-400 ${big ? "text-5xl" : "text-xl"}`}>+</span>}
          <div className={`rounded-2xl bg-stone-50 text-center ${big ? "p-6" : "p-2.5"}`}>
            <span className={`block ${big ? "text-6xl" : "text-3xl"}`}>{p.emoji}</span>
            <b className={`block ${big ? "mt-2 text-3xl" : "mt-1 text-[14px]"}`}>{p.label}</b>
            <span className={`block text-stone-600 ${big ? "mt-2 text-xl" : "mt-1 text-[11.5px] leading-snug"}`}>{p.detail}</span>
          </div>
        </div>
      ))}
    </div>
  );
}

function Tastes({ big }: { big?: boolean }) {
  return (
    <div className={`grid gap-2 ${big ? "grid-cols-5 gap-4" : "grid-cols-1 sm:grid-cols-2 print:grid-cols-3"}`}>
      {BASIC_TASTES.map((t) => (
        <div key={t.key} className={`rounded-2xl border-2 ${big ? "p-5" : "p-3"}`} style={{ borderColor: `${t.color}66`, background: "#fff" }}>
          <div className="flex items-center gap-2">
            <span className={`grid place-items-center rounded-full ${big ? "h-16 w-16 text-4xl" : "h-10 w-10 text-2xl"}`} style={{ background: `${t.color}22` }}>{t.emoji}</span>
            <b className={big ? "text-3xl" : "text-[16px]"}>{t.label}</b>
          </div>
          <p className={`text-stone-700 ${big ? "mt-3 text-lg leading-snug" : "mt-2 text-[12.5px] leading-snug"}`}>{t.what}</p>
          <p className={`text-stone-500 ${big ? "mt-2 text-base" : "mt-1 text-[11.5px]"}`}><b>Onde tem:</b> {t.where}</p>
          <p className={`rounded-xl bg-[#faf7f2] text-[#5c3300] ${big ? "mt-3 p-3 text-base" : "mt-2 p-2 text-[11.5px] leading-snug"}`}>☕ {t.inCoffee}</p>
        </div>
      ))}
    </div>
  );
}

function Mixes({ big }: { big?: boolean }) {
  return (
    <div className={`grid gap-2 ${big ? "grid-cols-2 gap-4" : "grid-cols-1 print:grid-cols-2"}`}>
      {TASTE_MIXES.map((m) => {
        const a = tasteOf(m.a);
        const b = tasteOf(m.b);
        return (
          <div key={m.a + m.b} className={`flex items-center rounded-2xl bg-stone-50 ${big ? "gap-5 p-5" : "gap-3 p-3"}`}>
            <span className={`flex shrink-0 items-center ${big ? "gap-1 text-5xl" : "gap-0.5 text-2xl"}`}>{a.emoji}<span className={`text-stone-400 ${big ? "text-3xl" : "text-base"}`}>+</span>{b.emoji}</span>
            <div>
              <b className={big ? "text-2xl" : "text-[14px]"}>{m.effect}</b>
              <p className={`text-stone-600 ${big ? "mt-1 text-lg" : "text-[12px] leading-snug"}`}>{m.example}</p>
            </div>
          </div>
        );
      })}
    </div>
  );
}

function AcidGood({ big }: { big?: boolean }) {
  return (
    <div>
      <div className={`grid gap-2 ${big ? "grid-cols-2 gap-4" : "grid-cols-2"}`}>
        <div className={`rounded-2xl bg-[#eef7f0] ${big ? "p-5 text-xl" : "p-3 text-[12.5px]"}`}><b className="text-[#256f3a]">✓ Acidez boa</b><p className="mt-1">Dá água na boca, lembra fruta, deixa o café vivo e refrescante.</p></div>
        <div className={`rounded-2xl bg-[#fdeeee] ${big ? "p-5 text-xl" : "p-3 text-[12.5px]"}`}><b className="text-[#aa0808]">✗ Azedo</b><p className="mt-1">Arde, incomoda, lembra vinagre. Aí é defeito, não qualidade.</p></div>
      </div>
      <div className={`mt-3 grid gap-2 ${big ? "grid-cols-3 gap-4" : "grid-cols-2 print:grid-cols-3"}`}>
        {ACID_TYPES.map((n) => (
          <div key={n.key} className={`flex items-center gap-2 rounded-2xl border border-stone-200 ${big ? "p-4" : "p-2"}`}>
            <NoteImage note={n} size={big ? 56 : 32} />
            <div><b className={big ? "text-xl" : "text-[12.5px]"}>{n.label}</b><p className={`text-stone-600 ${big ? "text-base" : "text-[11px] leading-snug"}`}>{n.hint}</p></div>
          </div>
        ))}
      </div>
    </div>
  );
}

export function IntroPart({ part, big = false }: { part: number; big?: boolean }) {
  if (part === 0) return <FlavorFormula big={big} />;
  if (part === 1) return <Tastes big={big} />;
  if (part === 2) return <Mixes big={big} />;
  return <AcidGood big={big} />;
}

const LEADS = [
  "Sabor não é só a língua. É a soma de três coisas, e o nariz faz a maior parte do trabalho.",
  "A língua inteira sente os 5 gostos. Aquele “mapa da língua” dos livros antigos é um mito.",
  "Os gostos conversam entre si: um pode esconder ou realçar o outro.",
  "No café, acidez é qualidade quando lembra fruta. Cada fruta tem o seu tipo de ácido.",
];

/** Versão completa, rolando (celular e relatório). */
export function TasteIntro({ compact = false }: { compact?: boolean }) {
  return (
    <div className="space-y-5">
      {INTRO_PARTS.map((title, i) => (
        <section key={title} className="break-inside-avoid">
          <p className="text-[11px] font-bold uppercase tracking-[.12em] text-[#e76500]">Parte {i + 1} · {title}</p>
          <p className={`mt-1 text-stone-700 ${compact ? "text-[12.5px]" : "text-sm"}`}>{LEADS[i]}</p>
          <div className="mt-2"><IntroPart part={i} /></div>
        </section>
      ))}
    </div>
  );
}

/** Uma parte por vez, grande, para o telão. */
export function IntroSlide({ part }: { part: number }) {
  return (
    <div>
      <p className="text-xl font-bold uppercase tracking-[.12em] text-[#e76500]">Antes de provar · {part + 1}/{INTRO_PARTS.length}</p>
      <h2 className="mt-1 text-5xl font-bold">{INTRO_PARTS[part]}</h2>
      <p className="mt-3 text-2xl text-stone-600">{LEADS[part]}</p>
      <div className="mt-8"><IntroPart part={part} big /></div>
    </div>
  );
}
