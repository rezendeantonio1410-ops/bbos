/**
 * Reações e chat curto da aula (celular → telão). Fica só em memória: é o
 * "ao vivo" da aula, não um registro. Limites para 100+ celulares ao mesmo tempo:
 * 1 reação por segundo por pessoa, 1 mensagem a cada 8 s, 140 caracteres.
 */
export const REACTIONS = ["☕", "😍", "🤯", "👃", "🍫", "👏", "🎉"] as const;
export type Reaction = (typeof REACTIONS)[number];
export type FeedMessage = { id: number; name: string; text: string; question: boolean; at: number; hidden: boolean };

const REACTION_GAP_MS = 1000;
const MESSAGE_GAP_MS = 8000;
const REACTION_WINDOW_MS = 6000;
const MAX_MESSAGES = 60;

/** Palavrões comuns (comparados sem acento, palavra inteira). Viram "•••". */
const BLOCKED = new Set([
  "porra", "caralho", "merda", "puta", "puto", "putaria", "bosta", "foda", "fodase", "foder", "fdp", "pqp", "vsf", "tnc",
  "cu", "cuzao", "buceta", "piroca", "pica", "rola", "viado", "veado", "vagabunda", "vagabundo", "arrombado", "arrombada",
  "otario", "otaria", "babaca", "corno", "corna", "desgraca", "desgracado", "desgracada", "imbecil", "idiota", "retardado", "lixo",
]);
const plain = (word: string) =>
  word.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase()
    .replace(/0/g, "o").replace(/1/g, "i").replace(/3/g, "e").replace(/4/g, "a").replace(/5/g, "s").replace(/@/g, "a").replace(/\$/g, "s")
    .replace(/(.)\1+/g, "$1");

const BLOCKED_PLAIN = new Set([...BLOCKED].map(plain));

/** Troca palavrões por "•••" e limpa caracteres de controle e espaços repetidos. */
export function cleanMessage(input: unknown): string {
  if (typeof input !== "string") return "";
  const text = [...input].map((ch) => { const c = ch.charCodeAt(0); return c < 32 || c === 127 ? " " : ch; }).join("").replace(/\s+/g, " ").trim().slice(0, 140);
  return text.replace(/[\p{L}\p{N}@$]+/gu, (word) => (BLOCKED_PLAIN.has(plain(word)) ? "•••" : word));
}

type SessionFeed = {
  reactions: Array<{ id: number; emoji: Reaction; at: number }>;
  counts: Record<string, number>;
  messages: FeedMessage[];
  paused: boolean;
  lastReaction: Map<string, number>;
  lastMessage: Map<string, number>;
};

export class ClassFeed {
  private readonly sessions = new Map<string, SessionFeed>();
  private seq = 0;

  private of(sessionId: string): SessionFeed {
    let feed = this.sessions.get(sessionId);
    if (!feed) {
      feed = { reactions: [], counts: {}, messages: [], paused: false, lastReaction: new Map(), lastMessage: new Map() };
      this.sessions.set(sessionId, feed);
    }
    return feed;
  }

  react(sessionId: string, participantId: string, emoji: unknown, now = Date.now()): { ok: boolean } {
    if (!REACTIONS.includes(emoji as Reaction)) throw new Error("Reação inválida.");
    const feed = this.of(sessionId);
    const before = feed.lastReaction.get(participantId);
    if (before !== undefined && now - before < REACTION_GAP_MS) return { ok: false };
    feed.lastReaction.set(participantId, now);
    feed.reactions.push({ id: ++this.seq, emoji: emoji as Reaction, at: now });
    feed.reactions = feed.reactions.filter((r) => now - r.at < REACTION_WINDOW_MS).slice(-300);
    feed.counts[emoji as string] = (feed.counts[emoji as string] ?? 0) + 1;
    return { ok: true };
  }

  chat(sessionId: string, participantId: string, name: string, text: unknown, question: unknown, now = Date.now()): FeedMessage {
    const feed = this.of(sessionId);
    if (feed.paused) throw new Error("O chat está pausado pelo instrutor.");
    const clean = cleanMessage(text);
    if (!clean || /^[•\s]+$/.test(clean)) throw new Error("Escreva uma mensagem.");
    const previous = feed.lastMessage.get(participantId);
    const wait = previous === undefined ? 0 : MESSAGE_GAP_MS - (now - previous);
    if (wait > 0) throw new Error(`Aguarde ${Math.ceil(wait / 1000)} s para mandar outra mensagem.`);
    feed.lastMessage.set(participantId, now);
    const message: FeedMessage = { id: ++this.seq, name: name.trim().split(/\s+/)[0]!.slice(0, 20) || "Alguém", text: clean, question: question === true, at: now, hidden: false };
    feed.messages = [...feed.messages, message].slice(-MAX_MESSAGES);
    return message;
  }

  /** O instrutor esconde uma mensagem ou pausa o chat. */
  moderate(sessionId: string, input: { hide?: unknown; paused?: unknown }) {
    const feed = this.of(sessionId);
    if (typeof input.paused === "boolean") feed.paused = input.paused;
    if (typeof input.hide === "number") feed.messages = feed.messages.map((m) => (m.id === input.hide ? { ...m, hidden: true } : m));
    return { paused: feed.paused };
  }

  paused(sessionId: string) {
    return this.sessions.get(sessionId)?.paused ?? false;
  }

  /** Telão: reações dos últimos segundos (cada uma com id para animar uma vez só), contagem e mensagens. */
  snapshot(sessionId: string, now = Date.now()) {
    const feed = this.of(sessionId);
    return {
      reactions: feed.reactions.filter((r) => now - r.at < REACTION_WINDOW_MS).map(({ id, emoji }) => ({ id, emoji })),
      counts: Object.entries(feed.counts).sort((a, b) => b[1] - a[1]).map(([emoji, count]) => ({ emoji, count })),
      messages: feed.messages.filter((m) => !m.hidden).slice(-20),
      paused: feed.paused,
    };
  }
}
