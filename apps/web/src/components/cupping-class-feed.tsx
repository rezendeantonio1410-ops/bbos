"use client";

import { useEffect, useRef, useState } from "react";

/** Reações e chat da aula: o celular manda, o telão mostra (via consulta periódica). */
export const REACTIONS = ["☕", "😍", "🤯", "👃", "🍫", "👏", "🎉"] as const;
export type FeedMessage = { id: number; name: string; text: string; question: boolean; at: number };
export type Feed = {
  reactions: Array<{ id: number; emoji: string }>;
  counts: Array<{ emoji: string; count: number }>;
  messages: FeedMessage[];
  paused: boolean;
};

const MAX_FLOATING = 15;
/** Quanto tempo cada mensagem fica no telão (a pergunta fica mais, para o José ver). */
const MESSAGE_MS = 40_000;
const QUESTION_MS = 90_000;
const BLUE = "#0a6ed1";
const RIBBONS = ["#e76500", "#5899DA", "#19A979", "#BF399E", "#f2c94c", "#1d2d3e"];

const KEYFRAMES = `
@keyframes aula-float { 0% { transform: translate(0, 0) scale(.6); opacity: 0 } 10% { opacity: 1; transform: translate(0, -6vh) scale(1.1) }
  100% { transform: translate(var(--drift), -78vh) scale(1); opacity: 0 } }
@keyframes aula-ribbon { 0% { transform: translateY(-10vh) rotate(0deg); opacity: 1 } 100% { transform: translateY(105vh) rotate(var(--spin)); opacity: .9 } }
@keyframes aula-in { from { transform: translateY(12px); opacity: 0 } to { transform: none; opacity: 1 } }
@media (prefers-reduced-motion: reduce) { .aula-anim { animation-duration: .01s !important } }
`;

type Floating = { key: number; emoji: string; right: number; drift: number; duration: number };
type Ribbon = { key: string; left: number; delay: number; duration: number; color: string; spin: number; width: number };

/**
 * Camada do telão: emojis sobem pela direita (no máximo 15 na tela), contagem
 * no canto de cima e as últimas 4 mensagens embaixo à esquerda. 🎉 solta fitas.
 */
export function TelaoFeed({ feed, onHide }: { feed: Feed | undefined; onHide?: (id: number) => void }) {
  const seen = useRef(new Set<number>());
  const lastBurst = useRef(0);
  const [floating, setFloating] = useState<Floating[]>([]);
  const [ribbons, setRibbons] = useState<Ribbon[]>([]);
  const firstSeen = useRef(new Map<number, number>());
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 3000); return () => clearInterval(t); }, []);

  useEffect(() => {
    if (!feed) return;
    const fresh = feed.reactions.filter((r) => !seen.current.has(r.id));
    fresh.forEach((r) => seen.current.add(r.id));
    if (seen.current.size > 2000) seen.current = new Set(feed.reactions.map((r) => r.id));
    if (!fresh.length) return;

    // Espalha a chegada ao longo da consulta (2,5 s) para não subir tudo junto.
    const timers = fresh.slice(-MAX_FLOATING).map((r, i) => setTimeout(() => {
      const item: Floating = { key: r.id, emoji: r.emoji, right: 2 + Math.random() * 14, drift: Math.round((Math.random() - 0.5) * 8), duration: 4200 + Math.random() * 1600 };
      setFloating((list) => [...list, item].slice(-MAX_FLOATING));
      setTimeout(() => setFloating((list) => list.filter((f) => f.key !== item.key)), item.duration);
    }, i * 160));

    if (fresh.some((r) => r.emoji === "🎉") && Date.now() - lastBurst.current > 4000) {
      lastBurst.current = Date.now();
      const burst = Date.now();
      const list = Array.from({ length: 28 }, (_, i): Ribbon => ({
        key: `${burst}-${i}`, left: Math.random() * 100, delay: Math.random() * 600, duration: 2600 + Math.random() * 1400,
        color: RIBBONS[i % RIBBONS.length]!, spin: Math.round(360 + Math.random() * 540) * (i % 2 ? 1 : -1), width: 8 + Math.random() * 8,
      }));
      setRibbons(list);
      timers.push(setTimeout(() => setRibbons((now) => (now[0]?.key.startsWith(`${burst}-`) ? [] : now)), 4800));
    }
    return () => timers.forEach(clearTimeout);
  }, [feed]);

  const top = (feed?.counts ?? []).slice(0, 3);
  // Conta o tempo a partir de quando o telão viu a mensagem (o relógio do servidor pode ser outro).
  (feed?.messages ?? []).forEach((m) => { if (!firstSeen.current.has(m.id)) firstSeen.current.set(m.id, Date.now()); });
  const messages = (feed?.messages ?? []).filter((m) => now - (firstSeen.current.get(m.id) ?? now) < (m.question ? QUESTION_MS : MESSAGE_MS)).slice(-4);

  return (
    <div className="pointer-events-none fixed inset-0 z-[1002] overflow-hidden" aria-live="polite">
      <style>{KEYFRAMES}</style>
      {floating.map((f) => (
        <span key={f.key} className="aula-anim absolute bottom-[4vh] select-none" style={{ right: `${f.right}vw`, fontSize: "4.2vw", lineHeight: 1, animation: `aula-float ${f.duration}ms ease-out forwards`, ["--drift" as string]: `${f.drift}vw` }}>{f.emoji}</span>
      ))}
      {ribbons.map((r) => (
        <span key={r.key} className="aula-anim absolute top-0 rounded-sm" style={{ left: `${r.left}vw`, width: r.width, height: r.width * 2.6, background: r.color, animation: `aula-ribbon ${r.duration}ms ${r.delay}ms cubic-bezier(.3,.6,.5,1) forwards`, transform: "translateY(-10vh)", ["--spin" as string]: `${r.spin}deg` }} />
      ))}
      {top.length > 0 && (
        <div className="absolute right-[1.5vw] top-[11vh] flex gap-[.6vw]">
          {top.map((c) => (
            <span key={c.emoji} className="flex items-center gap-[.4vw] rounded-full px-[.9vw] py-[.35vw] text-[1.5vw] font-bold text-[#1d2d3e] shadow" style={{ background: "#ffffff" }}>{c.emoji}<span className="tabular-nums">{c.count}</span></span>
          ))}
        </div>
      )}
      {(messages.length > 0 || feed?.paused) && (
        <div className="absolute bottom-[10vh] left-[1.5vw] flex w-[32vw] flex-col gap-[.6vw]">
          {messages.map((m) => (
            <div key={m.id} className="aula-anim group pointer-events-auto relative rounded-[1vw] px-[1vw] py-[.6vw] text-[1.25vw] leading-snug text-[#1d2d3e] shadow-md" style={{ background: m.question ? "#eaf3fc" : "#ffffff", border: m.question ? `2px solid ${BLUE}` : "1px solid #e7e5e4", animation: "aula-in .35s ease-out" }}>
              {m.question && <span className="mb-[.2vw] block text-[.85vw] font-extrabold uppercase tracking-wide" style={{ color: BLUE }}>❓ Pergunta para o José</span>}
              <b>{m.name}:</b> {m.text}
              {onHide && <button onClick={() => onHide(m.id)} className="absolute -right-2 -top-2 hidden rounded-full bg-[#1d2d3e] px-2 py-0.5 text-xs font-bold text-white group-hover:block">Ocultar</button>}
            </div>
          ))}
          {feed?.paused && <span className="self-start rounded-full bg-stone-800/80 px-[.8vw] py-[.2vw] text-[.9vw] text-white">Chat pausado</span>}
        </div>
      )}
    </div>
  );
}

/** Painel do instrutor: ver mensagens, ocultar do telão e pausar o chat. */
export function HostChatPanel({ sessionId, feed, onChange }: { sessionId: string; feed: Feed | undefined; onChange: () => void }) {
  const [busy, setBusy] = useState(false);
  const [onlyQuestions, setOnlyQuestions] = useState(false);
  const send = async (body: { hide?: number; paused?: boolean }) => {
    setBusy(true);
    try { await fetch(`/api/cupping-class/sessions/${sessionId}/chat`, { method: "PATCH", credentials: "include", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }); onChange(); } finally { setBusy(false); }
  };
  const all = [...(feed?.messages ?? [])].reverse();
  const list = onlyQuestions ? all.filter((m) => m.question) : all;
  const questions = all.filter((m) => m.question).length;
  const total = (feed?.counts ?? []).reduce((sum, c) => sum + c.count, 0);

  return (
    <section className="mt-4 rounded-2xl border border-stone-200 p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm font-bold text-[#1d2d3e]">Chat e reações <span className="font-normal text-stone-500">· {total} reações {(feed?.counts ?? []).slice(0, 3).map((c) => `${c.emoji} ${c.count}`).join("  ")}</span></p>
        <div className="flex gap-2">
          <button onClick={() => setOnlyQuestions((v) => !v)} className={`rounded-xl border px-3 py-1.5 text-xs font-bold ${onlyQuestions ? "border-[#0a6ed1] bg-[#eaf3fc] text-[#0a6ed1]" : "border-stone-200"}`}>❓ Perguntas ({questions})</button>
          <button disabled={busy} onClick={() => void send({ paused: !feed?.paused })} className={`rounded-xl px-3 py-1.5 text-xs font-bold disabled:opacity-40 ${feed?.paused ? "bg-[#e76500] text-white" : "border border-stone-200"}`}>{feed?.paused ? "Retomar chat" : "Pausar chat"}</button>
        </div>
      </div>
      {list.length === 0 ? (
        <p className="mt-2 text-xs text-stone-500">{onlyQuestions ? "Nenhuma pergunta ainda." : "Nenhuma mensagem ainda. As últimas 4 aparecem no telão, embaixo à esquerda."}</p>
      ) : (
        <ul className="mt-2 max-h-56 space-y-1.5 overflow-auto">
          {list.map((m) => (
            <li key={m.id} className="flex items-start gap-2 rounded-xl px-2.5 py-1.5 text-sm" style={{ background: m.question ? "#eaf3fc" : "#fafaf9" }}>
              <span className="min-w-0 flex-1">{m.question && <span className="mr-1">❓</span>}<b>{m.name}:</b> {m.text}</span>
              <button disabled={busy} onClick={() => void send({ hide: m.id })} className="shrink-0 rounded-lg border border-stone-200 px-2 py-0.5 text-xs text-stone-600 disabled:opacity-40" style={{ background: "#ffffff" }}>Ocultar</button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/** Barra do celular: reagir com um toque e mandar mensagem curta para o telão. */
export function PhoneReactBar({ api, participantId, paused }: { api: string; participantId: string; paused: boolean }) {
  const [writing, setWriting] = useState(false);
  const [text, setText] = useState("");
  const [question, setQuestion] = useState(false);
  const [note, setNote] = useState("");
  const [popped, setPopped] = useState<string | null>(null);
  const lastTap = useRef(0);

  const post = async (path: string, body: object) => {
    const r = await fetch(`${api}/${path}`, { method: "POST", credentials: "omit", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ participantId, ...body }) });
    const data = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error((data as { message?: string }).message ?? "Não foi possível enviar.");
    return data as { ok?: boolean; text?: string };
  };

  const react = (emoji: string) => {
    if (Date.now() - lastTap.current < 1000) return;
    lastTap.current = Date.now();
    setPopped(emoji);
    setTimeout(() => setPopped(null), 450);
    post("react", { emoji }).catch(() => { /* reação é efêmera */ });
  };

  const sendMessage = async () => {
    if (!text.trim()) return;
    try {
      const r = await post("chat", { text, question });
      setText(""); setQuestion(false); setWriting(false);
      setNote(r.text?.includes("•••") ? "Enviado (algumas palavras foram trocadas por •••)" : "✓ Enviado para o telão");
    } catch (e) { setNote(e instanceof Error ? e.message : "Não foi possível enviar."); }
    setTimeout(() => setNote(""), 4000);
  };

  return (
    <div className="border-t border-stone-100 px-3 pb-[max(.5rem,env(safe-area-inset-bottom))] pt-2" style={{ background: "#ffffff" }}>
      {writing && !paused && (
        <div className="mb-2">
          <div className="flex gap-2">
            <input autoFocus value={text} maxLength={140} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") void sendMessage(); }} placeholder={question ? "Sua pergunta para o José" : "Sua mensagem para o telão"} className="min-w-0 flex-1 rounded-xl border border-stone-300 px-3 py-2.5 text-[15px] outline-none focus:border-[#e76500]" />
            <button onClick={() => void sendMessage()} disabled={!text.trim()} className="rounded-xl bg-[#e76500] px-4 text-sm font-bold text-white disabled:opacity-40">Enviar</button>
          </div>
          <div className="mt-1.5 flex items-center justify-between text-xs text-stone-500">
            <label className="flex items-center gap-1.5"><input type="checkbox" checked={question} onChange={(e) => setQuestion(e.target.checked)} className="h-4 w-4 accent-[#0a6ed1]" />É uma pergunta para o José</label>
            <span className="tabular-nums">{text.length}/140</span>
          </div>
        </div>
      )}
      {note && <p className="mb-1.5 text-center text-xs text-[#256f3a]">{note}</p>}
      <div className="flex items-center gap-1">
        <div className="flex min-w-0 flex-1 justify-between">
          {REACTIONS.map((emoji) => (
            <button key={emoji} onClick={() => react(emoji)} aria-label={`Reagir ${emoji}`} className="grid h-10 min-w-0 max-w-10 flex-1 place-items-center rounded-full text-[21px] transition active:scale-90" style={{ transform: popped === emoji ? "scale(1.35)" : undefined, background: popped === emoji ? "#fff4e5" : undefined }}>{emoji}</button>
          ))}
        </div>
        <button onClick={() => setWriting((v) => !v)} disabled={paused} className="ml-1 shrink-0 rounded-full border border-stone-200 px-3 py-2 text-xs font-bold text-[#1d2d3e] disabled:opacity-40">{paused ? "Chat pausado" : writing ? "Fechar" : "💬 Escrever"}</button>
      </div>
    </div>
  );
}
