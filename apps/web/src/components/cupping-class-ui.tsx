"use client";

import { COFFEE_COLORS, STAGES, noteOf, type Descriptor } from "@/lib/cupping-class";

export type ConfidenceSummary = { levels: Array<{ level: number; stages: number; pct: number | null }>; verdict: string | null };
export type LearningPoint = { stage: string; n: number; pct: number | null };

export const coffeeColor = (code: string) => COFFEE_COLORS[code] ?? "#5b6b7a";

export function CoffeeDot({ code, size = 26 }: { code: string; size?: number }) {
  return (
    <span className="inline-grid shrink-0 place-items-center rounded-full font-extrabold text-white" style={{ width: size, height: size, background: coffeeColor(code), fontSize: size * 0.48 }}>
      {code}
    </span>
  );
}

/** Ícone desenhado para notas sem foto (fosfórica, acética, texturas). */
export function NoteIcon({ icon, size = 28 }: { icon: NonNullable<Descriptor["icon"]>; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 28 28" aria-hidden="true" className="shrink-0 rounded-full bg-stone-100">
      {icon === "bubbles" && (<g fill="none" stroke="#0a6ed1" strokeWidth="1.6"><circle cx="10" cy="17" r="4" /><circle cx="18" cy="11" r="3" /><circle cx="16" cy="20" r="2" /><circle cx="11" cy="8" r="1.6" /></g>)}
      {icon === "sharp" && <path d="M6 20 L11 8 L15 16 L18 10 L22 20" fill="none" stroke="#bb0000" strokeWidth="1.8" strokeLinejoin="round" />}
      {icon === "drop" && <path d="M14 5 C18 11 21 14 21 18 a7 7 0 0 1 -14 0 C7 14 10 11 14 5 Z" fill="#c8a27a" />}
      {icon === "wave" && <path d="M5 12 q4.5 -5 9 0 t9 0 M5 18 q4.5 -5 9 0 t9 0" fill="none" stroke="#8a6a4a" strokeWidth="1.8" strokeLinecap="round" />}
    </svg>
  );
}

export function NoteImage({ note, size = 28 }: { note: Descriptor; size?: number }) {
  if (note.image) return <img src={note.image} alt="" width={size} height={size} className="shrink-0 rounded-full bg-stone-100 object-cover" style={{ width: size, height: size }} />;
  if (note.icon) return <NoteIcon icon={note.icon} size={size} />;
  return <span className="inline-block shrink-0 rounded-full bg-stone-200" style={{ width: size, height: size }} />;
}

export function NoteChip({ noteKey, selected, onClick, color }: { noteKey: string; selected?: boolean; onClick?: () => void; color?: string }) {
  const note = noteOf(noteKey);
  const Tag = onClick ? "button" : "span";
  return (
    <Tag
      type={onClick ? "button" : undefined}
      onClick={onClick}
      className={`inline-flex items-center gap-1.5 rounded-full border py-1 pl-1 pr-3 text-[13px] transition ${selected ? "border-transparent text-white" : "border-stone-200 bg-white text-stone-800"}`}
      style={selected ? { background: color ?? "#1d2d3e" } : undefined}
      aria-pressed={onClick ? Boolean(selected) : undefined}
    >
      <NoteImage note={note} size={26} />
      {note.label}
    </Tag>
  );
}

/** Histograma 1-5 da turma, com a resposta da pessoa em destaque. */
export function MiniHistogram({ histogram, mine, color, labels }: { histogram: number[]; mine?: number; color: string; labels?: [string, string] }) {
  const max = Math.max(1, ...histogram);
  return (
    <div>
      <div className="flex h-20 items-end gap-1.5">
        {histogram.map((count, i) => {
          const isMine = mine === i + 1;
          return (
            <div key={i} className="flex flex-1 flex-col items-center justify-end">
              <span className={`text-[10px] ${isMine ? "font-bold text-stone-900" : "text-stone-500"}`}>{count}{isMine ? " · você" : ""}</span>
              <div className="mt-0.5 w-full rounded-t-[4px]" style={{ height: `${Math.max(3, (56 * count) / max)}px`, background: isMine ? color : "#a9b4be" }} />
            </div>
          );
        })}
      </div>
      <div className="mt-1 flex gap-1.5 text-center text-[10px] text-stone-500">{[1, 2, 3, 4, 5].map((n) => <span key={n} className="flex-1">{n}</span>)}</div>
      {labels && labels[0] && <div className="flex justify-between text-[10px] text-stone-400"><span>{labels[0]}</span><span>{labels[1]}</span></div>}
    </div>
  );
}

/** Radar dos cafés (escala 1-5). Uma forma por café; a turma em tracejado quando pedido. */
export function CoffeeRadar({ axes, series, size = 280 }: { axes: string[]; series: Array<{ code: string; values: Array<number | null>; dashed?: boolean }>; size?: number }) {
  const c = size / 2;
  const r = size / 2 - 56;
  const point = (i: number, v: number) => {
    const a = -Math.PI / 2 + (2 * Math.PI * i) / axes.length;
    return [c + (r * v * Math.cos(a)) / 5, c + (r * v * Math.sin(a)) / 5] as const;
  };
  const ring = (v: number) => axes.map((_, i) => point(i, v).join(",")).join(" ");
  return (
    <svg viewBox={`0 0 ${size} ${size}`} width="100%" style={{ maxWidth: size, overflow: "visible" }} role="img" aria-label="Perfil dos cafés">
      {[1, 2, 3, 4, 5].map((v) => <polygon key={v} points={ring(v)} fill="none" stroke="#e3e7eb" />)}
      {axes.map((label, i) => {
        const [x, y] = point(i, 6.1);
        return <text key={label} x={x} y={y} fontSize="11" fill="#5b6b7a" textAnchor="middle" dominantBaseline="middle">{label}</text>;
      })}
      {series.map((s) => {
        const pts = s.values.map((v, i) => point(i, v ?? 0).join(",")).join(" ");
        const color = coffeeColor(s.code);
        return <polygon key={s.code + (s.dashed ? "t" : "")} points={pts} fill={s.dashed ? "none" : color} fillOpacity={0.12} stroke={color} strokeWidth={2} strokeDasharray={s.dashed ? "4 4" : undefined} />;
      })}
    </svg>
  );
}

export function ConfidenceNote({ confidence }: { confidence: ConfidenceSummary }) {
  const text = confidence.verdict === "calibrado" ? "Quando você diz que tem certeza, você acerta mais. Seu “radar interno” está calibrado." : confidence.verdict === "humilde-demais" ? "Você acerta mesmo quando acha que está chutando. Confie mais no seu nariz!" : "Seu acerto é parecido com ou sem certeza. Continue praticando: a segurança vem com a repetição.";
  return (
    <div className="mt-3 rounded-2xl bg-[#f4f1fb] p-3 text-[13px] text-[#4b2d7a]">
      <b>Sua confiança × seu acerto</b>
      <div className="mt-2 grid grid-cols-3 gap-2 text-center">{confidence.levels.map((l) => <div key={l.level} className="rounded-xl bg-white p-2"><span className="block text-lg">{["🎲", "🤔", "🎯"][l.level - 1]}</span><b className="block text-base">{l.pct === null ? "—" : `${l.pct}%`}</b><span className="text-[10.5px]">{["chutei", "acho", "certeza"][l.level - 1]}</span></div>)}</div>
      <p className="mt-2">{text}</p>
    </div>
  );
}

/** Curva de aprendizado: concordância da turma com a referência, etapa por etapa. */
export function LearningCurve({ points, big = false }: { points: LearningPoint[]; big?: boolean }) {
  const shown = points.filter((p) => p.pct !== null);
  if (shown.length < 1) return <p className={big ? "text-xl text-stone-500" : "text-sm text-stone-500"}>A curva aparece quando houver referência do instrutor e respostas da turma.</p>;
  const W = 640, H = big ? 300 : 200, pad = 34, padX = 56;
  const x = (i: number) => padX + ((W - 2 * padX) * i) / Math.max(1, points.length - 1);
  const y = (v: number) => H - pad - ((H - 2 * pad) * v) / 100;
  const line = points.map((p, i) => (p.pct === null ? null : `${x(i)},${y(p.pct)}`)).filter(Boolean).join(" ");
  return (
    <svg viewBox={`0 0 ${W} ${H}`} width="100%" role="img" aria-label="Curva de aprendizado da turma">
      {[0, 50, 100].map((v) => <g key={v}><line x1={padX} x2={W - padX} y1={y(v)} y2={y(v)} stroke="#e3e7eb" /><text x={padX - 8} y={y(v) + 4} fontSize="11" textAnchor="end" fill="#5b6b7a">{v}%</text></g>)}
      <polyline points={line} fill="none" stroke="#256f3a" strokeWidth={big ? 4 : 2.5} strokeLinejoin="round" />
      {points.map((p, i) => (
        <g key={p.stage}>
          {p.pct !== null && <><circle cx={x(i)} cy={y(p.pct)} r={big ? 7 : 5} fill="#256f3a" stroke="#fff" strokeWidth="2" /><text x={x(i)} y={y(p.pct) - 12} fontSize={big ? 16 : 12} fontWeight="700" textAnchor="middle" fill="#1d2d3e">{p.pct}%</text></>}
          <text x={x(i)} y={H - 10} fontSize={big ? 14 : 11} textAnchor="middle" fill="#5b6b7a">{STAGES.find((s) => s.key === p.stage)?.short ?? p.stage}</text>
        </g>
      ))}
    </svg>
  );
}

/** De onde a turma está provando (ranking de cidades ao vivo). */
export function CityBoard({ cities, big = false }: { cities: Array<{ label: string; count: number }>; big?: boolean }) {
  if (!cities.length) return null;
  const max = Math.max(...cities.map((c) => c.count));
  return (
    <div className={big ? "mt-6" : "mt-4"}>
      <p className={`font-bold ${big ? "text-2xl" : "text-sm"}`}>De onde a turma está provando</p>
      <div className={`mt-2 grid gap-x-6 gap-y-1.5 ${big ? "grid-cols-2 text-xl" : "grid-cols-1 text-sm sm:grid-cols-2"}`}>
        {cities.map((c) => <div key={c.label} className="flex items-center gap-2"><span className="w-40 truncate">{c.label}</span><span className="h-2.5 flex-1 rounded bg-stone-100"><span className="block h-2.5 rounded bg-[#0a6ed1]" style={{ width: `${(100 * c.count) / max}%` }} /></span><b className="w-8 text-right tabular-nums">{c.count}</b></div>)}
      </div>
    </div>
  );
}
