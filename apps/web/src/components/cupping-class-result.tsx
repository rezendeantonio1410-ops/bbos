"use client";

/**
 * Parte B da aula: perfil oficial de cada café (cadastrado antes, escondido até
 * a revelação), resultado da turma no telão e "você acertou" no celular.
 * As notas são as mesmas que a turma marca no celular, para dar para comparar.
 */
import { useEffect, useState } from "react";
import { COFFEE_COLORS, NOTE_GROUPS, type Descriptor } from "@/lib/cupping-class";
import { CoffeeDot } from "@/components/cupping-class-ui";

export type NoteGroupKey = (typeof NOTE_GROUPS)[number]["key"];
export type CoffeeProfile = Partial<Record<NoteGroupKey, string[]>>;
export type ResultCoffee = { code: string; name?: string; origin?: string; process?: string; notes?: string; score?: number; profile?: CoffeeProfile };
type ClassNote = { group: NoteGroupKey; key: string; pct: number };
export type ProfileResult = {
  tasters: number;
  hitPct: number | null;
  coffees: Array<{ code: string; tasters: number; notes: ClassNote[]; extras: ClassNote[]; hitPct: number | null }>;
};
export type ProfileMatch = {
  found: number; total: number; pct: number | null; classPct: number | null; strength: string | null;
  coffees: Array<{ code: string; answered: boolean; found: number; total: number; pct: number | null; classPct: number | null; rows: Array<{ group: NoteGroupKey; key: string; status: "hit" | "missed" | "extra"; classPct: number | null }> }>;
};

/** Quantas notas o instrutor marca por grupo (como no rascunho aprovado). */
const LIMIT: Record<NoteGroupKey, number> = { flavor: 3, acidity: 2, aftertaste: 3 };
const GROUP_TITLE: Record<NoteGroupKey, string> = { flavor: "Sabor", acidity: "Acidez", aftertaste: "Final" };
const options = (group: NoteGroupKey) => NOTE_GROUPS.find((g) => g.key === group)!.notes.filter((n) => n.key !== "nao-senti");
const anyNote = (key: string) => NOTE_GROUPS.flatMap((g) => g.notes).find((n) => n.key === key);
const prettyKey = (key: string) => { const t = key.replace(/-/g, " "); return t.charAt(0).toUpperCase() + t.slice(1); };
const noteIn = (group: NoteGroupKey, key: string): Descriptor => options(group).find((n) => n.key === key) ?? anyNote(key) ?? { key, label: prettyKey(key) };
/** Branco fixo: o tema do sistema troca a classe bg-[#fff] por cinza. */
const WHITE = "#ffffff";
const colorOf = (code: string) => COFFEE_COLORS[code] ?? "#5b6b7a";
const subtitle = (c: ResultCoffee) => [c.origin, c.process, c.score ? `${c.score.toLocaleString("pt-BR")} pts` : ""].filter(Boolean).join(" · ");
const nameOf = (c: ResultCoffee) => c.name || `Café ${c.code}`;

/* ---------- Cadastro (antes da aula) ---------- */

export function ProfileEditor({ value, onChange }: { value: CoffeeProfile; onChange: (next: CoffeeProfile) => void }) {
  const toggle = (group: NoteGroupKey, key: string) => {
    const list = value[group] ?? [];
    const next = list.includes(key) ? list.filter((k) => k !== key) : list.length >= LIMIT[group] ? list : [...list, key];
    onChange({ ...value, [group]: next });
  };
  return (
    <div className="mt-2 space-y-2">
      {NOTE_GROUPS.map((g) => (
        <div key={g.key}>
          <p className="text-xs font-bold text-stone-600">{GROUP_TITLE[g.key]} <span className="font-normal text-stone-400">(até {LIMIT[g.key]})</span></p>
          <div className="mt-1 flex flex-wrap gap-1.5">
            {options(g.key).map((n) => {
              const on = (value[g.key] ?? []).includes(n.key);
              return <button key={n.key} type="button" onClick={() => toggle(g.key, n.key)} aria-pressed={on} className={`rounded-full border-2 px-2.5 py-1 text-xs ${on ? "border-[#e76500] bg-[#fff6ee] font-bold" : "border-stone-200 bg-[#fff]"}`}>{n.label}</button>;
            })}
          </div>
        </div>
      ))}
      <p className="text-[11px] text-stone-400">As opções são as mesmas que a turma marca no celular. O perfil fica escondido até você revelar a ficha dos cafés.</p>
    </div>
  );
}

/* ---------- Telão ---------- */

function Thumb({ note, size }: { note: Descriptor; size: number }) {
  return note.image
    ? <img src={note.image} alt="" className="shrink-0 rounded-lg object-cover" style={{ width: size, height: size }} />
    : <span className="grid shrink-0 place-items-center rounded-lg bg-stone-100" style={{ width: size, height: size, fontSize: size * 0.45 }}>✨</span>;
}

function Bar({ label, note, pct, color, big, thumb = true, wide = false }: { label: string; note: Descriptor; pct: number; color: string; big: boolean; thumb?: boolean; wide?: boolean }) {
  const track = <span className={`relative block overflow-hidden rounded-full bg-[#eee8de] ${big ? "h-3" : "h-2"}`} aria-hidden><i className="absolute inset-y-0 left-0 rounded-full" style={{ width: `${pct}%`, background: color }} /></span>;
  if (wide) {
    return (
      <div className={`flex items-center ${big ? "gap-3 py-1.5" : "gap-2 py-1"}`}>
        {thumb && <Thumb note={note} size={big ? 40 : 26} />}
        <span className={`min-w-0 leading-tight ${big ? "w-64 text-xl" : "w-36 text-sm"}`}>{label}</span>
        <span className="flex-1">{track}</span>
        <b className={`w-14 text-right tabular-nums ${big ? "text-xl" : "text-sm"}`}>{pct}%</b>
      </div>
    );
  }
  // Coluna estreita (4 cafés lado a lado): nome inteiro em cima, barra embaixo, sem sobrepor.
  return (
    <div className={`flex items-center ${big ? "gap-3 py-1.5" : "gap-2 py-1"}`}>
      {thumb && <Thumb note={note} size={big ? 40 : 26} />}
      <div className="min-w-0 flex-1">
        <div className="flex items-baseline justify-between gap-2">
          <span className={`min-w-0 break-words leading-tight ${big ? "text-xl" : "text-sm"}`}>{label}</span>
          <b className={`shrink-0 tabular-nums ${big ? "text-xl" : "text-sm"}`}>{pct}%</b>
        </div>
        <div className={big ? "mt-1.5" : "mt-1"}>{track}</div>
      </div>
    </div>
  );
}

function GroupBars({ notes, color, big, grey, wide }: { notes: ClassNote[]; color: string; big: boolean; grey?: ClassNote[]; wide?: boolean }) {
  return (
    <>
      {NOTE_GROUPS.map((g) => {
        const own = notes.filter((n) => n.group === g.key);
        const extra = (grey ?? []).filter((n) => n.group === g.key);
        if (!own.length && !extra.length) return null;
        return (
          <div key={g.key} className={big ? "mt-3" : "mt-2"}>
            <p className={`font-extrabold uppercase tracking-[.1em] text-[#8a7a64] ${big ? "text-sm" : "text-[10px]"}`}>{GROUP_TITLE[g.key]}</p>
            {own.map((n) => <Bar key={n.key} label={noteIn(g.key, n.key).label} note={noteIn(g.key, n.key)} pct={n.pct} color={color} big={big} thumb={g.key !== "aftertaste"} wide={wide} />)}
            {extra.map((n) => <Bar key={`x-${n.key}`} label={noteIn(g.key, n.key).label} note={noteIn(g.key, n.key)} pct={n.pct} color="#c9c1b4" big={big} thumb={g.key !== "aftertaste"} wide={wide} />)}
          </div>
        );
      })}
    </>
  );
}

function HitBox({ pct, text, big }: { pct: number | null; text: string; big: boolean }) {
  if (pct === null) return null;
  return <div className={`mt-3 flex items-center gap-3 rounded-2xl bg-[#eef7f0] ${big ? "p-4" : "p-3"}`}><b className={`tabular-nums text-[#256f3a] ${big ? "text-5xl" : "text-3xl"}`}>{pct}%</b><span className={big ? "text-lg" : "text-sm"}>{text}</span></div>;
}

/** Revelação no telão: "Geral" (todos os cafés) e um café por vez. Setas do teclado trocam a tela. */
export function ResultReveal({ coffees, result, big }: { coffees: ResultCoffee[]; result: ProfileResult; big: boolean }) {
  const tabs = ["geral", ...result.coffees.map((c) => c.code)];
  const [tab, setTab] = useState("geral");
  useEffect(() => {
    if (!big) return;
    const onKey = (e: KeyboardEvent) => {
      const i = tabs.indexOf(tab);
      if (e.key === "ArrowRight" || e.key === "PageDown") setTab(tabs[Math.min(tabs.length - 1, i + 1)]!);
      if (e.key === "ArrowLeft" || e.key === "PageUp") setTab(tabs[Math.max(0, i - 1)]!);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });
  if (!result.coffees.length) return <p className={`rounded-xl bg-amber-50 text-amber-800 ${big ? "p-5 text-2xl" : "p-3 text-sm"}`}>Cadastre o perfil dos cafés (botão “Cafés”) para mostrar o resultado da turma.</p>;
  const coffee = (code: string) => coffees.find((c) => c.code === code) ?? { code };
  const current = result.coffees.find((c) => c.code === tab);
  return (
    <div className={big ? "mx-auto max-w-[1800px]" : ""}>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className={`font-extrabold uppercase tracking-[.12em] text-[#e76500] ${big ? "text-lg" : "text-[12px]"}`}>Resultado · {current ? nameOf(coffee(current.code)) : "todos os cafés"}</p>
          {!current && <h2 className={`font-bold ${big ? "text-6xl" : "text-2xl"}`}>Como a turma provou</h2>}
        </div>
        <div className="flex flex-wrap gap-1.5">
          {tabs.map((t) => <button key={t} type="button" onClick={() => setTab(t)} className={`rounded-full px-3 py-1.5 font-bold ${big ? "text-base" : "text-xs"} ${tab === t ? "bg-[#1d2d3e] text-white" : "bg-stone-100 text-stone-600"}`}>{t === "geral" ? "Geral" : nameOf(coffee(t))}</button>)}
        </div>
      </div>

      {!current && (
        <>
          <p className={`mt-1 text-stone-500 ${big ? "text-2xl" : "text-sm"}`}>Barra colorida = nota que o café realmente tem. Barra cinza = a turma sentiu, mas não está no perfil. {result.tasters} provaram.</p>
          <div className={`mt-4 grid gap-4 ${big ? "" : "md:grid-cols-2"}`} style={big ? { gridTemplateColumns: `repeat(${result.coffees.length}, minmax(0, 1fr))` } : undefined}>
            {result.coffees.map((r) => {
              const c = coffee(r.code);
              return (
                <div key={r.code} className={`rounded-3xl border-2 ${big ? "p-6" : "p-4"}`} style={{ borderColor: `${colorOf(r.code)}55`, background: WHITE }}>
                  <div className="flex items-center gap-2"><CoffeeDot code={r.code} size={big ? 44 : 28} /><b className={big ? "text-3xl" : "text-lg"}>{nameOf(c)}</b></div>
                  <p className={`text-stone-500 ${big ? "text-lg" : "text-xs"}`}>{subtitle(c)}</p>
                  <GroupBars notes={r.notes} color={colorOf(r.code)} big={big} />
                  <HitBox pct={r.hitPct} text="da turma encontrou as notas do perfil" big={big} />
                </div>
              );
            })}
          </div>
        </>
      )}

      {current && (() => {
        const c = coffee(current.code);
        return (
          <div className={`mt-4 grid gap-5 ${big ? "grid-cols-2" : "md:grid-cols-2"}`}>
            <div className={`rounded-3xl bg-[#faf7f2] ${big ? "p-8" : "p-4"}`}>
              <p className={`font-extrabold uppercase tracking-[.1em] text-[#8a7a64] ${big ? "text-base" : "text-[11px]"}`}>O que o café realmente é</p>
              <div className="mt-1 flex items-center gap-3"><CoffeeDot code={c.code} size={big ? 64 : 36} /><b className={big ? "text-5xl" : "text-2xl"}>{nameOf(c)}</b></div>
              <p className={`mt-1 text-stone-500 ${big ? "text-2xl" : "text-sm"}`}>{subtitle(c)}</p>
              {!!c.profile?.flavor?.length && (
                <>
                  <p className={`mt-4 font-extrabold uppercase tracking-[.1em] text-[#8a7a64] ${big ? "text-base" : "text-[11px]"}`}>Sabor</p>
                  <div className="mt-2 grid grid-cols-3 gap-3">
                    {c.profile.flavor.map((k) => { const n = noteIn("flavor", k); return <div key={k} className="overflow-hidden rounded-2xl text-center" style={{ background: WHITE }}>{n.image ? <img src={n.image} alt="" className="aspect-[4/3] w-full object-cover" /> : <div className="grid aspect-[4/3] place-items-center text-4xl">✨</div>}<b className={`block py-2 ${big ? "text-xl" : "text-sm"}`}>{n.label}</b></div>; })}
                  </div>
                </>
              )}
              {(!!c.profile?.acidity?.length || !!c.profile?.aftertaste?.length) && (
                <>
                  <p className={`mt-4 font-extrabold uppercase tracking-[.1em] text-[#8a7a64] ${big ? "text-base" : "text-[11px]"}`}>Acidez e final</p>
                  <div className="mt-2 flex flex-wrap gap-2">
                    {(c.profile?.acidity ?? []).map((k) => <span key={k} className={`rounded-full font-bold ${big ? "px-4 py-2 text-xl" : "px-3 py-1 text-sm"}`} style={{ background: WHITE }}>🍋 {noteIn("acidity", k).label}</span>)}
                    {(c.profile?.aftertaste ?? []).map((k) => <span key={k} className={`rounded-full font-bold ${big ? "px-4 py-2 text-xl" : "px-3 py-1 text-sm"}`} style={{ background: WHITE }}>✨ {noteIn("aftertaste", k).label}</span>)}
                  </div>
                </>
              )}
              {c.notes && <p className={`mt-4 text-stone-600 ${big ? "text-xl" : "text-sm"}`}>{c.notes}</p>}
            </div>
            <div className={`rounded-3xl border border-stone-200 ${big ? "p-8" : "p-4"}`} style={{ background: WHITE }}>
              <b className={big ? "text-3xl" : "text-lg"}>E a turma?</b>
              <p className={`text-stone-500 ${big ? "text-lg" : "text-xs"}`}>{current.tasters} anotaram este café</p>
              <GroupBars notes={current.notes} grey={current.extras} color={colorOf(current.code)} big={big} wide />
              <HitBox pct={current.hitPct} text="em média, a turma encontrou as notas do perfil" big={big} />
            </div>
          </div>
        );
      })()}
    </div>
  );
}

/* ---------- Celular: você acertou ---------- */

const STATUS = {
  hit: { icon: "✅", text: "você acertou", cls: "text-[#256f3a] font-bold" },
  missed: { icon: "🔍", text: "estava lá", cls: "text-stone-500" },
  extra: { icon: "💡", text: "só você sentiu", cls: "text-[#b0601a] font-bold" },
} as const;

export function MatchReport({ coffees, match }: { coffees: ResultCoffee[]; match: ProfileMatch }) {
  const coffee = (code: string) => coffees.find((c) => c.code === code) ?? { code };
  if (!match.coffees.length) return null;
  return (
    <section className="mt-4">
      <p className="text-[11px] font-extrabold uppercase tracking-[.12em] text-[#e76500]">Seu resultado</p>
      <h2 className="text-xl font-bold text-[#1d2d3e]">Você e os cafés de hoje</h2>
      <p className="text-sm text-stone-500">Compare o que você sentiu com o perfil de cada café e com a turma.</p>
      {match.coffees.map((m) => {
        const c = coffee(m.code);
        return (
          <div key={m.code} className="mt-3 rounded-3xl p-4 ring-1 ring-stone-200" style={{ background: WHITE }}>
            <div className="flex items-center gap-2"><CoffeeDot code={m.code} /><b className="text-lg">{nameOf(c)}</b></div>
            <p className="text-xs text-stone-500">{subtitle(c)}</p>
            {m.answered ? (
              <>
                <div className="mt-3 grid grid-cols-2 gap-2 text-center">
                  <div className="rounded-2xl bg-[#faf7f2] p-3"><b className="block text-2xl text-[#256f3a]">{m.found} de {m.total}</b><span className="text-xs text-stone-500">notas que você encontrou</span></div>
                  <div className="rounded-2xl bg-[#faf7f2] p-3"><b className="block text-2xl">{m.pct}% × {m.classPct ?? "—"}%</b><span className="text-xs text-stone-500">você × média da turma</span></div>
                </div>
                <ul className="mt-2 divide-y divide-stone-100">
                  {m.rows.map((r) => (
                    <li key={`${r.group}-${r.key}`} className="flex items-center justify-between gap-2 py-2 text-sm">
                      <span>{STATUS[r.status].icon} {noteIn(r.group, r.key).label}</span>
                      <span className={`text-right text-xs ${STATUS[r.status].cls}`}>{STATUS[r.status].text}{r.classPct !== null && ` · turma ${r.classPct}%`}</span>
                    </li>
                  ))}
                </ul>
              </>
            ) : <p className="mt-2 rounded-xl bg-stone-50 p-3 text-sm text-stone-500">Você não anotou este café. O perfil dele: {NOTE_GROUPS.flatMap((g) => (c.profile?.[g.key] ?? []).map((k) => noteIn(g.key, k).label)).join(", ")}.</p>}
          </div>
        );
      })}
      {match.pct !== null && (
        <div className="mt-3 rounded-3xl bg-[#1d2d3e] p-4 text-white">
          <b className="text-lg">Seu resumo</b>
          <p className="mt-1 text-sm">Você encontrou {match.found} de {match.total} notas ({match.pct}%).{match.classPct !== null && ` A média da turma foi ${match.classPct}%.`}{match.strength && <> Seu ponto forte: <b className="text-[#f6c66b]">{match.strength}</b>.</>}</p>
        </div>
      )}
      <p className="mt-2 text-xs text-stone-500">“Só você sentiu” não é erro: cada pessoa percebe de um jeito. O perfil é a referência do provador.</p>
    </section>
  );
}
