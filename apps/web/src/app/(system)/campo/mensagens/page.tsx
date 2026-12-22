"use client";

import { useEffect, useMemo, useState } from "react";
import { RefreshCw } from "lucide-react";
import { VisitsTabs } from "@/components/visits-tabs";
import { BisuStrip, FieldCard, FieldHeader, FieldRow, Pill, type Tone } from "@/components/field-ui";
import { WhatsButton, onWhatsSent, type WhatsTarget } from "@/components/whatsapp-sheet";
import { getApiBaseUrl } from "@/lib/api-url";
import { WHATS_LABEL, whatsMessage, whatsNumber, type WhatsKind } from "@/lib/whatsapp";
import { fetchSessionIdentity, getApiRoot } from "@/lib/auth-session";

type Need = { kind: "DELIVERY_LATE" | "DELIVERY_SOON" | "DUE_OVERDUE" | "DUE_SOON"; customerId: string; customerName: string; phone: string; orderNumber: string | null; amount: number; date: string; daysLate: number };
type Reminder = { kind: "CUSTOMER" | "PROSPECT"; id: string; name: string; nextAction: string; date: string; status: "OVERDUE" | "TODAY" | "SOON"; daysLate: number };
type Opportunity = { customerId: string; name: string; phone: string | null; kind: string; value: number; reason: string };
type Item = { key: string; target: WhatsTarget; kind: WhatsKind; group: "Cobrança" | "Retorno" | "Entrega" | "Reposição"; title: string; sub: string; tone: Tone; pill: string; rank: number };

const brl = (v: number) => `R$ ${Math.round(v).toLocaleString("pt-BR")}`;
const ddmm = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;

/**
 * Mensagens de hoje: todo cliente que pede um contato, o mais urgente
 * primeiro (pagamento em atraso, retorno combinado, entrega, reposição).
 * Cada linha abre a janela do WhatsApp com as mensagens prontas; o que já
 * foi enviado hoje fica marcado para não mandar duas vezes.
 */
export default function MensagensPage() {
  const api = getApiBaseUrl();
  const [needs, setNeeds] = useState<Need[] | null>(null);
  const [reminders, setReminders] = useState<Reminder[]>([]);
  const [opps, setOpps] = useState<Opportunity[]>([]);
  const [phones, setPhones] = useState<Record<string, string | null>>({});
  const [sent, setSent] = useState<Record<string, string>>({});
  const [seller, setSeller] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    const get = (path: string) => fetch(`${api}${path}`, { credentials: "include", cache: "no-store" }).then((r) => (r.ok ? r.json() : null)).catch(() => null);
    void Promise.all([get("/field/home"), get("/field/today"), get("/seller-portfolio"), get("/field/messages")]).then(([home, today, portfolio, messages]) => {
      if (!home && !today) setError("Não foi possível carregar as mensagens agora.");
      setNeeds((home?.needs ?? []) as Need[]);
      setReminders(((today?.reminders ?? []) as Reminder[]).filter((r) => r.kind === "CUSTOMER" && r.status !== "SOON"));
      setOpps(((portfolio?.path?.opportunities ?? []) as Opportunity[]).filter((o) => o.kind === "RECOMPRA" || o.kind === "ANTECIPAR"));
      setPhones(Object.fromEntries(((portfolio?.customers ?? []) as Array<{ id: string; phone: string | null }>).map((c) => [c.id, c.phone])));
      const map: Record<string, string> = {};
      for (const m of (messages?.sent ?? []) as Array<{ customerId: string; kind: string; at: string }>) map[`${m.customerId}:${m.kind}`] = m.at;
      setSent(map);
    });
    fetchSessionIdentity(getApiRoot(), { retryDelaysMs: [0] }).then((me) => setSeller(me.name.split(" ")[0] ?? "")).catch(() => undefined);
  }, [api]);

  useEffect(() => onWhatsSent((customerId, kind) => setSent((cur) => ({ ...cur, [`${customerId}:${kind}`]: new Date().toISOString() }))), []);

  const items = useMemo<Item[]>(() => {
    const out: Item[] = [];
    const seen = new Set<string>();
    const push = (item: Item) => { if (!seen.has(item.key)) { seen.add(item.key); out.push(item); } };
    for (const n of needs ?? []) {
      const base = { customerId: n.customerId, customerName: n.customerName, phone: n.phone, orderNumber: n.orderNumber, amount: n.amount, date: n.date };
      if (n.kind === "DUE_OVERDUE") push({ key: `${n.customerId}:DUE_OVERDUE`, kind: "DUE_OVERDUE", group: "Cobrança", target: { ...base, kinds: n.daysLate >= 7 ? ["DUE_OVERDUE_2", "DUE_OVERDUE", "FREE"] : ["DUE_OVERDUE", "DUE_OVERDUE_2", "FREE"] }, title: `${n.customerName} · ${brl(n.amount)}`, sub: `Pagamento em atraso · venceu há ${n.daysLate} ${n.daysLate === 1 ? "dia" : "dias"}`, tone: "bad", pill: "atraso", rank: 0 });
      if (n.kind === "DELIVERY_LATE") push({ key: `${n.customerId}:DELIVERY_LATE`, kind: "DELIVERY_LATE", group: "Entrega", target: { ...base, kinds: ["DELIVERY_LATE", "FREE"] }, title: n.customerName, sub: `Pedido ${n.orderNumber ?? ""} pronto · atrasado ${n.daysLate} ${n.daysLate === 1 ? "dia" : "dias"}`, tone: "bad", pill: "entrega", rank: 1 });
      if (n.kind === "DUE_SOON") push({ key: `${n.customerId}:DUE_SOON`, kind: "DUE_SOON", group: "Cobrança", target: { ...base, kinds: ["DUE_SOON", "FREE"] }, title: `${n.customerName} · ${brl(n.amount)}`, sub: `Vence ${ddmm(n.date)}`, tone: "warn", pill: "vence", rank: 3 });
      if (n.kind === "DELIVERY_SOON") push({ key: `${n.customerId}:DELIVERY_SOON`, kind: "DELIVERY_SOON", group: "Entrega", target: { ...base, kinds: ["DELIVERY_SOON", "FREE"] }, title: n.customerName, sub: `Entrega prevista ${ddmm(n.date)}`, tone: "blue", pill: "entrega", rank: 4 });
    }
    const needPhone = new Map((needs ?? []).map((n) => [n.customerId, n.phone]));
    for (const r of reminders) push({ key: `${r.id}:FOLLOW_UP`, kind: "FOLLOW_UP", group: "Retorno", target: { customerId: r.id, customerName: r.name, phone: phones[r.id] ?? needPhone.get(r.id) ?? null, kinds: ["FOLLOW_UP", "VISIT", "FREE"], topic: r.nextAction }, title: r.name, sub: `Retorno combinado · ${r.nextAction}`, tone: r.status === "OVERDUE" ? "bad" : "warn", pill: r.status === "OVERDUE" ? `atrasado ${r.daysLate}d` : "hoje", rank: r.status === "OVERDUE" ? 1 : 2 });
    for (const o of opps.slice(0, 12)) push({ key: `${o.customerId}:RESTOCK`, kind: "RESTOCK", group: "Reposição", target: { customerId: o.customerId, customerName: o.name, phone: o.phone, kinds: ["RESTOCK", "VISIT", "FREE"] }, title: o.name, sub: `Reposição · ${o.reason}`, tone: "blue", pill: "reposição", rank: 5 });
    return out.sort((a, b) => Number(Boolean(sent[a.key])) - Number(Boolean(sent[b.key])) || a.rank - b.rank);
  }, [needs, reminders, opps, phones, sent]);

  if (!needs) return <div className="px-4 py-4 sm:px-6"><VisitsTabs /><p className="flex items-center gap-2 p-6 text-sm text-[#556b82]">{error || <><RefreshCw size={15} className="animate-spin" /> Montando a lista…</>}</p></div>;

  const pendingCount = items.filter((i) => !sent[i.key]).length;
  const sentCount = items.length - pendingCount;
  const noPhone = items.filter((i) => !sent[i.key] && !whatsNumber(i.target.phone)).length;
  const groups = (["Cobrança", "Retorno", "Entrega", "Reposição"] as const).map((g) => ({ g, n: items.filter((i) => i.group === g && !sent[i.key]).length }));
  const first = items.find((i) => !sent[i.key]);

  return (
    <div className="px-4 py-4 sm:px-6">
      <VisitsTabs />
      <div className="mx-auto max-w-[820px] space-y-2.5 pb-6">
        <FieldHeader
          crumb="Campo › Mensagens"
          title="Mensagens de hoje"
          aside={<Pill tone={pendingCount ? "blue" : "ok"}>{pendingCount ? `${pendingCount} para enviar` : "tudo enviado"}</Pill>}
          kpis={groups.map(({ g, n }) => ({ label: g, value: n, tone: g === "Cobrança" && n ? "bad" as const : undefined }))}
        />
        {first && (
          <BisuStrip>
            Comece por <b>{first.title}</b>: {first.sub.charAt(0).toLowerCase() + first.sub.slice(1)}. A mensagem já vem pronta com os dados do pedido.
            {sentCount ? ` Você já enviou ${sentCount} hoje.` : ""}{noPhone ? ` ${noPhone} sem celular cadastrado: ligue ou atualize o cadastro.` : ""}
          </BisuStrip>
        )}
        <FieldCard title="Quem precisa de contato" aside="mais urgente primeiro">
          {items.length === 0 && <p className="px-3.5 py-4 text-[13px] text-[#556b82]">Nenhum cliente pede mensagem agora. 👏</p>}
          {items.map((i) => {
            const done = sent[i.key];
            const preview = whatsMessage(i.kind, { seller, orderNumber: i.target.orderNumber, amount: i.target.amount, date: i.target.date, topic: i.target.topic });
            return (
              <FieldRow key={i.key} dot={done ? "✓" : i.tone === "bad" ? "!" : i.kind === "FOLLOW_UP" ? "⏰" : i.kind === "RESTOCK" ? "↻" : "•"} dotTone={done ? "ok" : i.tone === "bad" ? "bad" : i.tone === "warn" ? "warn" : "blue"}
                title={i.title} sub={done ? `${WHATS_LABEL[i.kind]} · enviada às ${new Date(done).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo" })}` : i.sub}
                right={<Pill tone={done ? "ok" : i.tone}>{done ? "enviada" : i.pill}</Pill>}>
                {!done && (<>
                  <p className="mb-2 line-clamp-3 rounded-[10px] border border-[#d9e1e8] bg-[#f7faff] p-2 text-[12.5px] leading-snug text-[#556b82]">{preview}</p>
                  <WhatsButton target={i.target} label={WHATS_LABEL[i.kind]} />
                </>)}
              </FieldRow>
            );
          })}
        </FieldCard>
      </div>
    </div>
  );
}
