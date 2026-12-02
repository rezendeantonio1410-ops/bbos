"use client";

import type { ReactNode } from "react";
import { Mic, Square } from "lucide-react";

/**
 * Peças do app de campo no padrão SAP do BBOS: cabeçalho com trilha e
 * números, cartões brancos, faixa da BISU, faixa de aviso e a barra de ação
 * fixa embaixo (ao alcance do polegar no tablet).
 */

export const FIELD = { ink: "#1d2d3e", muted: "#556b82", line: "#d9e1e8", blue: "#0a6ed1", ok: "#256f3a", warn: "#e76500", bad: "#aa0808" };

export type Tone = "ok" | "warn" | "bad" | "blue" | "gray" | "lilac";
const PILL: Record<Tone, string> = {
  ok: "bg-[#e7f4ea] text-[#256f3a]",
  warn: "bg-[#fff4e5] text-[#b45309]",
  bad: "bg-[#fdecec] text-[#aa0808]",
  blue: "bg-[#e8f1fb] text-[#0a6ed1]",
  gray: "bg-[#eef1f4] text-[#556b82]",
  lilac: "bg-[#f1edff] text-[#5b3fd1]",
};

export function Pill({ tone = "gray", children }: { tone?: Tone; children: ReactNode }) {
  return <span className={`inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2.5 py-0.5 text-[11.5px] font-bold ${PILL[tone]}`}>{children}</span>;
}

export function FieldHeader({ crumb, title, aside, kpis }: {
  crumb: string;
  title: ReactNode;
  aside?: ReactNode;
  kpis?: Array<{ label: string; value: ReactNode; hint?: ReactNode; tone?: "warn" | "ok" | "bad" }>;
}) {
  return (
    <header className="overflow-hidden rounded-xl border border-[#d9e1e8] bg-white">
      <div className="flex flex-wrap items-center justify-between gap-2 px-4 pb-2.5 pt-3">
        <div className="min-w-0">
          <p className="text-[11.5px] text-[#556b82]">{crumb}</p>
          <h1 className="truncate text-[19px] font-bold leading-tight text-[#1d2d3e]">{title}</h1>
        </div>
        {aside}
      </div>
      {kpis && kpis.length > 0 && (
        <div className="grid border-t border-[#d9e1e8]" style={{ gridTemplateColumns: `repeat(${kpis.length}, minmax(0,1fr))` }}>
          {kpis.map((k) => (
            <div key={k.label} className="min-w-0 border-r border-[#d9e1e8] px-3 py-2 last:border-r-0">
              <p className="truncate text-[10px] font-bold uppercase tracking-[.05em] text-[#556b82]">{k.label}</p>
              <b className={`block truncate text-[17px] leading-tight ${k.tone === "warn" ? "text-[#e76500]" : k.tone === "bad" ? "text-[#aa0808]" : k.tone === "ok" ? "text-[#256f3a]" : "text-[#1d2d3e]"}`}>{k.value}</b>
              {k.hint && <p className="truncate text-[11px] text-[#556b82]">{k.hint}</p>}
            </div>
          ))}
        </div>
      )}
    </header>
  );
}

export function FieldCard({ title, aside, children, className = "" }: { title?: ReactNode; aside?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={`overflow-hidden rounded-xl border border-[#d9e1e8] bg-white ${className}`}>
      {title && (
        <div className="flex items-center justify-between gap-2 border-b border-[#d9e1e8] px-3.5 py-2.5">
          <h2 className="text-[13.5px] font-bold text-[#1d2d3e]">{title}</h2>
          {aside && <span className="text-[11.5px] text-[#556b82]">{aside}</span>}
        </div>
      )}
      {children}
    </section>
  );
}

/** Linha de lista: bolinha numerada/ícone, texto e selo à direita. */
export function FieldRow({ dot, dotTone = "blue", title, sub, right, children, onClick }: {
  dot: ReactNode;
  dotTone?: "blue" | "ok" | "warn" | "bad" | "gray";
  title: ReactNode;
  sub?: ReactNode;
  right?: ReactNode;
  children?: ReactNode;
  onClick?: () => void;
}) {
  const bg = { blue: "bg-[#0a6ed1]", ok: "bg-[#256f3a]", warn: "bg-[#e76500]", bad: "bg-[#aa0808]", gray: "bg-[#8396a8]" }[dotTone];
  const body = (
    <>
      <div className="grid grid-cols-[24px_1fr_auto] items-center gap-2.5">
        <span className={`grid size-6 place-items-center rounded-full text-[11px] font-extrabold text-white ${bg}`}>{dot}</span>
        <div className="min-w-0"><b className="block truncate text-[14px] text-[#1d2d3e]">{title}</b>{sub && <p className="text-[12px] leading-snug text-[#556b82]">{sub}</p>}</div>
        {right}
      </div>
      {children && <div className="mt-2 pl-[34px]">{children}</div>}
    </>
  );
  return onClick
    ? <button type="button" onClick={onClick} className="block w-full border-b border-[#eef1f4] px-3.5 py-2.5 text-left last:border-b-0 active:bg-[#f5f6f7]">{body}</button>
    : <div className="border-b border-[#eef1f4] px-3.5 py-2.5 last:border-b-0">{body}</div>;
}

export function BisuStrip({ title = "BISU", children }: { title?: string; children: ReactNode }) {
  return (
    <div className="rounded-xl border border-[#d8d0fb] bg-[linear-gradient(90deg,#f3f0ff,#eef6ff)] px-3.5 py-2.5 text-[13px] leading-snug text-[#1d2d3e]">
      <b className="text-[#5b3fd1]">✦ {title}:</b> {children}
    </div>
  );
}

const STRIP: Record<"ok" | "warn" | "gray" | "bad", string> = {
  ok: "border-[#b5dcbf] bg-[#e7f4ea]",
  warn: "border-[#f5c48a] bg-[#fff8ef]",
  gray: "border-[#d9e1e8] bg-[#eef1f4]",
  bad: "border-[#f1b3b3] bg-[#fdecec]",
};
export function Strip({ tone, icon, children, actions }: { tone: keyof typeof STRIP; icon: ReactNode; children: ReactNode; actions?: ReactNode }) {
  return (
    <div role={tone === "bad" || tone === "warn" ? "alert" : "status"} className={`rounded-xl border px-3.5 py-2.5 text-[13px] text-[#1d2d3e] ${STRIP[tone]}`}>
      <div className="flex items-start gap-2.5"><span className="mt-px text-base leading-none">{icon}</span><div className="min-w-0 flex-1">{children}</div></div>
      {actions && <div className="mt-2 flex flex-wrap gap-2 pl-7">{actions}</div>}
    </div>
  );
}

/** Barra fixa embaixo, acima do menu do app no tablet. */
export function ActionBar({ children }: { children: ReactNode }) {
  return (
    <div className="sticky bottom-[calc(4.9rem_+_env(safe-area-inset-bottom))] z-30 mt-3 flex gap-2 rounded-xl border border-[#d9e1e8] bg-white/95 p-2 shadow-[0_-6px_24px_rgba(29,45,62,.10)] backdrop-blur lg:bottom-3">
      {children}
    </div>
  );
}

type BtnProps = { children: ReactNode; onClick?: () => void; disabled?: boolean; kind?: "primary" | "ghost" | "whats"; href?: string; className?: string; type?: "button" | "submit" };
export function FieldButton({ children, onClick, disabled, kind = "ghost", href, className = "", type = "button" }: BtnProps) {
  const cls = `inline-flex min-h-[46px] flex-1 items-center justify-center gap-1.5 rounded-[10px] px-3 text-[13.5px] font-extrabold disabled:opacity-50 ${
    kind === "primary" ? "bg-[#0e191d] text-white" : kind === "whats" ? "bg-[#25d366] text-white" : "border border-[#d9e1e8] bg-white text-[#0a6ed1]"
  } ${className}`;
  if (href) return <a href={href} className={cls}>{children}</a>;
  return <button type={type} onClick={onClick} disabled={disabled} className={cls}>{children}</button>;
}

/** Chips de escolha em 1 toque. */
export function Chips<T extends string>({ value, options, onChange, label }: { value: T | ""; options: Array<[T, string]>; onChange: (v: T) => void; label: string }) {
  return (
    <div role="radiogroup" aria-label={label} className="flex flex-wrap gap-1.5">
      {options.map(([v, l]) => (
        <button key={v} type="button" role="radio" aria-checked={value === v} onClick={() => onChange(v)}
          className={`min-h-10 rounded-full border px-3.5 text-[12.5px] font-bold ${value === v ? "border-[#9cc3ea] bg-[#e8f1fb] text-[#0a6ed1]" : "border-[#d9e1e8] bg-white text-[#1d2d3e]"}`}>
          {l}
        </button>
      ))}
    </div>
  );
}

/** Convite à voz, igual em todos os campos de texto. */
export const VOICE_HINT = "🎙 Toque no microfone e fale — é 3× mais rápido que digitar";

/**
 * Campo de texto com o microfone dentro (à direita). A voz vem primeiro, mas
 * tocar no campo abre o teclado normalmente.
 */
export function VoiceField({ id, label, value, onChange, multiline = false, placeholder, mic, required = false }: {
  id: string;
  label: string;
  value: string;
  onChange: (v: string) => void;
  multiline?: boolean;
  placeholder?: string;
  required?: boolean;
  mic?: { supported: boolean; listening: boolean; waiting: boolean; disabled?: boolean; interim?: string; error?: string; onStart: () => void; onStop: () => void };
}) {
  const base = "w-full rounded-[10px] border border-[#d9e1e8] bg-[#f7faff] py-2.5 pl-3 pr-14 text-[15px] text-[#1d2d3e] outline-none placeholder:text-[#8396a8] focus:border-[#0a6ed1] focus:bg-white focus:ring-2 focus:ring-[#d6e7f8]";
  const hint = placeholder ?? (mic?.supported ? VOICE_HINT : "Escreva aqui ou use o microfone do teclado");
  return (
    <div>
      <label htmlFor={id} className="mb-1 block text-[12.5px] font-bold text-[#556b82]">{label}{required ? " *" : ""}</label>
      <div className="relative">
        {multiline
          ? <textarea id={id} rows={4} value={value} onChange={(e) => onChange(e.target.value)} placeholder={hint} className={`${base} min-h-[110px]`} />
          : <input id={id} value={value} onChange={(e) => onChange(e.target.value)} placeholder={hint} className={`${base} min-h-12`} />}
        {mic?.supported && (
          <button
            type="button"
            disabled={mic.disabled && !mic.listening}
            onClick={mic.listening ? mic.onStop : mic.onStart}
            aria-pressed={mic.listening}
            aria-label={`${mic.listening ? "Parar gravação" : "Falar"}: ${label}`}
            className={`absolute right-1.5 ${multiline ? "top-1.5" : "top-1/2 -translate-y-1/2"} grid size-11 place-items-center rounded-full text-white shadow-sm disabled:opacity-40 ${mic.listening ? "animate-pulse bg-[#aa0808]" : "bg-[#0a6ed1]"}`}
          >
            {mic.listening ? <Square size={16} fill="currentColor" /> : <Mic size={20} />}
          </button>
        )}
      </div>
      {mic?.listening && <p role="status" className="mt-1 text-[12px] font-semibold text-[#aa0808]">Ouvindo… fale e toque no quadrado para parar.</p>}
      {mic?.waiting && <p role="status" className="mt-1 text-[12px] text-[#556b82]">Transformando em texto…</p>}
      {mic?.interim && <p aria-live="polite" className="mt-1 text-[13px] italic text-[#556b82]">{mic.interim}…</p>}
      {mic?.error && <p role="alert" className="mt-1 text-[12px] text-[#aa0808]">{mic.error}</p>}
    </div>
  );
}
