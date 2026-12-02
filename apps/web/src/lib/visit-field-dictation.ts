/** Append speech without replacing what the seller already entered. */
export function appendVisitSpeech(current: string, spoken: string) {
  const text = spoken.trim();
  if (!text) return current;
  return `${current}${current && !/\s$/.test(current) ? " " : ""}${text}`;
}

/** A speech session keeps its destination until it ends, even if focus changes. */
export class VisitSpeechTarget<Field extends string> {
  private field: Field | null = null;
  begin(field: Field, busy: boolean) {
    if (busy) return false;
    this.field = field;
    return true;
  }
  receive(text: string, append: (field: Field, text: string) => void) {
    if (this.field !== null && text.trim()) append(this.field, text.trim());
  }
}
