"use client";

import { useEffect, useState } from "react";
import { getApiBaseUrl } from "@/lib/api-url";
import { BisuStrip, FieldButton, FieldCard, Pill, type Tone } from "@/components/field-ui";

export type Brief = {
  stage: string;
  daysSince: number | null;
  rhythm: number | null;
  ticket: number | null;
  topProduct: string | null;
  swot: { strengths: string[]; weaknesses: string[]; opportunities: string[]; threats: string[] };
  plan: { what: string; why: string; who: string; when: string; where: string; how: string; howMuch: string };
  spin: { situation: string; problem: string; implication: string; need: string };
};

const STAGE_TONE: Record<string, Tone> = { "Cliente ativo": "ok", Negociando: "blue", "Primeiro contato": "blue", Novo: "gray", "Em risco": "warn", Inativo: "bad", "Cobrança": "bad" };
const KANBAN = ["Novo", "Primeiro contato", "Negociando", "Cliente ativo", "Em risco", "Inativo"];
const ddmm = (iso: string) => new Date(iso).toLocaleDateString("pt-BR", { weekday: "short", day: "2-digit", month: "2-digit", timeZone: "America/Sao_Paulo" });

/**
 * Ficha da BISU para a visita: SWOT do cliente, etapa no Kanban, plano 5W2H
 * da próxima ação e as perguntas SPIN. Tudo por regras sobre pedidos,
 * pagamentos e relatos — a tela mostra só a conclusão curta.
 */
export function CustomerBrief({ customerId, onUsePlan }: { customerId: string; onUsePlan?: (plan: Brief["plan"]) => void }) {
  const [brief, setBrief] = useState<Brief | null>(null);
  const [error, setError] = useState("");
  const [open, setOpen] = useState<"swot" | "plan" | "spin">("swot");

  useEffect(() => {
    setBrief(null);
    setError("");
    fetch(`${getApiBaseUrl()}/field/customer/${encodeURIComponent(customerId)}/brief`, { credentials: "include", cache: "no-store" })
      .then(async (r) => (r.ok ? setBrief((await r.json()) as Brief) : setError("A ficha da BISU não está disponível para este cliente.")))
      .catch(() => setError("Sem conexão para montar a ficha da BISU."));
  }, [customerId]);

  if (error) return <BisuStrip>{error}</BisuStrip>;
  if (!brief) return <BisuStrip>Montando a ficha do cliente…</BisuStrip>;

  const cell = (label: string, items: string[], tone: string) => (
    <div className={`rounded-[10px] border border-[#d9e1e8] border-t-[3px] p-2.5 ${tone}`}>
      <p className="text-[10.5px] font-bold uppercase tracking-[.05em] text-[#556b82]">{label}</p>
      {items.length ? <ul className="mt-1 space-y-1 text-[12.5px] leading-snug text-[#1d2d3e]">{items.map((i) => <li key={i}>{i}</li>)}</ul> : <p className="mt-1 text-[12.5px] text-[#8396a8]">—</p>}
    </div>
  );

  return (
    <FieldCard title="Ficha da BISU" aside={<Pill tone={STAGE_TONE[brief.stage] ?? "gray"}>{brief.stage}</Pill>}>
      <div className="flex gap-1 overflow-x-auto border-b border-[#eef1f4] px-3.5 py-2" aria-label="Etapa do cliente (Kanban)">
        {KANBAN.map((k) => <span key={k} className={`whitespace-nowrap rounded-md px-2 py-1 text-[11px] font-bold ${k === brief.stage ? "bg-[#0a6ed1] text-white" : "bg-[#f5f6f7] text-[#8396a8]"}`}>{k}</span>)}
      </div>
      <div role="tablist" className="grid grid-cols-3 border-b border-[#d9e1e8]">
        {([["swot", "SWOT"], ["plan", "Plano 5W2H"], ["spin", "Conversa SPIN"]] as const).map(([k, l]) => (
          <button key={k} role="tab" type="button" aria-selected={open === k} onClick={() => setOpen(k)}
            className={`min-h-11 text-[13px] font-bold ${open === k ? "text-[#0a6ed1] shadow-[inset_0_-3px_0_#0a6ed1]" : "text-[#556b82]"}`}>{l}</button>
        ))}
      </div>
      {open === "swot" && (
        <div className="grid grid-cols-2 gap-2 p-3.5">
          {cell("Forças", brief.swot.strengths, "border-t-[#256f3a]")}
          {cell("Fraquezas", brief.swot.weaknesses, "border-t-[#e76500]")}
          {cell("Oportunidades", brief.swot.opportunities, "border-t-[#0a6ed1]")}
          {cell("Ameaças", brief.swot.threats, "border-t-[#aa0808]")}
          <p className="col-span-2 text-[11.5px] text-[#556b82]">
            {brief.rhythm ? `Compra a cada ~${brief.rhythm} dias` : "Ainda sem ritmo de compra"}{brief.daysSince !== null ? ` · último pedido há ${brief.daysSince} dias` : ""}{brief.ticket ? ` · pedido médio R$ ${brief.ticket.toLocaleString("pt-BR")}` : ""}
          </p>
        </div>
      )}
      {open === "plan" && (
        <div className="p-3.5">
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {([["O quê", brief.plan.what], ["Por quê", brief.plan.why], ["Quem", brief.plan.who], ["Quando", ddmm(brief.plan.when)], ["Onde", brief.plan.where], ["Como", brief.plan.how], ["Quanto", brief.plan.howMuch]] as const).map(([l, v]) => (
              <div key={l} className="rounded-[10px] border border-[#d9e1e8] p-2">
                <p className="text-[10.5px] font-bold uppercase tracking-[.05em] text-[#556b82]">{l}</p>
                <p className="text-[12.5px] leading-snug text-[#1d2d3e]">{v}</p>
              </div>
            ))}
          </div>
          {onUsePlan && <FieldButton className="mt-2.5 w-full" onClick={() => onUsePlan(brief.plan)}>Usar como próxima ação</FieldButton>}
        </div>
      )}
      {open === "spin" && (
        <ol className="space-y-2 p-3.5 text-[13px] text-[#1d2d3e]">
          {([["S", "Situação", brief.spin.situation], ["P", "Problema", brief.spin.problem], ["I", "Implicação", brief.spin.implication], ["N", "Necessidade", brief.spin.need]] as const).map(([k, l, v]) => (
            <li key={k} className="flex gap-2.5">
              <span className="grid size-7 shrink-0 place-items-center rounded-full bg-[#f1edff] text-[12px] font-extrabold text-[#5b3fd1]">{k}</span>
              <span><b className="text-[#556b82]">{l}:</b> {v}</span>
            </li>
          ))}
        </ol>
      )}
    </FieldCard>
  );
}
