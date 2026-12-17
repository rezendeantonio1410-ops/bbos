"use client";

/**
 * Slide da aula com pontos clicáveis: quem conduz clica num quadro do slide e
 * abre, por cima, um texto maior com os detalhes. Setas passam de um para o
 * outro e Esc fecha. Tudo em unidades do próprio slide (cqw), então funciona
 * igual no telão e na prévia pequena do painel.
 */
import { useEffect, useState } from "react";
import type { SlideSpot } from "@/lib/cupping-class-slide-spots";

const W = 1920;
const H = 1080;

/** "<b>Rótulo:</b> resto" vira rótulo em negrito + texto. */
function Point({ text }: { text: string }) {
  const m = /^<b>(.*?)<\/b>\s*(.*)$/.exec(text);
  return m ? <><b>{m[1]}</b> {m[2]}</> : <>{text}</>;
}

export function ClickableSlide({ src, alt, spots }: { src: string; alt: string; spots: SlideSpot[] }) {
  const [open, setOpen] = useState<number | null>(null);
  const [hint, setHint] = useState(true);
  const spot = open === null ? null : spots[open];

  useEffect(() => { const t = setTimeout(() => setHint(false), 3500); return () => clearTimeout(t); }, [src]);
  useEffect(() => { setOpen(null); }, [src]);
  useEffect(() => {
    if (open === null) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(null);
      if (e.key === "ArrowRight") { e.stopPropagation(); setOpen((i) => (i === null ? i : (i + 1) % spots.length)); }
      if (e.key === "ArrowLeft") { e.stopPropagation(); setOpen((i) => (i === null ? i : (i - 1 + spots.length) % spots.length)); }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [open, spots.length]);

  return (
    <div className="relative overflow-hidden rounded-2xl" style={{ containerType: "inline-size", background: "#faf7f2" }}>
      <img src={src} alt={alt} className="block aspect-video w-full object-contain" />
      {spots.flatMap((s, i) => s.boxes.map(([x, y, w, h], j) => (
        <button
          key={`${i}-${j}`}
          type="button"
          aria-label={s.title}
          onClick={() => setOpen(i)}
          className={`absolute cursor-pointer outline outline-[0.25cqw] outline-transparent transition hover:bg-[#e76500]/5 hover:outline-[#e76500]/90 focus-visible:outline-[#e76500]/90 ${hint ? "animate-pulse outline-[#e76500]/40" : ""}`}
          style={{ left: `${(x / W) * 100}%`, top: `${(y / H) * 100}%`, width: `${(w / W) * 100}%`, height: `${(h / H) * 100}%`, borderRadius: "1.2cqw" }}
        />
      )))}
      {spot && (
        <div className="absolute inset-0 flex items-center justify-center" style={{ background: "rgba(11,32,36,.55)" }} onClick={(e) => { if (e.target === e.currentTarget) setOpen(null); }}>
          <div className="overflow-auto bg-[#fff] text-[#0b2024]" style={{ width: "58cqw", maxHeight: "88%", borderRadius: "2cqw", padding: "2.4cqw 3cqw", borderTop: `0.8cqw solid ${spot.color}`, boxShadow: "0 2cqw 5cqw rgba(0,0,0,.35)" }}>
            <h3 className="font-bold leading-tight" style={{ fontSize: "2.8cqw" }}>{spot.title}</h3>
            <p className="text-[#5d6a6c]" style={{ fontSize: "1.6cqw", margin: ".5cqw 0 1cqw" }}>{spot.summary}</p>
            <ul className="list-disc" style={{ paddingLeft: "2cqw" }}>
              {spot.points.map((p) => <li key={p} style={{ fontSize: "1.5cqw", lineHeight: 1.45, margin: ".4cqw 0" }}><Point text={p} /></li>)}
            </ul>
            {spot.inClass && <p className="rounded-xl bg-[#fff4d6]" style={{ fontSize: "1.45cqw", padding: "1cqw 1.4cqw", marginTop: "1.1cqw" }}>☕ <b>Na aula:</b> {spot.inClass}</p>}
            <div className="flex justify-between" style={{ marginTop: "1.4cqw", fontSize: "1.25cqw" }}>
              <button type="button" onClick={() => setOpen(((open ?? 0) - 1 + spots.length) % spots.length)} className="rounded-full border border-stone-300" style={{ padding: ".5cqw 1.3cqw" }}>‹ Anterior</button>
              <button type="button" onClick={() => setOpen(null)} className="rounded-full border border-stone-300" style={{ padding: ".5cqw 1.3cqw" }}>Fechar</button>
              <button type="button" onClick={() => setOpen(((open ?? 0) + 1) % spots.length)} className="rounded-full border border-stone-300" style={{ padding: ".5cqw 1.3cqw" }}>Próximo ›</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
