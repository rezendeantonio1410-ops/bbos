"use client";

import * as React from "react";
import { useBackToClose } from "@/lib/use-back-to-close";
import { ArrowRight, Send, X } from "lucide-react";

export type BisuTurn = { role: "user" | "assistant"; content: string };

/** Texto da BISU: quebra em linhas, **negrito** e links [tela](/caminho) só para dentro do sistema. */
export function BisuText({ text }: { text: string }) {
  return (
    <>
      {text.split("\n").map((line, i) => {
        const parts: React.ReactNode[] = [];
        const re = /\[([^\]]+)\]\((\/[^)\s]*)\)|\*\*([^*]+)\*\*/g;
        let last = 0;
        let m: RegExpExecArray | null;
        while ((m = re.exec(line))) {
          if (m.index > last) parts.push(line.slice(last, m.index));
          if (m[1] && m[2]) parts.push(<a key={`${i}-${m.index}`} href={m[2]} className="font-bold text-[#1f6b4f] underline">{m[1]}</a>);
          else if (m[3]) parts.push(<b key={`${i}-${m.index}`}>{m[3]}</b>);
          last = m.index + m[0].length;
        }
        if (last < line.length) parts.push(line.slice(last));
        return <p key={i} className={line.trim() ? "" : "h-2"}>{parts}</p>;
      })}
    </>
  );
}

export function useBisuStatus(url: string, active = true) {
  const [status, setStatus] = React.useState<{ enabled: boolean; allowed: boolean; scope?: "bispo" | "seller" } | null>(null);
  React.useEffect(() => {
    if (!active) return;
    void fetch(url, { credentials: "include", cache: "no-store" })
      .then(async (r) => (r.ok ? ((await r.json()) as { enabled: boolean; allowed: boolean; scope?: "bispo" | "seller" }) : null))
      .then(setStatus)
      .catch(() => setStatus(null));
  }, [url, active]);
  return status;
}

/**
 * Botão e painel da BISU (só leitura). Usado no BBOS (diretoria) e no portal do
 * parceiro; quem chama decide o endereço e, assim, quais dados ela pode ler.
 */
export function BisuFloating({ chatUrl, prompts, subtitle, greeting, screen }: { chatUrl: string; prompts: string[]; subtitle: string; greeting: string; screen?: string }) {
  const [open, setOpen] = React.useState(false);
  useBackToClose(open, () => setOpen(false));
  const [input, setInput] = React.useState("");
  const [turns, setTurns] = React.useState<BisuTurn[]>([]);
  const [sending, setSending] = React.useState(false);
  const [error, setError] = React.useState("");
  const end = React.useRef<HTMLDivElement>(null);
  React.useEffect(() => { end.current?.scrollIntoView({ block: "end" }); }, [turns, sending]);
  React.useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    const onOpen = () => setOpen(true);
    document.addEventListener("keydown", onKey);
    window.addEventListener("bbos:open-assistant", onOpen);
    return () => { document.removeEventListener("keydown", onKey); window.removeEventListener("bbos:open-assistant", onOpen); };
  }, []);

  const ask = async (text: string) => {
    const q = text.trim();
    if (!q || sending) return;
    const next = [...turns, { role: "user" as const, content: q }];
    setTurns(next);
    setInput("");
    setError("");
    setSending(true);
    try {
      const r = await fetch(chatUrl, { method: "POST", credentials: "include", headers: { "content-type": "application/json" }, body: JSON.stringify({ messages: next, ...(screen ? { screen } : {}) }) });
      const body = (await r.json().catch(() => ({}))) as { answer?: string; message?: string };
      if (!r.ok || !body.answer) throw new Error(body.message ?? "A BISU não conseguiu responder agora.");
      setTurns([...next, { role: "assistant", content: body.answer }]);
    } catch (e) {
      setError(e instanceof Error ? e.message : "A BISU não conseguiu responder agora.");
    } finally {
      setSending(false);
    }
  };
  // "Por que isso?" de qualquer tela: abre a BISU e já faz a pergunta.
  const askRef = React.useRef(ask);
  askRef.current = ask;
  React.useEffect(() => {
    const onAsk = (e: Event) => {
      const q = String((e as CustomEvent<string>).detail ?? "").trim();
      if (!q) return;
      setOpen(true);
      void askRef.current(q);
    };
    // "Perguntar ao BBOS" da lupa do topo também abre a BISU (no celular é o único acesso).
    const onOpen = () => setOpen(true);
    window.addEventListener("bisu:ask", onAsk);
    window.addEventListener("bbos:open-assistant", onOpen);
    return () => {
      window.removeEventListener("bisu:ask", onAsk);
      window.removeEventListener("bbos:open-assistant", onOpen);
    };
  }, []);

  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className="bbos-ai-fab" style={{ color: "#111413" }} aria-label="Abrir a BISU">
        <img src="/brand/bisu/bisu-icone.svg" alt="" width={20} height={20} style={{ borderRadius: 6 }} /><span>BISU</span>
      </button>
      {open && (
        <div className="fixed inset-0 z-[200]" role="dialog" aria-modal="true" aria-label="BISU">
          <button type="button" className="absolute inset-0 bg-black/30" aria-label="Fechar a BISU" onClick={() => setOpen(false)} />
          <aside className="absolute bottom-0 right-0 top-0 flex w-full max-w-[460px] flex-col bg-white shadow-2xl">
            <header className="flex items-center gap-3 border-b border-stone-200 px-4 py-3">
              <img src="/brand/bisu/bisu-icone.svg" alt="" width={40} height={40} style={{ borderRadius: 11 }} />
              <div className="min-w-0 flex-1">
                <p className="text-[16px] font-extrabold tracking-[.18em]">BISU</p>
                <p className="truncate text-[12px] text-stone-500">{subtitle}</p>
              </div>
              <button type="button" onClick={() => setOpen(false)} aria-label="Fechar a BISU" className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-stone-200 bg-white px-3 text-[13px] font-bold text-stone-800"><X size={17} />Fechar</button>
            </header>
            <div className="flex-1 space-y-3 overflow-y-auto px-4 py-4 text-[14px] leading-relaxed" aria-live="polite">
              <div className="rounded-2xl bg-stone-50 px-3.5 py-3 text-stone-700"><BisuText text={greeting} /></div>
              {turns.map((t, i) => (
                <div key={i} className={t.role === "user" ? "ml-10 rounded-2xl bg-[#111413] px-3.5 py-2.5 text-white" : "rounded-2xl border border-stone-200 px-3.5 py-3 text-stone-800"}>
                  {t.role === "user" ? t.content : <BisuText text={t.content} />}
                </div>
              ))}
              {sending && <div className="rounded-2xl border border-stone-200 px-3.5 py-3 text-stone-500">Consultando os dados do sistema…</div>}
              {error && <div role="alert" className="rounded-2xl bg-red-50 px-3.5 py-3 text-red-700">{error}</div>}
              <div ref={end} />
            </div>
            {!turns.length && (
              <div className="flex flex-wrap gap-1.5 px-4 pb-2">
                {prompts.map((p) => <button key={p} type="button" disabled={sending} onClick={() => void ask(p)} className="inline-flex items-center gap-1 rounded-full border border-stone-200 px-3 py-1.5 text-[12.5px] font-semibold text-stone-700 hover:bg-stone-50">{p}<ArrowRight size={11} /></button>)}
              </div>
            )}
            <form onSubmit={(e) => { e.preventDefault(); void ask(input); }} className="flex gap-2 border-t border-stone-200 p-3">
              <input value={input} onChange={(e) => setInput(e.target.value)} disabled={sending} placeholder="Converse com a BISU…" aria-label="Pergunta para a BISU" className="h-11 flex-1 rounded-xl border border-stone-300 px-3 text-[14px]" />
              <button type="submit" disabled={sending || !input.trim()} aria-label="Enviar" className="grid size-11 place-items-center rounded-xl bg-stone-900 text-white disabled:opacity-40"><Send size={16} /></button>
            </form>
            <p className="px-4 pb-3 text-[11.5px] text-stone-400">A BISU só lê os dados do sistema e mostra de onde vem cada número. Decisões continuam com vocês.</p>
          </aside>
        </div>
      )}
    </>
  );
}
