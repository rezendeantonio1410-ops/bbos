"use client";

import * as React from "react";
import Link from "next/link";
import { getApiBaseUrl } from "@/lib/api-url";

type Row = {
  shipmentId: string;
  orderId: string;
  substatus: string | null;
  handlingLimit: string | null;
  buyer: string | null;
  city: string | null;
  state: string | null;
  when: "OVERDUE" | "TODAY" | "LATER" | "UNKNOWN";
  toPrint: boolean;
  items: Array<{ sku: string | null; title: string; quantity: number }>;
};
type Plan = {
  today: string;
  rows: Row[];
  counts: { due: number; overdue: number; today: number; later: number; toPrint: number };
  picking: Array<{ sku: string | null; title: string; quantity: number }>;
};

const short = (title: string) => title.replace(/caf[ií]?[ée]\s+(em\s+gr[ãa]os|mo[íi]do)?\s*(especial)?\s*/i, "").replace(/^bispo\s+/i, "").trim() || title;
const limitLabel = (iso: string | null) =>
  iso ? new Date(iso).toLocaleString("pt-BR", { weekday: "short", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo" }) : "sem prazo";
const WHEN: Record<Row["when"], [string, string]> = {
  OVERDUE: ["atrasado", "bg-[#fdeaea] text-[#aa0808]"],
  TODAY: ["vence hoje", "bg-[#fff1e5] text-[#a34700]"],
  LATER: ["próximos dias", "bg-[#e8f1fb] text-[#0a6ed1]"],
  UNKNOWN: ["sem prazo", "bg-stone-100 text-stone-600"],
};

export default function EnviosDeHojePage() {
  const [plan, setPlan] = React.useState<Plan | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState<string | null>(null);
  const [showLater, setShowLater] = React.useState(false);

  const load = React.useCallback(async (fresh = false) => {
    setError(null);
    try {
      const response = await fetch(`${getApiBaseUrl()}/operations/shipments/today${fresh ? "?fresh=1" : ""}`, { credentials: "include", cache: "no-store" });
      if (!response.ok) throw new Error((await response.json().catch(() => null))?.message ?? "Não foi possível ler os envios do Mercado Livre.");
      setPlan(await response.json());
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Não foi possível ler os envios do Mercado Livre.");
    }
  }, []);
  React.useEffect(() => { void load(); }, [load]);

  const labels = async (ids: string[], format: "pdf" | "zpl") => {
    if (!ids.length) return;
    setBusy(format);
    setError(null);
    try {
      const response = await fetch(`${getApiBaseUrl()}/operations/shipments/labels?ids=${ids.join(",")}&format=${format}`, { credentials: "include" });
      if (!response.ok) throw new Error((await response.json().catch(() => null))?.message ?? "O Mercado Livre não devolveu as etiquetas.");
      const url = URL.createObjectURL(await response.blob());
      if (format === "pdf") window.open(url, "_blank", "noopener");
      else Object.assign(document.createElement("a"), { href: url, download: `etiquetas-ml-${plan?.today ?? "hoje"}.zip` }).click();
      window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
      void load(true);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Falha ao baixar as etiquetas.");
    } finally {
      setBusy(null);
    }
  };

  const due = (plan?.rows ?? []).filter((r) => r.when === "TODAY" || r.when === "OVERDUE");
  const later = (plan?.rows ?? []).filter((r) => r.when === "LATER" || r.when === "UNKNOWN");
  const dueIds = due.map((r) => r.shipmentId);
  const card = "rounded-[10px] border border-[#d9e1e8] bg-white";

  return (
    <div className="mx-auto max-w-6xl pb-24 text-[#1d2d3e] tabular-nums">
      <nav className="text-[12.5px] text-[#556b82] print:hidden">
        <Link href="/home" className="hover:underline">Central</Link> › <Link href="/commerce/marketplaces" className="hover:underline">Marketplaces</Link> › Envios de hoje
      </nav>
      <div className="mt-1 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-[22px] font-semibold">Envios de hoje · Mercado Livre</h1>
          <p className="text-[13px] text-[#556b82]">Etiquetas oficiais e lista de separação. Leve à agência antes do horário de fechamento mostrado no painel do Mercado Livre.</p>
        </div>
        <div className="flex flex-wrap gap-2 print:hidden">
          <button type="button" onClick={() => void load(true)} className="min-h-10 rounded-[7px] border border-[#c5d0da] bg-white px-3 text-[13px] font-semibold">Atualizar</button>
          <button type="button" onClick={() => window.print()} disabled={!due.length} className="min-h-10 rounded-[7px] border border-[#c5d0da] bg-white px-3 text-[13px] font-semibold disabled:opacity-50">Imprimir lista de separação</button>
          <button type="button" onClick={() => void labels(dueIds, "pdf")} disabled={!dueIds.length || busy !== null} className="min-h-10 rounded-[7px] bg-[#0a6ed1] px-4 text-[13px] font-bold text-white disabled:opacity-50">
            {busy === "pdf" ? "Gerando…" : `Imprimir etiquetas (${dueIds.length})`}
          </button>
        </div>
      </div>

      {error && <p role="alert" className="mt-3 rounded-[8px] border border-[#f3c2c2] bg-[#fdeaea] px-3 py-2 text-[13px] text-[#aa0808]">{error}</p>}
      {!plan && !error && <p className="mt-6 text-[13px] text-[#556b82]">Consultando o Mercado Livre…</p>}

      {plan && (
        <>
          <div className={`${card} mt-4 grid grid-cols-2 sm:grid-cols-4 print:hidden`}>
            {([["Para despachar", plan.counts.due, ""], ["Atrasados", plan.counts.overdue, plan.counts.overdue ? "text-[#aa0808]" : ""], ["Etiquetas a imprimir", plan.counts.toPrint, ""], ["Próximos dias", plan.counts.later, ""]] as const).map(([label, value, tone]) => (
              <div key={label} className="border-[#eef2f5] px-4 py-3 [&:not(:last-child)]:border-r">
                <small className="text-[11.5px] text-[#556b82]">{label}</small>
                <b className={`block text-[24px] ${tone}`}>{value}</b>
              </div>
            ))}
          </div>

          {due.length === 0 ? (
            <p className={`${card} mt-4 px-4 py-6 text-center text-[14px]`}>Nada vence hoje. 🎉 {plan.counts.later ? `${plan.counts.later} envio(s) para os próximos dias.` : ""}</p>
          ) : (
            <div className="mt-4 grid gap-4 lg:grid-cols-[1fr_1.4fr]">
              <section className={card}>
                <h2 className="border-b border-[#d9e1e8] px-4 py-3 text-[15px] font-semibold">1. Separar do estoque</h2>
                <table className="w-full text-[13px]">
                  <tbody>
                    {plan.picking.map((p) => (
                      <tr key={p.sku ?? p.title} className="border-b border-[#eef2f5] last:border-0">
                        <td className="w-8 px-4 py-2.5"><span className="inline-block size-3.5 rounded-[3px] border-[1.5px] border-[#1d2d3e]" /></td>
                        <td className="py-2.5">{p.title}<span className="block font-mono text-[11px] text-[#556b82]">{p.sku}</span></td>
                        <td className="px-4 py-2.5 text-right text-[18px] font-extrabold">{p.quantity}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </section>
              <section className={card}>
                <h2 className="border-b border-[#d9e1e8] px-4 py-3 text-[15px] font-semibold">2. Montar cada envio</h2>
                <ul>
                  {due.map((row, index) => (
                    <li key={row.shipmentId} className="flex flex-wrap items-start gap-3 border-b border-[#eef2f5] px-4 py-3 last:border-0">
                      <span className="grid size-6 place-items-center rounded-full bg-[#1d2d3e] text-[12px] font-bold text-white">{index + 1}</span>
                      <div className="min-w-0 flex-1">
                        <b className="block text-[13.5px]">{row.buyer ?? "Comprador"}</b>
                        <span className="text-[12px] text-[#556b82]">{[row.city, row.state].filter(Boolean).join("-")} · Envio {row.shipmentId}</span>
                        {row.items.map((item) => (
                          <span key={item.title} className="mt-1 block text-[12.5px]"><span className="mr-1.5 inline-block size-3 rounded-[3px] border-[1.5px] border-[#1d2d3e] align-[-1px]" /><b>{item.quantity}×</b> {short(item.title)}</span>
                        ))}
                      </div>
                      <div className="text-right">
                        <span className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${WHEN[row.when][1]}`}>{WHEN[row.when][0]}</span>
                        <span className="mt-1 block text-[11.5px] text-[#556b82]">até {limitLabel(row.handlingLimit)}</span>
                        {row.toPrint && <span className="block text-[11.5px] font-semibold text-[#a34700]">etiqueta não impressa</span>}
                      </div>
                    </li>
                  ))}
                </ul>
              </section>
            </div>
          )}

          {later.length > 0 && (
            <section className={`${card} mt-4 print:hidden`}>
              <button type="button" onClick={() => setShowLater((v) => !v)} className="flex w-full items-center justify-between px-4 py-3 text-left text-[14px] font-semibold">
                Próximos dias ({later.length}) <span className="text-[12px] text-[#0a6ed1]">{showLater ? "esconder" : "mostrar"}</span>
              </button>
              {showLater && (
                <ul className="border-t border-[#d9e1e8]">
                  {later.map((row) => (
                    <li key={row.shipmentId} className="flex flex-wrap justify-between gap-2 border-b border-[#eef2f5] px-4 py-2 text-[12.5px] last:border-0">
                      <span><b>{row.buyer ?? "Comprador"}</b> · {row.items.map((i) => `${i.quantity}× ${short(i.title)}`).join(", ")}</span>
                      <span className="text-[#556b82]">até {limitLabel(row.handlingLimit)}</span>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          )}

          <div className={`${card} mt-4 px-4 py-3 text-[12.5px] text-[#556b82] print:hidden`}>
            <b className="text-[#1d2d3e]">Impressora térmica:</b> as etiquetas saem no formato escolhido na sua conta do Mercado Livre. Para sair em 10×15, ajuste em Mercado Livre › Vendas › Preferências de impressão › “Impressora térmica”.
            {dueIds.length > 0 && (
              <button type="button" onClick={() => void labels(dueIds, "zpl")} disabled={busy !== null} className="ml-2 font-semibold text-[#0a6ed1] underline disabled:opacity-50">
                {busy === "zpl" ? "Gerando…" : "Baixar em ZPL (Zebra/Elgin/Argox)"}
              </button>
            )}
          </div>
        </>
      )}
    </div>
  );
}
