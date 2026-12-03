"use client";

import { useEffect, useState } from "react";
import { RefreshCw } from "lucide-react";
import { getApiBaseUrl } from "@/lib/api-url";
import { Band, KpiCards, Segmented, Skeleton, card } from "@/components/analytics-ui";
import { FieldAnalyticsPanel } from "@/components/field-analytics-panel";
import type { FieldAnalytics } from "@/lib/field-analytics";

type Summary = { km: number; totalMinutes: number; customerMinutes: number; drivingMinutes: number; visits: number; visitsWithOrder: number; revenue: number; revenuePerKm: number | null; kmPerVisit: number | null };
type Report = {
  team: Array<{ userId: string; name: string; days: number; lastAt: string }>;
  selected: { userId: string; name: string; span: number } | null;
  totals?: { km: number; visits: number; revenue: number; customerMinutes: number; totalMinutes: number; revenuePerKm: number | null; kmPerVisit: number | null };
  days: Array<{ id: string; status: string; startedAt: string; endedAt: string | null; summary: Summary; insights: string[] }>;
};

const brl = (v: number) => `R$ ${Math.round(v).toLocaleString("pt-BR")}`;
const hm = (min: number) => `${Math.floor(min / 60)}h${String(Math.round(min % 60)).padStart(2, "0")}`;
const day = (iso: string) => new Date(iso).toLocaleDateString("pt-BR", { weekday: "short", day: "2-digit", month: "2-digit", timeZone: "America/Sao_Paulo" });

/** Liderança: km, tempo com clientes e venda por km de cada vendedor em campo. */
export function FieldTeamReport() {
  const [userId, setUserId] = useState("");
  const [span, setSpan] = useState(7);
  const [data, setData] = useState<Report | null>(null);
  const [error, setError] = useState("");
  const [analytics, setAnalytics] = useState<FieldAnalytics | null>(null);

  const [reload, setReload] = useState(0);
  const discard = async (id: string, label: string) => {
    if (!window.confirm(`Descartar o dia ${label}? Use só para dias de teste: ele some do relatório e da BI (visitas e pedidos não são apagados).`)) return;
    const r = await fetch(`${getApiBaseUrl()}/field/day/${encodeURIComponent(id)}`, { method: "DELETE", credentials: "include" }).catch(() => null);
    if (!r?.ok) {
      const b = r ? ((await r.json().catch(() => ({}))) as { message?: string }) : {};
      return setError(b.message ?? "Não foi possível descartar o dia.");
    }
    setReload((n) => n + 1);
  };
  useEffect(() => {
    const q = new URLSearchParams({ days: String(span) });
    if (userId) q.set("userId", userId);
    fetch(`${getApiBaseUrl()}/field/report?${q}`, { credentials: "include", cache: "no-store" })
      .then(async (r) => (r.ok ? setData((await r.json()) as Report) : setError("Não foi possível carregar o relatório.")))
      .catch(() => setError("Não foi possível carregar o relatório."));
    setAnalytics(null);
    fetch(`${getApiBaseUrl()}/field/analytics?${q}`, { credentials: "include", cache: "no-store" })
      .then(async (r) => (r.ok ? setAnalytics((await r.json()) as FieldAnalytics) : null))
      .catch(() => null);
  }, [userId, span, reload]);

  if (!data) return <p className="flex items-center gap-2 p-6 text-sm text-stone-500">{error || <><RefreshCw size={15} className="animate-spin" /> Carregando…</>}</p>;
  if (!data.team.length) return <p className="mt-4 rounded-[20px] border border-stone-200 bg-white p-6 text-sm text-stone-600">Ainda não há dias registrados. O relatório aparece depois que um vendedor concordar com o texto e tocar em <b>Iniciar dia</b> em Visitas → Meu dia.</p>;

  const t = data.totals;
  const share = t && t.totalMinutes ? Math.round((t.customerMinutes / t.totalMinutes) * 100) : null;
  const withOrder = data.days.reduce((n, d) => n + d.summary.visitsWithOrder, 0);
  return (
    <>
    <Band color="#1f6b4f" name="Em campo" question="Como foi o trabalho em campo?" when={span === 1 ? "hoje" : `${span} dias`}>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <select value={data.selected?.userId ?? ""} onChange={(e) => setUserId(e.target.value)} className="min-h-10 rounded-[12px] border border-stone-200 bg-white px-3 text-sm font-bold" aria-label="Vendedor">
          {data.team.map((m) => <option key={m.userId} value={m.userId}>{m.name}</option>)}
        </select>
        <Segmented label="Período" options={[{ value: "1", label: "Hoje" }, { value: "7", label: "7 dias" }, { value: "30", label: "30 dias" }, { value: "90", label: "90 dias" }]} value={String(span)} onChange={(v) => setSpan(Number(v))} />
      </div>
      {t && (
        <KpiCards
          items={[
            { label: "Km rodados", value: `${t.km.toLocaleString("pt-BR")} km`, note: t.kmPerVisit !== null ? `${t.kmPerVisit.toLocaleString("pt-BR", { maximumFractionDigits: 1 })} km por visita` : undefined },
            { label: "Visitas", value: String(t.visits), note: `${withOrder} com pedido`, tone: t.visits && !withOrder ? "attention" : "neutral" },
            { label: "Vendido nas visitas", value: brl(t.revenue), note: t.revenuePerKm !== null ? `${brl(t.revenuePerKm)} por km rodado` : undefined },
            { label: "Tempo com clientes", value: share !== null ? `${share}%` : "—", note: `${hm(t.customerMinutes)} de ${hm(t.totalMinutes)} em campo`, bar: share !== null ? { percent: share, tone: share < 40 ? "attention" : "ok" } : undefined },
          ]}
        />
      )}
      {error && <p role="alert" className="mt-3 rounded-[14px] bg-red-50 p-3 text-sm text-red-700">{error}</p>}
      <div className={`${card} mt-3 overflow-x-auto`}>
        <table className="w-full min-w-[720px] text-[13.5px]">
          <thead className="border-b border-stone-200 text-left text-[11px] font-extrabold uppercase tracking-[.06em] text-stone-500">
            <tr><th className="px-4 py-3">Dia</th><th className="px-3 text-right">Km</th><th className="px-3 text-right">Em campo</th><th className="px-3 text-right">Com clientes</th><th className="px-3 text-right">Visitas</th><th className="px-3 text-right">Vendido</th><th className="px-3">Leitura do dia</th><th className="px-3"><span className="sr-only">Ações</span></th></tr>
          </thead>
          <tbody className="divide-y divide-stone-100">
            {data.days.length === 0 && <tr><td colSpan={8} className="px-4 py-6 text-center text-stone-500">Nenhum dia neste período.</td></tr>}
            {[...data.days].reverse().map((d) => (
              <tr key={d.id} className="hover:bg-stone-50">
                <td className="whitespace-nowrap px-4 py-3 font-bold">{day(d.startedAt)}{d.status !== "ENDED" && <span className="ml-1.5 rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-extrabold text-emerald-800">em andamento</span>}</td>
                <td className="px-3 text-right tabular-nums">{d.summary.km.toLocaleString("pt-BR")}</td>
                <td className="px-3 text-right tabular-nums">{hm(d.summary.totalMinutes)}</td>
                <td className="px-3 text-right tabular-nums">{hm(d.summary.customerMinutes)}</td>
                <td className="whitespace-nowrap px-3 text-right tabular-nums">{d.summary.visits} <span className="text-stone-500">· {d.summary.visitsWithOrder} c/ pedido</span></td>
                <td className="px-3 text-right font-bold tabular-nums">{brl(d.summary.revenue)}</td>
                <td className="max-w-[340px] px-3 py-3 text-stone-600">{d.insights[0] ?? "—"}</td>
                <td className="px-3 text-right">{d.status === "ENDED" && <button type="button" onClick={() => void discard(d.id, day(d.startedAt))} className="whitespace-nowrap rounded-[10px] px-2 py-1 text-[12px] font-bold text-stone-500 hover:bg-red-50 hover:text-red-700">Descartar teste</button>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Band>
    {analytics ? <FieldAnalyticsPanel data={analytics} /> : <div className="mt-5 space-y-3"><Skeleton h={40} /><Skeleton h={420} /></div>}
    </>
  );
}
