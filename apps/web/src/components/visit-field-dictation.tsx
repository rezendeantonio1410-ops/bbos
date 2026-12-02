"use client";

import { useRef, useState } from "react";
import { Mic, MicOff } from "lucide-react";
import { useSpeechDictation } from "@/lib/use-speech-dictation";
import { VisitSpeechTarget } from "@/lib/visit-field-dictation";

/** One recognizer per visit form. Changing focus cannot redirect a recording. */
export function useVisitFieldDictation<Field extends string>(append: (field: Field, text: string) => void) {
  const destination = useRef(new VisitSpeechTarget<Field>());
  const [activeField, setActiveField] = useState<Field | null>(null);
  const dictation = useSpeechDictation((text) => destination.current.receive(text, append));
  return {
    ...dictation,
    activeField,
    startField(field: Field) {
      if (!destination.current.begin(field, dictation.isBusy())) return;
      setActiveField(field);
      dictation.start();
    },
  };
}

type Dictation<Field extends string> = ReturnType<typeof useVisitFieldDictation<Field>>;

export function VisitDictationButton<Field extends string>({ dictation, field, label, disabled = false }: {
  dictation: Dictation<Field>;
  field: Field;
  label: string;
  disabled?: boolean;
}) {
  const active = dictation.activeField === field;
  if (!dictation.supported) return <p className="mt-1 text-xs font-normal text-stone-500">Use o microfone do teclado para preencher por voz.</p>;
  const listening = active && dictation.listening;
  const waiting = active && dictation.pending && !dictation.listening;
  return <div className="mt-2">
    <button
      type="button"
      disabled={disabled || (dictation.busy && !listening)}
      aria-pressed={listening}
      aria-label={`${listening ? "Parar gravação" : "Gravar relato"}: ${label}`}
      onClick={listening ? dictation.stop : () => dictation.startField(field)}
      className={`inline-flex min-h-11 items-center gap-2 rounded-xl px-3 text-sm font-semibold disabled:opacity-50 ${listening ? "animate-pulse bg-[#aa0808] text-white" : "bg-[#0a6ed1] text-white"}`}
    >
      {listening ? <MicOff size={17} aria-hidden /> : <Mic size={17} aria-hidden />}
      {waiting ? "Transformando em texto…" : listening ? "Parar gravação" : "Falar · 3× mais rápido"}
    </button>
    {listening && <p role="status" className="mt-1 text-xs font-normal text-rose-700">Ouvindo para {label}. Pare e revise antes de salvar.</p>}
    {active && dictation.interim && <p aria-live="polite" className="mt-1 text-sm font-normal italic text-stone-500">{dictation.interim}…</p>}
    {active && dictation.error && <p role="alert" className="mt-1 text-sm font-normal text-rose-700">{dictation.error}</p>}
  </div>;
}

/** Liga o microfone de um campo (VoiceField) ao ditado do formulário. */
export function micFor<Field extends string>(dictation: Dictation<Field>, field: Field, disabled = false) {
  const active = dictation.activeField === field;
  return {
    supported: dictation.supported,
    listening: active && dictation.listening,
    waiting: active && dictation.pending && !dictation.listening,
    disabled: disabled || dictation.busy,
    interim: active ? dictation.interim : "",
    error: active ? dictation.error : "",
    onStart: () => dictation.startField(field),
    onStop: dictation.stop,
  };
}
