"use client";

import * as React from "react";
import Link from "next/link";
import { Plus } from "lucide-react";
import { MiniDonut, OverviewCard, OverviewGrid, OverviewHeader, OverviewRows } from "@/components/overview-kit";
import { ExportWorldMap } from "@/components/export-world-map";
import { buildDestinations, type MapShipment } from "@/lib/export-map";
import { BUYER_STATUS_LABEL, CARRIER_LABEL, SAMPLE_STATUS_LABEL, alertText, contractValue, countryName, exportsApi, flag, journeyIndex } from "@/lib/exports";

/**
 * Exportações · Visão geral (approved draft, 26/11): headlines, the world map
 * of samples and deals, four numbers, the export path, samples on the way,
 * what needs a decision, buyers abroad and the portfolio per currency.
 * Deals are the export contracts registered here; orders of the domestic
 * sales flow are not counted.
 */

type Overview = { trackingEnabled?: boolean; inTransit: number; awaitingAnswer: number; approvalRate: number | null; evaluated: number; becameContract: number; alerts: Array<{ id: string; buyerName: string; lotReference: string; kind: string; days: number }> };
type Buyer = { id: string; name: string; country: string; city: string | null; contactName: string | null; currency: string; status: string; sampleCount: number; contractCount: number };
type Sample = { id: string; buyerId: string; buyerName: string; buyerCountry: string; reference: string | null; coffeeType: string; lotReference: string; weightGrams: number; carrier: string | null; trackingCode: string | null; status: string; result: string | null; trackingStatusText?: string | null; trackingProblem?: string | null };
type Contract = { id: string; buyerId: string; buyerName: string; code: string; quantityKg: number; unitPrice: number; priceUnit: string; currency: string; status: string };

const ON_THE_WAY = ["PREPARED", "SENT", "IN_TRANSIT", "CUSTOMS"];
const OPEN_CONTRACT = ["NEGOTIATING", "SIGNED", "SHIPPED"];

const money = (currency: string, value: number) => {
  try {
    return new Intl.NumberFormat("pt-BR", { style: "currency", currency, maximumFractionDigits: 0 }).format(value);
  } catch {
    return `${currency} ${value.toLocaleString("pt-BR", { maximumFractionDigits: 0 })}`;
  }
};

export default function ExportsPage() {
  const [overview, setOverview] = React.useState<Overview | null>(null);
  const [buyers, setBuyers] = React.useState<Buyer[]>([]);
  const [samples, setSamples] = React.useState<Sample[]>([]);
  const [contracts, setContracts] = React.useState<Contract[]>([]);
  const [shipments, setShipments] = React.useState<MapShipment[]>([]);
  const [syncing, setSyncing] = React.useState(false);
  const [syncMessage, setSyncMessage] = React.useState<string | null>(null);
  const [error, setError] = React.useState("");

  React.useEffect(() => {
    void Promise.all([
      exportsApi<Overview>("/overview"),
      exportsApi<Buyer[]>("/buyers"),
      exportsApi<Sample[]>("/samples"),
      exportsApi<Contract[]>("/contracts"),
    ])
      .then(([o, b, s, c]) => {
        setOverview(o);
        setBuyers(Array.isArray(b) ? b : []);
        setSamples(Array.isArray(s) ? s : []);
        setContracts(Array.isArray(c) ? c : []);
      })
      .catch((reason) => setError(reason instanceof Error ? reason.message : "Não foi possível carregar Exportações."));
    // Shipments of export orders: a failure here never hides the rest of the page.
    const loadShipments = () =>
      exportsApi<MapShipment[]>("/shipments").then((rows) => setShipments(Array.isArray(rows) ? rows : [])).catch(() => undefined);
    void loadShipments();
    // The map follows the carrier by itself while the page is open (the API asks the carrier every 20 minutes).
    const timer = window.setInterval(() => { if (document.visibilityState === "visible") void loadShipments(); }, 2 * 60_000);
    return () => window.clearInterval(timer);
  }, []);

  const syncShipments = React.useCallback(() => {
    setSyncing(true);
    setSyncMessage(null);
    exportsApi<{ message: string | null; changed: number; shipments: MapShipment[] }>("/shipments/tracking-sync", { method: "POST" })
      .then((result) => {
        if (Array.isArray(result.shipments)) setShipments(result.shipments);
        setSyncMessage(result.message ?? (result.changed ? "Rastreio atualizado com novos pontos." : "Sem pontos novos da transportadora."));
      })
      .catch((reason) => setSyncMessage(reason instanceof Error ? reason.message : "Não foi possível consultar agora."))
      .finally(() => setSyncing(false));
  }, []);

  const onTheWay = samples.filter((s) => ON_THE_WAY.includes(s.status));
  const delivered = samples.filter((s) => s.status === "DELIVERED");
  const approved = samples.filter((s) => s.result === "APPROVED");
  const openContracts = contracts.filter((c) => OPEN_CONTRACT.includes(c.status));
  const shipped = contracts.filter((c) => c.status === "SHIPPED" || c.status === "COMPLETED");
  const countries = [...new Set(buyers.map((b) => b.country))];
  const destinations = React.useMemo(() => buildDestinations({ buyers, samples, contracts, orders: [], shipments }), [buyers, samples, contracts, shipments]);
  const byCurrency = openContracts.reduce<Record<string, { value: number; count: number }>>((acc, c) => {
    const entry = (acc[c.currency] ??= { value: 0, count: 0 });
    entry.value += contractValue(c);
    entry.count += 1;
    return acc;
  }, {});
  const carriers = [...new Set(onTheWay.map((s) => (s.carrier ? CARRIER_LABEL[s.carrier] : null)).filter(Boolean))];
  const problems = samples.filter((s) => s.trackingProblem);
  const tasks = [
    ...(overview?.alerts ?? []).map((a) => ({ key: a.id + a.kind, tone: a.kind === "CUSTOMS_STUCK" ? "attention" : "critical", title: `${a.buyerName}: ${alertText(a)}`, detail: a.lotReference, href: "/exportacoes/amostras", action: "Abrir amostra" })),
    ...problems.map((s) => ({ key: `p-${s.id}`, tone: "critical", title: `${s.buyerName}: ocorrência no envio`, detail: s.trackingProblem ?? "", href: "/exportacoes/amostras", action: "Ver rastreio" })),
  ];
  const notApproved = samples.filter((s) => s.result && s.result !== "APPROVED");
  const byCountry = [...buyers.reduce((m, b) => m.set(b.country, (m.get(b.country) ?? 0) + 1), new Map<string, number>())].sort((x, y) => y[1] - x[1]);
  const kgByStatus = ["NEGOTIATING", "SIGNED", "SHIPPED", "COMPLETED"].map((st) => [st, contracts.filter((c) => c.status === st).reduce((t, c) => t + Number(c.quantityKg), 0), contracts.filter((c) => c.status === st).length] as const);
  const contractKg = kgByStatus.reduce((t, [, k]) => t + k, 0);
  const funnel = [
    { key: "buyers", label: "Clientes externos", value: buyers.length, href: "/exportacoes/clientes" },
    { key: "sent", label: "Amostras enviadas", value: samples.filter((x) => x.status !== "PREPARED").length, href: "/exportacoes/amostras" },
    { key: "delivered", label: "Entregues", value: delivered.length + approved.length + notApproved.length, href: "/exportacoes/amostras" },
    { key: "approved", label: "Aprovadas", value: approved.length, href: "/exportacoes/amostras" },
    { key: "contracts", label: "Contratos", value: contracts.length, href: "/exportacoes/contratos" },
    { key: "shipped", label: "Embarques", value: shipped.length, href: "/exportacoes/contratos" },
  ];
  const rate = overview?.approvalRate;
  const firstTask = tasks[0];

  return (
    <div className="-mx-1 pb-10 text-stone-900">
      <OverviewHeader trail={[{ label: "Central", href: "/home" }, { label: "Exportações · visão geral" }]} title="Exportações · visão geral">
        <span className="pb-1.5 text-[12.5px] text-stone-500">Do primeiro contato com o importador ao embarque · separado do mercado interno</span>
        <span className="ml-auto flex gap-2">
          <Link href="/exportacoes/amostras?novo=1" className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-[#d9e1e8] bg-[#fff] px-3 text-[13px] font-bold text-[#0a6ed1] hover:bg-[#f7f9fb]"><Plus size={15} />Nova amostra</Link>
          <Link href="/exportacoes/contratos?novo=1" className="inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-[#0a6ed1] px-3.5 text-[13px] font-bold text-[#fff] hover:bg-[#0854a0]"><Plus size={15} />Novo contrato</Link>
        </span>
      </OverviewHeader>

      {error && <p role="alert" className="mb-3 rounded-xl bg-[#fdecea] px-3 py-2 text-sm text-[var(--bbos-danger)]">{error}</p>}

      <div className="mb-3"><ExportWorldMap destinations={destinations} onSync={syncShipments} syncing={syncing} syncMessage={syncMessage} /></div>

      <OverviewGrid>
        <OverviewCard title="Para resolver agora" sub="alfândega, envio parado ou prazo de resposta" kpi={String(tasks.length)} note={<>{tasks.length ? "pede(m) atenção" : "nada pendente"}</>}
          action={firstTask ? { label: firstTask.action, href: firstTask.href, why: firstTask.title, tone: firstTask.tone === "critical" ? "urgent" : "attention" } : null}>
          {tasks.length ? <OverviewRows max={1} rows={tasks.slice(0, 5).map((t) => ({ key: t.key, label: <span className={t.tone === "critical" ? "text-red-800" : "text-amber-800"}>{t.title}</span>, value: "", bar: 0, href: t.href }))} /> : <p className="px-4 py-6 text-center text-[13px] text-stone-500">Quando uma amostra parar na alfândega por 3 dias, ficar sem movimento ou o comprador passar do prazo, o aviso aparece aqui.</p>}
        </OverviewCard>

        <OverviewCard title="Amostras a caminho" sub={carriers.length ? `rastreio automático · ${carriers.join(", ")}` : "com rastreio automático"} kpi={String(onTheWay.length)} note={<>{countries.length} país(es)<br />em prospecção</>}
          action={onTheWay.length === 0 && !tasks.length ? { label: "Enviar uma amostra", href: "/exportacoes/amostras?novo=1", why: "Nenhuma amostra a caminho. Amostra na mão do comprador é o primeiro passo para o contrato.", tone: "attention" } : null}
          foot={{ label: "Todas as amostras", href: "/exportacoes/amostras" }}>
          <OverviewRows max={1} rows={onTheWay.map((x) => ({ key: x.id, label: <><span className="mr-1">{flag(x.buyerCountry)}</span>{x.buyerName}<span className={x.trackingProblem ? "text-red-700" : "text-stone-400"}> · {x.trackingProblem ? "ocorrência" : (SAMPLE_STATUS_LABEL[x.status] ?? x.status).toLowerCase()}</span></>, value: x.carrier ? CARRIER_LABEL[x.carrier] ?? x.carrier : "—", bar: journeyIndex(x.status) / 4, href: "/exportacoes/amostras" }))} />
        </OverviewCard>

        <OverviewCard title="Caminho da exportação" sub="do contato ao embarque · clique em cada etapa" kpi={String(contracts.length)} note={<>contrato(s)<br />registrado(s)</>}>
          <OverviewRows max={Math.max(...funnel.map((f) => f.value), 1)} rows={funnel.map((f) => ({ key: f.key, label: f.label, value: String(f.value), bar: f.value, href: f.href }))} />
        </OverviewCard>

        <OverviewCard title="Resposta dos compradores" sub="amostras avaliadas em 12 meses" kpi={rate == null ? "—" : `${Math.round(rate * 100)}%`} note={<>aprovação<br />{overview?.awaitingAnswer ?? 0} aguardando</>}
          action={(overview?.awaitingAnswer ?? 0) > 0 ? { label: "Pedir retorno", href: "/exportacoes/amostras", why: `${overview?.awaitingAnswer} amostra(s) entregue(s) sem avaliação. Um contato curto agora acelera a decisão.`, tone: "attention" } : null}>
          {approved.length + notApproved.length + (overview?.awaitingAnswer ?? 0) > 0
            ? <MiniDonut parts={[["aprovadas", approved.length, "#1f6b4f"], ["não aprovadas", notApproved.length, "#9aa09d"], ["aguardando", overview?.awaitingAnswer ?? 0, "#d9a91a"]]} />
            : <p className="px-4 pb-3 text-[12.5px] text-stone-500">Aparece depois da primeira resposta de um comprador.</p>}
        </OverviewCard>

        <OverviewCard title="Café verde contratado" sub="kg por situação do contrato" kpi={contractKg ? `${Math.round(contractKg).toLocaleString("pt-BR")} kg` : "0 kg"} note={<>{openContracts.length} em aberto</>}
          action={contracts.length ? null : { label: "Registrar contrato", href: "/exportacoes/contratos?novo=1", why: "Quando um comprador fechar, o contrato entra aqui com kg, valor e embarque.", tone: "ok" }} foot={{ label: "Ver contratos", href: "/exportacoes/contratos" }}>
          <OverviewRows max={Math.max(...kgByStatus.map(([, k]) => k), 1)} rows={kgByStatus.map(([st, k, n]) => ({ key: st, label: CONTRACT_LABEL[st] ?? st, value: `${Math.round(k).toLocaleString("pt-BR")} kg`, bar: k, count: n, href: "/exportacoes/contratos" }))} />
        </OverviewCard>

        <OverviewCard title="Carteira por moeda" sub="contratos em aberto · sem converter para real" kpi={Object.keys(byCurrency).length ? Object.entries(byCurrency).map(([cur, v]) => money(cur, v.value))[0]! : "—"} note={<>{Object.keys(byCurrency).length} moeda(s)</>} foot={{ label: "Ver contratos", href: "/exportacoes/contratos" }}>
          {Object.keys(byCurrency).length ? <OverviewRows max={Math.max(...Object.values(byCurrency).map((x) => x.value), 1)} rows={Object.entries(byCurrency).map(([cur, v]) => ({ key: cur, label: cur, value: money(cur, v.value), bar: v.value, count: v.count, href: "/exportacoes/contratos" }))} /> : <p className="px-4 pb-3 text-[12.5px] text-stone-500">Cada contrato fica na sua moeda; o BBOS não converte sem uma cotação registrada.</p>}
        </OverviewCard>

        <OverviewCard title="Clientes externos" sub="por país" kpi={String(buyers.length)} note={<>{countries.length} país(es)</>}
          action={buyers.length === 0 ? { label: "Cadastrar comprador", href: "/exportacoes/clientes", why: "Comece pelo importador: país, moeda e contato.", tone: "ok" } : null} foot={{ label: "Ver todos os clientes", href: "/exportacoes/clientes" }}>
          <OverviewRows max={byCountry[0]?.[1] || 1} rows={byCountry.map(([c, n]) => ({ key: c, label: <><span className="mr-1">{flag(c)}</span>{countryName(c)}</>, value: `${n}`, bar: n, href: "/exportacoes/clientes" }))} />
        </OverviewCard>

        <OverviewCard title="Últimos compradores" sub="amostras e contratos de cada um" kpi={String(buyers.filter((b) => b.contractCount > 0).length)} note={<>com contrato</>} foot={{ label: "Ver todos os clientes", href: "/exportacoes/clientes" }}>
          <OverviewRows max={Math.max(...buyers.map((b) => b.sampleCount + b.contractCount), 1)} rows={buyers.slice(0, 6).map((b) => ({ key: b.id, label: <><span className="mr-1">{flag(b.country)}</span>{b.name}<span className="text-stone-400"> · {(BUYER_STATUS_LABEL[b.status] ?? b.status).toLowerCase()}</span></>, value: `${b.sampleCount} am.`, bar: b.sampleCount + b.contractCount, count: b.contractCount, href: "/exportacoes/clientes" }))} />
        </OverviewCard>
      </OverviewGrid>
    </div>
  );
}

const CONTRACT_LABEL: Record<string, string> = { NEGOTIATING: "em negociação", SIGNED: "assinado", SHIPPED: "embarcado", COMPLETED: "concluído" };
