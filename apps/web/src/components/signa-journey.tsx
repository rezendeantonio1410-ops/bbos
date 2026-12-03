"use client";

import type { LucideIcon } from "lucide-react";
import { BadgeCheck, CircleCheckBig, FileText, Flame, Inbox, Package, ReceiptText, Truck } from "lucide-react";

/**
 * Jornada do pedido da Signa: uma "estrada" com as 8 paradas, do pedido
 * feito até a entrega. Na Central ela mostra quantos pedidos estão em cada
 * parada (toque filtra a lista); dentro do pedido mostra onde ele está.
 */
export const JOURNEY_STOPS: Array<{ step: number; label: string; hint: string; icon: LucideIcon }> = [
  { step: 1, label: "Recebido", hint: "aguardando o aceite da Bispo", icon: Inbox },
  { step: 2, label: "Aceito", hint: "pedido aceito e programado", icon: BadgeCheck },
  { step: 3, label: "Torra", hint: "café em produção", icon: Flame },
  { step: 4, label: "Embalado", hint: "embalado e conferido", icon: Package },
  { step: 5, label: "Pronto p/ NF", hint: "aguardando a nota fiscal", icon: FileText },
  { step: 6, label: "Faturado", hint: "NF-e emitida", icon: ReceiptText },
  { step: 7, label: "Enviado", hint: "a caminho ou retirado", icon: Truck },
  { step: 8, label: "Entregue", hint: "pedido concluído", icon: CircleCheckBig },
];

export type JourneyStop = { step: number; count: number; value: string; oldestDays: number | null };

const FLOW = `@keyframes signaFlow{to{background-position:28px 0}}@keyframes signaFlowY{to{background-position:0 28px}}@keyframes signaPing{75%,100%{transform:scale(1.6);opacity:0}}`;

/** Central: quantos pedidos em cada parada. `onPick` recebe o número da parada. */
export function SignaJourneyBoard({ stops, onPick, bottleneck }: { stops: JourneyStop[]; onPick: (step: number) => void; bottleneck: number | null }) {
  const by = new Map(stops.map((s) => [s.step, s]));
  const active = stops.filter((s) => s.count > 0).map((s) => s.step);
  const first = Math.min(...active, 9);
  const last = Math.max(...active, 0);
  return (
    <div>
      <style>{FLOW}</style>
      {/* Tablet e computador: estrada na horizontal */}
      <ol className="relative hidden grid-cols-8 sm:grid" aria-label="Pedidos em cada etapa da jornada">
        <span aria-hidden className="absolute left-[6.25%] right-[6.25%] top-[27px] h-[10px] rounded-full bg-[#ecece7]" />
        {active.length > 0 && (
          <span aria-hidden className="absolute top-[27px] h-[10px] rounded-full motion-safe:animate-[signaFlow_1.2s_linear_infinite]"
            style={{ left: `${((first - 1) / 8) * 100 + 6.25}%`, right: `${((8 - last) / 8) * 100 + 6.25}%`, backgroundImage: "repeating-linear-gradient(90deg,#25734c 0 16px,#5fa57f 16px 28px)" }} />
        )}
        {JOURNEY_STOPS.map((stop) => {
          const s = by.get(stop.step);
          const on = (s?.count ?? 0) > 0;
          const warn = bottleneck === stop.step;
          const Icon = stop.icon;
          return (
            <li key={stop.step} className="relative">
              <button type="button" onClick={() => onPick(stop.step)} aria-label={`${stop.label}: ${s?.count ?? 0} pedido(s)`}
                className="group flex w-full flex-col items-center rounded-xl px-1 pb-2 text-center hover:bg-[#f6f6f2] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#25734c]">
                <span className="relative">
                  {warn && <span aria-hidden className="absolute inset-0 rounded-full bg-[#c8792f]/40 motion-safe:animate-[signaPing_1.6s_ease-out_infinite]" />}
                  <span className={`relative grid size-16 place-items-center rounded-full border-[3px] transition group-hover:scale-105 ${on ? (warn ? "border-[#c8792f] bg-white text-[#a15c1d]" : "border-[#25734c] bg-[#25734c] text-white") : "border-[#e2e2dd] bg-white text-[#a3a39d]"}`}>
                    <Icon size={26} strokeWidth={1.8} aria-hidden />
                  </span>
                  {on && <b className={`absolute -right-1.5 -top-1 grid min-w-6 place-items-center rounded-full px-1.5 text-[12px] leading-6 text-white ring-2 ring-white ${warn ? "bg-[#c8792f]" : "bg-[#0A0A0A]"}`}>{s!.count}</b>}
                </span>
                <b className={`mt-2 text-[13px] leading-tight ${on ? "text-[#0A0A0A]" : "text-[#8a8a84]"}`}>{stop.label}</b>
                <span className="text-[12px] tabular-nums text-[#55554f]">{on ? s!.value : "—"}</span>
                {on && s!.oldestDays !== null && <span className={`mt-0.5 text-[11px] ${warn ? "font-bold text-[#a15c1d]" : "text-[#8a8a84]"}`}>{s!.oldestDays === 0 ? "hoje" : `há ${s!.oldestDays} d`}</span>}
              </button>
            </li>
          );
        })}
      </ol>
      {/* Celular: estrada na vertical */}
      <ol className="relative sm:hidden" aria-label="Pedidos em cada etapa da jornada">
        <span aria-hidden className="absolute bottom-6 left-[27px] top-6 w-[6px] rounded-full bg-[#ecece7]" />
        {JOURNEY_STOPS.map((stop) => {
          const s = by.get(stop.step);
          const on = (s?.count ?? 0) > 0;
          const warn = bottleneck === stop.step;
          const Icon = stop.icon;
          return (
            <li key={stop.step}>
              <button type="button" onClick={() => onPick(stop.step)} className="relative grid w-full grid-cols-[60px_1fr_auto] items-center gap-2 py-1.5 text-left">
                <span className={`relative mx-auto grid size-12 place-items-center rounded-full border-[3px] ${on ? (warn ? "border-[#c8792f] bg-white text-[#a15c1d]" : "border-[#25734c] bg-[#25734c] text-white") : "border-[#e2e2dd] bg-white text-[#a3a39d]"}`}>
                  <Icon size={20} strokeWidth={1.8} aria-hidden />
                </span>
                <span className="min-w-0"><b className={`block text-[14px] ${on ? "text-[#0A0A0A]" : "text-[#8a8a84]"}`}>{stop.label}</b><span className="text-[12px] text-[#6b6b66]">{on ? `${s!.value}${s!.oldestDays ? ` · há ${s!.oldestDays} d` : ""}` : stop.hint}</span></span>
                <b className={`min-w-8 rounded-full px-2 text-center text-[13px] leading-7 ${on ? (warn ? "bg-[#c8792f] text-white" : "bg-[#0A0A0A] text-white") : "bg-[#f1f1ee] text-[#a3a39d]"}`}>{s?.count ?? 0}</b>
              </button>
            </li>
          );
        })}
      </ol>
    </div>
  );
}

/** Dentro do pedido: onde ele está na jornada (feito, agora, falta). */
export function SignaOrderJourney({ step, dates = {} }: { step: number; dates?: Partial<Record<number, string>> }) {
  const current = JOURNEY_STOPS.find((s) => s.step === step) ?? JOURNEY_STOPS[0]!;
  return (
    <div className="rounded-xl border border-[#e6e6e1] bg-[linear-gradient(180deg,#fbfbf8,#fff)] px-3 pb-3 pt-3.5">
      <style>{FLOW}</style>
      <p className="mb-2.5 text-[12.5px] text-[#55554f]">Etapa <b className="text-[#0A0A0A]">{step} de 8</b> · {current.label} — {current.hint}</p>
      <ol className="relative grid grid-cols-8" aria-label={`Etapa ${step} de 8: ${current.label}`}>
        <span aria-hidden className="absolute left-[6.25%] right-[6.25%] top-[15px] h-[6px] rounded-full bg-[#ecece7]" />
        <span aria-hidden className="absolute left-[6.25%] top-[15px] h-[6px] rounded-full motion-safe:animate-[signaFlow_1.2s_linear_infinite]"
          style={{ width: `${((step - 1) / 8) * 100}%`, backgroundImage: "repeating-linear-gradient(90deg,#25734c 0 16px,#5fa57f 16px 28px)" }} />
        {JOURNEY_STOPS.map((stop) => {
          const done = stop.step < step;
          const now = stop.step === step;
          const Icon = stop.icon;
          return (
            <li key={stop.step} className="relative flex flex-col items-center text-center" aria-current={now ? "step" : undefined}>
              <span className="relative">
                {now && <span aria-hidden className="absolute inset-0 rounded-full bg-[#25734c]/35 motion-safe:animate-[signaPing_1.6s_ease-out_infinite]" />}
                <span className={`relative grid size-9 place-items-center rounded-full border-2 ${done ? "border-[#25734c] bg-[#25734c] text-white" : now ? "border-[#25734c] bg-white text-[#25734c]" : "border-[#e2e2dd] bg-white text-[#b5b5af]"}`}>
                  <Icon size={16} strokeWidth={2} aria-hidden />
                </span>
              </span>
              <span className={`mt-1 text-[10px] leading-tight ${now ? "font-bold text-[#0A0A0A]" : done ? "text-[#3d3d39]" : "text-[#a3a39d]"}`}>{stop.label}</span>
              {dates[stop.step] && <span className="text-[9.5px] tabular-nums text-[#8a8a84]">{dates[stop.step]}</span>}
            </li>
          );
        })}
      </ol>
    </div>
  );
}
