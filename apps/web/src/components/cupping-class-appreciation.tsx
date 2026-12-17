"use client";

/**
 * Etapas da Aula de apreciação que não são de prova sensorial: copinhos dos
 * gostos, experimentos (juntando gostos), carinhas (gostou?) e "como eu
 * tomaria". Cada uma tem a parte de responder (celular) e o resultado da
 * turma (celular e telão, com `big`).
 */
import { useState } from "react";
import { CUPS, FACES, FOUNDERS, WELCOME, HOWTO_GROUPS, KIT_ITEMS, MIX_EXPERIMENTS, MODULATION_CARDS, TASTE_EMOJI, TASTE_LABEL, UMAMI_EXAMPLES, faceOf, howtoLabel } from "@/lib/cupping-class";
import { CoffeeDot, coffeeColor } from "@/components/cupping-class-ui";

export type TastesAnswer = { tried?: string[]; favorite?: string };
export type MixesAnswer = { saltBitter?: string; saltSweet?: string; sugarAcid?: string };
export type HowtoAnswer = { when?: string[]; how?: string[]; pairs?: string[] };
type Option = { key: string; count: number; pct: number };
export type TastesAgg = { answered: number; tastes: Array<{ key: string; tried: number; favorite: number; favoritePct: number }> };
export type MixesAgg = { answered: number; saltBitter: { n: number; options: Option[] }; saltSweet: { n: number; options: Option[] }; sugarAcid: { n: number; options: Option[] } };
export type LikingAgg = { answered: number; coffees: Array<{ code: string; n: number; histogram: number[]; top: number | null; lovedPct: number }> };
export type HowtoAgg = { answered: number; coffees: Array<{ code: string; n: number; when: Option[]; how: Option[]; pairs: Option[] }> };

const ORANGE = "#e76500";
const INK = "#1d2d3e";
const cx = (big: boolean | undefined, small: string, large: string) => (big ? large : small);

/* ---------------- Kit na mesa (sala de espera) ---------------- */

export function KitChecklist({ coffees, big }: { coffees: Array<{ code: string; name?: string }>; big?: boolean }) {
  const [checked, setChecked] = useState<string[]>([]);
  const toggle = (key: string) => setChecked((c) => (c.includes(key) ? c.filter((k) => k !== key) : [...c, key]));
  return (
    <div className={cx(big, "rounded-2xl bg-stone-50 p-4", "rounded-3xl bg-stone-50 p-8")}>
      <p className={cx(big, "text-sm font-bold", "text-3xl font-bold")}>Kit na mesa</p>
      <div className={cx(big, "mt-2 space-y-1.5", "mt-5 grid grid-cols-2 gap-4")}>
        {KIT_ITEMS.map((item) => {
          const on = checked.includes(item.key);
          return (
            <button key={item.key} type="button" disabled={big} onClick={() => toggle(item.key)} aria-pressed={on} className={`flex w-full items-center gap-3 rounded-xl text-left ${big ? "bg-[#fff] p-4 text-2xl" : `border p-2.5 text-[14px] ${on ? "border-[#256f3a] bg-[#eef7f0]" : "border-stone-200 bg-[#fff]"}`}`}>
              <span className={big ? "text-4xl" : "text-xl"}>{item.emoji}</span>
              <span className="flex-1">{item.label}</span>
              {!big && <span className={`grid h-6 w-6 place-items-center rounded-full text-[13px] font-bold ${on ? "bg-[#256f3a] text-white" : "border border-stone-300"}`}>{on ? "✓" : ""}</span>}
            </button>
          );
        })}
      </div>
      <div className={cx(big, "mt-3 grid grid-cols-4 gap-1.5", "mt-6 grid grid-cols-4 gap-4")}>
        {CUPS.map((cup) => (
          <div key={cup.n} className={`rounded-xl bg-[#fff] text-center ${big ? "p-4" : "p-1.5"}`}>
            <span className={`mx-auto grid place-items-center rounded-full font-extrabold text-white ${big ? "h-14 w-14 text-2xl" : "h-7 w-7 text-[13px]"}`} style={{ background: cup.color }}>{cup.n}</span>
            <span className={`mt-1 block leading-tight text-stone-700 ${big ? "text-xl" : "text-[10.5px]"}`}>{cup.label}</span>
          </div>
        ))}
      </div>
      {!big && coffees.length > 0 && <p className="mt-3 text-[12.5px] text-stone-500">Cafés de hoje: {coffees.map((c) => c.name || `Café ${c.code}`).join(", ")}. Passe do seu jeito, <b>sem açúcar</b>.</p>}
    </div>
  );
}

/* ---------------- Etapa 1 · os 5 gostos ---------------- */

export function Welcome({ big }: { big?: boolean }) {
  return (
    <section className={cx(big, "rounded-2xl bg-[#1d2d3e] p-4 text-white", "rounded-3xl bg-[#1d2d3e] p-8 text-white")}>
      <p className={`font-bold uppercase tracking-[.12em] text-[#f3b46b] ${big ? "text-lg" : "text-[11px]"}`}>{WELCOME.kicker}</p>
      <h2 className={`font-bold leading-tight ${big ? "mt-1 text-5xl" : "mt-1 text-xl"}`}>{WELCOME.title}</h2>
      <p className={`text-white/85 ${big ? "mt-3 max-w-5xl text-2xl" : "mt-1.5 text-[13px] leading-snug"}`}>{WELCOME.text}</p>
      <div className={cx(big, "mt-3 grid grid-cols-2 gap-2", "mt-6 grid grid-cols-2 gap-6")}>
        {FOUNDERS.map((f) => (
          <div key={f.name} className={cx(big, "overflow-hidden rounded-xl bg-white/10", "flex overflow-hidden rounded-2xl bg-white/10")}>
            <img src={f.photo} alt={f.name} className={cx(big, "h-28 w-full object-cover object-top", "h-56 w-56 shrink-0 object-cover object-top")} />
            <div className={big ? "p-5" : "p-2.5"}>
              <b className={`block ${big ? "text-3xl" : "text-[15px]"}`}>{f.name}</b>
              <span className={`block font-bold text-[#f3b46b] ${big ? "mt-0.5 text-lg" : "text-[10.5px] leading-tight"}`}>{f.role}</span>
              <p className={`text-white/85 ${big ? "mt-2 text-xl" : "mt-1 text-[11.5px] leading-snug"}`}>{f.text}</p>
            </div>
          </div>
        ))}
      </div>
      <p className={`rounded-xl bg-[#fff4e5] font-bold text-[#5c3300] ${big ? "mt-6 p-4 text-2xl" : "mt-3 p-2.5 text-[13px]"}`}>☕ {WELCOME.invite}</p>
    </section>
  );
}

export function UmamiCard({ big }: { big?: boolean }) {
  return (
    <div className={cx(big, "rounded-2xl border-2 border-dashed border-[#bb4a2a66] p-3", "rounded-3xl border-4 border-dashed border-[#bb4a2a66] p-6")}>
      <div className="flex items-center gap-2"><span className={big ? "text-5xl" : "text-2xl"}>🍅</span><b className={big ? "text-3xl" : "text-[16px]"}>Umami: o 5º gosto</b><span className={`ml-auto rounded-full bg-stone-100 px-2 py-0.5 text-stone-500 ${big ? "text-lg" : "text-[10.5px]"}`}>sem copinho</span></div>
      <p className={`text-stone-700 ${big ? "mt-3 text-xl" : "mt-1.5 text-[12.5px] leading-snug"}`}>Palavra japonesa para “saboroso”: o gosto de comida que enche a boca. Pense em:</p>
      <div className={cx(big, "mt-2 grid grid-cols-4 gap-1.5", "mt-4 grid grid-cols-2 gap-3")}>
        {UMAMI_EXAMPLES.map((e) => <div key={e.label} className={`rounded-xl bg-[#fdf1ec] text-center ${big ? "p-3 text-xl" : "p-1.5 text-[11px]"}`}><span className={`block ${big ? "text-4xl" : "text-xl"}`}>{e.emoji}</span>{e.label}</div>)}
      </div>
    </div>
  );
}

export function TastesInput({ value, onChange }: { value: TastesAnswer; onChange: (v: TastesAnswer) => void }) {
  const tried = value.tried ?? [];
  const toggle = (taste: string) => onChange({ ...value, tried: tried.includes(taste) ? tried.filter((t) => t !== taste) : [...tried, taste] });
  return (
    <div className="space-y-3 px-4 pt-4">
      <div className="grid grid-cols-2 gap-2.5">
        {CUPS.map((cup) => {
          const on = tried.includes(cup.taste);
          return (
            <div key={cup.n} className="rounded-2xl border-2 p-3" style={{ borderColor: on ? cup.color : "#e7e5e4", background: on ? `${cup.color}14` : "#fff" }}>
              <div className="flex items-center gap-2">
                <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full text-base font-extrabold text-white" style={{ background: cup.color }}>{cup.n}</span>
                <div className="min-w-0"><b className="block text-[15px] leading-tight">{TASTE_LABEL[cup.taste]} {cup.emoji}</b><span className="text-[11.5px] text-stone-500">{cup.label}</span></div>
              </div>
              <p className="mt-2 text-[12px] leading-snug text-stone-600">{cup.feel}</p>
              <button type="button" onClick={() => toggle(cup.taste)} aria-pressed={on} className="mt-2.5 w-full rounded-xl p-2.5 text-[13.5px] font-bold" style={on ? { background: cup.color, color: "#fff" } : { background: "#f5f5f4", color: INK }}>{on ? "Senti ✓" : "Provei"}</button>
            </div>
          );
        })}
      </div>
      <UmamiCard />
      <div className="rounded-2xl bg-[#fff4e5] p-3">
        <p className="text-[14px] font-bold text-[#5c3300]">Qual gosto você mais curte?</p>
        <div className="mt-2 grid grid-cols-4 gap-1.5">
          {CUPS.map((cup) => {
            const on = value.favorite === cup.taste;
            return <button key={cup.taste} type="button" onClick={() => onChange({ ...value, favorite: cup.taste })} aria-pressed={on} className={`rounded-xl p-2 text-[12.5px] font-bold ${on ? "text-white" : "bg-[#fff] text-[#5c3300]"}`} style={on ? { background: ORANGE } : undefined}><span className="block text-xl">{cup.emoji}</span>{TASTE_LABEL[cup.taste]}</button>;
          })}
        </div>
      </div>
    </div>
  );
}

export function TastesResult({ agg, mine, big }: { agg: TastesAgg; mine?: TastesAnswer | null; big?: boolean }) {
  const rows = [...agg.tastes].sort((a, b) => b.favorite - a.favorite);
  return (
    <div>
      <p className={cx(big, "text-[13px] font-bold", "text-3xl font-bold")}>O gosto preferido da turma</p>
      <div className={cx(big, "mt-2 space-y-1.5", "mt-5 space-y-4")}>
        {rows.map((t) => (
          <div key={t.key} className={`flex items-center gap-2 ${big ? "text-2xl" : "text-[13px]"}`}>
            <span className={big ? "w-12 text-4xl" : "w-6 text-lg"}>{TASTE_EMOJI[t.key]}</span>
            <span className={big ? "w-40" : "w-16"}>{TASTE_LABEL[t.key]}{mine?.favorite === t.key ? <b className="text-[#e76500]"> · você</b> : null}</span>
            <span className={`flex-1 rounded bg-stone-100 ${big ? "h-6" : "h-2.5"}`}><span className={`block rounded ${big ? "h-6" : "h-2.5"}`} style={{ width: `${t.favoritePct}%`, background: CUPS.find((c) => c.taste === t.key)?.color }} /></span>
            <b className={`text-right tabular-nums ${big ? "w-20" : "w-10"}`}>{t.favoritePct}%</b>
          </div>
        ))}
      </div>
    </div>
  );
}

/* ---------------- Etapa 2 · juntando gostos ---------------- */

export function MixesInput({ value, onChange }: { value: MixesAnswer; onChange: (v: MixesAnswer) => void }) {
  return (
    <div className="space-y-3 px-4 pt-4">
      {MIX_EXPERIMENTS.map((exp) => (
        <section key={exp.key} className="rounded-2xl border border-stone-200 p-3">
          <p className="text-[11px] font-bold uppercase tracking-[.12em] text-[#e76500]">{exp.title}</p>
          <div className="mt-1.5 flex items-center gap-3"><span className="shrink-0 whitespace-nowrap text-2xl">{exp.emojis}</span><p className="text-[14px] leading-snug">{exp.doIt}</p></div>
          <p className="mt-3 text-[14px] font-bold">{exp.question}</p>
          <div className="mt-1.5 grid grid-cols-3 gap-1.5">
            {exp.options.map((o) => {
              const on = value[exp.key] === o.key;
              return <button key={o.key} type="button" onClick={() => onChange({ ...value, [exp.key]: o.key })} aria-pressed={on} className={`rounded-xl p-2.5 text-[13.5px] font-bold ${on ? "text-white" : "bg-stone-100"}`} style={on ? { background: INK } : undefined}>{o.label}</button>;
            })}
          </div>
          {value[exp.key] && <p className="mt-2 rounded-xl bg-[#eef4fb] p-2.5 text-[12.5px] text-[#0a4f94]">{exp.explain}</p>}
        </section>
      ))}
      <div>
        <p className="text-[15px] font-bold">O que acontece se…?</p>
        <p className="text-[12.5px] text-stone-500">Pense na resposta e toque no cartão para descobrir.</p>
        <div className="mt-2"><ModulationCards /></div>
      </div>
      <p className="rounded-2xl bg-[#fff4e5] p-3 text-[13px] text-[#5c3300]">☕ <b>Por isso, hoje vamos provar sem açúcar:</b> o açúcar esconde a acidez e o amargo, e com eles boa parte do sabor do café.</p>
    </div>
  );
}

/** Cartões "O que acontece se...?": a resposta aparece ao tocar (ou quando o instrutor revela no telão). */
export function ModulationCards({ big, revealAll }: { big?: boolean; revealAll?: boolean }) {
  const [open, setOpen] = useState<number[]>([]);
  return (
    <div className={cx(big, "grid grid-cols-2 gap-2", "grid grid-cols-3 gap-4")}>
      {MODULATION_CARDS.map((card, i) => {
        const shown = revealAll || open.includes(i);
        return (
          <button key={card.question} type="button" disabled={big} onClick={() => setOpen((o) => (o.includes(i) ? o.filter((x) => x !== i) : [...o, i]))} aria-expanded={shown}
            className={`flex flex-col rounded-2xl border-2 text-left transition ${big ? "p-5" : "p-3"} ${shown ? "border-[#256f3a] bg-[#eef7f0]" : "border-dashed border-[#e7650066] bg-[#fffaf3]"}`}>
            <span className={big ? "text-5xl" : "text-[28px] leading-none"}>{card.emoji}</span>
            <b className={`mt-2 leading-snug ${big ? "text-2xl" : "text-[13px]"}`}>{card.question}</b>
            {shown
              ? <span className={`mt-1.5 leading-snug text-[#1f5b30] ${big ? "text-xl" : "text-[12.5px]"}`}>{card.answer}<span className={`mt-1 block font-bold uppercase tracking-wide text-[#256f3a] ${big ? "text-sm" : "text-[10px]"}`}>{card.rule}</span></span>
              : <span className={`mt-auto pt-2 font-bold text-[#e76500] ${big ? "text-lg" : "text-[11.5px]"}`}>{big ? "?" : "Toque para descobrir 👆"}</span>}
          </button>
        );
      })}
    </div>
  );
}

export function MixesResult({ agg, mine, big }: { agg: MixesAgg; mine?: MixesAnswer | null; big?: boolean }) {
  return (
    <div className={cx(big, "grid gap-3", "grid grid-cols-3 gap-8")}>
      {MIX_EXPERIMENTS.map((exp) => {
        const data = agg[exp.key] ?? { n: 0, options: [] };
        return (
          <div key={exp.key}>
            <p className={cx(big, "text-[13px] font-bold", "text-3xl font-bold")}>{exp.emojis} {exp.question}</p>
            <div className={cx(big, "mt-1.5 space-y-1", "mt-4 space-y-3")}>
              {exp.options.map((o) => {
                const opt = data.options.find((x) => x.key === o.key);
                const expected = o.key === exp.expected;
                return (
                  <div key={o.key} className={`flex items-center gap-2 ${big ? "text-2xl" : "text-[13px]"}`}>
                    <span className={big ? "w-44" : "w-28"}>{o.label}{mine?.[exp.key] === o.key ? <b className="text-[#e76500]"> · você</b> : null}</span>
                    <span className={`flex-1 rounded bg-stone-100 ${big ? "h-6" : "h-2.5"}`}><span className={`block rounded ${big ? "h-6" : "h-2.5"}`} style={{ width: `${opt?.pct ?? 0}%`, background: expected ? "#256f3a" : "#a9b4be" }} /></span>
                    <b className={`text-right tabular-nums ${big ? "w-20" : "w-10"}`}>{opt?.pct ?? 0}%</b>
                  </div>
                );
              })}
            </div>
            <p className={`text-stone-600 ${big ? "mt-3 text-xl" : "mt-1.5 text-[12px]"}`}>{exp.explain}</p>
          </div>
        );
      })}
    </div>
  );
}

/* ---------------- Etapa 10 · gostou? ---------------- */

export function LikingInput({ codes, label, value, onChange }: { codes: string[]; label: (code: string) => string; value: Record<string, number>; onChange: (v: Record<string, number>) => void }) {
  return (
    <div className="grid gap-3 px-4 pt-4 md:grid-cols-2">
      {codes.map((code) => (
        <section key={code} className="rounded-2xl border border-stone-200 p-3">
          <div className="flex items-center gap-2 font-bold"><CoffeeDot code={code} />{label(code)}</div>
          <div className="mt-2.5 grid grid-cols-4 gap-1.5">
            {FACES.map((f) => {
              const on = value[code] === f.value;
              return (
                <button key={f.value} type="button" onClick={() => onChange({ ...value, [code]: f.value })} aria-pressed={on} className="rounded-xl p-2 text-[11.5px] font-bold leading-tight" style={on ? { background: coffeeColor(code), color: "#fff" } : { background: "#f5f5f4", color: INK }}>
                  <span className="block text-[30px] leading-none">{f.emoji}</span><span className="mt-1 block">{f.label}</span>
                </button>
              );
            })}
          </div>
        </section>
      ))}
    </div>
  );
}

export function LikingResult({ agg, label, mine, big }: { agg: LikingAgg; label: (code: string) => string; mine?: Record<string, number> | null; big?: boolean }) {
  return (
    <div className={cx(big, "grid grid-cols-2 gap-2", "grid grid-cols-4 gap-5")}>
      {agg.coffees.map((c) => {
        const top = faceOf(c.top);
        const my = faceOf(mine?.[c.code]);
        return (
          <div key={c.code} className={`rounded-2xl text-center ${big ? "p-6" : "p-3"}`} style={{ background: `${coffeeColor(c.code)}12`, border: `2px solid ${coffeeColor(c.code)}55` }}>
            <div className={`flex items-center justify-center gap-2 font-bold ${big ? "text-2xl" : "text-[13px]"}`}><CoffeeDot code={c.code} size={big ? 34 : 20} /><span className="truncate">{label(c.code)}</span></div>
            <span className={`block ${big ? "mt-3 text-[96px] leading-none" : "mt-1 text-[40px] leading-none"}`}>{top?.emoji ?? "—"}</span>
            <b className={big ? "mt-2 block text-3xl" : "block text-[13px]"}>{top?.label ?? "sem votos"}</b>
            <div className={`mx-auto flex justify-center gap-1 ${big ? "mt-3 text-xl" : "mt-1 text-[11px]"}`} style={{ color: "#556b82" }}>
              {FACES.map((f) => <span key={f.value}>{f.emoji}{c.histogram[f.value - 1] ?? 0}</span>)}
            </div>
            {my && !big && <p className="mt-1 text-[11px] font-bold text-[#e76500]">você: {my.emoji} {my.label}</p>}
          </div>
        );
      })}
    </div>
  );
}

/* ---------------- Etapa 11 · como eu tomaria ---------------- */

export function HowtoInput({ codes, label, value, onChange }: { codes: string[]; label: (code: string) => string; value: Record<string, HowtoAnswer>; onChange: (v: Record<string, HowtoAnswer>) => void }) {
  return (
    <div className="grid gap-3 px-4 pt-4 md:grid-cols-2">
      {codes.map((code) => {
        const mine = value[code] ?? {};
        const toggle = (group: keyof HowtoAnswer, key: string) => {
          const list = mine[group] ?? [];
          onChange({ ...value, [code]: { ...mine, [group]: list.includes(key) ? list.filter((k) => k !== key) : [...list, key] } });
        };
        return (
          <section key={code} className="rounded-2xl border border-stone-200 p-3">
            <div className="flex items-center gap-2 font-bold"><CoffeeDot code={code} />{label(code)}</div>
            {HOWTO_GROUPS.map((g) => (
              <div key={g.key} className="mt-2.5">
                <p className="text-[12px] font-semibold text-stone-500">{g.title}</p>
                <div className="mt-1 flex flex-wrap gap-1.5">
                  {g.options.map((o) => {
                    const on = mine[g.key]?.includes(o.key);
                    return <button key={o.key} type="button" onClick={() => toggle(g.key, o.key)} aria-pressed={on} className={`rounded-full border px-3 py-1.5 text-[13px] ${on ? "border-transparent text-white" : "border-stone-200 bg-[#fff]"}`} style={on ? { background: coffeeColor(code) } : undefined}>{o.emoji} {o.label}</button>;
                  })}
                </div>
              </div>
            ))}
          </section>
        );
      })}
    </div>
  );
}

export function HowtoResult({ agg, label, big }: { agg: HowtoAgg; label: (code: string) => string; big?: boolean }) {
  return (
    <div className={cx(big, "grid gap-2", "grid grid-cols-2 gap-5")}>
      {agg.coffees.map((c) => (
        <div key={c.code} className={`rounded-2xl bg-stone-50 ${big ? "p-5" : "p-3"}`}>
          <div className={`flex items-center gap-2 font-bold ${big ? "text-2xl" : "text-[13px]"}`}><CoffeeDot code={c.code} size={big ? 32 : 20} />{label(c.code)}<span className={`ml-auto font-normal text-stone-500 ${big ? "text-lg" : "text-[11px]"}`}>{c.n} respostas</span></div>
          <div className={`flex flex-wrap ${big ? "mt-3 gap-2 text-xl" : "mt-1.5 gap-1 text-[12px]"}`}>
            {(["when", "how", "pairs"] as const).map((group) => {
              const top = c[group][0];
              const o = top?.count ? howtoLabel(top.key) : null;
              return o ? <span key={group} className={`rounded-full bg-[#fff] ${big ? "px-4 py-1.5" : "px-2.5 py-1"}`}>{o.emoji} {o.label} <b>{top!.pct}%</b></span> : null;
            })}
          </div>
        </div>
      ))}
    </div>
  );
}
