"use client";

import * as React from "react";
import Link from "next/link";
import { ChevronDown, ChevronRight, Flame, Info, LoaderCircle, RefreshCw } from "lucide-react";
import { getApiBaseUrl } from "@/lib/api-url";
import { sapTd, sapTh } from "@/components/signa-sap";

type History = { kind: "ROAST_IN" | "USED" | "ADJUSTMENT_IN" | "ADJUSTMENT_OUT"; kg: number; at: string; orderId: string | null; orderCode: string | null; reason: string | null };
type Lot = {
  id: string;
  code: string;
  coffeeName: string;
  purpose: string | null;
  lineName: string;
  lineCode: string;
  roastedAt: string;
  producedKg: number;
  usedKg: number;
  physicalKg: number;
  reservedKg: number;
  freeKg: number;
  status: "FREE" | "RESERVED" | "USED_UP";
  reservations: Array<{ orderId: string; orderCode: string; customerName: string | null; kg: number }>;
  history: History[];
};
type Line = { lineCode: string; lineName: string; physicalKg: number; reservedKg: number; freeKg: number; lots: number };
type Data = { lots: Lot[]; lines: Line[]; totals: { physicalKg: number; reservedKg: number; freeKg: number; lotsWithBalance: number } };

const kgFmt = (value: number) => `${value.toLocaleString("pt-BR", { maximumFractionDigits: 2 })} kg`;
const PURPOSE: Record<string, string> = { FILTRO: "Filtro", ESPRESSO: "Espresso" };
const dateTime = (iso: string) => {
  const parts = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }).formatToParts(new Date(iso));
  const get = (type: string) => parts.find((part) => part.type === type)?.value ?? "";
  return { day: `${get("day")}/${get("month")}`, time: `${get("hour")}:${get("minute")}` };
};

function Tag({ status }: { status: Lot["status"] }) {
  const map = {
    FREE: ["bg-[#e6f2ea] text-[#107e3e]", "Livre"],
    RESERVED: ["bg-[#fdf3e1] text-[#8a5a00]", "Reservado"],
    USED_UP: ["bg-[#eef1f4] text-[#6a6d70]", "Esgotado"],
  } as const;
  const [cls, label] = map[status];
  return <span className={`inline-block whitespace-nowrap rounded-[3px] px-2 py-0.5 text-[12px] font-semibold ${cls}`}>{label}</span>;
}

function Kpi({ label, value, hint, strong }: { label: string; value: string; hint: string; strong?: boolean }) {
  return (
    <div className="rounded-[4px] border border-[#d9d9d9] bg-[#ffffff] px-4 py-3">
      <p className="text-[12px] text-[#6a6d70]">{label}</p>
      <p className={`mt-1 text-[24px] font-bold leading-none ${strong ? "text-[#107e3e]" : "text-[#1d1d1b]"}`}>{value}</p>
      <p className="mt-1.5 text-[12px] text-[#6a6d70]">{hint}</p>
    </div>
  );
}

function LotHistory({ lot }: { lot: Lot }) {
  return (
    <div className="grid gap-4 bg-[#fafafa] px-4 py-3 lg:grid-cols-[1fr_320px]">
      <div>
        <p className="text-[12px] font-bold uppercase tracking-wide text-[#6a6d70]">Para onde foi o café</p>
        <ol className="mt-2 space-y-1.5">
          {lot.history.map((entry, index) => {
            const when = dateTime(entry.at);
            const inbound = entry.kind === "ROAST_IN" || entry.kind === "ADJUSTMENT_IN";
            const label =
              entry.kind === "ROAST_IN" ? "Entrou da torra"
                : entry.kind === "ADJUSTMENT_IN" ? `Ajuste de entrada${entry.reason ? ` · ${entry.reason}` : ""}`
                  : entry.kind === "ADJUSTMENT_OUT" ? `Ajuste de saída${entry.reason ? ` · ${entry.reason}` : ""}`
                    : "Usado no pedido";
            return (
              <li key={`${entry.kind}-${entry.orderId ?? index}`} className="flex items-baseline gap-3 text-[13px]">
                <span className="w-[88px] shrink-0 tabular-nums text-[#6a6d70]">{when.day} {when.time}</span>
                <span className="text-[#1d1d1b]">
                  {label}
                  {entry.orderCode && entry.orderId && (
                    <> <Link href={`/pedidos?pedido=${encodeURIComponent(entry.orderId)}`} className="font-semibold text-[#0a6ed1] hover:underline">{entry.orderCode}</Link></>
                  )}
                </span>
                <span className={`ml-auto shrink-0 tabular-nums font-semibold ${inbound ? "text-[#107e3e]" : "text-[#1d1d1b]"}`}>{inbound ? "+" : "−"}{kgFmt(entry.kg)}</span>
              </li>
            );
          })}
          {!lot.history.length && <li className="text-[13px] text-[#6a6d70]">Sem movimentos registrados.</li>}
        </ol>
      </div>
      <div className="border-t border-[#e5e5e5] pt-3 lg:border-l lg:border-t-0 lg:pl-4 lg:pt-0">
        <p className="text-[12px] font-bold uppercase tracking-wide text-[#6a6d70]">Reservado para</p>
        {lot.reservations.length ? (
          <ul className="mt-2 space-y-1.5">
            {lot.reservations.map((reservation) => (
              <li key={reservation.orderId} className="flex items-baseline gap-2 text-[13px]">
                <Link href={`/pedidos?pedido=${encodeURIComponent(reservation.orderId)}`} className="font-semibold text-[#0a6ed1] hover:underline">{reservation.orderCode}</Link>
                <span className="truncate text-[#6a6d70]">{reservation.customerName}</span>
                <span className="ml-auto tabular-nums font-semibold">{kgFmt(reservation.kg)}</span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-2 text-[13px] text-[#6a6d70]">Nenhum pedido aguardando este café.</p>
        )}
        <p className="mt-3 text-[13px]"><span className="text-[#6a6d70]">Livre agora:</span> <b className={lot.freeKg > 0.0005 ? "text-[#107e3e]" : ""}>{kgFmt(lot.freeKg)}</b></p>
      </div>
    </div>
  );
}

export default function RoastedBulkStockPage() {
  const [data, setData] = React.useState<Data | null>(null);
  const [error, setError] = React.useState("");
  const [loading, setLoading] = React.useState(true);
  const [scope, setScope] = React.useState<"balance" | "recent">("balance");
  const [line, setLine] = React.useState("ALL");
  const [open, setOpen] = React.useState<string | null>(null);

  const load = React.useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const response = await fetch(`${getApiBaseUrl()}/operations-flow/roasted-lots`, { credentials: "include", cache: "no-store" });
      if (!response.ok) throw new Error("Não foi possível carregar o café torrado.");
      setData(await response.json());
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Não foi possível carregar o café torrado.");
    } finally {
      setLoading(false);
    }
  }, []);
  React.useEffect(() => { void load(); }, [load]);

  const lots = (data?.lots ?? [])
    .filter((lot) => (scope === "balance" ? lot.physicalKg > 0.0005 : true))
    .filter((lot) => line === "ALL" || lot.lineCode === line);
  const totals = data?.totals;

  return (
    <div className="mx-auto max-w-[1280px] space-y-4 px-4 py-6 text-[#1d1d1b] sm:px-6">
      <div className="border-b border-[#d9d9d9] pb-3">
        <p className="text-[12px] text-[#6a6d70]"><Link href="/estoque" className="text-[#0a6ed1]">Estoque</Link> / Café torrado a granel</p>
        <div className="mt-1.5 flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="text-[20px] font-bold leading-tight">Café torrado a granel</h1>
            <p className="text-[13px] text-[#6a6d70]">Cada torra: quanto entrou, quanto já foi usado em pedidos, quanto está reservado e quanto está livre.</p>
          </div>
          <div className="flex gap-1.5">
            <button type="button" onClick={() => void load()} className="inline-flex h-8 items-center gap-1.5 rounded-[4px] border border-[#1d1d1b] bg-[#ffffff] px-3 text-[13px] font-bold hover:bg-[#f5f5f5]">
              <RefreshCw size={14} aria-hidden /> Atualizar
            </button>
            <Link href="/producao?nova=1" className="inline-flex h-8 items-center gap-1.5 rounded-[4px] bg-[#0a6ed1] px-3 text-[13px] font-bold text-white hover:bg-[#0854a0]">
              <Flame size={14} aria-hidden /> Nova torra
            </Link>
          </div>
        </div>
      </div>

      {error && <div role="alert" className="rounded-[4px] border border-[#d9d9d9] border-l-4 border-l-[#bb0000] bg-[#ffffff] px-3 py-2 text-[13px]">{error}</div>}
      {loading && !data && <p className="flex items-center gap-2 text-[13px] text-[#6a6d70]"><LoaderCircle size={15} className="animate-spin" /> Carregando…</p>}

      {data && totals && (
        <>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Kpi label="No estoque" value={kgFmt(totals.physicalKg)} hint="café torrado parado na casa" />
            <Kpi label="Reservado para pedidos" value={kgFmt(totals.reservedKg)} hint="já separado para pedidos confirmados" />
            <Kpi label="Livre para novos pedidos" value={kgFmt(totals.freeKg)} hint="pode ser usado hoje" strong />
            <Kpi label="Torras com saldo" value={String(totals.lotsWithBalance)} hint="torras que ainda têm café" />
          </div>

          <section className="rounded-[4px] border border-[#d9d9d9] bg-[#ffffff]">
            <div className="border-b border-[#d9d9d9] px-3 py-2">
              <h2 className="text-[14px] font-bold">Por linha</h2>
              <p className="text-[12px] text-[#6a6d70]">O pedido usa café da mesma linha: um Essencial pode sair de uma torra de Intenso da linha Gourmet.</p>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-[13px]">
                <thead className="bg-[#f5f5f5] text-left text-[12px] text-[#6a6d70]">
                  <tr><th className={sapTh}>Linha</th><th className={`${sapTh} text-right`}>No estoque</th><th className={`${sapTh} text-right`}>Reservado</th><th className={`${sapTh} text-right`}>Livre</th><th className={sapTh}></th></tr>
                </thead>
                <tbody>
                  {data.lines.map((item) => (
                    <tr key={item.lineCode} className="border-t border-[#eeeeee]">
                      <td className={`${sapTd} font-semibold`}>{item.lineName}</td>
                      <td className={`${sapTd} text-right tabular-nums`}>{kgFmt(item.physicalKg)}</td>
                      <td className={`${sapTd} text-right tabular-nums`}>{kgFmt(item.reservedKg)}</td>
                      <td className={`${sapTd} text-right tabular-nums font-bold ${item.freeKg > 0.0005 ? "text-[#107e3e]" : "text-[#6a6d70]"}`}>{kgFmt(item.freeKg)}</td>
                      <td className={`${sapTd} w-[160px] text-[12px]`}>
                        {item.freeKg > 0.0005
                          ? <span className="text-[#6a6d70]">{item.lots} {item.lots === 1 ? "torra" : "torras"} com saldo</span>
                          : <Link href="/producao?nova=1" className="font-semibold text-[#0a6ed1] hover:underline">Sem café · pedir torra</Link>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <section className="rounded-[4px] border border-[#d9d9d9] bg-[#ffffff]">
            <div className="flex flex-wrap items-center gap-2 border-b border-[#d9d9d9] px-3 py-2">
              <div>
                <h2 className="text-[14px] font-bold">Torras <span className="font-normal text-[#6a6d70]">({lots.length})</span></h2>
                <p className="text-[12px] text-[#6a6d70]">Clique numa torra para ver para quais pedidos o café foi.</p>
              </div>
              <div className="ml-auto flex flex-wrap items-center gap-2">
                <select value={line} onChange={(event) => setLine(event.target.value)} aria-label="Linha" className="h-8 rounded-[4px] border border-[#89919a] bg-[#ffffff] px-2 text-[13px]">
                  <option value="ALL">Todas as linhas</option>
                  {data.lines.map((item) => <option key={item.lineCode} value={item.lineCode}>{item.lineName}</option>)}
                </select>
                <div role="tablist" className="inline-flex overflow-hidden rounded-[4px] border border-[#89919a] text-[13px]">
                  {([["balance", "Com saldo"], ["recent", "Últimos 60 dias"]] as const).map(([value, label]) => (
                    <button key={value} type="button" role="tab" aria-selected={scope === value} onClick={() => setScope(value)} className={`h-8 px-3 ${scope === value ? "bg-[#0a6ed1] font-bold text-white" : "bg-[#ffffff] text-[#1d1d1b] hover:bg-[#f5f5f5]"}`}>{label}</button>
                  ))}
                </div>
              </div>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[860px] text-[13px]">
                <thead className="bg-[#f5f5f5] text-left text-[12px] text-[#6a6d70]">
                  <tr>
                    <th className={sapTh}>Torra</th>
                    <th className={sapTh}>Café</th>
                    <th className={sapTh}>Linha</th>
                    <th className={`${sapTh} text-right`}>Torrado</th>
                    <th className={`${sapTh} text-right`}>Usado em pedidos</th>
                    <th className={`${sapTh} text-right`}>Reservado</th>
                    <th className={`${sapTh} text-right`}>Livre</th>
                    <th className={sapTh}>Situação</th>
                  </tr>
                </thead>
                <tbody>
                  {lots.map((lot) => {
                    const expanded = open === lot.id;
                    const when = dateTime(lot.roastedAt);
                    return (
                      <React.Fragment key={lot.id}>
                        <tr className={`cursor-pointer border-t border-[#eeeeee] hover:bg-[#f7fbff] ${expanded ? "bg-[#f7fbff]" : ""}`} onClick={() => setOpen(expanded ? null : lot.id)}>
                          <td className={sapTd}>
                            <button type="button" aria-expanded={expanded} className="flex items-start gap-1.5 text-left">
                              {expanded ? <ChevronDown size={15} className="mt-0.5 text-[#0a6ed1]" /> : <ChevronRight size={15} className="mt-0.5 text-[#0a6ed1]" />}
                              <span><span className="font-semibold text-[#0a6ed1]">{lot.code}</span><span className="block text-[12px] text-[#6a6d70]">{when.day} às {when.time}</span></span>
                            </button>
                          </td>
                          <td className={sapTd}>{lot.coffeeName}{lot.purpose && PURPOSE[lot.purpose] ? <span className="text-[#6a6d70]"> · {PURPOSE[lot.purpose]}</span> : null}</td>
                          <td className={sapTd}>{lot.lineName}</td>
                          <td className={`${sapTd} text-right tabular-nums`}>{kgFmt(lot.producedKg)}</td>
                          <td className={`${sapTd} text-right tabular-nums`}>{kgFmt(lot.usedKg)}</td>
                          <td className={`${sapTd} text-right tabular-nums`}>{lot.reservedKg > 0.0005 ? kgFmt(lot.reservedKg) : "—"}</td>
                          <td className={`${sapTd} text-right tabular-nums font-bold ${lot.freeKg > 0.0005 ? "text-[#107e3e]" : "text-[#6a6d70]"}`}>{kgFmt(lot.freeKg)}</td>
                          <td className={sapTd}><Tag status={lot.status} /></td>
                        </tr>
                        {expanded && (
                          <tr className="border-t border-[#eeeeee]"><td colSpan={8} className="p-0"><LotHistory lot={lot} /></td></tr>
                        )}
                      </React.Fragment>
                    );
                  })}
                  {!lots.length && (
                    <tr><td colSpan={8} className="px-3 py-8 text-center text-[13px] text-[#6a6d70]">{scope === "balance" ? "Nenhuma torra com café no estoque." : "Nenhuma torra nos últimos 60 dias."}</td></tr>
                  )}
                </tbody>
              </table>
            </div>
            <p className="flex items-start gap-1.5 border-t border-[#d9d9d9] px-3 py-2 text-[12px] text-[#6a6d70]">
              <Info size={13} className="mt-px shrink-0" aria-hidden />
              Torrado = o que saiu do torrador. Usado em pedidos = café já embalado. Livre = no estoque e sem reserva.
            </p>
          </section>
        </>
      )}
    </div>
  );
}
