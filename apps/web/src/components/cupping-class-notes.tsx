"use client";

import { useState } from "react";
import { NOTE_GROUPS, WHEEL, noteOf } from "@/lib/cupping-class";

/** Anotações da aula: sabor, acidez e final de cada café (sem nota, sem cupping). */

export type NoteKey = (typeof NOTE_GROUPS)[number]["key"];
export type CoffeeNotes = { descriptors?: string[] };
export type NotesAnswers = Partial<Record<NoteKey, Record<string, CoffeeNotes>>>;
type Top = { key: string; count: number; pct: number };
export type NotesAgg = { stage: string; answered: number; coffees: Array<{ code: string; n: number; flavor: Top[]; acidity: Top[]; aftertaste: Top[] }> };

const INK = "#1d2d3e";
const GOLD = "#ffd27a";

/** Slide aprovado, inteiro, sem cortar (16:9). */
export function SlideView({ src, alt, className = "" }: { src: string; alt: string; className?: string }) {
  return <img src={src} alt={alt} className={`block aspect-video w-full rounded-2xl object-contain ${className}`} style={{ background: "#faf7f2" }} />;
}

export function CodeBadge({ code, size = 46 }: { code: string; size?: number }) {
  return <span className="inline-grid shrink-0 place-items-center rounded-full font-extrabold" style={{ width: size, height: size, background: INK, color: GOLD, fontSize: size * 0.46 }}>{code}</span>;
}

/** Celular: abas dos cafés da rodada e os três grupos de chips. */
export function NotesInput({ round, codes, label, value, onChange }: { round: number; codes: string[]; label: (code: string) => string; value: NotesAnswers; onChange: (group: NoteKey, code: string, descriptors: string[]) => void }) {
  const [active, setActive] = useState(codes[0] ?? "");
  const code = codes.includes(active) ? active : codes[0] ?? "";
  if (!code) return null;
  const index = codes.indexOf(code);
  const next = codes[index + 1];
  const toggle = (group: NoteKey, key: string) => {
    const list = value[group]?.[code]?.descriptors ?? [];
    let out = list.includes(key) ? list.filter((k) => k !== key) : [...list, key];
    // "Não senti" acidez não combina com um tipo de ácido marcado.
    if (group === "acidity") out = key === "nao-senti" && !list.includes(key) ? ["nao-senti"] : out.filter((k) => k !== "nao-senti" || key === "nao-senti");
    onChange(group, code, out.slice(-8));
  };
  const filled = (c: string) => NOTE_GROUPS.some((g) => value[g.key]?.[c]?.descriptors?.length);
  return (
    <section className="px-4 pt-4" style={{ background: "#faf7f2" }}>
      <div className="flex items-center gap-3">
        <CodeBadge code={code} />
        <div className="min-w-0">
          <p className="text-[11px] font-bold uppercase tracking-[.14em] text-[#b5651d]">Rodada {round} · {label(code)}</p>
          <h2 className="text-[22px] font-bold leading-tight">Suas anotações</h2>
        </div>
      </div>
      <div className="mt-3 flex gap-2">
        {codes.map((c) => (
          <button key={c} type="button" onClick={() => setActive(c)} aria-pressed={c === code} className="relative h-11 flex-1 rounded-xl text-base font-extrabold" style={c === code ? { background: INK, color: "#fff" } : { background: "#eee7dd", color: "#6b7785" }}>
            {c}{filled(c) && c !== code && <span className="absolute right-2 top-1 text-[11px] text-[#256f3a]">✓</span>}
          </button>
        ))}
      </div>
      {NOTE_GROUPS.map((group) => {
        const picked = value[group.key]?.[code]?.descriptors ?? [];
        return (
          <div key={group.key} className="mt-4">
            <p><b className="text-[17px]">{group.title}</b> <span className="text-[13px] text-stone-500">{group.hint}</span></p>
            <div className="mt-2 flex flex-wrap gap-2">
              {group.notes.map((note) => {
                const on = picked.includes(note.key);
                return (
                  <button key={note.key} type="button" onClick={() => toggle(group.key, note.key)} aria-pressed={on} className="rounded-full border px-3.5 py-2 text-[14.5px] font-semibold transition" style={on ? { background: group.color, borderColor: group.color, color: group.key === "acidity" ? INK : "#fff" } : { background: "#fff", borderColor: "#e7e1d8", color: "#33414f" }}>
                    {note.label}
                  </button>
                );
              })}
            </div>
          </div>
        );
      })}
      <p className="mt-4 rounded-2xl border border-[#ece5da] bg-[#fff] p-3 text-[13.5px] text-stone-600">Sem nota, sem certo ou errado. É o que <b className="text-[#1d2d3e]">você</b> sentiu.</p>
      {next && <button type="button" onClick={() => { setActive(next); window.scrollTo({ top: 0, behavior: "smooth" }); }} className="mt-4 w-full rounded-2xl p-4 text-base font-bold text-white" style={{ background: "#0b3d2e" }}>Ir para o café {next} ›</button>}
    </section>
  );
}

/** O que a turma mais marcou em cada café da rodada. */
export function NotesResult({ agg, label, big, mine }: { agg: NotesAgg; label: (code: string) => string; big?: boolean; mine?: NotesAnswers }) {
  return (
    <div className={`grid gap-3 ${big ? "grid-cols-2" : "sm:grid-cols-2"}`}>
      {agg.coffees.map((c) => (
        <div key={c.code} className={`rounded-2xl border border-stone-200 bg-[#fff] ${big ? "p-6" : "p-3"}`}>
          <div className={`flex items-center gap-2 font-bold ${big ? "text-3xl" : "text-[15px]"}`}><CodeBadge code={c.code} size={big ? 52 : 30} />{label(c.code)}<span className={`ml-auto font-normal text-stone-500 ${big ? "text-xl" : "text-xs"}`}>{c.n} anotaram</span></div>
          {NOTE_GROUPS.map((g) => (
            <div key={g.key} className={big ? "mt-4" : "mt-2"}>
              <p className={`font-bold text-stone-500 ${big ? "text-lg" : "text-[11px]"}`}>{g.title}</p>
              <div className="mt-1 flex flex-wrap gap-1.5">
                {c[g.key].length ? c[g.key].slice(0, big ? 3 : 4).map((t) => {
                  const own = mine?.[g.key]?.[c.code]?.descriptors?.includes(t.key);
                  return <span key={t.key} className={`rounded-full px-2.5 py-0.5 font-semibold ${big ? "text-2xl" : "text-[12.5px]"}`} style={{ background: `${g.color}26`, color: INK }}>{noteOf(t.key).label} <b>{t.pct}%</b>{own ? " ✓" : ""}</span>;
                }) : <span className={`text-stone-400 ${big ? "text-xl" : "text-xs"}`}>—</span>}
              </div>
            </div>
          ))}
        </div>
      ))}
    </div>
  );
}

/** Roda dos sabores: acende os sabores que a pessoa encontrou e mostra em quais cafés. */
export function FlavorWheel({ found, size = 520, total }: { found: Record<string, string[]>; size?: number; total: number }) {
  const C = 380, R0 = 62, R1 = 150, R2 = 158, R3 = 320, RB = 348;
  const notes = WHEEL.flatMap((f) => f.notes.map((key) => ({ key, family: f })));
  const step = 360 / notes.length;
  const pt = (r: number, deg: number) => [C + r * Math.sin((deg * Math.PI) / 180), C - r * Math.cos((deg * Math.PI) / 180)] as const;
  const arc = (r0: number, r1: number, a0: number, a1: number) => {
    const [x0, y0] = pt(r1, a0), [x1, y1] = pt(r1, a1), [x2, y2] = pt(r0, a1), [x3, y3] = pt(r0, a0);
    const large = a1 - a0 > 180 ? 1 : 0;
    return `M${x0.toFixed(1)} ${y0.toFixed(1)}A${r1} ${r1} 0 ${large} 1 ${x1.toFixed(1)} ${y1.toFixed(1)}L${x2.toFixed(1)} ${y2.toFixed(1)}A${r0} ${r0} 0 ${large} 0 ${x3.toFixed(1)} ${y3.toFixed(1)}Z`;
  };
  const radial = (deg: number) => (deg > 180 ? deg + 90 : deg - 90);
  let i = 0;
  return (
    <svg viewBox="0 0 760 760" width={size} height={size} className="max-w-full" style={{ height: "auto" }} fontFamily="Inter, system-ui, sans-serif" role="img" aria-label={`Roda dos sabores: ${total} sabores encontrados`}>
      {WHEEL.map((f) => {
        const a0 = i * step, a1 = (i + f.notes.length) * step, mid = (a0 + a1) / 2;
        const lit = f.notes.some((k) => found[k]?.length);
        const [tx, ty] = pt((R0 + R1) / 2 + 4, mid);
        const outer = f.notes.map((key, j) => {
          const b0 = (i + j) * step, b1 = b0 + step, m = b0 + step / 2;
          const on = Boolean(found[key]?.length);
          const [lx, ly] = pt((R2 + R3) / 2 + 6, m);
          const [bx, by] = pt(RB, m);
          const codes = (found[key] ?? []).join(" ");
          return (
            <g key={key}>
              <path d={arc(R2, R3, b0, b1)} fill={f.color} fillOpacity={on ? 1 : 0.13} stroke="#fff" strokeWidth={3} />
              <text x={lx} y={ly} transform={`rotate(${radial(m).toFixed(1)} ${lx.toFixed(1)} ${ly.toFixed(1)})`} textAnchor="middle" dominantBaseline="middle" fontSize={17} fontWeight={on ? 800 : 500} fill={on ? "#fff" : "#8a8f94"}>{noteOf(key).label}</text>
              {on && <g><rect x={bx - (12 + codes.length * 6)} y={by - 14} width={24 + codes.length * 12} height={28} rx={14} fill="#1d2d3e" /><text x={bx} y={by + 1} textAnchor="middle" dominantBaseline="middle" fontSize={16} fontWeight={800} fill={GOLD}>{codes}</text></g>}
            </g>
          );
        });
        i += f.notes.length;
        return (
          <g key={f.family}>
            <path d={arc(R0, R1, a0, a1)} fill={f.color} fillOpacity={lit ? 0.9 : 0.25} stroke="#fff" strokeWidth={3} />
            <text x={tx} y={ty} transform={`rotate(${radial(mid).toFixed(1)} ${tx.toFixed(1)} ${ty.toFixed(1)})`} textAnchor="middle" dominantBaseline="middle" fontSize={f.notes.length > 1 ? 16 : 13} fontWeight={800} fill="#fff">{f.family}</text>
            {outer}
          </g>
        );
      })}
      <circle cx={C} cy={C} r={R0 - 2} fill="#fff" />
      <text x={C} y={C - 8} textAnchor="middle" fontSize={20} fontWeight={800} fill="#1d2d3e">Sua roda</text>
      <text x={C} y={C + 18} textAnchor="middle" fontSize={14} fill="#556b82">{total} {total === 1 ? "sabor" : "sabores"}</text>
    </svg>
  );
}
