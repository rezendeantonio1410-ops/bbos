"use client";

import { useEffect, useMemo, useState } from "react";
import { MessageCircle } from "lucide-react";
import { openWhats } from "@/lib/whatsapp";
import { WHATS_TOPICS, bispoWhatsNumber, suggestTopic, whatsLink, whatsMessage, type WhatsOrder, type WhatsTopic } from "@/lib/signa-whats";

/**
 * Falar com a Bispo pelo WhatsApp sobre um pedido: o assunto vem sugerido
 * pela situação, a mensagem já leva o número do pedido e pode ser editada.
 */
export function SignaWhatsCard({ order, stageLabel, partnerName }: { order: WhatsOrder; stageLabel: string; partnerName: string }) {
  const number = bispoWhatsNumber();
  const suggested = useMemo(() => suggestTopic(order), [order]);
  const [topic, setTopic] = useState<WhatsTopic>(suggested);
  const [text, setText] = useState(() => whatsMessage(suggested, order, stageLabel, partnerName));
  useEffect(() => { setTopic(suggested); setText(whatsMessage(suggested, order, stageLabel, partnerName)); }, [suggested, order, stageLabel, partnerName]);
  if (!number) return null;
  const pick = (t: WhatsTopic) => { setTopic(t); setText(whatsMessage(t, order, stageLabel, partnerName)); };
  return (
    <section aria-label="Falar com a Bispo pelo WhatsApp" className="rounded-xl border border-[#cfe9d8] bg-[#f3fbf6] p-3">
      <p className="flex items-center gap-2 text-sm font-semibold text-[#14532d]"><MessageCircle size={17} aria-hidden />Falar com a Bispo sobre este pedido</p>
      <div role="radiogroup" aria-label="Assunto" className="mt-2 flex flex-wrap gap-1.5">
        {WHATS_TOPICS.map(([t, label]) => (
          <button key={t} type="button" role="radio" aria-checked={topic === t} onClick={() => pick(t)}
            className={`min-h-9 rounded-full border px-3 text-[12px] font-semibold ${topic === t ? "border-[#25d366] bg-white text-[#14532d] shadow-sm" : "border-transparent bg-white/60 text-[#3d3d39]"}`}>
            {label}{t === suggested && t !== "OTHER" ? " · sugerido" : ""}
          </button>
        ))}
      </div>
      <label className="mt-2 block">
        <span className="sr-only">Mensagem</span>
        <textarea value={text} onChange={(e) => setText(e.target.value)} rows={3} className="w-full rounded-lg border border-[#d7e9dd] bg-white px-3 py-2 text-[13px] leading-snug text-[#0A0A0A] outline-none focus:border-[#25d366]" />
      </label>
      <button type="button" onClick={() => openWhats(whatsLink(number, text.trim()))} disabled={!text.trim()}
        className="mt-1.5 inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-lg bg-[#25d366] px-4 text-sm font-bold text-white hover:bg-[#1fb859] disabled:opacity-50">
        <MessageCircle size={17} aria-hidden />Abrir no WhatsApp
      </button>
    </section>
  );
}
