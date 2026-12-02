"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { Download, Plus, Search } from "lucide-react";

/**
 * Lista de compras de café verde no padrão SAP (List Report): cabeçalho com
 * números, abas por situação com contagem, filtros numa barra e tabela com
 * a próxima ação em cada linha.
 */

export type PurchaseRow = {
  id: string;
  purchaseNumber: string;
  approvalStatus: string;
  operationalStatus: string;
  externalAcceptanceStatus?: string;
  harvest: string;
  contractedWeightKg: number;
  totalValue: number;
  createdAt?: string;
  purchasedAt?: string;
  expectedAt?: string | null;
  supplier?: { id?: string; name: string } | null;
  farmName?: string | null;
  species?: string | null;
  variety?: string | null;
  process?: string | null;
  minimumScore?: number | string | null;
  receivedKg?: number;
  balanceKg?: number;
  financial?: { balance?: number; nextPayment?: { dueDate: string; amount: number } | null } | null;
};

type Tab = "ALL" | "DRAFT" | "APPROVAL" | "ACCEPTANCE" | "TRANSIT" | "RECEIVED" | "CANCELLED";

export function purchaseStage(p: PurchaseRow): Exclude<Tab, "ALL"> {
  if (p.approvalStatus === "REJECTED" || p.operationalStatus === "CANCELLED") return "CANCELLED";
  if (p.approvalStatus === "DRAFT") return "DRAFT";
  if (p.approvalStatus === "PENDING_APPROVAL") return "APPROVAL";
  if (p.externalAcceptanceStatus !== "ACCEPTED") return "ACCEPTANCE";
  if (["RECEIVED", "CLOSED"].includes(p.operationalStatus)) return "RECEIVED";
  return "TRANSIT";
}

const STAGE: Record<Exclude<Tab, "ALL">, { label: string; pill: string; action: string }> = {
  DRAFT: { label: "rascunho", pill: "bg-stone-100 text-stone-600", action: "Continuar" },
  APPROVAL: { label: "aprovar", pill: "bg-[#fff4e5] text-[#e76500]", action: "Aprovar" },
  ACCEPTANCE: { label: "aguardando aceite", pill: "bg-[#fff4e5] text-[#e76500]", action: "Confirmar" },
  TRANSIT: { label: "em trânsito", pill: "bg-[#e8f1fb] text-[#0a6ed1]", action: "Receber" },
  RECEIVED: { label: "recebida", pill: "bg-[#e7f4ea] text-[#256f3a]", action: "" },
  CANCELLED: { label: "cancelada", pill: "bg-[#fde8e8] text-[#aa0808]", action: "" },
};
const TABS: Array<[Tab, string]> = [["ALL", "Todas"], ["DRAFT", "Rascunho"], ["APPROVAL", "Aprovar"], ["ACCEPTANCE", "Aguardando aceite"], ["TRANSIT", "Em trânsito"], ["RECEIVED", "Recebidas"], ["CANCELLED", "Canceladas"]];

const PROCESS: Record<string, string> = { NATURAL: "natural", CEREJA_DESCASCADO: "cereja descascado", HONEY: "honey", LAVADO: "lavado", FERMENTADO: "fermentado", OUTRO: "outro" };
const catalog = (v?: string | null) => (v ? v.replaceAll("_", " ").toLowerCase().replace(/(^|\s)\S/g, (c) => c.toUpperCase()) : null);
const brl = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 0 });
const brl2 = new Intl.NumberFormat("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const kg = (v: number) => `${Math.round(v).toLocaleString("pt-BR")} kg`;
const ddmm = (iso?: string | null) => (iso ? new Date(iso).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit", timeZone: "America/Sao_Paulo" }) : "—");

export function PurchaseListReport({ rows, onNew }: { rows: PurchaseRow[]; onNew: () => void }) {
  const [tab, setTab] = useState<Tab>("ALL");
  const [query, setQuery] = useState("");
  const [supplier, setSupplier] = useState("");
  const [harvest, setHarvest] = useState("");

  const year = String(new Date().getFullYear());
  const active = rows.filter((r) => purchaseStage(r) !== "CANCELLED");
  const thisYear = active.filter((r) => (r.purchasedAt ?? r.createdAt ?? "").startsWith(year));
  const yearKg = thisYear.reduce((s, r) => s + r.contractedWeightKg, 0);
  const yearValue = thisYear.reduce((s, r) => s + r.totalValue, 0);
  const transit = active.filter((r) => purchaseStage(r) === "TRANSIT");
  const toReceive = transit.reduce((s, r) => s + (r.balanceKg ?? Math.max(0, r.contractedWeightKg - (r.receivedKg ?? 0))), 0);
  const toPay = active.reduce((s, r) => s + (r.financial?.balance ?? 0), 0);
  const waiting = rows.filter((r) => purchaseStage(r) === "APPROVAL").length;

  const counts = useMemo(() => {
    const c: Record<string, number> = { ALL: rows.length };
    for (const r of rows) c[purchaseStage(r)] = (c[purchaseStage(r)] ?? 0) + 1;
    return c;
  }, [rows]);
  const suppliers = useMemo(() => Array.from(new Set(rows.map((r) => r.supplier?.name).filter(Boolean) as string[])).sort(), [rows]);
  const harvests = useMemo(() => Array.from(new Set(rows.map((r) => r.harvest).filter(Boolean))).sort().reverse(), [rows]);

  const q = query.trim().toLowerCase();
  const filtered = rows.filter((r) =>
    (tab === "ALL" || purchaseStage(r) === tab) &&
    (!supplier || r.supplier?.name === supplier) &&
    (!harvest || r.harvest === harvest) &&
    (!q || [r.purchaseNumber, r.supplier?.name, r.farmName, r.variety, r.species].filter(Boolean).join(" ").toLowerCase().includes(q)),
  );

  const exportCsv = () => {
    const head = ["Compra", "Data", "Fornecedor", "Safra", "Café", "kg", "R$/kg", "Total", "Recebido kg", "Situação"];
    const lines = filtered.map((r) => [r.purchaseNumber, ddmm(r.purchasedAt ?? r.createdAt), r.supplier?.name ?? "", r.harvest, [catalog(r.variety), r.process ? PROCESS[r.process] ?? r.process : null].filter(Boolean).join(" "), r.contractedWeightKg, r.contractedWeightKg ? (r.totalValue / r.contractedWeightKg).toFixed(2) : "", r.totalValue.toFixed(2), r.receivedKg ?? 0, STAGE[purchaseStage(r)].label]);
    const csv = [head, ...lines].map((l) => l.map((v) => `"${String(v).replaceAll('"', '""')}"`).join(";")).join("\n");
    const url = URL.createObjectURL(new Blob(["﻿" + csv], { type: "text/csv;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url; a.download = "compras-cafe-verde.csv"; a.click();
    URL.revokeObjectURL(url);
  };

  const kpis: Array<{ label: string; value: string; note: string; warn?: boolean }> = [
    { label: `Compras em ${year}`, value: String(thisYear.length), note: brl.format(yearValue) },
    { label: "Contratado no ano", value: kg(yearKg), note: `${Math.round(yearKg / 60).toLocaleString("pt-BR")} sacas` },
    { label: "A receber", value: kg(toReceive), note: `${transit.length} compra(s)` },
    { label: "Preço médio", value: yearKg ? `R$ ${brl2.format(yearValue / yearKg)}/kg` : "—", note: yearKg ? `${brl.format((yearValue / yearKg) * 60)}/saca` : "sem compras no ano" },
    { label: "A pagar", value: brl.format(toPay), note: "saldo das compras" },
    { label: "Esperando aprovação", value: String(waiting), note: waiting ? "José ou Suzi" : "nada pendente", warn: waiting > 0 },
  ];

  return (
    <section className="overflow-hidden rounded-xl border border-[#d9e1e8] bg-white text-[#1d2d3e]">
      <div className="flex flex-wrap items-start justify-between gap-3 px-4 pb-2.5 pt-3.5 sm:px-5">
        <div>
          <p className="text-[11.5px] text-[#556b82]">Compras › Café verde › Compras</p>
          <h1 className="mt-0.5 text-[21px] font-bold">Compras de café verde</h1>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link href="/fornecedores" className="inline-flex min-h-9 items-center rounded-lg border border-[#d9e1e8] bg-white px-3 text-[12px] font-bold text-[#0a6ed1]">Fornecedores</Link>
          <button type="button" onClick={exportCsv} className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-[#d9e1e8] bg-white px-3 text-[12px] font-bold text-[#0a6ed1]"><Download size={13} />Exportar</button>
          <button type="button" onClick={onNew} className="inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-[#0e191d] px-3.5 text-[12px] font-bold text-white"><Plus size={14} />Nova compra</button>
        </div>
      </div>
      <dl className="grid grid-cols-2 border-t border-[#d9e1e8] sm:grid-cols-3 lg:grid-cols-6">
        {kpis.map((k) => (
          <div key={k.label} className="border-b border-r border-[#d9e1e8] px-4 py-2.5 lg:border-b-0 lg:last:border-r-0 sm:px-5">
            <dt className="text-[10.5px] font-bold uppercase tracking-[.06em] text-[#556b82]">{k.label}</dt>
            <dd className={`mt-0.5 text-[18px] font-bold ${k.warn ? "text-[#e76500]" : ""}`}>{k.value}</dd>
            <dd className="text-[11.5px] text-[#556b82]">{k.note}</dd>
          </div>
        ))}
      </dl>
      <nav aria-label="Situação das compras" className="flex gap-1 overflow-x-auto border-t border-[#d9e1e8] px-2 sm:px-3">
        {TABS.filter(([key]) => key === "ALL" || counts[key]).map(([key, label]) => (
          <button key={key} type="button" onClick={() => setTab(key)} aria-pressed={tab === key} className={`whitespace-nowrap border-b-[3px] px-2.5 py-2 text-[12.5px] font-semibold ${tab === key ? "border-[#0a6ed1] text-[#0a6ed1]" : "border-transparent text-[#556b82] hover:text-[#1d2d3e]"}`}>
            {label}<span className="ml-1.5 rounded-full bg-[#eef1f4] px-1.5 text-[10.5px] text-[#1d2d3e]">{counts[key] ?? 0}</span>
          </button>
        ))}
      </nav>
      <div className="flex flex-wrap items-center gap-2 border-t border-[#d9e1e8] bg-[#fafbfc] px-4 py-2 sm:px-5">
        <label className="flex min-w-[220px] flex-1 items-center gap-2 rounded-lg border border-[#d9e1e8] bg-white px-2.5 py-1.5 text-[12.5px]">
          <Search size={14} className="text-[#556b82]" />
          <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Buscar compra, fornecedor, fazenda ou café" className="w-full bg-transparent outline-none" />
        </label>
        <select value={supplier} onChange={(e) => setSupplier(e.target.value)} aria-label="Fornecedor" className="rounded-lg border border-[#d9e1e8] bg-white px-2.5 py-1.5 text-[12.5px]">
          <option value="">Todos os fornecedores</option>
          {suppliers.map((s) => <option key={s}>{s}</option>)}
        </select>
        <select value={harvest} onChange={(e) => setHarvest(e.target.value)} aria-label="Safra" className="rounded-lg border border-[#d9e1e8] bg-white px-2.5 py-1.5 text-[12.5px]">
          <option value="">Todas as safras</option>
          {harvests.map((h) => <option key={h}>{h}</option>)}
        </select>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[860px] text-[12.5px]">
          <thead>
            <tr className="border-t border-[#d9e1e8] bg-[#f5f6f7] text-left text-[10.5px] uppercase tracking-[.05em] text-[#556b82]">
              <th className="px-4 py-2 font-bold sm:px-5">Compra</th>
              <th className="px-3 py-2 font-bold">Fornecedor</th>
              <th className="px-3 py-2 font-bold">Café</th>
              <th className="px-3 py-2 text-right font-bold">kg</th>
              <th className="px-3 py-2 text-right font-bold">R$/kg</th>
              <th className="px-3 py-2 text-right font-bold">Total</th>
              <th className="px-3 py-2 font-bold">Entrega</th>
              <th className="px-3 py-2 font-bold">Situação</th>
              <th className="px-4 py-2 sm:px-5" />
            </tr>
          </thead>
          <tbody>
            {filtered.length === 0 && (
              <tr><td colSpan={9} className="px-5 py-8 text-center text-[#556b82]">{rows.length ? "Nenhuma compra com esses filtros." : "Nenhuma compra registrada ainda."}</td></tr>
            )}
            {filtered.map((r) => {
              const stage = purchaseStage(r);
              const st = STAGE[stage];
              const received = r.receivedKg ?? 0;
              const late = stage === "TRANSIT" && r.expectedAt && r.expectedAt.slice(0, 10) < new Date(Date.now() - 3 * 3_600_000).toISOString().slice(0, 10);
              const coffee = [catalog(r.variety ?? r.species), r.process ? PROCESS[r.process] ?? catalog(r.process)?.toLowerCase() : null, r.minimumScore ? `${Number(r.minimumScore).toLocaleString("pt-BR")} pts` : null].filter(Boolean).join(" · ");
              return (
                <tr key={r.id} className="border-t border-[#eef1f4] hover:bg-[#f7f9fb]">
                  <td className="px-4 py-2 sm:px-5"><Link href={`/compras-cafe-verde/${r.id}`} className="font-bold text-[#1d2d3e] hover:text-[#0a6ed1]">{r.purchaseNumber}</Link><span className="block text-[11px] text-[#556b82]">{ddmm(r.purchasedAt ?? r.createdAt)} · safra {r.harvest}</span></td>
                  <td className="px-3 py-2">{r.supplier?.name ?? "—"}{r.farmName && <span className="block text-[11px] text-[#556b82]">{r.farmName}</span>}</td>
                  <td className="px-3 py-2">{coffee || "—"}</td>
                  <td className="px-3 py-2 text-right">{Math.round(r.contractedWeightKg).toLocaleString("pt-BR")}{stage === "TRANSIT" && received > 0 && <span className="block text-[11px] text-[#556b82]">{Math.round(received).toLocaleString("pt-BR")} recebidos</span>}</td>
                  <td className="px-3 py-2 text-right">{r.contractedWeightKg ? brl2.format(r.totalValue / r.contractedWeightKg) : "—"}</td>
                  <td className="px-3 py-2 text-right font-semibold">{brl.format(r.totalValue)}</td>
                  <td className={`px-3 py-2 ${late ? "font-bold text-[#aa0808]" : ""}`}>{stage === "RECEIVED" ? "entregue" : late ? `atrasada · ${ddmm(r.expectedAt)}` : ddmm(r.expectedAt)}</td>
                  <td className="px-3 py-2"><span className={`whitespace-nowrap rounded-full px-2 py-px text-[11px] font-bold ${st.pill}`}>{stage === "TRANSIT" && received > 0 ? "parcial" : st.label}</span></td>
                  <td className="px-4 py-2 text-right sm:px-5">{st.action && <Link href={stage === "TRANSIT" ? "/recebimento" : `/compras-cafe-verde/${r.id}`} className="whitespace-nowrap text-[12px] font-bold text-[#0a6ed1] hover:underline">{st.action} ›</Link>}</td>
                </tr>
              );
            })}
          </tbody>
          {filtered.length > 0 && (
            <tfoot>
              <tr className="border-t border-[#d9e1e8] bg-[#f5f6f7] font-bold">
                <td className="px-4 py-2 sm:px-5" colSpan={3}>{filtered.length} compra(s)</td>
                <td className="px-3 py-2 text-right">{Math.round(filtered.reduce((s, r) => s + r.contractedWeightKg, 0)).toLocaleString("pt-BR")}</td>
                <td />
                <td className="px-3 py-2 text-right">{brl.format(filtered.reduce((s, r) => s + r.totalValue, 0))}</td>
                <td colSpan={3} />
              </tr>
            </tfoot>
          )}
        </table>
      </div>
    </section>
  );
}
