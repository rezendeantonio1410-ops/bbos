"use client";

import { micFor, useVisitFieldDictation } from "@/components/visit-field-dictation";
import { appendVisitSpeech } from "@/lib/visit-field-dictation";
import { splitVisitSpeech } from "@/lib/visit-speech-split";
import { VisitsTabs } from "@/components/visits-tabs";
import { ActionBar, BisuStrip, Chips, FieldButton, FieldCard, FieldHeader, FieldRow, Pill, Strip, VoiceField } from "@/components/field-ui";
import { CustomerBrief } from "@/components/customer-brief";
import { useCallback, useEffect, useMemo, useState } from "react";
import { CheckCircle2, Mic, Search, Send, Square } from "lucide-react";
import { CustomerTaxIdSuggestionWorkflow } from "@/components/customer-tax-id-suggestion-workflow";

type Customer = {
  id: string;
  name: string;
  legalName?: string | null;
  tradeName?: string | null;
  taxId?: string | null;
  taxIdVerificationStatus?:
    | "NOT_VERIFIED"
    | "PENDING_REVIEW"
    | "VERIFIED_ACTIVE"
    | "CONFIRMED_INTERNAL"
    | "VERIFIED_INACTIVE"
    | "REJECTED";
  postalCode?: string | null;
  address?: string | null;
  addressNumber?: string | null;
  addressComplement?: string | null;
  district?: string | null;
  city?: string | null;
  state?: string | null;
  segment?: string | null;
  active: boolean;
};

type CustomerVisit = {
  id: string;
  customerId: string;
  customerName: string;
  customerTradeName?: string | null;
  recordedByName: string;
  visitAt: string;
  contactName?: string | null;
  purpose: string;
  outcome: string;
  facts: string;
  nextAction?: string | null;
  nextActionAt?: string | null;
};

const purposeOptions = [
  ["PROSPECCAO", "Prospecção"],
  ["APRESENTACAO", "Apresentação de produtos"],
  ["NEGOCIACAO", "Negociação"],
  ["POS_VENDA", "Pós-venda"],
  ["COBRANCA", "Cobrança"],
  ["OUTRO", "Outro"],
] as const;

const outcomeOptions = [
  ["ACOMPANHAR", "Acompanhar"],
  ["INTERESSADO", "Cliente interessado"],
  ["COTACAO", "Solicitou cotação"],
  ["PEDIDO", "Pedido encaminhado"],
  ["SEM_INTERESSE", "Sem interesse agora"],
  ["NAO_LOCALIZADO", "Contato não localizado"],
] as const;

const purposeLabel = Object.fromEntries(purposeOptions);
const outcomeLabel = Object.fromEntries(outcomeOptions);

function localDateTimeInput(date = new Date()) {
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60_000);
  return local.toISOString().slice(0, 16);
}

const dateTime = (value: string) =>
  new Intl.DateTimeFormat("pt-BR", {
    dateStyle: "short",
    timeStyle: "short",
  }).format(new Date(value));

export default function AtendimentoPage() {
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [visits, setVisits] = useState<CustomerVisit[]>([]);
  const [customerId, setCustomerId] = useState("");
  const [visitAt, setVisitAt] = useState(localDateTimeInput());
  const [contactName, setContactName] = useState("");
  const [purpose, setPurpose] = useState("PROSPECCAO");
  const [outcome, setOutcome] = useState("ACOMPANHAR");
  const [facts, setFacts] = useState("");
  const [nextAction, setNextAction] = useState("");
  const [nextActionAt, setNextActionAt] = useState("");
  const [search, setSearch] = useState("");
  const [whenChoice, setWhenChoice] = useState<"" | "1" | "3" | "7" | "pick">("");
  const [editTime, setEditTime] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  // "all": um relato só, falado de uma vez, que o BBOS separa nos campos.
  const dictation = useVisitFieldDictation<"contactName" | "facts" | "nextAction" | "all">((field, text) => {
    if (field === "all") {
      const split = splitVisitSpeech(text);
      setFacts((current) => appendVisitSpeech(current, split.facts));
      if (split.contactName) setContactName((current) => current || split.contactName!);
      if (split.nextAction) setNextAction((current) => current || split.nextAction!);
      if (split.when) {
        setNextActionAt((current) => current || `${split.when}T09:00`);
        setWhenChoice((current) => current || "pick");
      }
      return;
    }
    const setter = { contactName: setContactName, facts: setFacts, nextAction: setNextAction }[field];
    setter((current) => appendVisitSpeech(current, text));
  });

  /** "Quando": Amanhã / Em 3 dias / Semana que vem / Escolher data (9h da manhã). */
  const pickWhen = (choice: "1" | "3" | "7" | "pick") => {
    setWhenChoice(choice);
    if (choice === "pick") return;
    const d = new Date();
    d.setDate(d.getDate() + Number(choice));
    if (choice === "7") d.setDate(d.getDate() + ((8 - d.getDay()) % 7)); // segunda da semana que vem
    setNextActionAt(`${localDateTimeInput(d).slice(0, 10)}T09:00`);
  };

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const [customersResponse, visitsResponse] = await Promise.all([
        fetch("/api/customers", { credentials: "include", cache: "no-store" }),
        fetch("/api/customers/visits/recent", {
          credentials: "include",
          cache: "no-store",
        }),
      ]);
      const customerPayload = await customersResponse.json().catch(() => []);
      const visitsPayload = await visitsResponse.json().catch(() => []);
      if (!customersResponse.ok) {
        throw new Error(
          customerPayload?.message ?? "Não foi possível carregar os clientes.",
        );
      }
      if (!visitsResponse.ok) {
        throw new Error(
          visitsPayload?.message ??
            "Não foi possível carregar os atendimentos.",
        );
      }
      setCustomers(
        (customerPayload as Customer[]).filter((customer) => customer.active),
      );
      setVisits(visitsPayload as CustomerVisit[]);
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "Não foi possível carregar os atendimentos.",
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const selected = new URLSearchParams(window.location.search).get("cliente");
    if (selected) setCustomerId(selected);
    void load();
  }, [load]);

  const save = async () => {
    if (dictation.isBusy()) return setError("Pare o ditado e revise o texto antes de salvar.");
    setError("");
    setNotice("");
    if (!customerId) return setError("Escolha o cliente atendido.");
    const parsedVisitAt = new Date(visitAt);
    if (!visitAt || Number.isNaN(parsedVisitAt.getTime())) {
      return setError("Informe a data e a hora do atendimento.");
    }
    if (facts.trim().length < 3) {
      return setError("Registre os principais fatos do atendimento.");
    }
    if (nextActionAt && !nextAction.trim()) {
      return setError("Descreva a próxima ação antes de definir a data.");
    }

    setSaving(true);
    try {
      const response = await fetch(`/api/customers/${customerId}/visits`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          visitAt: parsedVisitAt.toISOString(),
          contactName,
          purpose,
          outcome,
          facts,
          nextAction,
          nextActionAt: nextActionAt
            ? new Date(nextActionAt).toISOString()
            : null,
        }),
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(
          payload?.message ?? "Não foi possível salvar o relato.",
        );
      }
      setContactName("");
      setPurpose("PROSPECCAO");
      setOutcome("ACOMPANHAR");
      setFacts("");
      setNextAction("");
      setNextActionAt("");
      setWhenChoice("");
      setVisitAt(localDateTimeInput());
      setNotice(nextActionAt ? "Visita registrada. O BBOS vai lembrar você da próxima ação no dia combinado." : "Visita registrada no histórico do cliente.");
      await load();
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "Não foi possível salvar o relato.",
      );
    } finally {
      setSaving(false);
    }
  };

  const visibleVisits = useMemo(() => {
    const term = search.trim().toLowerCase();
    if (!term) return visits;
    return visits.filter((visit) =>
      [
        visit.customerTradeName,
        visit.customerName,
        visit.contactName,
        visit.recordedByName,
        visit.facts,
        visit.nextAction,
      ].some((value) =>
        String(value ?? "")
          .toLowerCase()
          .includes(term),
      ),
    );
  }, [search, visits]);

  const selectedCustomer = useMemo(
    () => customers.find((customer) => customer.id === customerId) ?? null,
    [customerId, customers],
  );

  const handleTaxIdConfirmed = useCallback(
    (taxId: string) => {
      setCustomers((current) =>
        current.map((customer) =>
          customer.id === customerId
            ? {
                ...customer,
                taxId,
                taxIdVerificationStatus: "CONFIRMED_INTERNAL",
              }
            : customer,
        ),
      );
      setNotice(
        "CNPJ confirmado com auditoria. O relato da visita continua disponível para registro.",
      );
    },
    [customerId],
  );

  const today = new Date();
  const lastThirtyDays = visits.filter((visit) => new Date(visit.visitAt).getTime() >= today.getTime() - 30 * 86_400_000).length;
  const nextActions = visits.filter((visit) => visit.nextAction && visit.nextActionAt);
  const overdueActions = nextActions.filter((visit) => new Date(visit.nextActionAt!).getTime() < today.getTime()).length;
  const customerVisits = visits.filter((v) => v.customerId === customerId).slice(0, 4);
  const allMic = micFor(dictation, "all", saving || loading);
  const locked = saving || loading;
  const customerLabel = selectedCustomer ? selectedCustomer.tradeName || selectedCustomer.name : "";

  return (
    <div className="mx-auto max-w-[1100px] pb-6">
      <VisitsTabs />
      <div className="space-y-2.5">
        <FieldHeader
          crumb={`Campo › Visitas${customerLabel ? ` › ${customerLabel}` : ""}`}
          title="Registrar visita"
          aside={<Pill tone="blue">{editTime ? "data da visita" : `${dateTime(new Date(visitAt).toISOString())}`}</Pill>}
          kpis={[
            { label: "Relatos 30 dias", value: lastThirtyDays },
            { label: "Próximas ações", value: nextActions.length },
            { label: "Com data vencida", value: overdueActions, tone: overdueActions > 0 ? "warn" : undefined },
          ]}
        />

        {notice && (
          <Strip tone="ok" icon={<CheckCircle2 size={17} className="text-[#256f3a]" />} actions={<FieldButton className="flex-none" onClick={() => setNotice("")}>Fechar</FieldButton>}>
            <b>{notice}</b>
          </Strip>
        )}

        <div className="grid gap-2.5 lg:grid-cols-[1.05fr_.95fr]">
          <div className="space-y-2.5">
            <FieldCard title="Cliente e resultado">
              <div className="space-y-3 p-3.5">
                <div>
                  <label htmlFor="visit-customer" className="mb-1 block text-[12.5px] font-bold text-[#556b82]">Cliente *</label>
                  <select id="visit-customer" value={customerId} disabled={dictation.busy || saving} onChange={(event) => setCustomerId(event.target.value)}
                    className="min-h-12 w-full rounded-[10px] border border-[#d9e1e8] bg-[#f7faff] px-3 text-[15px] text-[#1d2d3e] outline-none focus:border-[#0a6ed1]">
                    <option value="">Selecione o cliente</option>
                    {customers.map((customer) => (
                      <option key={customer.id} value={customer.id}>{customer.tradeName || customer.name}{customer.city ? ` · ${customer.district ? `${customer.district}, ` : ""}${customer.city}/${customer.state ?? ""}` : ""}</option>
                    ))}
                  </select>
                </div>
                <VoiceField id="visit-contact" label="Falei com" value={contactName} onChange={setContactName} placeholder="Nome e cargo — toque no microfone e fale" mic={micFor(dictation, "contactName", locked)} />
                <div>
                  <p className="mb-1 text-[12.5px] font-bold text-[#556b82]">Objetivo</p>
                  <Chips label="Objetivo" value={purpose} onChange={setPurpose} options={purposeOptions.map(([v, l]) => [v, l] as [string, string])} />
                </div>
                <div>
                  <p className="mb-1 text-[12.5px] font-bold text-[#556b82]">Resultado *</p>
                  <Chips label="Resultado" value={outcome} onChange={setOutcome} options={outcomeOptions.map(([v, l]) => [v, l] as [string, string])} />
                </div>
                <div className="flex flex-wrap items-center gap-2 text-[12.5px] text-[#556b82]">
                  <span>Visita em</span>
                  {editTime
                    ? <input type="datetime-local" value={visitAt} onChange={(event) => setVisitAt(event.target.value)} className="min-h-10 rounded-[10px] border border-[#d9e1e8] px-2 text-[14px] text-[#1d2d3e]" />
                    : <b className="text-[#1d2d3e]">{dateTime(new Date(visitAt).toISOString())}</b>}
                  <button type="button" onClick={() => setEditTime((v) => !v)} className="min-h-10 px-1 font-bold text-[#0a6ed1]">{editTime ? "ok" : "mudar"}</button>
                </div>
              </div>
            </FieldCard>

            <FieldCard title="O que aconteceu" aside="a voz preenche tudo">
              {allMic.supported ? (
                <button type="button" disabled={allMic.disabled && !allMic.listening} onClick={allMic.listening ? allMic.onStop : allMic.onStart}
                  className={`m-3.5 flex w-[calc(100%-1.75rem)] items-center gap-3 rounded-xl border-2 border-dashed p-3 text-left disabled:opacity-50 ${allMic.listening ? "border-[#aa0808] bg-[#fdecec]" : "border-[#9cc3ea] bg-[#f3f8fe]"}`}>
                  <span className={`grid size-12 shrink-0 place-items-center rounded-full text-white ${allMic.listening ? "animate-pulse bg-[#aa0808]" : "bg-[#0a6ed1]"}`}>{allMic.listening ? <Square size={18} fill="currentColor" /> : <Mic size={22} />}</span>
                  <span>
                    <b className="block text-[15px] text-[#1d2d3e]">{allMic.listening ? "Ouvindo… toque para parar" : allMic.waiting ? "Transformando em texto…" : "Toque e conte a visita"}</b>
                    <span className="text-[12.5px] text-[#556b82]">Fale tudo de uma vez: com quem falou, o que aconteceu e quando volta. É 3× mais rápido que digitar — o BBOS separa nos campos e você revisa.</span>
                  </span>
                </button>
              ) : (
                <p className="mx-3.5 mt-3 rounded-[10px] bg-[#f3f8fe] p-2.5 text-[12.5px] text-[#556b82]">🎙 Use o microfone do teclado para ditar — é 3× mais rápido que digitar.</p>
              )}
              {allMic.interim && <p aria-live="polite" className="px-3.5 text-[13px] italic text-[#556b82]">{allMic.interim}…</p>}
              {allMic.error && <p role="alert" className="px-3.5 text-[12px] text-[#aa0808]">{allMic.error}</p>}
              <div className="space-y-3 p-3.5 pt-1">
                <VoiceField id="attendance-facts" label="Relato" required multiline value={facts} onChange={setFacts} mic={micFor(dictation, "facts", locked)} />
                <VoiceField id="visit-next" label="Próxima ação" value={nextAction} onChange={setNextAction} placeholder="Ex.: enviar proposta — toque no microfone e fale" mic={micFor(dictation, "nextAction", locked)} />
                <div>
                  <p className="mb-1 text-[12.5px] font-bold text-[#556b82]">Quando · o BBOS lembra você no dia</p>
                  <Chips label="Quando" value={whenChoice} onChange={pickWhen} options={[["1", "Amanhã"], ["3", "Em 3 dias"], ["7", "Semana que vem"], ["pick", "Escolher data"]]} />
                  {whenChoice === "pick" && (
                    <input type="datetime-local" aria-label="Data da próxima ação" value={nextActionAt} onChange={(event) => setNextActionAt(event.target.value)} className="mt-2 min-h-12 w-full rounded-[10px] border border-[#d9e1e8] px-3 text-[15px]" />
                  )}
                  {nextActionAt && <p className="mt-1.5 text-[12.5px] text-[#256f3a]">⏰ Lembrete em {dateTime(new Date(nextActionAt).toISOString())} — no Meu dia e no aviso do tablet, até você registrar ou remarcar.</p>}
                </div>
              </div>
            </FieldCard>

            {selectedCustomer && (
              <FieldCard title="Cadastro fiscal" aside="não impede salvar">
                <div className="p-3.5">
                  <CustomerTaxIdSuggestionWorkflow customer={selectedCustomer} onConfirmed={handleTaxIdConfirmed}
                    onManualEntry={() => window.location.assign(`/clientes?cliente=${encodeURIComponent(selectedCustomer.id)}&editar=1`)} />
                </div>
              </FieldCard>
            )}
          </div>

          <div className="space-y-2.5">
            {customerId
              ? <CustomerBrief customerId={customerId} onUsePlan={(plan) => {
                  setNextAction((current) => current || plan.what);
                  if (!nextActionAt) { setNextActionAt(`${plan.when.slice(0, 10)}T09:00`); setWhenChoice("pick"); }
                }} />
              : <BisuStrip>Escolha o cliente para ver a ficha da BISU: SWOT, o plano 5W2H da próxima ação e as perguntas SPIN para a conversa.</BisuStrip>}

            {customerId && (
              <FieldCard title="Últimas visitas deste cliente" aside="histórico na mesma tela">
                {customerVisits.length ? customerVisits.map((visit) => (
                  <FieldRow key={visit.id} dot="✓" dotTone={visit.outcome === "PEDIDO" ? "ok" : "blue"}
                    title={`${dateTime(visit.visitAt)} · ${outcomeLabel[visit.outcome] ?? visit.outcome}`}
                    sub={<>{visit.facts}{visit.nextAction ? <><br /><b className="text-[#256f3a]">Próxima ação:</b> {visit.nextAction}{visit.nextActionAt ? ` · ${dateTime(visit.nextActionAt)}` : ""}</> : null}</>}
                    right={<span className="text-[11.5px] text-[#556b82]">{visit.recordedByName.split(" ")[0]}</span>} />
                )) : <p className="px-3.5 py-3 text-[13px] text-[#556b82]">Primeira visita registrada para este cliente.</p>}
              </FieldCard>
            )}

            <FieldCard title="Histórico de visitas" aside={`${visibleVisits.length}`}>
              <div className="flex items-center gap-2 border-b border-[#eef1f4] px-3.5 py-2 text-[#556b82]">
                <Search size={16} />
                <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Buscar cliente, contato, vendedor ou assunto…" className="min-h-10 w-full bg-transparent text-[14px] outline-none" />
              </div>
              {loading ? <p className="p-4 text-[13px] text-[#556b82]">Carregando histórico…</p>
                : visibleVisits.length === 0 ? <p className="p-4 text-[13px] text-[#556b82]">Nenhuma visita registrada ainda.</p>
                : <div className="max-h-[520px] overflow-y-auto">
                    {visibleVisits.slice(0, 60).map((visit) => (
                      <FieldRow key={visit.id} dot="•" dotTone="gray" title={visit.customerTradeName || visit.customerName}
                        sub={<>{dateTime(visit.visitAt)} · {purposeLabel[visit.purpose] ?? visit.purpose} · {outcomeLabel[visit.outcome] ?? visit.outcome}{visit.contactName ? ` · ${visit.contactName}` : ""}<br />{visit.facts}</>}
                        onClick={() => { setCustomerId(visit.customerId); window.scrollTo({ top: 0, behavior: "smooth" }); }} />
                    ))}
                  </div>}
            </FieldCard>
          </div>
        </div>

        {error && <p role="alert" className="rounded-xl border border-[#f1b3b3] bg-[#fdecec] p-3 text-sm text-[#aa0808]">{error}</p>}

        <ActionBar>
          <FieldButton href={customerId ? `/pedidos?novo=1&cliente=${encodeURIComponent(customerId)}` : "/pedidos?novo=1"}>Novo pedido</FieldButton>
          <FieldButton kind="primary" disabled={saving || loading || dictation.busy} onClick={() => void save()}><Send size={16} /> {saving ? "Salvando…" : "Registrar visita"}</FieldButton>
        </ActionBar>
      </div>
    </div>
  );
}

