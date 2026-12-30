"use client";

import * as React from "react";
import Link from "next/link";
import { getApiBaseUrl } from "@/lib/api-url";

type Alert = {
  id: string;
  tone: "critical" | "warning" | "info";
  title: string;
  why: string;
  solution: string;
  steps?: string[];
  action?: { label: string; href: string };
};

const TONE: Record<Alert["tone"], { bar: string; label: string; pill: string }> = {
  critical: { bar: "#aa0808", label: "agora", pill: "bg-[#fdeaea] text-[#aa0808]" },
  warning: { bar: "#e76500", label: "hoje", pill: "bg-[#fff1e5] text-[#a34700]" },
  info: { bar: "#0a6ed1", label: "acompanhar", pill: "bg-[#e8f1fb] text-[#0a6ed1]" },
};

/**
 * Avisos com solução no topo da Central. Some quando não há nada: só aparece
 * quando existe um problema real (nota travada, rejeitada, envio vencendo).
 */
export function SolutionAlerts() {
  const [alerts, setAlerts] = React.useState<Alert[] | null>(null);
  const [shipping, setShipping] = React.useState<{ due: number; later: number } | null>(null);
  const [listings, setListings] = React.useState<{ checked: number; expected: number; failed: boolean; checkedAt: string } | null>(null);
  const [open, setOpen] = React.useState<string | null>(null);

  React.useEffect(() => {
    const controller = new AbortController();
    const load = () =>
      fetch(`${getApiBaseUrl()}/operations/alerts`, { credentials: "include", cache: "no-store", signal: controller.signal })
        .then((response) => (response.ok ? response.json() : null))
        .then((data) => {
          if (!data) return;
          setAlerts(Array.isArray(data.alerts) ? data.alerts : []);
          setShipping(data.shipping ?? null);
          setListings(data.listings ?? null);
        })
        .catch(() => undefined);
    void load();
    const timer = window.setInterval(load, 5 * 60_000);
    return () => { controller.abort(); window.clearInterval(timer); };
  }, []);

  if (!alerts) return null;
  if (!alerts.length) {
    return (
      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-[10px] border border-[#cfe3d5] bg-[#f1f8f3] px-4 py-2.5 text-[13px] text-[#1d2d3e]">
        <span><b className="text-[#256f3a]">✓ Tudo em dia</b> · nenhuma nota travada, nenhum envio do Mercado Livre vencendo hoje{listings && !listings.failed ? ` e ${listings.checked} anúncio(s) do ML com estoque, conferidos às ${new Date(listings.checkedAt).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo" })}` : ""}{shipping?.later ? ` · ${shipping.later} envio(s) para os próximos dias` : ""}.</span>
        <Link href="/commerce/marketplaces/envios-de-hoje" className="text-[12.5px] font-semibold text-[#0a6ed1] hover:underline">Envios de hoje →</Link>
      </div>
    );
  }
  const counts = alerts.reduce<Record<string, number>>((acc, a) => ({ ...acc, [a.tone]: (acc[a.tone] ?? 0) + 1 }), {});

  return (
    <section aria-label="Avisos com solução" className="mt-3 overflow-hidden rounded-[10px] border border-[#d9e1e8] bg-white text-[#1d2d3e]">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#d9e1e8] px-4 py-3">
        <h2 className="flex flex-wrap items-center gap-2 text-[15px] font-semibold">
          Avisos
          {(["critical", "warning", "info"] as const).filter((t) => counts[t]).map((t) => (
            <span key={t} className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${TONE[t].pill}`}>{counts[t]} {TONE[t].label}</span>
          ))}
        </h2>
        <span className="text-[11px] font-bold uppercase tracking-[.08em] text-[#556b82]">cada aviso já traz a solução</span>
      </div>
      <ul>
        {alerts.map((alert) => (
          <li key={alert.id} className="grid grid-cols-[6px_1fr] gap-3 border-b border-[#eef2f5] px-4 py-3 last:border-0 sm:grid-cols-[6px_1fr_auto]">
            <span aria-hidden className="w-1.5 self-stretch rounded" style={{ background: TONE[alert.tone].bar }} />
            <div className="min-w-0">
              <b className="block text-[13.5px]">{alert.title}</b>
              <p className="mt-0.5 text-[12.5px] text-[#556b82]">{alert.why}</p>
              <p className="mt-1.5 rounded-md bg-[#f3f6f9] px-2.5 py-1.5 text-[12.5px]"><b className="text-[#256f3a]">Solução:</b> {alert.solution}</p>
              {alert.steps?.length ? (
                <>
                  <button type="button" onClick={() => setOpen(open === alert.id ? null : alert.id)} className="mt-1.5 text-[12px] font-semibold text-[#0a6ed1] underline">
                    {open === alert.id ? "Esconder passo a passo" : "Ver passo a passo"}
                  </button>
                  {open === alert.id && (
                    <ol className="mt-1 list-decimal space-y-0.5 pl-5 text-[12.5px]">
                      {alert.steps.map((step) => <li key={step}>{step}</li>)}
                    </ol>
                  )}
                </>
              ) : null}
            </div>
            {alert.action && (
              <div className="col-start-2 sm:col-start-auto">
                {/^https?:/.test(alert.action.href) ? (
                  <a href={alert.action.href} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-9 items-center whitespace-nowrap rounded-[7px] bg-[#0a6ed1] px-3 text-[12.5px] font-bold text-white hover:bg-[#0858a8]">
                    {alert.action.label} ↗
                  </a>
                ) : (
                  <Link href={alert.action.href} className="inline-flex min-h-9 items-center whitespace-nowrap rounded-[7px] bg-[#0a6ed1] px-3 text-[12.5px] font-bold text-white hover:bg-[#0858a8]">
                    {alert.action.label}
                  </Link>
                )}
              </div>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
