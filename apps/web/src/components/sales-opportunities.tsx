"use client";

import * as React from "react";
import Link from "next/link";
import { ChevronDown, MessageCircle, RefreshCw } from "lucide-react";
import { getApiBaseUrl } from "@/lib/api-url";
import { downloadCsv } from "@/components/analytics-ui";

type Item = { customerId: string; name: string; city: string | null; phone: string | null; ownerKey: string; detail: string; suggestion: string; value: number; href?: string };
type Quadrant = "estrela" | "vaca" | "interrogacao" | "abacaxi";
type ProductInsight = { name: string; quadrant?: Quadrant; share: number; growth: number | null; repeat: number; buyers: number; margin: number | null; note: string };
type Opportunity = {
  kind: "overdue" | "second" | "cross" | "shrinking" | "pareto" | "territory" | "bcg" | "hick" | "margin";
  title: string;
  why: string;
  method: { name: string; idea: string };
  chance: "alta" | "média" | "proteger";
  value: number;
  valueLabel: string;
  action: string;
  approach: string[];
  items: Item[];
  products?: ProductInsight[];
};
type Payload = {
  generatedAt: string;
  scope: "seller" | "company";
  owner: string | null;
  owners: Array<{ key: string; name: string }>;
  ownerNames: Record<string, string>;
  opportunities: Opportunity[];
  totals: { value: number; protect: number; marginGain?: number; customersToCall: number; crossOffers: number; prospectsNearby?: number; repeatRate: number; customers: number; biggestShare: number };
};

const brl = (v: number) => `R$ ${Math.round(v).toLocaleString("pt-BR")}`;
const short = (v: number) => (v >= 1000 ? `R$ ${(v / 1000).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} mil` : brl(v));
const CHANCE: Record<Opportunity["chance"], { label: string; cls: string; value: string }> = {
  alta: { label: "chance alta", cls: "bg-[#e9f4ec] text-[#256f3a]", value: "text-[#256f3a]" },
  média: { label: "chance média", cls: "bg-[#e8f1fb] text-[#0a6ed1]", value: "text-[#256f3a]" },
  proteger: { label: "proteger", cls: "bg-[#fff1e5] text-[#a34700]", value: "text-[#a34700]" },
};
const WA_TEXT: Record<Opportunity["kind"], (first: string) => string> = {
  overdue: (n) => `Oi ${n}, tudo bem? Aqui é da Bispo Coffees. Lembrei que vocês costumam repor o café nesta época. Quer que eu já deixe o pedido de sempre separado?`,
  second: (n) => `Oi ${n}, tudo bem? Aqui é da Bispo Coffees. Queria saber como foi o café com vocês e com os seus clientes. Posso te ajudar com a próxima reposição?`,
  cross: (n) => `Oi ${n}, tudo bem? Aqui é da Bispo Coffees. Separei um café que combina muito com o que vocês já levam. Posso mandar um pacote para testar junto do próximo pedido?`,
  shrinking: (n) => `Oi ${n}, tudo bem? Aqui é da Bispo Coffees. Notei que os pedidos diminuíram e queria entender como posso ajudar. Tem um minutinho?`,
  territory: (n) => `Oi ${n}, tudo bem? Aqui é da Bispo Coffees, torrefação de cafés especiais. Vou estar aí perto atendendo um cliente e queria passar para vocês provarem nossos cafés. Qual o melhor horário?`,
  bcg: (n) => `Oi ${n}, tudo bem? Aqui é da Bispo Coffees. Tem um café nosso que está saindo muito com os nossos clientes e acho que combina com vocês. Posso mandar um pacote junto do próximo pedido?`,
  margin: (n) => `Oi ${n}, tudo bem? Aqui é da Bispo Coffees. Separei um café nosso que tem feito muito sucesso e acho que os seus clientes vão gostar. Posso mandar uma amostra junto do próximo pedido?`,
  hick: (n) => `Oi ${n}, tudo bem? Aqui é da Bispo Coffees. Separei os 3 cafés que os nossos clientes mais repetem. Posso te mandar uma sugestão rápida para a próxima reposição?`,
  pareto: (n) => `Oi ${n}, tudo bem? Aqui é da Bispo Coffees. Queria marcar uma visita rápida para ver como está tudo aí. Qual o melhor dia?`,
};

function whatsapp(phone: string | null, text: string) {
  const digits = String(phone ?? "").replace(/\D/g, "");
  const number = digits.length === 10 || digits.length === 11 ? `55${digits}` : digits.startsWith("55") && digits.length >= 12 ? digits : null;
  return number ? `https://wa.me/${number}?text=${encodeURIComponent(text)}` : null;
}

/** Plano 5W2H em texto, pronto para colar (WhatsApp, e-mail ou tarefa). */
function plan5w2h(o: Opportunity, ownerName: string) {
  const who = o.items.slice(0, 12).map((i) => `- ${i.name}${i.city ? ` (${i.city})` : ""}: ${i.suggestion}`).join("\n");
  return [
    `PLANO 5W2H · ${o.title}`,
    `O quê: ${o.action} com ${o.items.length} cliente(s).`,
    `Por quê: ${o.why}`,
    `Onde: carteira de ${ownerName}.`,
    "Quando: esta semana (até sexta).",
    `Quem: ${ownerName}.`,
    `Como:\n${o.approach.map((a, n) => `${n + 1}. ${a}`).join("\n")}`,
    `Quanto: potencial estimado de ${o.valueLabel}.`,
    "",
    `Clientes:\n${who}`,
  ].join("\n");
}

const LENSES: Array<[string, string, boolean]> = [
  ["Clientes", "Ciclo de recompra (RFM) · Coorte · Participação na compra", true],
  ["Produtos", "Afinidade (cesta de compras) · Matriz BCG · Lei de Hick + margem · Mix de margem", true],
  ["Território", "Raio de visita · Espaço em branco (cidades sem cliente)", true],
  ["Priorizar", "Lei de Pareto 80/20", true],
  ["Execução", "5W2H · roteiros de abordagem (SPIN, Challenger)", true],
  ["Em breve", "Elasticidade de preço · Sazonalidade · Valor do cliente (LTV)", false],
];

const QUADRANT: Record<Quadrant, { label: string; hint: string; cls: string }> = {
  estrela: { label: "★ Estrela", hint: "vende bem e cresce: empurrar", cls: "border-[#256f3a] bg-[#f1f8f3]" },
  interrogacao: { label: "? Interrogação", hint: "cresce, vende pouco: provar", cls: "border-[#0a6ed1] bg-[#f2f8fe]" },
  vaca: { label: "● Vaca leiteira", hint: "vende bem, parou de crescer: manter", cls: "border-[#556b82] bg-[#f5f7f9]" },
  abacaxi: { label: "▼ Abacaxi", hint: "vende pouco e cai: decidir", cls: "border-[#e76500] bg-[#fff6ee]" },
};

/** Mapa BCG (4 quadrantes) ou trio de entrada (Hick). */
function ProductBlock({ kind, products }: { kind: Opportunity["kind"]; products: ProductInsight[] }) {
  if (kind === "hick") {
    return (
      <ol className="mt-3 grid gap-2 sm:grid-cols-3">
        {products.map((p, n) => (
          <li key={p.name} className="rounded-[10px] border border-[#d9e1e8] bg-[#f5f7f9] p-3">
            <p className="text-[11px] font-extrabold uppercase tracking-[.08em] text-[#556b82]">Café {n + 1}</p>
            <p className="text-[14px] font-bold">{p.name}</p>
            <p className="text-[12px] text-[#556b82]">{p.note}</p>
          </li>
        ))}
      </ol>
    );
  }
  const order: Quadrant[] = ["interrogacao", "estrela", "abacaxi", "vaca"];
  return (
    <div className="mt-3">
      <div className="grid grid-cols-2 gap-2" role="table" aria-label="Matriz BCG dos cafés">
        {order.map((q) => {
          const list = products.filter((p) => p.quadrant === q);
          return (
            <div key={q} role="row" className={`min-h-[92px] rounded-[10px] border-l-4 p-2.5 ${QUADRANT[q].cls}`}>
              <p className="text-[12.5px] font-bold">{QUADRANT[q].label} <span className="font-normal text-[#556b82]">· {QUADRANT[q].hint}</span></p>
              {list.length ? (
                <ul className="mt-1 space-y-0.5">{list.map((p) => <li key={p.name} className="text-[12px]"><b>{p.name}</b> <span className="text-[#556b82]">{p.note}</span></li>)}</ul>
              ) : <p className="mt-1 text-[12px] text-[#556b82]">nenhum café aqui</p>}
            </div>
          );
        })}
      </div>
      <p className="mt-1 text-[11.5px] text-[#556b82]">Em cima: crescendo (ou novo). Embaixo: caindo. Direita: vende acima da mediana. Últimos 90 dias vs. 90 anteriores; fora white label e cafés com marca de cliente.</p>
    </div>
  );
}

/** Aba Oportunidades: o BBOS passa os dados por métodos consagrados e mostra onde está a venda. */
export function SalesOpportunities({ compact = false }: { compact?: boolean }) {
  const [owner, setOwner] = React.useState("");
  const [data, setData] = React.useState<Payload | null>(null);
  const [error, setError] = React.useState("");
  const [open, setOpen] = React.useState<string | null>(null);
  const [copied, setCopied] = React.useState<string | null>(null);

  React.useEffect(() => {
    const controller = new AbortController();
    setError("");
    fetch(`${getApiBaseUrl()}/sales-opportunities${owner ? `?owner=${encodeURIComponent(owner)}` : ""}`, { credentials: "include", cache: "no-store", signal: controller.signal })
      .then(async (r) => {
        if (!r.ok) throw new Error((await r.json().catch(() => ({})))?.message ?? "Não foi possível calcular as oportunidades agora.");
        setData((await r.json()) as Payload);
      })
      .catch((e: Error) => { if (e.name !== "AbortError") setError(e.message); });
    return () => controller.abort();
  }, [owner]);

  if (error) return <p role="alert" className="mt-5 rounded-xl bg-red-50 p-4 text-sm text-red-700">{error}</p>;
  if (!data) return <p className="mt-6 flex items-center gap-2 text-sm text-[#556b82]"><RefreshCw size={15} className="animate-spin" /> Procurando oportunidades…</p>;

  const ownerName = data.owner ? data.ownerNames[data.owner] ?? "o vendedor" : "a equipe";
  const card = "rounded-[12px] border border-[#d9e1e8] bg-white";
  const copy = async (o: Opportunity) => {
    await navigator.clipboard?.writeText(plan5w2h(o, ownerName)).catch(() => undefined);
    setCopied(o.kind);
    window.setTimeout(() => setCopied(null), 2500);
  };
  const exportCsv = () =>
    downloadCsv("oportunidades-de-venda.csv", [
      ["Oportunidade", "Método", "Cliente", "Cidade", "Vendedor", "Situação", "Sugestão", "Valor estimado"],
      ...data.opportunities.flatMap((o) => o.items.map((i) => [o.title, o.method.name, i.name, i.city ?? "", data.ownerNames[i.ownerKey] ?? i.ownerKey, i.detail, i.suggestion, Math.round(i.value)])),
    ]);

  return (
    <div className={`mt-5 grid gap-5 text-[#1d2d3e] tabular-nums ${compact ? "" : "xl:grid-cols-[1fr_320px]"}`}>
      <div className="min-w-0">
        {!compact && (
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            {data.scope === "company" ? (
              <label className="flex items-center gap-2 rounded-[10px] border border-[#d9e1e8] bg-white px-3 py-1.5 text-[13px]">
                <span className="text-[#556b82]">Carteira</span>
                <select value={owner} onChange={(e) => setOwner(e.target.value)} className="bg-transparent font-semibold outline-none">
                  <option value="">Toda a empresa</option>
                  {data.owners.map((o) => <option key={o.key} value={o.key}>{o.name}</option>)}
                </select>
              </label>
            ) : <span />}
            <button type="button" onClick={exportCsv} className="rounded-[10px] border border-[#d9e1e8] bg-white px-3 py-1.5 text-[13px] font-bold">⬇ Planilha</button>
          </div>
        )}

        <section className={`${card} grid gap-4 p-4 sm:grid-cols-4`}>
          <div className="sm:col-span-1 sm:border-r sm:border-[#d9e1e8] sm:pr-4">
            <p className="text-[12px] text-[#556b82]">Vendas possíveis agora</p>
            <p className="text-[28px] font-bold leading-tight">≈ {short(data.totals.value)}</p>
            <p className="text-[12px] text-[#556b82]">{[data.totals.marginGain ? `+ ${short(data.totals.marginGain)} de lucro trocando o mix` : null, data.totals.protect > 0 ? `${short(data.totals.protect)}/ano a proteger` : null].filter(Boolean).join(" · ") || "estimativa"}</p>
          </div>
          <div className="sm:border-r sm:border-[#d9e1e8] sm:pr-4"><p className="text-[12px] text-[#556b82]">Clientes para chamar</p><p className="text-[28px] font-bold leading-tight">{data.totals.customersToCall}</p><p className="text-[12px] text-[#556b82]">atrasados + 1ª compra</p></div>
          <div className="sm:border-r sm:border-[#d9e1e8] sm:pr-4"><p className="text-[12px] text-[#556b82]">Ofertas certeiras</p><p className="text-[28px] font-bold leading-tight">{data.totals.crossOffers}</p><p className="text-[12px] text-[#556b82]">venda cruzada</p></div>
          <div><p className="text-[12px] text-[#556b82]">Recompra</p><p className="text-[28px] font-bold leading-tight">{Math.round(data.totals.repeatRate * 100)}%</p><p className="text-[12px] text-[#556b82]">de {data.totals.customers} clientes compram de novo</p></div>
        </section>

        <p className="mb-2 mt-4 text-[11px] font-extrabold uppercase tracking-[.08em] text-[#556b82]">Ordenadas pelo valor · recalculadas a cada abertura</p>
        {!data.opportunities.length && <p className={`${card} p-5 text-sm text-[#556b82]`}>Nenhuma oportunidade agora: todos os clientes estão no ritmo. Hora de buscar clientes novos em Prospecção.</p>}
        <ol className="space-y-2.5">
          {data.opportunities.map((o, index) => {
            const isOpen = open === o.kind;
            const tone = CHANCE[o.chance];
            return (
              <li key={o.kind} className={`${card} p-4`}>
                <div className="grid grid-cols-[30px_1fr] gap-3">
                  <span className="grid h-7 w-7 place-items-center rounded-full bg-[#1d2d3e] text-[13px] font-extrabold text-white">{index + 1}</span>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <h3 className="text-[16px] font-bold">{o.title}</h3>
                      <p className={`text-right text-[19px] font-extrabold ${tone.value}`}>{o.valueLabel}{o.value > 0 && <span className="block text-[10.5px] font-semibold text-[#556b82]">estimativa</span>}</p>
                    </div>
                    <p className="max-w-[780px] text-[13.5px] leading-relaxed">{o.why}</p>
                    <div className="mt-2 flex flex-wrap items-center gap-2 text-[12.5px] text-[#556b82]">
                      <span className={`rounded-full px-2 py-0.5 text-[11.5px] font-extrabold ${tone.cls}`}>{tone.label}</span>
                      <span>🔎 Descoberto por: <b className="text-[#1d2d3e]">{o.method.name}</b> · {o.method.idea}</span>
                    </div>
                    {o.products && o.products.length > 0 && <ProductBlock kind={o.kind} products={o.products} />}
                    <div className="mt-3 flex flex-wrap gap-2">
                      {o.items.length > 0 && <button type="button" aria-expanded={isOpen} onClick={() => setOpen(isOpen ? null : o.kind)} className="inline-flex items-center gap-1 rounded-[8px] bg-[#0a6ed1] px-3 py-1.5 text-[12.5px] font-bold text-white">
                        {o.action}: ver {o.items.length} cliente(s) <ChevronDown size={14} className={isOpen ? "rotate-180" : ""} />
                      </button>}
                      <button type="button" onClick={() => void copy(o)} className="rounded-[8px] border border-[#d9e1e8] px-3 py-1.5 text-[12.5px] font-bold">{copied === o.kind ? "✓ Plano copiado" : "Copiar plano 5W2H"}</button>
                    </div>
                    {isOpen && (
                      <div className="mt-3 grid gap-3 lg:grid-cols-[1fr_300px]">
                        <ul className="divide-y divide-[#eef2f5] rounded-[10px] border border-[#d9e1e8]">
                          {o.items.map((i) => {
                            const wa = whatsapp(i.phone, WA_TEXT[o.kind](i.name.split(/\s+/)[0] ?? ""));
                            return (
                              <li key={i.customerId} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2.5">
                                <div className="min-w-0">
                                  <Link href={i.href ?? `/clientes?cliente=${i.customerId}`} className="text-[13.5px] font-semibold hover:text-[#0a6ed1]">{i.name}</Link>
                                  <p className="text-[12px] text-[#556b82]">{[i.city, data.scope === "company" && !data.owner ? data.ownerNames[i.ownerKey] : null, i.detail].filter(Boolean).join(" · ")}</p>
                                  <p className="text-[12px] font-semibold text-[#256f3a]">→ {i.suggestion}</p>
                                </div>
                                <div className="flex items-center gap-2">
                                  {i.value > 0 && <span className="text-[13px] font-bold">{brl(i.value)}</span>}
                                  {wa && <a href={wa} target="_blank" rel="noopener noreferrer" aria-label={`WhatsApp para ${i.name}`} className="grid h-8 w-8 place-items-center rounded-full bg-[#e9f4ec] text-[#256f3a]"><MessageCircle size={15} /></a>}
                                </div>
                              </li>
                            );
                          })}
                        </ul>
                        <div className="rounded-[10px] bg-[#f5f7f9] p-3">
                          <p className="text-[11px] font-extrabold uppercase tracking-[.08em] text-[#556b82]">Como abordar</p>
                          <ol className="mt-1.5 list-decimal space-y-1.5 pl-4 text-[12.5px] leading-relaxed">{o.approach.map((a) => <li key={a}>{a}</li>)}</ol>
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              </li>
            );
          })}
        </ol>
      </div>

      {!compact && (
        <aside className={`${card} h-fit p-4`}>
          <h2 className="text-[16px] font-bold">Lentes de análise</h2>
          <p className="mb-2 mt-0.5 text-[12.5px] text-[#556b82]">Os métodos que procuram as oportunidades nos seus dados.</p>
          {LENSES.map(([group, list, active]) => (
            <div key={group} className="border-t border-[#eef2f5] py-2">
              <p className="text-[13px] font-bold">{group}</p>
              <p className={`text-[12px] ${active ? "text-[#0a6ed1]" : "text-[#556b82]"}`}>{list}</p>
            </div>
          ))}
          <p className="mt-3 rounded-[10px] bg-[#f5f7f9] p-3 text-[12.5px] leading-relaxed">
            <b>Como funciona:</b> o BBOS passa pedidos, clientes e cafés por estas lentes. O que vale dinheiro vira um cartão com <b>quem</b>, <b>quanto</b>, <b>o que oferecer</b> e <b>como abordar</b>. Os valores são estimativas: pedido médio do cliente × chance realista.
          </p>
        </aside>
      )}
    </div>
  );
}
