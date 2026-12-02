/**
 * Um relato falado preenche o formulário inteiro: o vendedor conta a visita
 * de uma vez ("falei com a Ana, gostou do Gourmet, volto sexta com a
 * proposta") e o BBOS separa com quem falou, o que aconteceu, a próxima ação
 * e quando. Regras simples em português; o vendedor sempre revisa.
 */

export type SpeechSplit = { contactName: string | null; facts: string; nextAction: string | null; when: string | null };

const WEEKDAYS: Record<string, number> = { domingo: 0, segunda: 1, "terça": 2, terca: 2, quarta: 3, quinta: 4, sexta: 5, "sábado": 6, sabado: 6 };
const NEXT = /\b(volto|voltar|vou (?:enviar|mandar|levar|ligar|passar|voltar|retornar)|retorno|retornar|ficou de|combinamos|combinei|pr[oó]xima a[çc][aã]o|preciso (?:enviar|mandar|levar|ligar))\b/i;

function iso(d: Date) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/** Data falada ("amanhã", "sexta", "semana que vem", "em 3 dias", "dia 15") → AAAA-MM-DD. */
export function spokenDate(text: string, today = new Date()): string | null {
  const t = text.toLowerCase();
  const base = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  const add = (n: number) => iso(new Date(base.getTime() + n * 86_400_000));
  if (/depois de amanh[ãa]/.test(t)) return add(2);
  if (/amanh[ãa]/.test(t)) return add(1);
  if (/semana que vem|pr[oó]xima semana/.test(t)) return add(7 - ((base.getDay() + 6) % 7)); // próxima segunda
  const inDays = t.match(/em (\d{1,2}|dois|tr[eê]s|quatro|cinco) dias/);
  if (inDays) {
    const words: Record<string, number> = { dois: 2, "três": 3, tres: 3, quatro: 4, cinco: 5 };
    return add(Number(inDays[1]) || words[inDays[1]!] || 3);
  }
  const day = t.match(/\bdia (\d{1,2})\b/);
  if (day) {
    const n = Number(day[1]);
    if (n >= 1 && n <= 31) {
      const d = new Date(base.getFullYear(), base.getMonth(), n);
      if (d < base) d.setMonth(d.getMonth() + 1);
      return iso(d);
    }
  }
  for (const [name, wd] of Object.entries(WEEKDAYS)) {
    if (new RegExp(`\\b${name}(-feira)?\\b`).test(t)) {
      const diff = (wd - base.getDay() + 7) % 7 || 7;
      return add(diff);
    }
  }
  return null;
}

/** Separa o relato em campos. Só sugere; campos já preenchidos não são trocados. */
export function splitVisitSpeech(text: string, today = new Date()): SpeechSplit {
  const clean = text.replace(/\s+/g, " ").trim();
  const contact = clean.match(/\b[Ff]alei com (?:o |a |os |as )?([A-ZÁÉÍÓÚÂÊÔÃÕÇ][\wÀ-ú]+(?: [A-ZÁÉÍÓÚÂÊÔÃÕÇ][\wÀ-ú]+)?)/);
  const sentences = clean.split(/(?<=[.!?;])\s+|,\s+(?=(?:e )?(?:volto|vou|retorno|ficou de|combinamos|combinei)\b)/i);
  const nextIdx = sentences.findIndex((s) => NEXT.test(s));
  const nextSentence = nextIdx >= 0 ? sentences.slice(nextIdx).join(" ") : null;
  const facts = (nextIdx >= 0 ? sentences.slice(0, nextIdx) : sentences).join(" ").trim() || clean;
  const nextAction = nextSentence
    ? nextSentence.replace(/^(e |então |ent[aã]o )/i, "").replace(/[.;]$/, "").replace(/^./, (c) => c.toUpperCase()).slice(0, 200)
    : null;
  return { contactName: contact?.[1] ?? null, facts, nextAction, when: nextSentence ? spokenDate(nextSentence, today) : null };
}
